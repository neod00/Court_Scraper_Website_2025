/**
 * 온비드 지도(🗺️ 지도 보기) 데이터 계층 — 서버 전용.
 *
 * 화면 영역(bounds) 안의 물건을 돌려줍니다.
 * - lat/lng 컬럼이 있으면 정확 좌표를, 없거나 비어 있으면 주소 기반 근사 좌표를 씁니다
 *   (src/lib/onbidGeo.ts). 그래서 DB 에 컬럼을 만들기 전에도 지도가 비지 않습니다.
 * - 전국(4천 건대)을 한 번에 내리지 않도록, 화면에 걸치는 시도만 골라 나눠 받고
 *   영역 안에서 다시 걸러 최대 MAX_MAP_POINTS 점만 그립니다.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { nowKstStamp, onbidClient, SIDO_OPTIONS, type OnbidFilters } from './onbid';
import { inBounds, resolveApproxCoords, SIDO_DB_VALUES, sidosInBounds } from './onbidGeo';
import {
    MAX_MAP_POINTS,
    SIDO_FETCH_LIMIT_TIGHT,
    SIDO_FETCH_LIMIT_WIDE,
    SIDO_FETCH_MAX_ROWS,
    type GeoPrecision,
    type MapBounds,
    type OnbidMapPoint,
    type OnbidMapResult,
} from './onbidMapTypes';

const BASE_COLUMNS = [
    'id', 'cltr_mng_no', 'name', 'sido', 'sigungu', 'addr', 'category',
    'low_amt', 'apsl_amt', 'ratio', 'bid_end', 'usbd_cnt', 'tags', 'thumb_url',
].join(', ');

type GeoMode = 'latlng_precision' | 'latlng' | 'none';
let geoMode: GeoMode | null = null;
let geoModeAt = 0;
const GEO_PROBE_TTL_MS = 10 * 60 * 1000;

/** lat/lng(과 geo_precision) 컬럼이 DB 에 있는지 확인합니다. 컬럼을 나중에 추가해도 10분 안에 반영됩니다. */
async function detectGeoColumns(sb: SupabaseClient): Promise<GeoMode> {
    if (geoMode && Date.now() - geoModeAt < GEO_PROBE_TTL_MS) return geoMode;
    const candidates: { mode: GeoMode; cols: string }[] = [
        { mode: 'latlng_precision', cols: 'lat, lng, geo_precision' },
        { mode: 'latlng', cols: 'lat, lng' },
    ];
    for (const c of candidates) {
        const { error } = await sb.from('onbid_items').select(c.cols).limit(1);
        if (!error) {
            geoMode = c.mode;
            geoModeAt = Date.now();
            return geoMode;
        }
        const missing = error.code === '42703' || /column .* does not exist/i.test(error.message ?? '');
        if (!missing) break;
    }
    geoMode = 'none';
    geoModeAt = Date.now();
    return geoMode;
}

interface OnbidMapRow {
    id: string;
    cltr_mng_no: string;
    name: string;
    sido: string | null;
    sigungu: string | null;
    addr: string | null;
    category: OnbidMapPoint['category'];
    low_amt: number | null;
    apsl_amt: number | null;
    ratio: number | null;
    bid_end: string | null;
    usbd_cnt: number | null;
    tags: string[] | null;
    thumb_url: string | null;
    lat?: number | null;
    lng?: number | null;
    geo_precision?: string | null;
}

function sanitizeKeyword(q: string): string {
    return q.replace(/[,()%*]/g, ' ').trim();
}

/** 필터의 '지역' 칩 → DB 표기 목록. */
function filterSidoValues(filters: OnbidFilters): string[] {
    if (!filters.sido) return [];
    const option = SIDO_OPTIONS.find((s) => s.label === filters.sido);
    return option ? option.values : [];
}

export function boundsFromSearchParams(params: URLSearchParams): MapBounds | null {
    const n = (k: string) => {
        const raw = params.get(k);
        if (raw === null) return null;
        const v = Number(raw);
        return Number.isFinite(v) ? v : null;
    };
    const south = n('s');
    const west = n('w');
    const north = n('n');
    const east = n('e');
    if (south === null || west === null || north === null || east === null) return null;
    return clampBounds({ south, west, north, east });
}

export function clampBounds(b: MapBounds): MapBounds {
    const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
    const south = clamp(Math.min(b.south, b.north), 33, 39.2);
    const north = clamp(Math.max(b.south, b.north), 33, 39.2);
    const west = clamp(Math.min(b.west, b.east), 124, 132);
    const east = clamp(Math.max(b.west, b.east), 124, 132);
    return { south, west, north, east };
}

export async function fetchOnbidMapPoints(
    filters: OnbidFilters,
    bounds: MapBounds,
): Promise<OnbidMapResult> {
    const sb = onbidClient();
    if (!sb) {
        return { points: [], matched: 0, poolTotal: 0, partial: false, state: 'unconfigured', geoColumns: false };
    }

    const mode = await detectGeoColumns(sb);
    const columns = `${BASE_COLUMNS}${mode === 'latlng_precision' ? ', lat, lng, geo_precision' : mode === 'latlng' ? ', lat, lng' : ''}`;

    // 지역 칩이 있으면 그 시도만, 없으면 화면에 걸치는 시도만 봅니다.
    const chipValues = filterSidoValues(filters);
    const sidos = chipValues.length > 0 ? [] : sidosInBounds(bounds);
    const sidoValues = chipValues.length > 0
        ? chipValues
        : sidos.flatMap((s) => SIDO_DB_VALUES[s] ?? []);
    const perSido = sidoValues.length === 0 || sidoValues.length <= 6 ? SIDO_FETCH_LIMIT_TIGHT : SIDO_FETCH_LIMIT_WIDE;
    const deepFetch = sidoValues.length <= 6;
    const nowStamp = nowKstStamp();

    // 전국을 볼 때도 핀이 한 지역에 몰리지 않도록 시도별로 나눠 받습니다.
    const chunks: string[][] = sidoValues.length > 0 ? sidoValues.map((v) => [v]) : [[]];

    /** 필터를 그대로 붙인 기본 쿼리(페이지별로 다시 만들어 씁니다). */
    const baseQuery = (values: string[]) => {
        let query = sb
            .from('onbid_items')
            .select(columns, { count: 'exact' })
            .gte('bid_end', nowStamp);
        if (values.length > 0) query = query.in('sido', values);
        if (filters.category && ['토지', '상가', '주거', '기타'].includes(filters.category)) {
            query = query.eq('category', filters.category);
        }
        if (filters.price && /^\d+$/.test(filters.price)) query = query.lte('low_amt', Number(filters.price));
        if (filters.cond === 'pvct') query = query.eq('pvct_yn', 'Y');
        if (filters.cond === 'ebr') query = query.eq('has_ebr', true);
        if (filters.cond === 'under50') query = query.lte('ratio', 50);
        if (filters.q) {
            const safe = sanitizeKeyword(filters.q);
            if (safe) query = query.or(`name.ilike.%${safe}%,addr.ilike.%${safe}%`);
        }
        return query.order('bid_end', { ascending: true }).order('cltr_mng_no', { ascending: true });
    };

    const requests = chunks.map(async (values) => {        const { data, count, error } = await baseQuery(values).range(0, perSido - 1);
        if (error) {
            const missing = error.code === '42P01' || /does not exist|schema cache/i.test(error.message ?? '');
            return { rows: [] as OnbidMapRow[], count: 0, error: error.message, missing };
        }
        let rows = (data ?? []) as unknown as OnbidMapRow[];
        const total = count ?? rows.length;

        // 한 시도로 좁혀 보는데 상한보다 물건이 많으면, 필요한 만큼 더 받습니다(최대 2,500).
        if (deepFetch && total > rows.length) {
            const cap = Math.min(total, SIDO_FETCH_MAX_ROWS);
            for (let from = rows.length; from < cap; from += 1000) {
                const page = await baseQuery(values).range(from, Math.min(from + 999, cap - 1));
                if (page.error) break;
                rows = rows.concat((page.data ?? []) as unknown as OnbidMapRow[]);
            }
        }
        return { rows, count: total, error: null, missing: false };
    });

    // 필터 전체 건수(화면 영역과 무관) — 상단 '전체 N건'과 안내 문구에 씁니다.
    const countQuery = () => {
        let q = sb.from('onbid_items').select('id', { count: 'exact', head: true }).gte('bid_end', nowStamp);
        if (chipValues.length > 0) q = q.in('sido', chipValues);
        if (filters.category && ['토지', '상가', '주거', '기타'].includes(filters.category)) {
            q = q.eq('category', filters.category);
        }
        if (filters.price && /^\d+$/.test(filters.price)) q = q.lte('low_amt', Number(filters.price));
        if (filters.cond === 'pvct') q = q.eq('pvct_yn', 'Y');
        if (filters.cond === 'ebr') q = q.eq('has_ebr', true);
        if (filters.cond === 'under50') q = q.lte('ratio', 50);
        if (filters.q) {
            const safe = sanitizeKeyword(filters.q);
            if (safe) q = q.or(`name.ilike.%${safe}%,addr.ilike.%${safe}%`);
        }
        return q;
    };

    const [results, countResult] = await Promise.all([Promise.all(requests), countQuery()]);
    const failed = results.find((r) => r.error);
    if (failed) {
        return {
            points: [],
            matched: 0,
            poolTotal: 0,
            partial: false,
            state: failed.missing ? 'missing_table' : 'error',
            message: failed.error ?? undefined,
            geoColumns: mode !== 'none',
        };
    }
    const globalTotal = typeof countResult.count === 'number' ? countResult.count : null;

    let poolTotal = 0;
    let partial = false;
    let matched = 0;
    const inView: OnbidMapPoint[] = [];

    for (const r of results) {
        poolTotal += r.count;
        if (r.count > r.rows.length) partial = true;
        for (const row of r.rows) {
            const exactLat = typeof row.lat === 'number' ? row.lat : null;
            const exactLng = typeof row.lng === 'number' ? row.lng : null;
            const storedPrecision: GeoPrecision =
                row.geo_precision === 'emd' || row.geo_precision === 'sigungu' || row.geo_precision === 'sido'
                    ? row.geo_precision
                    : 'exact';
            let lat: number;
            let lng: number;
            let precision: GeoPrecision;
            const approx = resolveApproxCoords({
                sido: row.sido,
                sigungu: row.sigungu,
                addr: row.addr,
                key: row.cltr_mng_no,
            });
            if (exactLat !== null && exactLng !== null && storedPrecision === 'exact') {
                // 지번·도로명으로 확인된 좌표가 가장 정확합니다.
                lat = exactLat;
                lng = exactLng;
                precision = 'exact';
            } else if (exactLat !== null && exactLng !== null && approx.precision === 'sido') {
                // DB 근사 좌표가 우리가 만들 수 있는 근사(시도 중심)보다 낫습니다.
                lat = exactLat;
                lng = exactLng;
                precision = storedPrecision;
            } else {
                lat = approx.lat;
                lng = approx.lng;
                precision = approx.precision;
            }
            if (!inBounds(lat, lng, bounds)) continue;
            matched += 1;
            inView.push({
                id: row.id,
                cltrMngNo: row.cltr_mng_no,
                name: row.name,
                addr: row.addr,
                sido: row.sido,
                sigungu: row.sigungu,
                category: row.category ?? null,
                lowAmt: row.low_amt,
                apslAmt: row.apsl_amt,
                ratio: row.ratio,
                bidEnd: row.bid_end,
                usbdCnt: row.usbd_cnt,
                tags: Array.isArray(row.tags) ? row.tags : [],
                thumbUrl: row.thumb_url,
                lat,
                lng,
                precision,
            });
        }
    }

    inView.sort((a, b) => {
        const ea = a.bidEnd ?? '999999999999';
        const eb = b.bidEnd ?? '999999999999';
        if (ea !== eb) return ea < eb ? -1 : 1;
        return (a.lowAmt ?? Number.MAX_SAFE_INTEGER) - (b.lowAmt ?? Number.MAX_SAFE_INTEGER);
    });

    const points = inView.slice(0, MAX_MAP_POINTS);
    return {
        points,
        matched,
        poolTotal: globalTotal ?? poolTotal,
        partial,
        state: points.length > 0 ? 'ok' : 'empty',
        geoColumns: mode !== 'none',
    };
}
