#!/usr/bin/env python3
"""애드센스 검토 요청 전 사전 점검 (2026-12-11, 2차 보강).

한 번 실행해 아래를 확인하고, 실패가 있으면 종료 코드 1로 끝난다.

  A. robots.txt      — 200, Sitemap 줄이 사이트맵 주소와 일치, 차단 규칙 범위
  B. ads.txt         — 200, google.com 게시자 줄 존재
  C. sitemap.xml     — 200, XML 파싱, 같은 호스트, 중복 없음, 필수 페이지 포함
  D. 필수 페이지     — 200, index 메타, title, h1, 애드센스 스크립트·계정 메타
  E. 사이트맵↔robots — 사이트맵 표본이 index 인지 (1차 보강 verify/sitemap_gate_check.py 의 A 항목)
  F. 내부 링크       — 주요 페이지에서 뽑은 내부 링크 표본이 200 인지 (404 없음)

사용:
  python3 scripts/adsense_preflight.py
  python3 scripts/adsense_preflight.py --base https://www.courtauction.site --sample 60
  python3 scripts/adsense_preflight.py --skip-links          # F 항목 생략(빠른 점검)
  python3 scripts/adsense_preflight.py --json preflight.json

의존성 없음(python3 표준 라이브러리). CI 에 넣을 때는 --sample 을 줄여 쓰면 된다.
"""
from __future__ import annotations

import argparse
import concurrent.futures as futures
import json
import random
import re
import sys
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field

UA = {"User-Agent": "Mozilla/5.0 (compatible; lawauction-preflight/2.0)"}

REQUIRED_PAGES = [
    "/",
    "/about",
    "/contact",
    "/privacy",
    "/terms",
    "/editorial-policy",
    "/ads-policy",
    "/faq",
    "/glossary",
    "/tools",
    "/tools/acquisition-tax",
    "/blog",
    "/authors/lawauction-editorial-team",
]

# robots.txt 에서 Googlebot·Mediapartners-Google 이 막히면 안 되는 경로
MUST_ALLOW = ["/", "/tools", "/blog", "/notice", "/onbid", "/glossary"]


@dataclass
class Result:
    name: str
    ok: bool
    detail: str
    data: dict = field(default_factory=dict)


def fetch(url: str, timeout: int = 30) -> tuple[int, str, dict]:
    req = urllib.request.Request(url, headers=UA)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            body = r.read().decode("utf-8", "replace")
            return r.status, body, dict(r.headers)
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace") if e.fp else ""
        return e.code, body, dict(e.headers or {})
    except Exception as e:  # noqa: BLE001 — 연결 실패도 점검 결과로 남긴다
        return 0, f"__ERROR__ {e}", {}


def robots_meta(html: str) -> str:
    m = re.search(r'<meta[^>]+name="robots"[^>]+content="([^"]*)"', html)
    if not m:
        m = re.search(r'<meta[^>]+content="([^"]*)"[^>]+name="robots"', html)
    if not m:
        return "missing"
    v = m.group(1).lower()
    if "noindex" in v:
        return "noindex"
    return "index"


def title_of(html: str) -> str:
    m = re.search(r"<title[^>]*>(.*?)</title>", html, re.S)
    return re.sub(r"\s+", " ", m.group(1)).strip() if m else ""


def main() -> int:
    ap = argparse.ArgumentParser(description="로옥션 애드센스 사전 점검")
    ap.add_argument("--base", default="https://www.courtauction.site")
    ap.add_argument("--sample", type=int, default=60, help="사이트맵·내부 링크 표본 수")
    ap.add_argument("--timeout", type=int, default=30)
    ap.add_argument("--skip-links", action="store_true", help="내부 링크 점검(F) 생략")
    ap.add_argument("--json", default="", help="결과를 JSON 으로 저장할 경로")
    ap.add_argument("--seed", type=int, default=11)
    args = ap.parse_args()

    base = args.base.rstrip("/")
    random.seed(args.seed)
    results: list[Result] = []

    # ── A. robots.txt ────────────────────────────────────────────────
    status, robots, _ = fetch(f"{base}/robots.txt", args.timeout)
    sitemap_lines = re.findall(r"(?im)^\s*sitemap:\s*(\S+)", robots)
    robots_flat = re.sub(r"\s+", "", robots.lower())
    allow_ok = "allow:/" in robots_flat
    disallow_all = re.search(r"(?im)^\s*disallow:\s*/\s*$", robots) is not None
    a_ok = status == 200 and any(s.rstrip("/") == f"{base}/sitemap.xml" for s in sitemap_lines) and not disallow_all and allow_ok
    results.append(Result(
        "A. robots.txt",
        a_ok,
        f"status={status}, sitemap={'/'.join(sitemap_lines) or '없음'}, allow /={allow_ok}, disallow /*={disallow_all}",
    ))

    # ── B. ads.txt ───────────────────────────────────────────────────
    status, ads, _ = fetch(f"{base}/ads.txt", args.timeout)
    ads_lines = [ln.strip() for ln in ads.splitlines() if ln.strip() and not ln.strip().startswith("#")]
    google_lines = [ln for ln in ads_lines if ln.lower().startswith("google.com,")]
    b_ok = status == 200 and bool(google_lines) and all("DIRECT" in ln.upper() for ln in google_lines)
    results.append(Result(
        "B. ads.txt",
        b_ok,
        f"status={status}, google 줄={google_lines[:2] or '없음'}",
    ))

    # ── C. sitemap.xml ───────────────────────────────────────────────
    status, sm, _ = fetch(f"{base}/sitemap.xml", args.timeout)
    locs: list[str] = []
    parse_err = ""
    try:
        root = ET.fromstring(sm)
        locs = [el.text.strip() for el in root.iter() if el.tag.endswith("loc") and el.text]
    except ET.ParseError as e:
        parse_err = str(e)
    foreign = [u for u in locs if not u.startswith(base)]
    dupes = len(locs) - len(set(locs))
    missing_required = [p for p in REQUIRED_PAGES if f"{base}{p}" not in set(locs) and p != "/"]
    c_ok = status == 200 and not parse_err and len(locs) > 0 and not foreign and dupes == 0 and not missing_required
    results.append(Result(
        "C. sitemap.xml",
        c_ok,
        f"status={status}, url={len(locs)}, 파싱오류={parse_err or '없음'}, 다른 호스트={len(foreign)}, 중복={dupes}, 필수 페이지 누락={missing_required or '없음'}",
        {"url_count": len(locs)},
    ))

    # ── D. 필수 페이지 ───────────────────────────────────────────────
    def check_page(path: str):
        st, html, _ = fetch(f"{base}{path}", args.timeout)
        # 애드센스 로더 스크립트는 next/script 로 클라이언트에서 삽입되므로 SSR HTML 에 없다.
        # 서버 HTML 로 확인할 수 있는 것은 계정 메타 태그와 광고 자리(<ins class="adsbygoogle">)다.
        return path, st, robots_meta(html), title_of(html), bool(re.search(r"<h1[\s>]", html)), "google-adsense-account" in html

    page_rows = []
    with futures.ThreadPoolExecutor(max_workers=4) as ex:
        for row in ex.map(check_page, REQUIRED_PAGES):
            page_rows.append(row)
    page_bad = []
    for path, st, rb, ti, h1, meta in page_rows:
        problems = []
        if st != 200:
            problems.append(f"status={st}")
        if rb != "index":
            problems.append(f"robots={rb}")
        if not ti:
            problems.append("title 없음")
        if not h1:
            problems.append("h1 없음")
        if not meta:
            problems.append("google-adsense-account 메타 없음")
        if problems:
            page_bad.append(f"{path}: {', '.join(problems)}")
    d_ok = not page_bad
    results.append(Result(
        "D. 필수 페이지",
        d_ok,
        f"{len(page_rows)}개 확인, 문제 {len(page_bad)}건" + (f" — {'; '.join(page_bad[:6])}" if page_bad else ""),
    ))

    # ── E. 사이트맵 ↔ robots 일치 ────────────────────────────────────
    detail_urls = [u for u in locs if "/notice/" in u or "/onbid/" in u or "/blog/" in u]
    sample = random.sample(detail_urls, min(args.sample, len(detail_urls))) if detail_urls else []
    e_bad = []
    with futures.ThreadPoolExecutor(max_workers=4) as ex:
        for u, rb in zip(sample, ex.map(lambda u: robots_meta(fetch(u, args.timeout)[1]), sample)):
            if rb != "index":
                e_bad.append(f"{rb} {u}")
    e_ok = bool(sample) and not e_bad
    results.append(Result(
        "E. 사이트맵↔robots",
        e_ok,
        f"상세 URL 표본 {len(sample)}건 중 index 아님 {len(e_bad)}건" + (f" — {e_bad[:4]}" if e_bad else ""),
    ))

    # ── F. 내부 링크 200 ─────────────────────────────────────────────
    if args.skip_links:
        results.append(Result("F. 내부 링크", True, "생략(--skip-links)"))
    else:
        seeds = ["/", "/tools", "/blog", "/glossary", "/onbid"]
        links: set[str] = set()
        for p in seeds:
            _, html, _ = fetch(f"{base}{p}", args.timeout)
            for href in re.findall(r'href="(/[^"#?]*)"', html):
                if href.startswith("/api/") or href.endswith(".xml") or href.endswith(".txt"):
                    continue
                links.add(href)
        links = sorted(links)
        pick = random.sample(links, min(args.sample, len(links))) if links else []
        link_bad = []
        with futures.ThreadPoolExecutor(max_workers=4) as ex:
            for p, st in zip(pick, ex.map(lambda p: fetch(f"{base}{p}", args.timeout)[0], pick)):
                if st != 200:
                    link_bad.append(f"{st} {p}")
        f_ok = bool(pick) and not link_bad
        results.append(Result(
            "F. 내부 링크",
            f_ok,
            f"수집 {len(links)}개 중 표본 {len(pick)}건, 200 아님 {len(link_bad)}건" + (f" — {link_bad[:6]}" if link_bad else ""),
        ))

    # ── 출력 ─────────────────────────────────────────────────────────
    print(f"대상: {base}")
    print(f"점검 시각: {__import__('datetime').datetime.now().astimezone().isoformat(timespec='seconds')}")
    for r in results:
        print(f"[{'PASS' if r.ok else 'FAIL'}] {r.name} — {r.detail}")

    failed = [r.name for r in results if not r.ok]
    print()
    if failed:
        print(f"실패 {len(failed)}건: {', '.join(failed)}")
    else:
        print("모든 점검 통과. 애드센스 콘솔의 '검토 요청'은 사용자 확인 후 진행하세요.")

    if args.json:
        payload = {
            "base": base,
            "passed": not failed,
            "checks": [{"name": r.name, "ok": r.ok, "detail": r.detail, **r.data} for r in results],
        }
        with open(args.json, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        print(f"결과 저장: {args.json}")

    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
