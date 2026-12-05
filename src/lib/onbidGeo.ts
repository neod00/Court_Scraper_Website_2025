/**
 * 온비드 지도용 좌표 해석 — 서버 전용.
 *
 * 1) DB 에 정확 좌표(lat/lng)가 있으면 그대로 씁니다.
 * 2) 없으면 주소(sido/sigungu/addr)에서 읍면동 → 시군구 → 시도 순으로
 *    행정구역 무게중심을 찾고, 같은 자리에 겹치지 않도록 물건번호로 미세하게
 *    흩뿌립니다(지터). 그래서 lat/lng 컬럼을 만들기 전, 다음 수집 전에도
 *    지도가 비지 않습니다.
 *
 * 근사 좌표는 "그 동·시군구 어디쯤" 을 보여 주는 값이며 지번 경계가 아닙니다.
 * 화면은 GEO_LABEL 로 정확/근사를 구분해 표시합니다.
 */
import { DONG_CENTERS, REGION_CENTERS, SIDO_CENTERS } from './onbidGeoData';
import type { GeoPrecision, MapBounds } from './onbidMapTypes';

/** 온비드 표기(전체 이름) → 지도 표의 짧은 시도 이름. */
const SIDO_ALIASES: Record<string, string> = {
    서울: '서울', 서울특별시: '서울', 서울시: '서울',
    부산: '부산', 부산광역시: '부산',
    대구: '대구', 대구광역시: '대구',
    인천: '인천', 인천광역시: '인천',
    광주: '광주', 광주광역시: '광주',
    대전: '대전', 대전광역시: '대전',
    울산: '울산', 울산광역시: '울산',
    세종: '세종', 세종시: '세종', 세종특별자치시: '세종',
    경기: '경기', 경기도: '경기',
    강원: '강원', 강원도: '강원', 강원특별자치도: '강원',
    충북: '충북', 충청북도: '충북',
    충남: '충남', 충청남도: '충남',
    전북: '전북', 전라북도: '전북', 전북특별자치도: '전북',
    전남: '전남', 전라남도: '전남', 전남광주통합특별시: '전남', 광주전남통합특별시: '전남',
    경북: '경북', 경상북도: '경북',
    경남: '경남', 경상남도: '경남',
    제주: '제주', 제주도: '제주', 제주특별자치도: '제주',
};

/** 짧은 시도 이름 → DB(onbid_items.sido)에 실제로 들어가는 표기들. */
export const SIDO_DB_VALUES: Record<string, string[]> = {
    서울: ['서울특별시'],
    부산: ['부산광역시'],
    대구: ['대구광역시'],
    인천: ['인천광역시'],
    광주: ['광주광역시'],
    대전: ['대전광역시'],
    울산: ['울산광역시'],
    세종: ['세종특별자치시', '세종시'],
    경기: ['경기도'],
    강원: ['강원특별자치도', '강원도'],
    충북: ['충청북도'],
    충남: ['충청남도'],
    전북: ['전북특별자치도', '전라북도'],
    전남: ['전라남도', '전남광주통합특별시'],
    경북: ['경상북도'],
    경남: ['경상남도'],
    제주: ['제주특별자치도'],
};

const REGION_KEYS = Object.keys(REGION_CENTERS);
const DONG_KEYS = Object.keys(DONG_CENTERS);

/** 시도별 시군구 목록(앞부분 매칭용) — 호출마다 전수 검색하지 않도록 한 번 만듭니다. */
const REGIONS_BY_SIDO = new Map<string, { name: string; center: readonly [number, number] }[]>();
for (const key of REGION_KEYS) {
    const bar = key.indexOf('|');
    const short = key.slice(0, bar);
    const name = key.slice(bar + 1);
    const list = REGIONS_BY_SIDO.get(short) ?? [];
    list.push({ name, center: REGION_CENTERS[key] });
    REGIONS_BY_SIDO.set(short, list);
}

/** 시군구별 읍면동 목록 — 법정동(주소) 과 행정동(경계 자료) 이름이 조금 달라도 찾도록. */
const DONGS_BY_REGION = new Map<string, { name: string; center: readonly [number, number] }[]>();
for (const key of DONG_KEYS) {
    const parts = key.split('|');
    const regionKey = `${parts[0]}|${parts[1]}`;
    const name = parts[2];
    const list = DONGS_BY_REGION.get(regionKey) ?? [];
    list.push({ name, center: DONG_CENTERS[key] });
    DONGS_BY_REGION.set(regionKey, list);
}

function stripDongSuffix(name: string): string {
    return name.replace(/(동|읍|면|가|리)$/, '');
}

function squash(text: string | null | undefined): string {
    return (text ?? '').replace(/\s+/g, '');
}

export function sidoShort(sido: string | null | undefined): string | null {
    const raw = (sido ?? '').trim();
    if (!raw) return null;
    if (SIDO_ALIASES[raw]) return SIDO_ALIASES[raw];
    const first = raw.split(/\s+/)[0];
    return SIDO_ALIASES[first] ?? null;
}

export function sidoCenter(short: string | null): readonly [number, number] | null {
    if (!short) return null;
    return SIDO_CENTERS[short] ?? null;
}

/** 시도 중심에서 가까운 순서로, 화면 영역과 겹칠 만한 시도들을 고릅니다. */
export function sidosInBounds(bounds: MapBounds): string[] {
    const spanLat = bounds.north - bounds.south;
    const spanLng = bounds.east - bounds.west;
    const centerLat = (bounds.north + bounds.south) / 2;
    const centerLng = (bounds.east + bounds.west) / 2;
    const margin = Math.min(1.5, Math.max(0.15, spanLat * 0.5));

    const hits = Object.entries(SIDO_CENTERS)
        .map(([short, [lat, lng]]) => {
            const inside =
                lat >= bounds.south - margin &&
                lat <= bounds.north + margin &&
                lng >= bounds.west - margin * 1.4 &&
                lng <= bounds.east + margin * 1.4;
            const dist = Math.hypot(lat - centerLat, (lng - centerLng) * 0.8);
            return { short, inside, dist };
        })
        .filter((s) => s.inside)
        .sort((a, b) => a.dist - b.dist)
        .map((s) => s.short);

    // 넓게 보거나 국토 전체를 볼 때는 모든 시도를 봅니다.
    if (spanLat > 2.2 || spanLng > 3.2) return Object.keys(SIDO_CENTERS);
    if (hits.length === 0) {
        const nearest = Object.entries(SIDO_CENTERS)
            .map(([short, [lat, lng]]) => ({ short, dist: Math.hypot(lat - centerLat, (lng - centerLng) * 0.8) }))
            .sort((a, b) => a.dist - b.dist)[0];
        return nearest ? [nearest.short] : [];
    }
    return hits;
}

function regionEntry(short: string, muni: string): { key: string; center: readonly [number, number] } | null {
    const exactKey = `${short}|${muni}`;
    if (REGION_CENTERS[exactKey]) return { key: exactKey, center: REGION_CENTERS[exactKey] };

    // 광주·전남 통합 표기: 경계 자료는 2013 기준(광주/전남 분리)이라 둘 다 살펴봅니다.
    const shorts = short === '전남' ? ['전남', '광주'] : short === '광주' ? ['광주', '전남'] : [short];

    // '수원시 장안구' → '수원시장안구' 는 위에서 이미 맞습니다.
    // 이름 표기가 조금 다른 경우(구 신설·개칭) 같은 시도 안에서 앞부분이 맞는 것을 찾습니다.
    for (const s of shorts) {
        const pool = REGIONS_BY_SIDO.get(s) ?? [];
        const hit =
            pool.find((r) => r.name.startsWith(muni)) ??
            pool.find((r) => muni.startsWith(r.name)) ??
            pool.find((r) => r.name.includes(muni));
        if (hit) return { key: `${s}|${hit.name}`, center: hit.center };
    }
    return null;
}

function dongEntry(regionKey: string, dong: string): readonly [number, number] | null {
    const list = DONGS_BY_REGION.get(regionKey) ?? [];
    if (list.length === 0) return null;
    const exact = list.find((d) => d.name === dong);
    if (exact) return exact.center;

    // 주소는 법정동('중계동'), 경계 자료는 행정동('중계본동'·'중계2·3동')인 경우가 많습니다.
    const stem = stripDongSuffix(dong);
    if (!stem) return null;
    const sameStem = list.find((d) => stripDongSuffix(d.name) === stem);
    if (sameStem) return sameStem.center;
    const prefix = list
        .filter((d) => stripDongSuffix(d.name).startsWith(stem))
        .sort((a, b) => a.name.length - b.name.length)[0];
    if (prefix) return prefix.center;
    const contains = list.find((d) => d.name.includes(stem));
    return contains ? contains.center : null;
}

/** 물건번호 기반의 결정적 지터(같은 물건은 항상 같은 자리). */
function jitter(seed: string, lat: number, lng: number, radius: number): [number, number] {
    let h = 2166136261;
    for (let i = 0; i < seed.length; i += 1) {
        h ^= seed.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    const angle = ((h >>> 0) % 3600) / 3600 * Math.PI * 2;
    const r = (((h >>> 12) >>> 0) % 1000) / 1000 * radius;
    const dLat = Math.cos(angle) * r;
    const dLng = (Math.sin(angle) * r) / Math.max(0.25, Math.cos((lat * Math.PI) / 180));
    return [lat + dLat, lng + dLng];
}

export interface GeoResolveInput {
    sido?: string | null;
    sigungu?: string | null;
    addr?: string | null;
    /** 지터 씨앗 — 물건관리번호를 넣으면 같은 물건이 늘 같은 자리에 찍힙니다. */
    key?: string | null;
}

export interface GeoCoord {
    lat: number;
    lng: number;
    precision: GeoPrecision;
}

/**
 * 정확 좌표가 없는 물건의 근사 좌표.
 * addr 예: '경기도 광주시 송정동', sigungu 예: '광주시' 또는 '수원시 장안구'.
 */
export function resolveApproxCoords(input: GeoResolveInput): GeoCoord {
    const addr = (input.addr ?? '').replace(/\s+/g, ' ').trim();
    const tokens = addr ? addr.split(' ') : [];
    const short = sidoShort(input.sido) ?? sidoShort(tokens[0] ?? '') ?? null;

    // 주소에서 읍·면·동 토큰을 찾습니다(마지막 토큰).
    const emdIndex = tokens.findIndex((t, i) => i > 0 && /(동|읍|면|가|리)$/.test(t));
    const dongToken = emdIndex > 0 ? tokens[emdIndex] : null;

    const muniRaw = squash(input.sigungu) || squash(tokens.slice(short ? 1 : 0, emdIndex > 0 ? emdIndex : undefined).join(' '));
    const muni = muniRaw.startsWith(sidosPrefix(short)) ? muniRaw.slice(sidosPrefix(short).length) : muniRaw;

    const seed = input.key ?? `${addr}|${input.sigungu ?? ''}`;

    if (short && muni) {
        const region = regionEntry(short, muni);
        if (region) {
            if (dongToken) {
                const dong = dongEntry(region.key, squash(dongToken));
                if (dong) {
                    const [lat, lng] = jitter(seed, dong[0], dong[1], 0.006);
                    return { lat, lng, precision: 'emd' };
                }
            }
            const [lat, lng] = jitter(seed, region.center[0], region.center[1], 0.018);
            return { lat, lng, precision: 'sigungu' };
        }
    }

    const sidoFallback = sidoCenter(short);
    if (sidoFallback) {
        const [lat, lng] = jitter(seed, sidoFallback[0], sidoFallback[1], 0.09);
        return { lat, lng, precision: 'sido' };
    }

    // 시도조차 모르는 물건 — 국토 중앙(대전 근처)에 흩뿌립니다.
    const [lat, lng] = jitter(seed, 36.3, 127.8, 0.9);
    return { lat, lng, precision: 'sido' };
}

function sidosPrefix(short: string | null): string {
    if (!short) return '';
    const first = (SIDO_DB_VALUES[short] ?? [])[0] ?? '';
    return squash(first);
}

/** 화면 영역 안에 들어오는지. */
export function inBounds(lat: number, lng: number, b: MapBounds): boolean {
    return lat >= b.south && lat <= b.north && lng >= b.west && lng <= b.east;
}
