/**
 * 온비드 지도(🗺️) 공용 타입·표기 — 서버와 브라우저가 함께 씁니다.
 *
 * 좌표를 계산하는 무거운 표(src/lib/onbidGeoData.ts, 약 3.7천 개 행정구역)는
 * 서버에서만 읽고, 화면은 이 파일의 타입과 짧은 표기만 가져갑니다.
 */

export type GeoPrecision = 'exact' | 'emd' | 'sigungu' | 'sido';

/** 지도에 찍는 물건 한 점. 금액은 원 단위 그대로입니다. */
export interface OnbidMapPoint {
    id: string;
    cltrMngNo: string;
    name: string;
    addr: string | null;
    sido: string | null;
    sigungu: string | null;
    category: '토지' | '상가' | '주거' | '기타' | null;
    lowAmt: number | null;
    apslAmt: number | null;
    ratio: number | null;
    bidEnd: string | null;
    usbdCnt: number | null;
    tags: string[];
    thumbUrl: string | null;
    lat: number;
    lng: number;
    /** exact = 지번·도로명 좌표, emd = 읍면동 중심, sigungu = 시군구 중심, sido = 시도 중심 */
    precision: GeoPrecision;
}

export type OnbidMapState = 'ok' | 'empty' | 'unconfigured' | 'missing_table' | 'error';

export interface OnbidMapResult {
    /** 화면에 그릴 점(최대 MAX_MAP_POINTS). */
    points: OnbidMapPoint[];
    /** 지금 보이는 영역 안에서 조건에 맞는 건수(불러온 범위 기준). */
    matched: number;
    /** 필터에 맞는 전체 건수(시도별 정확 집계 합). */
    poolTotal: number;
    /** 일부 시도의 물건을 상한까지만 불러왔는지 — true 면 matched 는 최소값입니다. */
    partial: boolean;
    state: OnbidMapState;
    message?: string;
    /** DB 에 lat/lng 컬럼이 있는지(없으면 전부 근사 좌표). */
    geoColumns: boolean;
}

/** 지도에 한 번에 그리는 최대 점 수 — 겹침과 렌더링 부담을 막습니다. */
export const MAX_MAP_POINTS = 200;

/** 영역을 넓게 볼 때 점이 고르게 흩어지도록 시도별로 나눠 받는 상한. */
export const SIDO_FETCH_LIMIT_TIGHT = 1000;
export const SIDO_FETCH_LIMIT_WIDE = 60;
/** 한 시도로 좁혀 볼 때 더 받아 보는 최대 행 수. */
export const SIDO_FETCH_MAX_ROWS = 2500;

export const GEO_LABEL: Record<GeoPrecision, string> = {
    exact: '좌표 확인(지번·도로명)',
    emd: '읍·면·동 중심 근사',
    sigungu: '시군구 중심 근사',
    sido: '시도 중심 근사',
};

/** 유형별 핀 색 — 먹선·크림 톤 위에 얹는 점 색. */
export const CATEGORY_COLOR: Record<string, string> = {
    토지: '#2F5D3A',
    상가: '#8A2B12',
    주거: '#1F3B63',
    기타: '#57534E',
};

export function categoryColor(category: string | null | undefined): string {
    return CATEGORY_COLOR[category ?? '기타'] ?? CATEGORY_COLOR.기타;
}

/** 핀에 들어가는 짧은 금액: '2,300만' / '1.4억' / '-'. */
export function pinPriceLabel(value: number | null | undefined): string {
    if (!value || value <= 0) return '-';
    if (value >= 100000000) {
        const eok = value / 100000000;
        const text = eok >= 10 ? String(Math.round(eok)) : eok.toFixed(1).replace(/\.0$/, '');
        return `${text}억`;
    }
    if (value >= 10000) return `${Math.round(value / 10000).toLocaleString('ko-KR')}만`;
    return `${value.toLocaleString('ko-KR')}원`;
}

/** '2,300만' / '1억 4,000만' — 목록·팝업용 금액 표기. */
export function krwLabel(value: number | null | undefined): string {
    if (!value || value <= 0) return '-';
    if (value >= 100000000) {
        const eok = Math.floor(value / 100000000);
        const man = Math.floor((value % 100000000) / 10000);
        return man ? `${eok}억 ${man.toLocaleString('ko-KR')}만` : `${eok}억`;
    }
    if (value >= 10000) return `${Math.floor(value / 10000).toLocaleString('ko-KR')}만`;
    return `${value.toLocaleString('ko-KR')}원`;
}

/** '202612071000' → 'D-2' / 'D-DAY' / '마감' (한국 날짜 기준). */
export function ddayLabel(stamp: string | null | undefined): string {
    if (!stamp || stamp.length < 8) return '-';
    const target = Date.UTC(Number(stamp.slice(0, 4)), Number(stamp.slice(4, 6)) - 1, Number(stamp.slice(6, 8)));
    const kst = new Date(Date.now() + 9 * 3600 * 1000).toISOString();
    const today = Date.UTC(Number(kst.slice(0, 4)), Number(kst.slice(5, 7)) - 1, Number(kst.slice(8, 10)));
    const days = Math.round((target - today) / 86400000);
    if (days < 0) return '마감';
    if (days === 0) return 'D-DAY';
    return `D-${days}`;
}

export interface MapBounds {
    south: number;
    west: number;
    north: number;
    east: number;
}

/** '202612071000' → '12.07 10:00' (핀 팝업용 짧은 표기). */
export function shortBidEnd(stamp: string | null | undefined): string {
    if (!stamp || stamp.length < 8) return '-';
    const date = `${stamp.slice(4, 6)}.${stamp.slice(6, 8)}`;
    return stamp.length >= 12 ? `${date} ${stamp.slice(8, 10)}:${stamp.slice(10, 12)}` : date;
}
