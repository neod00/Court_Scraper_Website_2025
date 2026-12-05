#!/usr/bin/env python3
"""행정구역 중심 좌표 생성기 — 온비드 지도(🗺️ 지도 보기)의 근사 좌표용.

물건에 `lat`/`lng`(정확 좌표)가 없어도 지도에 찍히도록, 시도·시군구·읍면동
경계의 무게중심(면적 가중)을 계산해 두 곳에 내보냅니다.

  1) src/lib/onbidGeoData.ts       — 웹(서버 컴포넌트·API 라우트)에서 쓰는 표
  2) scripts_onbid/geo_centers.json — 수집 스크립트 폴백용(시도·시군구만)

원본: southkorea/southkorea-maps 의 KOSTAT 2013 경계(GeoJSON, 공개 자료).
행정구역 개편(광주·전남 통합, 강원·전북 특별자치도, 신설 구 등)으로 이름이
달라진 곳은 웹 코드에서 표기 차이를 흡수하고, 못 찾으면 상위(시도) 중심으로
떨어집니다. 근사 좌표는 "동·시군구 중심" 을 보여 주는 용도이며 지번 경계와
다릅니다.

사용:
  python3 scripts_onbid/build_geo_centers.py          # 내려받아 생성
  python3 scripts_onbid/build_geo_centers.py --cache /tmp/geo   # 받아 둔 파일 재사용
"""
from __future__ import annotations

import argparse
import json
import os
import urllib.request

SRC = {
    "muni": "https://raw.githubusercontent.com/southkorea/southkorea-maps/master/kostat/2013/json/skorea_municipalities_geo_simple.json",
    "sub": "https://raw.githubusercontent.com/southkorea/southkorea-maps/master/kostat/2013/json/skorea_submunicipalities_geo_simple.json",
}

# 통계청 2013 시도 코드 앞 두 자리 → 로옥션 표기(짧은 이름)
SIDO_SHORT = {
    "11": "서울", "21": "부산", "22": "대구", "23": "인천", "24": "광주",
    "25": "대전", "26": "울산", "29": "세종", "31": "경기", "32": "강원",
    "33": "충북", "34": "충남", "35": "전북", "36": "전남", "37": "경북",
    "38": "경남", "39": "제주",
}

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def ring_area_centroid(ring: list) -> tuple[float, float, float]:
    """(lng, lat) 링의 면적·무게중심. 면적이 0 이면 꼭짓점 평균을 쓴다."""
    area = 0.0
    cx = cy = 0.0
    for i in range(len(ring) - 1):
        x0, y0 = ring[i][0], ring[i][1]
        x1, y1 = ring[i + 1][0], ring[i + 1][1]
        cross = x0 * y1 - x1 * y0
        area += cross
        cx += (x0 + x1) * cross
        cy += (y0 + y1) * cross
    area *= 0.5
    if abs(area) < 1e-12:
        xs = [p[0] for p in ring]
        ys = [p[1] for p in ring]
        return 0.0, sum(xs) / len(xs), sum(ys) / len(ys)
    return abs(area), cx / (6 * area), cy / (6 * area)


def feature_centroid(geom: dict) -> tuple[float, float, float]:
    """Polygon / MultiPolygon 의 면적 가중 무게중심 → (lat, lng, area)."""
    parts = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    total = 0.0
    sx = sy = 0.0
    for poly in parts:
        if not poly:
            continue
        a, x, y = ring_area_centroid(poly[0])
        if a <= 0:
            continue
        total += a
        sx += x * a
        sy += y * a
    if total <= 0:
        pts = [p for poly in parts for p in poly[0]] if parts else [[0, 0]]
        return sum(p[1] for p in pts) / len(pts), sum(p[0] for p in pts) / len(pts), 0.0
    return round(sy / total, 4), round(sx / total, 4), total


def normalize(name: str) -> str:
    return "".join((name or "").split())


def load(name: str, cache_dir: str | None) -> dict:
    if cache_dir:
        path = os.path.join(cache_dir, f"{name}.json")
        if not os.path.exists(path):
            raise SystemExit(f"캐시 파일이 없습니다: {path}")
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    with urllib.request.urlopen(SRC[name], timeout=60) as res:
        return json.load(res)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", help="이미 받아 둔 GeoJSON 폴더")
    args = ap.parse_args()

    muni = load("muni", args.cache)
    sub = load("sub", args.cache)

    regions: dict[str, tuple[float, float]] = {}
    code_to_region: dict[str, str] = {}
    sido_acc: dict[str, list[float]] = {}   # [lat*area, lng*area, area]
    city_acc: dict[str, list[float]] = {}   # 구로 나뉜 시의 시 단위 중심

    for f in muni["features"]:
        code = f["properties"]["code"]
        short = SIDO_SHORT.get(code[:2])
        if not short:
            continue
        lat, lng, area = feature_centroid(f["geometry"])
        name = normalize(f["properties"]["name"])
        key = f"{short}|{name}"
        regions[key] = (lat, lng)
        code_to_region[code] = key
        acc = sido_acc.setdefault(short, [0.0, 0.0, 0.0])
        acc[0] += lat * area
        acc[1] += lng * area
        acc[2] += area
        # 구로 나뉜 시는 시 단위 중심도 함께 둔다(예: 수원시 ← 수원시장안구 …).
        if name.endswith("구") and "시" in name:
            city = name.split("시")[0] + "시"
            a = city_acc.setdefault(f"{short}|{city}", [0.0, 0.0, 0.0])
            a[0] += lat * area
            a[1] += lng * area
            a[2] += area

    sido_centers = {
        k: (round(v[0] / v[2], 4), round(v[1] / v[2], 4))
        for k, v in sido_acc.items() if v[2]
    }
    for k, v in city_acc.items():
        if v[2] and k not in regions:
            regions[k] = (round(v[0] / v[2], 4), round(v[1] / v[2], 4))

    dongs: dict[str, tuple[float, float]] = {}
    for f in sub["features"]:
        code = f["properties"]["code"]
        region = code_to_region.get(code[:5])
        if not region:
            continue
        lat, lng, _ = feature_centroid(f["geometry"])
        dongs[f"{region}|{normalize(f['properties']['name'])}"] = (lat, lng)

    lines = [
        "/**",
        " * 자동 생성 파일 — 직접 고치지 마세요.",
        " * 생성: python3 scripts_onbid/build_geo_centers.py",
        " * 원본: southkorea/southkorea-maps KOSTAT 2013 경계(공개 자료)의 면적 가중 무게중심.",
        " * 지도(🗺️)에서 정확 좌표(lat/lng)가 없는 물건을 동·시군구 중심에 찍는 데 씁니다.",
        " */",
        "",
        "export const SIDO_CENTERS: Record<string, readonly [number, number]> = {",
    ]
    for k in sorted(sido_centers):
        lat, lng = sido_centers[k]
        lines.append(f'    {json.dumps(k, ensure_ascii=False)}: [{lat}, {lng}],')
    lines += ["};", "", "export const REGION_CENTERS: Record<string, readonly [number, number]> = {"]
    for k in sorted(regions):
        lat, lng = regions[k]
        lines.append(f'    {json.dumps(k, ensure_ascii=False)}: [{lat}, {lng}],')
    lines += ["};", "", "export const DONG_CENTERS: Record<string, readonly [number, number]> = {"]
    for k in sorted(dongs):
        lat, lng = dongs[k]
        lines.append(f'    {json.dumps(k, ensure_ascii=False)}: [{lat}, {lng}],')
    lines += ["};", ""]

    ts_path = os.path.join(ROOT, "src", "lib", "onbidGeoData.ts")
    with open(ts_path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))

    py_path = os.path.join(ROOT, "scripts_onbid", "geo_centers.json")
    with open(py_path, "w", encoding="utf-8") as f:
        json.dump(
            {
                "source": "KOSTAT 2013 (southkorea/southkorea-maps) centroids — scripts_onbid/build_geo_centers.py",
                "sido": {k: list(v) for k, v in sido_centers.items()},
                "sigungu": {k: list(v) for k, v in regions.items()},
            },
            f,
            ensure_ascii=False,
            separators=(",", ":"),
        )

    print(f"sido {len(sido_centers)} / sigungu {len(regions)} / dong {len(dongs)}")
    print(f"→ {ts_path}")
    print(f"→ {py_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
