#!/usr/bin/env python3
"""온비드 공매(부동산) 전국 수집 → Supabase `onbid_items` upsert.

로옥션(/onbid) 전국 온비드 공매 탭의 데이터 수집기입니다. 하루 한 번 GitHub Actions 에서
실행되며, 공공데이터포털 온비드 OpenAPI 만 사용합니다(크롤링 없음).

수집 순서
1) 물건 목록  OnbidRlstListSrvc2/getRlstCltrList2
   - 전국(시도 필터 없이), 재산구분 전체, 매각·전자입찰, 입찰기간이 오늘~+N일 인 물건
   - 용도(토지/상가용및업무용건물/주거용건물) × 수의계약대상(N/Y) 로 나눠 받아 합칩니다.
   - 같은 물건(cltrMngNo)이 여러 회차로 오면 "입찰 마감이 가장 이른 회차"만 남깁니다.
2) 낙찰 통계  OnbidCltrBidRsltListSrvc2/getCltrBidRsltList2
   - 최근 60일 시도·시군구·용도별 평균 낙찰가율 / 평균 유효입찰자수.
   - 표본이 5건 미만이면 시도 전체로 넓혀 씁니다(카드에 범위 표기).
3) 상세 보강  OnbidRlstDtlSrvc2/getRlstDtlInf2 (+ 건축물대장 BldRgstHubService)
   - 권리·임차·배당요구·감정평가서·사진, 건축물대장 표제부/지역지구/전유공용면적.
   - 하루 호출량을 제한합니다(--detail-limit). 새 물건부터, 마감이 가까운 순서로 채웁니다.
     이미 보강한 물건은 다시 호출하지 않습니다(detail.enriched=true).
4) 좌표      V-WORLD·카카오 주소검색 → Nominatim → 시군구 중심 폴백(geo_precision=sigungu)
   - 지도(/onbid/map)의 핀 위치. 하루 호출량은 --geo-limit 으로 제한합니다.
   - lat/lng 컬럼이 DB 에 없으면 좌표는 저장하지 않고, 웹이 주소 기반 근사 좌표로 그립니다.

환경 변수
  ONBID_API_KEY                공공데이터포털 서비스키 (필수, Decoding 키를 그대로)
  NEXT_PUBLIC_SUPABASE_URL     Supabase 프로젝트 URL (--dry-run 이면 없어도 됨)
  SUPABASE_SERVICE_ROLE_KEY    서비스 롤 키 (--dry-run 이면 없어도 됨)
  VWORLD_API_KEY               (선택) V-WORLD 주소→좌표. 지도 핀을 정확하게 찍습니다.
  KAKAO_REST_API_KEY           (선택) 카카오 주소 검색 REST 키. V-WORLD 실패 시 씁니다.
  GEOCODE_NOMINATIM            1(기본)/0 — 무료 Nominatim 폴백 사용 여부

사용 예
  python scripts_onbid/onbid_scraper.py --dry-run --out /tmp/onbid.json
  python scripts_onbid/onbid_scraper.py --detail-limit 400
  python scripts_onbid/onbid_scraper.py --geo-limit 0        # 좌표 채우기 끔
"""
from __future__ import annotations

import argparse
import json
import math
import os
import random
import re
import statistics
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone

KST = timezone(timedelta(hours=9))

# 상세(detail) 형식 버전. 올리면 이전 버전으로 보강된 물건을 다음 실행에서 다시 보강한다.
# v2 (2026-12-05): 설정금액(inprStngAmt)·월세·확정일자·점유관계·공고 서술문(texts) 추가, '임차인없음' 단정 조건 수정.
DETAIL_VERSION = 2
PLACEHOLDER_RE = re.compile(r"(감정평가서\s*(및|와)?\s*)?(공매)?공고(문|안)?\s*(을|를)?\s*참(고|조)(하시기\s*바랍니다)?\.?")

EP = {
    "rlstList": "https://apis.data.go.kr/B010003/OnbidRlstListSrvc2/getRlstCltrList2",
    "rlstDtl": "https://apis.data.go.kr/B010003/OnbidRlstDtlSrvc2/getRlstDtlInf2",
    "bidRsltList": "https://apis.data.go.kr/B010003/OnbidCltrBidRsltListSrvc2/getCltrBidRsltList2",
    "bldTitle": "https://apis.data.go.kr/1613000/BldRgstHubService/getBrTitleInfo",
    "bldJijigu": "https://apis.data.go.kr/1613000/BldRgstHubService/getBrJijiguInfo",
    "bldExpos": "https://apis.data.go.kr/1613000/BldRgstHubService/getBrExposPubuseAreaInfo",
}

# 온비드 목록 API 의 중분류 → 로옥션 카테고리
MCLS = [
    ("토지", "토지"),
    ("상가용및업무용건물", "상가"),
    ("주거용건물", "주거"),
]
CATEGORY_OF_MCLS = {m: c for m, c in MCLS}

# 압류재산/국유재산/공유재산/수탁재산/기타일반재산 등
PRPT_DIV_ALL = "0007,0010,0005,0002,0003,0006,0008,0011,0013"

BID_WINDOW_DAYS = 60
BID_MIN_SAMPLES = 5
BID_KINDS = ["토지", "상가용및업무용건물", "주거용건물"]

PRPT_SHORT = {
    "압류재산": "압류",
    "국유재산": "국유",
    "수탁재산": "수탁",
    "공유재산": "공유",
    "기타일반재산": "기타",
}

USER_AGENT = "LawAuction-onbid-collector/1.0 (+https://www.courtauction.site)"

_last_call = {"t": 0.0}
_stats = {"api": 0, "retry": 0, "fail": 0}
# 공공데이터포털은 서비스(오퍼레이션)별 일일 호출 한도가 있다. 한도가 바닥난 서비스는
# 남은 실행 동안 부르지 않고, 이미 받은 자료로 끝까지 진행한다.
QUOTA_EXHAUSTED: set[str] = set()


# ------------------------------------------------------------------ 공통 유틸
def log(msg: str) -> None:
    print(f"[onbid] {msg}", file=sys.stderr, flush=True)


def polite_sleep(min_gap: float = 0.12) -> None:
    """공공 API 예절: 호출 사이 최소 간격 + 약간의 지터."""
    now = time.time()
    gap = now - _last_call["t"]
    wait = min_gap - gap + random.uniform(0, 0.06)
    if wait > 0:
        time.sleep(wait)
    _last_call["t"] = time.time()


def api_call(url: str, params: dict, tries: int = 4, timeout: int = 25) -> str | None:
    """공공데이터포털 호출. 429/5xx/일시 오류는 지수 백오프로 재시도하고 본문 텍스트를 돌려준다."""
    qs = urllib.parse.urlencode(params, safe="")
    if url in QUOTA_EXHAUSTED:
        return None
    last = ""
    for attempt in range(tries):
        polite_sleep()
        try:
            req = urllib.request.Request(url + "?" + qs, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as res:
                body = res.read().decode("utf-8", "replace")
            _stats["api"] += 1
            # 인증/트래픽 오류는 XML 로 숨어서 오기도 한다.
            if "EXCEEDS_ERROR" in body or "LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS" in body:
                QUOTA_EXHAUSTED.add(url)
                log(f"일일 호출 한도 소진: {url.rsplit('/', 1)[-1]} — 이 서비스는 건너뜁니다.")
                _stats["fail"] += 1
                return None
            if '"resultCode":"22"' in body or "LIMITED_NUMBER_OF_SERVICE_REQUESTS" in body:
                last = "rate limited (22)"
                _stats["retry"] += 1
                time.sleep(2.0 * (attempt + 1))
                continue
            if '"resultCode":"11"' in body or "NO_MANDATORY_REQUEST_PARAMETERS" in body:
                log(f"요청 파라미터 오류: {url.rsplit('/', 1)[-1]}")
                _stats["fail"] += 1
                return None
            return body
        except urllib.error.HTTPError as e:
            detail = ""
            try:
                detail = e.read().decode("utf-8", "replace")[:160]
            except Exception:
                pass
            last = f"HTTP {e.code} {detail}"
            # 일일 한도 초과는 HTTP 429 본문으로도 온다(2026-12-05 실행에서 확인). 재시도해도 소용없으니 바로 건너뛴다.
            if "EXCEEDS_ERROR" in detail or "LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS" in detail:
                QUOTA_EXHAUSTED.add(url)
                log(f"일일 호출 한도 소진(HTTP {e.code}): {url.rsplit('/', 1)[-1]} — 이 서비스는 건너뜁니다.")
                _stats["fail"] += 1
                return None
            _stats["retry"] += 1
            if e.code == 429:
                retry_after = e.headers.get("Retry-After") if e.headers else None
                time.sleep(min(30.0, float(retry_after) if retry_after and retry_after.isdigit() else 2.0 * (attempt + 1)))
            elif e.code in (500, 502, 503, 504):
                time.sleep(1.0 + attempt * 1.2)
            else:
                break
        except Exception as e:  # timeout, DNS, reset …
            last = f"{type(e).__name__}: {e}"
            _stats["retry"] += 1
            time.sleep(0.8 + attempt * 1.0)
    _stats["fail"] += 1
    log(f"호출 실패 {url.rsplit('/', 1)[-1]} — {last}")
    return None


def parse_int(val) -> int:
    s = str(val if val is not None else "").split("|")[0]
    s = re.sub(r"[^0-9.-]", "", s)
    try:
        return int(float(s)) if s not in ("", "-", ".") else 0
    except Exception:
        return 0


def parse_float(val) -> float | None:
    s = str(val if val is not None else "").split("|")[0]
    s = re.sub(r"[^0-9.-]", "", s)
    try:
        f = float(s)
        return f if f > 0 else None
    except Exception:
        return None


def now_kst() -> datetime:
    return datetime.now(KST)


def mask_name(val: str) -> str:
    """개인 이름으로 보이는 문자열은 가운데를 가린다(이미 '이***' 형태면 그대로)."""
    s = (val or "").strip()
    if not s:
        return ""
    if "*" in s:
        return s
    if re.fullmatch(r"[가-힣]{2,4}", s):
        return s[0] + "***"
    return s


# ------------------------------------------------------------------ 1) 물건 목록
def fetch_list_chunk(mcls: str, pvct: str, start: str, end: str, max_pages: int) -> list[dict]:
    items: list[dict] = []
    for page in range(1, max_pages + 1):
        text = api_call(EP["rlstList"], {
            "serviceKey": API_KEY,
            "pageNo": str(page),
            "numOfRows": "100",
            "resultType": "json",
            "prptDivCd": PRPT_DIV_ALL,
            "pvctTrgtYn": pvct,
            "dspsMthodCd": "0001",          # 매각
            "cltrUsgMclsCtgrNm": mcls,
            "bidPrdYmdStart": start,
            "bidPrdYmdEnd": end,
        })
        if not text:
            break
        try:
            data = json.loads(text)
        except Exception:
            break
        body = data.get("body") or {}
        raw = (body.get("items") or {}).get("item") or []
        if isinstance(raw, dict):
            raw = [raw]
        items.extend(raw)
        total = parse_int(body.get("totalCount"))
        if len(raw) < 100 or (total and len(items) >= total):
            break
    return items


def collect_list(start: str, end: str, max_pages: int) -> list[dict]:
    """전국 목록을 용도 × 수의계약 여부로 받아 물건 단위로 중복 제거."""
    by_cltr: dict[str, dict] = {}
    for mcls, _category in MCLS:
        for pvct in ("N", "Y"):
            chunk = fetch_list_chunk(mcls, pvct, start, end, max_pages)
            log(f"목록 {mcls} 수의계약{pvct}: {len(chunk)}건")
            for it in chunk:
                cltr = (it.get("cltrMngNo") or "").strip()
                if not cltr:
                    continue
                end_dt = (it.get("cltrBidEndDt") or "999999999999")
                # 입찰이 이미 끝난 물건은 담지 않는다.
                if end_dt < NOW_STR:
                    continue
                key = (end_dt, it.get("cltrBidBgngDt") or "")
                if cltr not in by_cltr or key < by_cltr[cltr][0]:
                    by_cltr[cltr] = (key, it)
            if _stats["fail"] and len(chunk) == 0:
                log("경고: 목록 청크가 비었습니다(일시 장애 가능).")
    return [v[1] for v in by_cltr.values()]


def row_from_item(it: dict) -> dict:
    apsl = parse_int(it.get("apslEvlAmt"))
    low = parse_int(it.get("lowstBidPrcIndctCont"))
    ratio = round(low / apsl * 100) if apsl and low else None
    prpt = (it.get("prptDivNm") or "").strip()
    usbd = parse_int(it.get("usbdNft"))
    name = (it.get("onbidCltrNm") or "").strip()
    sido = (it.get("lctnSdnm") or "").strip()
    sgg = (it.get("lctnSggnm") or "").strip()
    emd = (it.get("lctnEmdNm") or "").strip()
    addr = " ".join([p for p in (sido, sgg, emd) if p])
    mcls = (it.get("cltrUsgMclsCtgrNm") or "").strip()

    tags: list[str] = []
    if prpt:
        tags.append(PRPT_SHORT.get(prpt, prpt))
    if (it.get("pvctTrgtYn") or "").upper() == "Y":
        tags.append("수의계약")
    if (it.get("alcYn") or "").upper() == "Y":
        tags.append("지분")
    if usbd:
        tags.append(f"유찰{usbd}회")

    return {
        "cltr_mng_no": (it.get("cltrMngNo") or "").strip(),
        "pbct_cdtn_no": str(it.get("pbctCdtnNo") or ""),
        "onbid_cltrno": str(it.get("onbidCltrno") or ""),
        "onbid_pbanc_no": str(it.get("onbidPbancNo") or ""),
        "pbct_no": str(it.get("pbctNo") or ""),
        "name": name,
        "sido": sido or None,
        "sigungu": sgg or None,
        "addr": addr or None,
        "scls": (it.get("cltrUsgSclsCtgrNm") or "").strip() or None,
        "category": CATEGORY_OF_MCLS.get(mcls, "기타"),
        "tags": tags,
        "apsl_amt": apsl or None,
        "low_amt": low or None,
        "ratio": ratio,
        "usbd_cnt": usbd,
        "land_sqms": parse_float(it.get("landSqms")),
        "bld_sqms": parse_float(it.get("bldSqms")),
        "bid_start": (it.get("cltrBidBgngDt") or "").strip() or None,
        "bid_end": (it.get("cltrBidEndDt") or "").strip() or None,
        "stat": (it.get("pbctStatNm") or "").strip() or None,
        "prpt_div": PRPT_SHORT.get(prpt, prpt) or None,
        "pvct_yn": (it.get("pvctTrgtYn") or "").strip() or None,
        "has_ebr": "법정지상권" in name,
        "evc_target": (it.get("evcRsbyTrgtCont") or "").strip() or None,
        "thumb_url": (it.get("thnlImgUrlAdr") or "").strip() or None,
        "updated_at": now_kst().isoformat(),
    }


# ------------------------------------------------------------------ 2) 낙찰 통계(60일)
def parse_sgg(sido: str, name: str) -> str:
    s = (name or "").strip()
    if sido and s.startswith(sido):
        s = s[len(sido):].strip()
    toks = s.split()
    if not toks:
        return ""
    if toks[0].endswith("시") and len(toks) > 1 and toks[1].endswith("구"):
        return f"{toks[0]} {toks[1]}"
    return toks[0]


def fetch_bid_records(sido: str, kind: str, start: str, end: str, max_pages: int = 6) -> list[dict]:
    out: list[dict] = []
    for page in range(1, max_pages + 1):
        text = api_call(EP["bidRsltList"], {
            "serviceKey": API_KEY,
            "cltrTypeCd": "0001",
            "prptDivCd": PRPT_DIV_ALL,
            "dspsMthodCd": "0001",
            "lctnSdnm": sido,
            "cltrUsgMclsCtgrNm": kind,
            "pbctStatCd": "0010",          # 낙찰
            "opbdDtStart": start,
            "opbdDtEnd": end,
            "resultType": "json",
            "pageNo": str(page),
            "numOfRows": "100",
        })
        if not text:
            break
        try:
            data = json.loads(text)
        except Exception:
            break
        body = data.get("body") or {}
        raw = (body.get("items") or {}).get("item") or []
        if isinstance(raw, dict):
            raw = [raw]
        total = parse_int(body.get("totalCount"))
        for it in raw:
            nm = it.get("onbidCltrNm") or ""
            apsl = parse_int(it.get("apslEvlAmt"))
            price = parse_int(str(it.get("scfbAmt") or "").split("|")[0])
            r = None
            try:
                r = float(str(it.get("apslPrcCtrsScfbPrcRto") or "").split("|")[0])
            except Exception:
                r = None
            if not r and apsl and price:
                r = price / apsl * 100
            out.append({
                "sido": sido,
                "sgg": parse_sgg(sido, nm),
                "kind": kind,
                "r": round(r, 1) if r else None,
                "b": parse_int(it.get("vldBddrNope")),
            })
        if len(raw) < 100 or (total and page * 100 >= total):
            break
    return out


def build_bid_stats(records: list[dict]) -> dict:
    groups: dict[str, list[dict]] = {}
    for r in records:
        sido, sgg, kind = r["sido"], r["sgg"], r["kind"]
        keys = {f"{sido}|{sgg}|{kind}", f"{sido}|*|{kind}"}
        base = (sgg or "").split(" ")[0]
        if base and base != sgg:
            keys.add(f"{sido}|{base}|{kind}")
        for k in keys:
            groups.setdefault(k, []).append(r)
    stats: dict[str, dict] = {}
    for k, rs in groups.items():
        ratios = [r["r"] for r in rs if r["r"]]
        bidders = [r["b"] for r in rs if r["b"] is not None]
        stats[k] = {
            "n": len(rs),
            "ratio": round(sum(ratios) / len(ratios), 1) if ratios else None,
            "med": round(statistics.median(ratios), 1) if ratios else None,
            "ratio_min": round(min(ratios), 1) if ratios else None,
            "ratio_max": round(max(ratios), 1) if ratios else None,
            "bidders": round(sum(bidders) / len(bidders), 2) if bidders else None,
            "bidders_max": max(bidders) if bidders else None,
        }
    return stats


def bid_stats_for(bid_stats: dict, sido: str, sgg: str, category: str) -> dict | None:
    kind = {"토지": "토지", "상가": "상가용및업무용건물", "주거": "주거용건물"}.get(category)
    if not kind or not sido:
        return None
    cands: list[tuple[str, str]] = []
    if sgg:
        cands.append((f"{sido}|{sgg}|{kind}", sgg))
        base = sgg.split(" ")[0]
        if base and base != sgg:
            cands.append((f"{sido}|{base}|{kind}", base))
    cands.append((f"{sido}|*|{kind}", f"{sido} 전체"))
    for key, label in cands:
        st = bid_stats.get(key)
        if st and st.get("n", 0) >= BID_MIN_SAMPLES:
            return dict(st, scope=label, kind=kind, window=f"{BID_WINDOW_DAYS}일")
    st = bid_stats.get(f"{sido}|*|{kind}")
    if st and st.get("n"):
        return dict(st, scope=f"{sido} 전체", kind=kind, window=f"{BID_WINDOW_DAYS}일")
    return None


# ------------------------------------------------------------------ 3) 상세 보강
def split_pnu(pnu: str) -> dict | None:
    if not pnu or len(pnu) < 19:
        return None
    return {
        "sigunguCd": pnu[0:5],
        "bjdongCd": pnu[5:10],
        "platGbCd": "1" if pnu[10] == "2" else "0",
        "bun": pnu[11:15],
        "ji": pnu[15:19],
    }


def bld_items(ep_key: str, parts: dict, rows: int = 50, pages: int = 1) -> list[dict] | None:
    url = EP.get(ep_key)
    if not url:
        return None
    out: list[dict] = []
    for page in range(1, pages + 1):
        text = api_call(url, {
            "serviceKey": API_KEY,
            "numOfRows": str(rows),
            "pageNo": str(page),
            "_type": "json",
            **parts,
        })
        if not text:
            return None if page == 1 else out
        try:
            data = json.loads(text)
        except Exception:
            return None if page == 1 else out
        body = ((data.get("response") or {}).get("body") or {})
        raw = (body.get("items") or {}).get("item") or []
        if isinstance(raw, dict):
            raw = [raw]
        out.extend(raw)
        total = parse_int(body.get("totalCount"))
        if len(raw) < rows or (total and page * rows >= total):
            break
    return out


def bld_title(pnu: str) -> dict | None:
    parts = split_pnu(pnu)
    if not parts:
        return None
    items = bld_items("bldTitle", parts, rows=10)
    if not items:
        return None
    mains = [x for x in items if (x.get("mainAtchGbCd") or "0") == "0"] or items
    purps = [x.get("mainPurpsCdNm") for x in mains if (x.get("mainPurpsCdNm") or "").strip()]
    uses = [x.get("useAprDay") for x in mains if re.match(r"^\d{8}$", str(x.get("useAprDay") or ""))]
    names = [x.get("bldNm") for x in items if (x.get("bldNm") or "").strip() not in ("", " ")]
    areas = [parse_float(x.get("totArea")) or 0 for x in mains]
    return {
        "name": (names[0] or "").strip() if names else "",
        "main": purps[0] if purps else "",
        "etc": (mains[0].get("etcPurps") or "").strip(),
        "use": max(uses) if uses else "",
        "area": round(sum(areas), 2) if areas else 0,
        "grnd": parse_int(mains[0].get("grndFlrCnt")),
        "ugrnd": parse_int(mains[0].get("ugrndFlrCnt")),
        "vltn": next((x.get("vltnBldYn") for x in items if x.get("vltnBldYn")), None),
    }


def bld_jijigu(pnu: str) -> list[dict]:
    parts = split_pnu(pnu)
    if not parts:
        return []
    items = bld_items("bldJijigu", parts, rows=50) or []
    entries: list[dict] = []
    for x in items:
        gb = (x.get("jijiguGbCdNm") or "").strip()
        nm = (x.get("jijiguCdNm") or "").strip()
        etc = (x.get("etcJijigu") or "").strip()
        if gb.startswith("용도지역") and nm == "도시지역" and etc not in ("", " ", "-", "도시지역"):
            nm = etc
        elif nm in ("", " "):
            nm = etc
        if not nm or nm in (" ", "-"):
            continue
        if any(e["n"] == nm for e in entries):
            continue
        entries.append({"n": nm, "g": gb or "지역지구"})
    order = {"용도지역": 0, "용도지구": 1, "용도구역": 2}
    entries.sort(key=lambda e: order.get(e["g"][:4], 3))
    if any(e["g"].startswith("용도지역") and e["n"] != "도시지역" for e in entries):
        entries = [e for e in entries if not (e["g"].startswith("용도지역") and e["n"] == "도시지역")]
    return entries


def ho_candidates(name: str) -> list[str]:
    m = re.findall(r"(\d+)\s*호", name or "")
    if not m:
        return []
    raw = m[-1]
    n = str(int(raw))
    out = [n, n + "호", raw, raw + "호"]
    fl = re.findall(r"(지하|지상)?\s*(\d+)\s*층", name or "")
    if fl:
        gubun, no = fl[-1][0] or "", fl[-1][1]
        pref = "지하" if gubun == "지하" or "제지" in (name or "") else ""
        for d in (n, raw):
            if pref == "지하":
                out += [f"지하{no}층{d}호", f"지하{no}층{d}"]
            out += [f"{no}층{d}호", f"{no}층{d}", f"지상{no}층{d}호"]
    return list(dict.fromkeys(out))


def bld_expos(pnu: str, name: str) -> dict | None:
    """전유/공용면적 → 전용률. 호명칭 조회 우선, 실패하면 같은 건물 호실 표본(중앙값)."""
    parts = split_pnu(pnu)
    if not parts:
        return None
    want_m = re.findall(r"(\d+)\s*호", name or "")
    want = int(want_m[-1]) if want_m else None
    if want is not None:
        for cand in ho_candidates(name):
            rows = bld_items("bldExpos", dict(parts, hoNm=cand), rows=30) or []
            rows = [x for x in rows if re.findall(r"\d+", x.get("hoNm") or "") and int(re.findall(r"\d+", x.get("hoNm"))[-1]) == want]
            if not rows:
                continue
            ex = sum(parse_float(x.get("area")) or 0 for x in rows if (x.get("exposPubuseGbCdNm") or "") == "전유")
            pu = sum(parse_float(x.get("area")) or 0 for x in rows if (x.get("exposPubuseGbCdNm") or "") == "공용")
            if ex <= 0:
                continue
            tot = ex + pu
            return {
                "m": "호실",
                "ho": (rows[0].get("hoNm") or cand).strip(),
                "ex": round(ex, 2),
                "pu": round(pu, 2),
                "ratio": round(ex / tot * 100, 1) if tot > 0 and pu > 0 else None,
                "units": 1,
            }
    rows = bld_items("bldExpos", parts, rows=100, pages=2)
    if not rows:
        return None
    agg: dict[str, dict[str, float]] = {}
    for x in rows:
        ho = (x.get("hoNm") or "").strip()
        if not ho:
            continue
        d = agg.setdefault(ho, {"ex": 0.0, "pu": 0.0})
        if (x.get("exposPubuseGbCdNm") or "") == "전유":
            d["ex"] += parse_float(x.get("area")) or 0
        elif (x.get("exposPubuseGbCdNm") or "") == "공용":
            d["pu"] += parse_float(x.get("area")) or 0
    units = [(h, v) for h, v in agg.items() if v["ex"] > 0]
    if not units:
        return None
    exs = [round(v["ex"], 2) for _, v in units]
    rats = [round(v["ex"] / (v["ex"] + v["pu"]) * 100, 1) for _, v in units if v["pu"] > 0]
    return {
        "m": "대표",
        "units": len(units),
        "ex": round(statistics.median(exs), 2),
        "ex_min": min(exs),
        "ex_max": max(exs),
        "ratio": round(statistics.median(rats), 1) if rats else None,
        "ratio_min": min(rats) if rats else None,
        "ratio_max": max(rats) if rats else None,
    }


def enrich_detail(row: dict, bid_stats: dict) -> dict:
    """물건 하나의 상세(권리·임차·배당요구·감정평가서·사진·건축물대장)를 모은다."""
    text = api_call(EP["rlstDtl"], {
        "serviceKey": API_KEY,
        "pageNo": "1",
        "numOfRows": "1",
        "resultType": "json",
        "cltrMngNo": row["cltr_mng_no"],
        "pbctCdtnNo": row["pbct_cdtn_no"],
    })
    if not text:
        return {"enriched": False, "error": "no_response"}
    try:
        data = json.loads(text)
        item = ((data.get("body") or {}).get("items") or {}).get("item")
        if isinstance(item, list):
            item = item[0] if item else None
        if not item:
            return {"enriched": False, "error": "empty"}
    except Exception as e:
        return {"enriched": False, "error": f"parse:{e}"}

    rights_raw = item.get("rgstPrmrInfList") or []
    leases_raw = item.get("leasInfList") or []
    ocpy_raw = item.get("ocpyRelList") or []
    dtbt_raw = item.get("dtbtRqrMtrsList") or []
    apsl_list = item.get("apslEvlClgList") or []
    paps_raw = item.get("papsInf") or []
    sqms_raw = item.get("sqmsList") or []
    photos = [p.get("urlAdr") for p in (item.get("potoUrlList") or []) if isinstance(p, dict) and p.get("urlAdr")]

    # 등기 권리(말소기준권리 판단용 날짜만)
    rights = []
    for r in rights_raw[:15]:
        if not isinstance(r, dict):
            continue
        kind = (r.get("irstDivNm") or r.get("rgstDivNm") or "").strip()
        ymd = (r.get("rgstYmd") or r.get("rgstDt") or "").strip()
        # 실제 응답 항목은 inprStngAmt(설정금액). 2026-12-05 응답 확인.
        amt = parse_int(r.get("inprStngAmt") or r.get("rgstPrncplAmt") or r.get("rgstAmt") or r.get("maxClmAmt"))
        if not kind and not ymd:
            continue
        rights.append({"k": kind, "d": ymd, "a": amt or None})

    base_dates = [
        r["d"] for r in rights
        if r["d"] and any(k in r["k"] for k in ("근저당", "가압류", "압류", "담보", "저당", "경매"))
    ]
    earliest_right = min(base_dates) if base_dates else None

    leases = []
    senior = 0
    for l in leases_raw[:15]:
        if not isinstance(l, dict):
            continue
        when = (l.get("mvinYmd") or l.get("mvinDt") or "").strip()
        dep = parse_int(l.get("bidGrteeAmt") or l.get("leasGrteeAmt"))
        area = parse_float(l.get("leasArea") or l.get("area"))
        kind = (l.get("irstDivNm") or l.get("leasDivNm") or "").strip()
        leases.append({
            "k": kind,
            "in": when,
            "dep": dep or None,
            "a": area,
            "m": parse_int(l.get("mthrAmt")) or None,       # 월세
            "cf": (l.get("cfmtnYmd") or "").strip(),          # 확정일자
        })
        if when and (not earliest_right or when <= earliest_right):
            senior += 1

    # 점유관계(현황조사로 확인한 점유자). 이름(acpmPrptOcpyIrpsFlnm)은 싣지 않는다.
    ocpy = []
    for o in ocpy_raw[:10]:
        if not isinstance(o, dict):
            continue
        ocpy.append({
            "k": (o.get("ocpyRelCdNm") or "").strip(),
            "in": (o.get("mvinYmd") or "").strip(),
            "cf": (o.get("cfmtnYmd") or "").strip(),
            "dep": parse_int(o.get("acpmGrteeAmt")) or None,
            "m": parse_int(o.get("rntAmt")) or None,
            "part": (o.get("lsdPartCont") or "").strip()[:40],
        })

    if senior:
        lease_status = f"대항력의심({senior}건)"
    elif leases:
        lease_status = f"후순위임차({len(leases)}건)"
    elif leases_raw:
        lease_status = f"임차인({len(leases_raw)}건)"
    elif ocpy:
        lease_status = f"점유자({len(ocpy)}건)"
    elif paps_raw:
        # 공매재산명세(papsInf)가 있는 물건(주로 캠코 압류재산)에서 임대차·점유 목록이 비어 있을 때만 '없음'으로 본다.
        lease_status = "임차인없음"
    else:
        # 신탁사·기타 일반재산은 이 API 가 임대차 정보를 주지 않는다 — '없음'으로 단정하지 않는다.
        lease_status = "임차정보없음"

    dtbt = []
    for d in dtbt_raw[:8]:
        if not isinstance(d, dict):
            continue
        dtbt.append({
            "r": (d.get("rgtRelCdNm") or "").strip(),
            "c": mask_name(d.get("acpmPrptBondDclFlnm") or ""),
            "a": parse_int(d.get("dtbtRqrAmt") or d.get("bondDclrStngAmt")) or None,
            "y": (d.get("dtbtRqrYmd") or d.get("stngYmd") or "").strip(),
        })

    paps0 = paps_raw[0] if isinstance(paps_raw, list) and paps_raw else {}
    stty = (paps0.get("sttyEbrVldCont") or "").strip()
    ersr = (paps0.get("ersrExclRgtCont") or "").strip()
    apsl0 = apsl_list[0] if apsl_list else {}
    pnu = (item.get("ltnoPnu") or item.get("rdnmPnu") or "").strip()

    def clean_text(v, limit: int = 1500) -> str:
        """공고 서술 항목. '감정평가서 및 공매공고문 참고' 같은 자리표시 문구만 있으면 버린다."""
        s = (v or "").strip() if isinstance(v, str) else ""
        if not s or s in ("-", "없음", "해당없음") or PLACEHOLDER_RE.fullmatch(s):
            return ""
        return s[:limit]

    texts = {
        "loc": clean_text(item.get("locVntyPscdCont")),                                # 위치 및 부근현황
        "pytn": clean_text(item.get("pytnMtrsCont") or paps0.get("pytnMtrsCont")),   # 유의사항
        "etc": clean_text(item.get("cltrEtcCont")),                                   # 기타 사항
        "icdl": clean_text(item.get("icdlCdtnCont")),                                 # 부대조건
        "survey": clean_text(paps0.get("etcSmryCont"), 2000),                         # 현황조사(이름은 온비드가 이미 가림)
    }
    texts = {k: v for k, v in texts.items() if v}

    detail: dict = {
        "enriched": True,
        "v": DETAIL_VERSION,
        "enriched_at": now_kst().isoformat(),
        "prpt_div": PRPT_SHORT.get((item.get("prptDivNm") or "").strip(), (item.get("prptDivNm") or "").strip()),
        "pbct_nsq": (item.get("pbctNsq") or "").strip(),
        "frst_pbanc": (item.get("frstPbancYmd") or "").strip(),
        "lease_status": lease_status,
        "lease_count": len(leases_raw),
        "earliest_right": earliest_right,
        "rights": rights,
        "leases": leases,
        "ocpy": ocpy,
        "texts": texts,
        "dtbt": dtbt,
        "dtbt_cnt": len(dtbt_raw),
        "paps": {
            "stty": stty,
            "ersr": ersr,
            "evc": (item.get("evcRsbyTrgtCont") or "").strip(),
        },
        "apsl_org": (apsl0.get("apslEvlOrgNm") or "").strip(),
        "apsl_ymd": (apsl0.get("apslEvlYmd") or "").strip(),
        "utlz": clean_text(item.get("utlzPscdCont"), 600),
        "sqms": [f"{(s.get('clandCont') or '').strip()}:{(s.get('sqmsCont') or '').strip()}" for s in sqms_raw[:4]],
        "pnu": pnu,
        "eltr_grpr": (item.get("eltrGrprUseYn") or "").strip(),
    }
    if apsl0.get("urlAdr"):
        detail["apsl_url"] = apsl0["urlAdr"]
    if photos:
        detail["photo_urls"] = photos[:8]

    # 건축물대장(표제부·지역지구·전유공용면적)
    if pnu:
        bld = bld_title(pnu)
        if bld:
            detail["bld"] = bld
        jj = bld_jijigu(pnu)
        if jj:
            detail["jijigu"] = jj
            for e in jj:
                if e.get("g", "").startswith("용도지역"):
                    detail["jijigu_use"] = e["n"]
                    break
        if row.get("category") in ("상가", "주거"):
            ex = bld_expos(pnu, row.get("name") or "")
            if ex:
                detail["expos"] = ex

    bs = bid_stats_for(bid_stats, row.get("sido") or "", row.get("sigungu") or "", row.get("category") or "")
    if bs:
        detail["bid_stats"] = bs

    has_ebr = bool(stty and stty not in ("없음", "해당없음", "-")) or bool(row.get("has_ebr"))
    detail["has_ebr"] = has_ebr
    # 웹사이트 색인·광고·사이트맵 기준(onbid.isIndexableOnbid): 공매재산명세(권리·임차·점유·배당요구)나
    # 공고 서술문이 실제로 있는 물건. 목록 값만 있는 물건은 같은 틀의 얇은 페이지라 색인하지 않는다.
    text_len = sum(len(v) for v in texts.values()) + len(detail.get("utlz") or "")
    detail["substantive"] = bool(rights or leases or ocpy or dtbt or text_len >= 150)
    return detail


# ------------------------------------------------------------------ 4) Supabase
SB_URL = (os.environ.get("NEXT_PUBLIC_SUPABASE_URL") or "").strip().rstrip("/")
SB_KEY = (os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or "").strip()


def sb_request(method: str, path: str, payload=None, prefer: str | None = None, tries: int = 4):
    if not SB_URL or not SB_KEY:
        raise RuntimeError("NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 없습니다.")
    url = f"{SB_URL}/rest/v1/{path}"
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8") if payload is not None else None
    headers = {
        "apikey": SB_KEY,
        "Authorization": f"Bearer {SB_KEY}",
        "Content-Type": "application/json",
        "User-Agent": USER_AGENT,
    }
    if prefer:
        headers["Prefer"] = prefer
    last = ""
    for attempt in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers=headers, method=method)
            with urllib.request.urlopen(req, timeout=60) as res:
                body = res.read().decode("utf-8", "replace")
            return json.loads(body) if body.strip() else None
        except urllib.error.HTTPError as e:
            body = ""
            try:
                body = e.read().decode("utf-8", "replace")[:300]
            except Exception:
                pass
            last = f"HTTP {e.code} {body}"
            if e.code in (429, 500, 502, 503, 504):
                time.sleep(1.5 * (attempt + 1))
                continue
            raise RuntimeError(f"Supabase {method} {path.split('?')[0]} — {last}")
        except Exception as e:
            last = f"{type(e).__name__}: {e}"
            time.sleep(1.0 * (attempt + 1))
    raise RuntimeError(f"Supabase 실패 {method} {path.split('?')[0]} — {last}")


def sb_upsert(table: str, rows: list[dict], chunk: int = 200) -> int:
    done = 0
    for i in range(0, len(rows), chunk):
        part = rows[i:i + chunk]
        sb_request(
            "POST",
            f"{table}?on_conflict=cltr_mng_no",
            part,
            prefer="resolution=merge-duplicates,return=minimal",
        )
        done += len(part)
        if done % 1000 < chunk:
            log(f"upsert {table}: {done}/{len(rows)}")
    return done


def sb_enriched_ids() -> set[str]:
    """이미 상세 보강을 마친 물건 번호(다음 실행에서 상세 API 를 다시 부르지 않는다)."""
    try:
        data = sb_request(
            "GET",
            f"onbid_items?select=cltr_mng_no&detail->>enriched=eq.true&detail->>v=eq.{DETAIL_VERSION}&limit=50000",
        )
        return {r["cltr_mng_no"] for r in (data or []) if r.get("cltr_mng_no")}
    except Exception as e:
        log(f"보강 목록 조회 실패(무시하고 진행): {e}")
        return set()


def sb_delete_stale(before: str) -> int:
    try:
        sb_request("DELETE", f"onbid_items?bid_end=lt.{before}", prefer="return=minimal")
        return 1
    except Exception as e:
        log(f"지난 물건 정리 실패(무시): {e}")
        return 0


# ------------------------------------------------------------------ 4.5) 좌표(지도)
# 지도(🗺️)가 빈 화면이 되지 않도록 두 겹으로 채웁니다.
#   1) 여기서 주소를 지오코딩해 lat/lng(정확 좌표)를 저장합니다.
#      V-WORLD(권장, 한국 주소 정확) → 카카오 REST → 무료 Nominatim 순서.
#      키는 환경변수 VWORLD_API_KEY / KAKAO_REST_API_KEY 로만 받습니다.
#   2) 지오코딩이 안 된 물건은 웹(src/lib/onbidGeo.ts)이 읍면동·시군구 중심에
#      찍습니다. 그래서 이 스크립트가 한 번도 안 돌아도 지도는 비지 않습니다.
# 여기선 마지막 폴백으로 시군구 중심 좌표를 geo_precision='sigungu' 로 남깁니다.

GEO_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "geo_centers.json")
VWORLD_KEY = (os.environ.get("VWORLD_API_KEY") or "").strip()
KAKAO_KEY = (os.environ.get("KAKAO_REST_API_KEY") or "").strip()
NOMINATIM_ON = (os.environ.get("GEOCODE_NOMINATIM") or "1").strip() not in ("0", "false", "no")
_geo_centers: dict | None = None
_geo_cache: dict[str, tuple[float, float, str] | None] = {}
_geo_stats = {"exact": 0, "fallback": 0, "fail": 0}

SIDO_SHORT = {
    "서울특별시": "서울", "서울": "서울", "부산광역시": "부산", "부산": "부산",
    "대구광역시": "대구", "대구": "대구", "인천광역시": "인천", "인천": "인천",
    "광주광역시": "광주", "광주": "광주", "대전광역시": "대전", "대전": "대전",
    "울산광역시": "울산", "울산": "울산", "세종특별자치시": "세종", "세종시": "세종",
    "경기도": "경기", "경기": "경기", "강원특별자치도": "강원", "강원도": "강원",
    "충청북도": "충북", "충청남도": "충남", "전북특별자치도": "전북", "전라북도": "전북",
    "전라남도": "전남", "전남광주통합특별시": "전남", "광주전남통합특별시": "전남",
    "경상북도": "경북", "경상남도": "경남", "제주특별자치도": "제주", "제주도": "제주",
}


def squash(text: str | None) -> str:
    return "".join((text or "").split())


def sido_short(sido: str | None) -> str | None:
    raw = (sido or "").strip()
    if not raw:
        return None
    if raw in SIDO_SHORT:
        return SIDO_SHORT[raw]
    return SIDO_SHORT.get(raw.split()[0])


def geo_table() -> dict:
    global _geo_centers
    if _geo_centers is None:
        try:
            with open(GEO_PATH, encoding="utf-8") as f:
                _geo_centers = json.load(f)
        except Exception as e:
            log(f"geo_centers.json 을 읽지 못했습니다(좌표 폴백 없이 진행): {e}")
            _geo_centers = {}
    return _geo_centers


def geo_fallback(sido: str | None, sigungu: str | None, seed: str) -> tuple[float, float, str] | None:
    """시군구 중심 + 물건번호 지터. (정확 좌표가 없을 때만 씁니다.)"""
    table = geo_table()
    short = sido_short(sido)
    muni = squash(sigungu)
    regions = table.get("sigungu") or {}
    shorts = [short] if short else []
    # 광주·전남 통합 표기: 경계 자료(2013)는 둘이 나뉘어 있습니다.
    if short == "전남":
        shorts.append("광주")
    elif short == "광주":
        shorts.append("전남")
    center = None
    for s in shorts:
        if not muni:
            continue
        center = regions.get(f"{s}|{muni}")
        if center is None:
            for k, v in regions.items():
                if k.startswith(f"{s}|") and k.split("|", 1)[1].startswith(muni):
                    center = v
                    break
        if center is not None:
            break
    if center is None:
        for s in shorts:
            center = (table.get("sido") or {}).get(s)
            if center is not None:
                break
    if not center:
        return None
    lat, lng = float(center[0]), float(center[1])
    h = 2166136261
    for ch in seed:
        h = ((h ^ ord(ch)) * 16777619) & 0xFFFFFFFF
    angle = (h % 3600) / 3600 * 2 * math.pi
    r = ((h >> 12) % 1000) / 1000 * 0.018
    return (
        round(lat + math.cos(angle) * r, 6),
        round(lng + math.sin(angle) * r / max(0.25, math.cos(math.radians(lat))), 6),
        "sigungu",
    )


def clean_address(addr: str) -> str:
    s = re.sub(r"\([^)]*\)", " ", addr or "")
    s = re.sub(r"(외|제)\s*\d+\s*필지", " ", s)
    s = re.sub(r"\s+", " ", s).strip(" ,")
    return s


def geocode_vworld(addr: str) -> tuple[float, float, str] | None:
    """V-WORLD 주소 검색(지번 → 도로명 순). 한국 주소에 정확합니다."""
    if not VWORLD_KEY:
        return None
    for kind in ("parcel", "road"):
        q = urllib.parse.urlencode({
            "service": "address", "request": "getcoord", "version": "2.0",
            "crs": "epsg:4326", "format": "json", "type": kind,
            "address": addr, "key": VWORLD_KEY,
        })
        try:
            req = urllib.request.Request(
                "https://api.vworld.kr/req/address?" + q,
                headers={"User-Agent": USER_AGENT},
            )
            with urllib.request.urlopen(req, timeout=15) as res:
                data = json.loads(res.read().decode("utf-8", "replace"))
            point = ((data or {}).get("response") or {}).get("result", {}).get("point") or {}
            lat, lng = float(point.get("y")), float(point.get("x"))
            if 33 <= lat <= 39.5 and 124 <= lng <= 132.5:
                return lat, lng, "exact"
        except Exception:
            continue
        time.sleep(0.15)
    return None


def geocode_kakao(addr: str) -> tuple[float, float, str] | None:
    if not KAKAO_KEY:
        return None
    q = urllib.parse.urlencode({"query": addr, "size": "1"})
    try:
        req = urllib.request.Request(
            "https://dapi.kakao.com/v2/local/search/address.json?" + q,
            headers={"Authorization": f"KakaoAK {KAKAO_KEY}", "User-Agent": USER_AGENT},
        )
        with urllib.request.urlopen(req, timeout=15) as res:
            data = json.loads(res.read().decode("utf-8", "replace"))
        docs = (data or {}).get("documents") or []
        if docs:
            lat, lng = float(docs[0].get("y")), float(docs[0].get("x"))
            if 33 <= lat <= 39.5 and 124 <= lng <= 132.5:
                return lat, lng, "exact"
    except Exception:
        pass
    return None


def geocode_nominatim(addr: str) -> tuple[float, float, str] | None:
    """무료 폴백 — 1초에 1회 이하로 부릅니다(공공 서비스 예절)."""
    if not NOMINATIM_ON:
        return None
    q = urllib.parse.urlencode({
        "q": addr, "format": "jsonv2", "limit": "1", "countrycodes": "kr",
        "accept-language": "ko",
    })
    try:
        req = urllib.request.Request(
            "https://nominatim.openstreetmap.org/search?" + q,
            headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=15) as res:
            data = json.loads(res.read().decode("utf-8", "replace"))
        if data:
            lat, lng = float(data[0].get("lat")), float(data[0].get("lon"))
            if 33 <= lat <= 39.5 and 124 <= lng <= 132.5:
                return lat, lng, "exact"
    except Exception:
        pass
    finally:
        time.sleep(1.05)
    return None


def geocode_address(addr: str) -> tuple[float, float, str] | None:
    key = clean_address(addr)
    if not key:
        return None
    if key in _geo_cache:
        return _geo_cache[key]
    found = None
    for fn in (geocode_vworld, geocode_kakao, geocode_nominatim):
        found = fn(key)
        if found:
            break
    _geo_cache[key] = found
    return found


def sb_has_geo_columns() -> bool:
    """lat/lng/geo_precision 컬럼이 DB 에 있는지 — 없으면 좌표는 건너뜁니다."""
    if not SB_URL or not SB_KEY:
        return False
    try:
        sb_request("GET", "onbid_items?select=lat,lng,geo_precision&limit=1")
        return True
    except Exception as e:
        log(f"좌표 컬럼이 없습니다 — 지도는 시군구·읍면동 근사 좌표로 그려집니다: {e}")
        return False


def sb_existing_geo() -> dict[str, tuple[float, float]]:
    """이미 정확 좌표가 저장된 물건은 다시 지오코딩하지 않습니다."""
    try:
        data = sb_request("GET", "onbid_items?select=cltr_mng_no,lat,lng&lat=not.is.null&limit=50000")
        return {
            r["cltr_mng_no"]: (float(r["lat"]), float(r["lng"]))
            for r in (data or [])
            if r.get("cltr_mng_no") and r.get("lat") is not None and r.get("lng") is not None
        }
    except Exception as e:
        log(f"기존 좌표 조회 실패(무시하고 진행): {e}")
        return {}


def fill_coords(rows: list[dict], limit: int, time_left) -> int:
    """lat/lng 가 없는 물건에 좌표를 채웁니다(정확 → 시군구 폴백)."""
    if limit <= 0:
        return 0
    have = sb_existing_geo() if SB_URL and SB_KEY else {}
    targets = [r for r in rows if r["cltr_mng_no"] not in have]
    targets.sort(key=lambda r: (r.get("bid_end") or "9999", r.get("ratio") or 999))
    targets = targets[:limit]
    done = 0
    for i, row in enumerate(targets, 1):
        if time_left() < 45:
            log("시간 상한에 닿아 좌표 채우기를 중단합니다.")
            break
        addr = row.get("addr") or " ".join(x for x in (row.get("sido"), row.get("sigungu")) if x)
        found = geocode_address(addr)
        if not found:
            found = geo_fallback(row.get("sido"), row.get("sigungu"), row["cltr_mng_no"])
            if found:
                _geo_stats["fallback"] += 1
            else:
                _geo_stats["fail"] += 1
        else:
            _geo_stats["exact"] += 1
        if found:
            row["lat"], row["lng"], row["geo_precision"] = found
            done += 1
        if i % 25 == 0:
            log(f"좌표 {i}/{len(targets)} (정확 {_geo_stats['exact']} / 근사 {_geo_stats['fallback']} / 실패 {_geo_stats['fail']})")
    log(f"좌표 채움 {done}건 (정확 {_geo_stats['exact']} / 시군구 근사 {_geo_stats['fallback']} / 실패 {_geo_stats['fail']})")
    return done


# ------------------------------------------------------------------ 5) 실행
def main() -> int:
    global API_KEY, NOW_STR

    ap = argparse.ArgumentParser(description="온비드 공매 전국 수집 → Supabase onbid_items")
    ap.add_argument("--days", type=int, default=30, help="입찰 마감 기준 수집 기간(일, 기본 30)")
    ap.add_argument("--detail-limit", type=int, default=200, help="한 번에 상세 보강할 최대 물건 수")
    ap.add_argument("--geo-limit", type=int, default=120, help="한 번에 좌표를 채울 최대 물건 수(0=끔)")
    ap.add_argument("--max-seconds", type=int, default=1500, help="전체 실행 시간 상한(초)")
    ap.add_argument("--list-max-pages", type=int, default=60, help="목록 청크당 최대 페이지(100건/페이지)")
    ap.add_argument("--dry-run", action="store_true", help="Supabase 에 쓰지 않고 JSON 으로 저장")
    ap.add_argument("--out", default="/tmp/onbid_items.json", help="--dry-run 결과 파일")
    args = ap.parse_args()

    started = time.time()

    def time_left() -> float:
        return args.max_seconds - (time.time() - started)

    API_KEY = (os.environ.get("ONBID_API_KEY") or "").strip()
    if not API_KEY:
        log("ONBID_API_KEY 가 없습니다. GitHub Secret 또는 .env 를 확인하세요.")
        return 1

    now = now_kst()
    NOW_STR = now.strftime("%Y%m%d%H%M")
    start = now.strftime("%Y%m%d")
    end = (now + timedelta(days=args.days)).strftime("%Y%m%d")
    result_start = (now - timedelta(days=BID_WINDOW_DAYS)).strftime("%Y%m%d")
    result_end = start

    log(f"기간 {start}~{end} / 낙찰통계 {result_start}~{result_end}")

    # 1) 목록
    items = collect_list(start, end, args.list_max_pages)
    log(f"물건 {len(items)}건(중복 회차 제거 후)")
    if not items:
        log("수집된 물건이 없습니다. API 키/트래픽 상태를 확인하세요.")
        return 1

    rows = [row_from_item(it) for it in items]

    # 2) 낙찰 통계(시도 × 용도)
    sidos = sorted({r["sido"] for r in rows if r.get("sido")})
    records: list[dict] = []
    for sido in sidos:
        for kind in BID_KINDS:
            if time_left() < 180 or EP["bidRsltList"] in QUOTA_EXHAUSTED:
                break
            records.extend(fetch_bid_records(sido, kind, result_start, result_end))
    bid_stats = build_bid_stats(records) if records else {}
    log(f"낙찰 통계 표본 {len(records)}건 / {len(bid_stats)}개 그룹")

    # 3) 상세 보강 대상 선정
    enriched_done = set() if args.dry_run else sb_enriched_ids()
    targets = [
        r for r in rows
        if r["cltr_mng_no"] not in enriched_done and r.get("pbct_cdtn_no")
    ]
    # 공매재산명세(권리·임차·현황조사)가 나오는 압류·국유·공유·수탁·파산 재산을 먼저 보강한다.
    # '기타'(신탁사 일반재산)는 이 API 가 권리·임차를 주지 않아 하루 한도를 쓰는 가치가 낮다(2026-12-05 확인).
    targets.sort(key=lambda r: (
        1 if (r.get("prpt_div") or "기타") == "기타" else 0,
        r.get("bid_end") or "9999",
        r.get("ratio") if r.get("ratio") is not None else 999,
    ))
    targets = targets[: max(0, args.detail_limit)]
    log(f"상세 보강 대상 {len(targets)}건 (이미 보강 {len(enriched_done)}건)")

    details: dict[str, dict] = {}
    for i, row in enumerate(targets, 1):
        if EP["rlstDtl"] in QUOTA_EXHAUSTED:
            log("물건상세 일일 한도를 다 썼습니다. 남은 물건은 다음 실행에서 채웁니다.")
            break
        if time_left() < 60:
            log("시간 상한에 닿아 상세 보강을 중단합니다.")
            break
        detail = enrich_detail(row, bid_stats)
        if detail.get("enriched"):
            details[row["cltr_mng_no"]] = detail
            if detail.get("has_ebr") and row.get("name") and "법정지상권" not in row["name"]:
                row["has_ebr"] = True
            row["lease_status"] = detail.get("lease_status")
            row["evc_target"] = detail["paps"].get("evc") or row.get("evc_target")
            row["apsl_url"] = detail.get("apsl_url")
            if detail.get("photo_urls"):
                row["photo_urls"] = detail["photo_urls"]
                row["thumb_url"] = detail["photo_urls"][0]
        if i % 25 == 0:
            log(f"상세 {i}/{len(targets)} (실패 {i - len(details)})")

    log(f"상세 보강 완료 {len(details)}건")

    # 3.5) 좌표(지도) — 지도에 정확한 자리로 찍기 위한 lat/lng.
    #      DB 에 lat/lng 컬럼이 있을 때만 저장합니다(없으면 웹이 근사 좌표로 그립니다).
    geo_done = 0
    if args.geo_limit > 0 and (args.dry_run or sb_has_geo_columns()):
        geo_done = fill_coords(rows, args.geo_limit, time_left)

    # 4) 저장
    core_rows = []
    detail_rows = []
    for row in rows:
        core = dict(row)
        core.pop("lease_status", None)
        core.pop("apsl_url", None)
        core.pop("photo_urls", None)
        core_rows.append(core)
        if row["cltr_mng_no"] in details:
            detail_rows.append({
                "cltr_mng_no": row["cltr_mng_no"],
                "name": row["name"],
                "detail": details[row["cltr_mng_no"]],
                "lease_status": details[row["cltr_mng_no"]].get("lease_status"),
                "apsl_url": details[row["cltr_mng_no"]].get("apsl_url"),
                "photo_urls": details[row["cltr_mng_no"]].get("photo_urls") or [],
                "thumb_url": (details[row["cltr_mng_no"]].get("photo_urls") or [None])[0] or row.get("thumb_url"),
                "evc_target": row.get("evc_target"),
                "has_ebr": bool(details[row["cltr_mng_no"]].get("has_ebr") or row.get("has_ebr")),
                "updated_at": now.isoformat(),
            })

    if args.dry_run:
        payload = {
            "as_of": now.isoformat(),
            "window": [start, end],
            "bid_window": [result_start, result_end],
            "count": len(core_rows),
            "detail_count": len(detail_rows),
            "geo_count": geo_done,
            "bid_sample": len(records),
            "api_calls": _stats["api"],
            "items": [
                {**r, "detail": details.get(r["cltr_mng_no"])} for r in rows
            ],
        }
        with open(args.out, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=1)
        log(f"dry-run 결과 {args.out} (물건 {len(core_rows)} / 상세 {len(detail_rows)})")
        return 0

    sb_upsert("onbid_items", core_rows)
    if detail_rows:
        sb_upsert("onbid_items", detail_rows)
    # 입찰이 끝나고 7일 지난 물건은 정리한다(웹사이트는 bid_end 로 이미 제외).
    if len(core_rows) >= 200:
        sb_delete_stale((now - timedelta(days=7)).strftime("%Y%m%d%H%M"))

    log(f"완료 — 물건 {len(core_rows)}건 / 상세 {len(detail_rows)}건 / 좌표 {geo_done}건 / API {_stats['api']}회 "
        f"/ 재시도 {_stats['retry']} / 실패 {_stats['fail']}")
    if QUOTA_EXHAUSTED:
        log("일일 호출 한도에 닿은 서비스: " + ", ".join(sorted(u.rsplit('/', 1)[-1] for u in QUOTA_EXHAUSTED)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
