import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * 온비드 공매(/onbid) 데이터 계층.
 *
 * - 테이블: public.onbid_items (supabase_onbid_schema.sql)
 * - 수집: scripts_onbid/onbid_scraper.py (매일 04:00 KST, GitHub Actions)
 * - 환경변수나 테이블이 아직 없어도 페이지가 죽지 않도록 모든 조회를 감싸고,
 *   실패는 error 코드로 돌려준다(화면은 "준비 중" 상태를 보여 준다).
 *
 * 화면 문구 원칙: 공개 자료를 그대로 옮기고, 투자 권유·수익 보장 표현은 쓰지 않는다.
 */

export const ONBID_PAGE_SIZE = 24;

/** 시도 칩 — 온비드 목록 API 의 lctnSdnm 표기 그대로. 2026년 광주·전남 통합으로 한 칩으로 묶는다. */
export const SIDO_OPTIONS: { label: string; values: string[] }[] = [
    { label: '서울', values: ['서울특별시'] },
    { label: '경기', values: ['경기도'] },
    { label: '인천', values: ['인천광역시'] },
    { label: '부산', values: ['부산광역시'] },
    { label: '대구', values: ['대구광역시'] },
    { label: '대전', values: ['대전광역시'] },
    { label: '광주·전남', values: ['광주광역시', '전라남도', '전남광주통합특별시'] },
    { label: '울산', values: ['울산광역시'] },
    { label: '세종', values: ['세종특별자치시'] },
    { label: '강원', values: ['강원특별자치도'] },
    { label: '충북', values: ['충청북도'] },
    { label: '충남', values: ['충청남도'] },
    { label: '전북', values: ['전북특별자치도'] },
    { label: '경북', values: ['경상북도'] },
    { label: '경남', values: ['경상남도'] },
    { label: '제주', values: ['제주특별자치도'] },
];

export const CATEGORY_OPTIONS = ['토지', '상가', '주거', '기타'] as const;
export type OnbidCategory = (typeof CATEGORY_OPTIONS)[number];

export const PRICE_OPTIONS = [
    { label: '전체', value: '' },
    { label: '5천만 이하', value: '50000000' },
    { label: '1억 이하', value: '100000000' },
    { label: '3억 이하', value: '300000000' },
] as const;

export const COND_OPTIONS = [
    { label: '수의계약', value: 'pvct' },
    { label: '법정지상권', value: 'ebr' },
    { label: '감정가 50% 이하', value: 'under50' },
] as const;

export const SORT_OPTIONS = [
    { label: '마감임박순', value: 'closing' },
    { label: '낮은 입찰가순', value: 'low' },
    { label: '높은 입찰가순', value: 'high' },
    { label: '저감률순', value: 'ratio' },
] as const;
export type OnbidSort = (typeof SORT_OPTIONS)[number]['value'];

export interface OnbidFilters {
    sido: string;      // SIDO_OPTIONS 의 label (빈 값 = 전체)
    category: string;  // '' | 토지 | 상가 | 주거 | 기타
    price: string;     // '' | '50000000' | …
    cond: string;      // '' | pvct | ebr | under50
    sort: OnbidSort;
    q: string;
    page: number;
}

export interface OnbidBidStats {
    n: number;
    ratio: number | null;
    med: number | null;
    ratio_min: number | null;
    ratio_max: number | null;
    bidders: number | null;
    bidders_max: number | null;
    scope: string;
    kind: string;
    window: string;
}

export interface OnbidDetail {
    enriched?: boolean;
    /** 상세 형식 버전(scripts_onbid DETAIL_VERSION). 2 부터 서술문·점유관계·substantive 가 있다. */
    v?: number;
    /** 권리·임차·점유·배당요구나 공고 서술문이 실제로 있는가(수집기가 계산). 색인 기준. */
    substantive?: boolean;
    texts?: { loc?: string; pytn?: string; etc?: string; icdl?: string; survey?: string };
    ocpy?: { k: string; in: string; cf?: string; dep: number | null; m: number | null; part?: string }[];
    enriched_at?: string;
    prpt_div?: string;
    pbct_nsq?: string;
    frst_pbanc?: string;
    lease_status?: string;
    lease_count?: number;
    earliest_right?: string | null;
    rights?: { k: string; d: string; a: number | null }[];
    leases?: { k: string; in: string; dep: number | null; a: number | null; m?: number | null; cf?: string }[];
    dtbt?: { r: string; c: string; a: number | null; y: string }[];
    dtbt_cnt?: number;
    paps?: { stty?: string; ersr?: string; evc?: string };
    apsl_org?: string;
    apsl_ymd?: string;
    utlz?: string;
    sqms?: string[];
    pnu?: string;
    eltr_grpr?: string;
    apsl_url?: string;
    photo_urls?: string[];
    bld?: {
        name?: string;
        main?: string;
        etc?: string;
        use?: string;
        area?: number;
        grnd?: number;
        ugrnd?: number;
        vltn?: string | null;
    };
    jijigu?: { n: string; g: string }[];
    jijigu_use?: string;
    expos?: {
        m: string;
        ho?: string;
        ex: number;
        pu?: number;
        ratio: number | null;
        ratio_min?: number | null;
        ratio_max?: number | null;
        units?: number;
    };
    bid_stats?: OnbidBidStats;
    has_ebr?: boolean;
    error?: string;
}

export interface OnbidItem {
    id: string;
    cltr_mng_no: string;
    pbct_cdtn_no: string | null;
    onbid_cltrno: string | null;
    onbid_pbanc_no: string | null;
    pbct_no: string | null;
    name: string;
    sido: string | null;
    sigungu: string | null;
    addr: string | null;
    scls: string | null;
    category: OnbidCategory | null;
    tags: string[] | null;
    apsl_amt: number | null;
    low_amt: number | null;
    ratio: number | null;
    usbd_cnt: number | null;
    land_sqms: number | null;
    bld_sqms: number | null;
    bid_start: string | null;
    bid_end: string | null;
    stat: string | null;
    prpt_div: string | null;
    pvct_yn: string | null;
    has_ebr: boolean | null;
    lease_status: string | null;
    evc_target: string | null;
    apsl_url: string | null;
    thumb_url: string | null;
    photo_urls: string[] | null;
    detail: OnbidDetail | null;
    updated_at: string | null;
}

export interface OnbidOverview {
    total: number;
    avg_ratio: number | null;
    under50: number;
    pvct: number;
    ebr?: number;
    updated: string | null;
}

export type OnbidDataState = 'ok' | 'unconfigured' | 'missing_table' | 'error' | 'empty';

export interface OnbidPageResult {
    rows: OnbidItem[];
    total: number;
    state: OnbidDataState;
    message?: string;
}

const SELECT_COLUMNS = [
    'id', 'cltr_mng_no', 'pbct_cdtn_no', 'onbid_cltrno', 'onbid_pbanc_no', 'pbct_no',
    'name', 'sido', 'sigungu', 'addr', 'scls', 'category', 'tags',
    'apsl_amt', 'low_amt', 'ratio', 'usbd_cnt', 'land_sqms', 'bld_sqms',
    'bid_start', 'bid_end', 'stat', 'prpt_div', 'pvct_yn', 'has_ebr',
    'lease_status', 'evc_target', 'apsl_url', 'thumb_url', 'photo_urls', 'detail', 'updated_at',
].join(', ');

let cached: SupabaseClient | null = null;

function client(): SupabaseClient | null {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return null;
    if (!cached) cached = createClient(url, key, { auth: { persistSession: false } });
    return cached;
}

/** 지도(🗺️) 쪽에서 같은 읽기 전용 클라이언트를 씁니다. */
export function onbidClient(): SupabaseClient | null {
    return client();
}

function isMissingTable(error: { code?: string; message?: string } | null): boolean {
    if (!error) return false;
    return error.code === '42P01' || /does not exist|schema cache/i.test(error.message || '');
}

/** 한국 기준 오늘 (YYYYMMDDHHMI) — 입찰이 끝난 물건을 거르는 기준. */
export function nowKstStamp(): string {
    return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 16).replace(/[-T:]/g, '');
}

export function parseFilters(sp: Record<string, string | string[] | undefined>): OnbidFilters {
    const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? '';
    const sortRaw = one(sp.sort);
    const pageRaw = parseInt(one(sp.page), 10);
    return {
        sido: one(sp.sido),
        category: one(sp.cat),
        price: one(sp.price),
        cond: one(sp.cond),
        sort: (SORT_OPTIONS.some((s) => s.value === sortRaw) ? sortRaw : 'closing') as OnbidSort,
        q: one(sp.q).slice(0, 40),
        page: Number.isFinite(pageRaw) && pageRaw > 0 ? Math.min(pageRaw, 400) : 1,
    };
}

export function buildOnbidQuery(f: OnbidFilters, base = '/onbid'): string {
    const params = new URLSearchParams();
    if (f.sido) params.set('sido', f.sido);
    if (f.category) params.set('cat', f.category);
    if (f.price) params.set('price', f.price);
    if (f.cond) params.set('cond', f.cond);
    if (f.sort !== 'closing') params.set('sort', f.sort);
    if (f.q) params.set('q', f.q);
    if (f.page > 1) params.set('page', String(f.page));
    const qs = params.toString();
    return qs ? `${base}?${qs}` : base;
}

export async function fetchOnbidPage(f: OnbidFilters): Promise<OnbidPageResult> {
    const sb = client();
    if (!sb) return { rows: [], total: 0, state: 'unconfigured' };

    let query = sb
        .from('onbid_items')
        .select(SELECT_COLUMNS, { count: 'exact' })
        .gte('bid_end', nowKstStamp());

    const sido = SIDO_OPTIONS.find((s) => s.label === f.sido);
    if (sido) {
        query = sido.values.length === 1 ? query.eq('sido', sido.values[0]) : query.in('sido', sido.values);
    }
    if (f.category && (CATEGORY_OPTIONS as readonly string[]).includes(f.category)) {
        query = query.eq('category', f.category);
    }
    if (f.price && /^\d+$/.test(f.price)) query = query.lte('low_amt', Number(f.price));
    if (f.cond === 'pvct') query = query.eq('pvct_yn', 'Y');
    if (f.cond === 'ebr') query = query.eq('has_ebr', true);
    if (f.cond === 'under50') query = query.lte('ratio', 50);
    if (f.q) {
        const safe = f.q.replace(/[,()%*]/g, ' ').trim();
        if (safe) query = query.or(`name.ilike.%${safe}%,addr.ilike.%${safe}%`);
    }

    switch (f.sort) {
        case 'low':
            query = query.order('low_amt', { ascending: true, nullsFirst: false });
            break;
        case 'high':
            query = query.order('low_amt', { ascending: false, nullsFirst: false });
            break;
        case 'ratio':
            query = query.order('ratio', { ascending: true, nullsFirst: false });
            break;
        default:
            query = query.order('bid_end', { ascending: true });
    }
    query = query.order('cltr_mng_no', { ascending: true });

    const from = (f.page - 1) * ONBID_PAGE_SIZE;
    let result: Awaited<ReturnType<typeof query.range>>;
    try {
        result = await query.range(from, from + ONBID_PAGE_SIZE - 1);
    } catch (e) {
        return { rows: [], total: 0, state: 'error', message: e instanceof Error ? e.message : 'network' };
    }
    const { data, count, error } = result;

    if (error) {
        if (isMissingTable(error)) return { rows: [], total: 0, state: 'missing_table', message: error.message };
        return { rows: [], total: 0, state: 'error', message: error.message };
    }
    const rows = (data ?? []) as unknown as OnbidItem[];
    const total = count ?? rows.length;
    return { rows, total, state: total > 0 ? 'ok' : 'empty' };
}

export async function fetchOnbidOverview(): Promise<{ data: OnbidOverview | null; state: OnbidDataState }> {
    const sb = client();
    if (!sb) return { data: null, state: 'unconfigured' };
    let result: { data: unknown; error: { code?: string; message?: string } | null };
    try {
        result = (await sb.rpc('onbid_overview')) as typeof result;
    } catch {
        return { data: null, state: 'error' };
    }
    const { data, error } = result;
    if (error) {
        return { data: null, state: isMissingTable(error) ? 'missing_table' : 'error' };
    }
    const parsed = (typeof data === 'string' ? JSON.parse(data) : data) as OnbidOverview | null;
    if (!parsed) return { data: null, state: 'error' };
    return { data: parsed, state: 'ok' };
}

export async function fetchOnbidItem(cltrMngNo: string): Promise<{ item: OnbidItem | null; state: OnbidDataState }> {
    const sb = client();
    if (!sb) return { item: null, state: 'unconfigured' };
    let result: { data: unknown; error: { code?: string; message?: string } | null };
    try {
        result = (await sb
            .from('onbid_items')
            .select(SELECT_COLUMNS)
            .eq('cltr_mng_no', cltrMngNo)
            .maybeSingle()) as typeof result;
    } catch {
        return { item: null, state: 'error' };
    }
    const { data, error } = result;
    if (error) {
        return { item: null, state: isMissingTable(error) ? 'missing_table' : 'error' };
    }
    return { item: (data as unknown as OnbidItem) ?? null, state: data ? 'ok' : 'empty' };
}

/**
 * 검색 색인·사이트맵·광고 대상 온비드 물건: 입찰이 끝나지 않았고, 수집기가 공매재산명세(권리·임차·점유·배당요구)나
 * 공고 서술문을 실제로 받아 둔 물건(detail.substantive, 형식 v2 이상).
 * 2026-12-05: 목록 API 값만 있는 물건 상세는 같은 틀에 값만 바뀌는 페이지라 noindex·광고 없음으로 둔다
 * (법원 공고의 isIndexableNotice 와 같은 취지). 페이지는 방문자에게 그대로 열린다.
 * 사이트맵은 같은 기준을 detail->>substantive 로 거른다.
 */
export function isIndexableOnbid(item: Pick<OnbidItem, 'bid_end' | 'detail'> | null | undefined): boolean {
    const d = item?.detail;
    if (!item || !d?.enriched || d.error || (d.v ?? 1) < 2 || !d.substantive) return false;
    return Boolean(item.bid_end && item.bid_end >= nowKstStamp());
}

/**
 * 화면에 보일 임차 표시. 형식 v1 수집기는 임대차 목록이 비면 무조건 '임차인없음'을 넣었는데, 신탁사 일반재산은
 * API 가 임대차 정보를 주지 않을 뿐이라 단정할 수 없다 — v1 의 '임차인없음'은 '임차정보없음'으로 보인다.
 */
export function leaseLabel(item: Pick<OnbidItem, 'lease_status' | 'detail'>): string | null {
    const s = item.lease_status;
    if (s === '임차인없음' && (item.detail?.v ?? 1) < 2) return '임차정보없음';
    return s;
}

/** 같은 지역·용도의 진행 중 물건(상세 하단에 붙이는 목록). */
export async function fetchRelatedItems(item: OnbidItem, limit = 4): Promise<OnbidItem[]> {
    const sb = client();
    if (!sb || !item.sido) return [];
    let query = sb
        .from('onbid_items')
        .select(SELECT_COLUMNS)
        .gte('bid_end', nowKstStamp())
        .eq('sido', item.sido)
        .neq('cltr_mng_no', item.cltr_mng_no)
        .order('bid_end', { ascending: true })
        .limit(limit);
    if (item.category) query = query.eq('category', item.category);
    const { data, error } = await query;
    if (error) return [];
    return (data ?? []) as unknown as OnbidItem[];
}

// ---------------------------------------------------------------- 표기 유틸
export function formatKrw(value: number | null | undefined): string {
    if (!value || value <= 0) return '-';
    if (value >= 100000000) {
        const eok = Math.floor(value / 100000000);
        const man = Math.floor((value % 100000000) / 10000);
        return man ? `${eok}억 ${man.toLocaleString('ko-KR')}만` : `${eok}억`;
    }
    if (value >= 10000) return `${Math.floor(value / 10000).toLocaleString('ko-KR')}만`;
    return `${value.toLocaleString('ko-KR')}원`;
}

/** ISO 시각 → 한국 시각 'YYYY-MM-DD HH:MM' (서버가 UTC 로 돌아도 같은 표기). */
export function kstDateTimeLabel(iso: string | null | undefined): string {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const k = new Date(d.getTime() + 9 * 3600 * 1000).toISOString();
    return `${k.slice(0, 10)} ${k.slice(11, 16)}`;
}

/** '202612171600' → '2026.12.17 16:00' */
export function formatBidStamp(stamp: string | null | undefined): string {
    if (!stamp || stamp.length < 8) return '-';
    const y = stamp.slice(0, 4);
    const m = stamp.slice(4, 6);
    const d = stamp.slice(6, 8);
    const hh = stamp.slice(8, 10);
    const mm = stamp.slice(10, 12);
    return hh ? `${y}.${m}.${d} ${hh}:${mm}` : `${y}.${m}.${d}`;
}

export function formatBidWindow(start: string | null | undefined, end: string | null | undefined): string {
    if (!start && !end) return '-';
    const s = formatBidStamp(start);
    const e = formatBidStamp(end);
    if (s === '-' || e === '-') return e !== '-' ? e : s;
    // 같은 날이면 마감 시각만 덧붙인다.
    if (s.slice(0, 10) === e.slice(0, 10)) return `${s} ~ ${e.slice(11)}`;
    return `${s} ~ ${e}`;
}

/** 오늘(KST)부터 입찰 마감까지 남은 날. 이미 끝났으면 음수. */
export function daysUntilBidEnd(end: string | null | undefined): number | null {
    if (!end || end.length < 8) return null;
    const target = Date.UTC(Number(end.slice(0, 4)), Number(end.slice(4, 6)) - 1, Number(end.slice(6, 8)));
    const now = Date.now() + 9 * 3600 * 1000;
    const today = Date.UTC(
        Number(new Date(now).toISOString().slice(0, 4)),
        Number(new Date(now).toISOString().slice(5, 7)) - 1,
        Number(new Date(now).toISOString().slice(8, 10)),
    );
    return Math.round((target - today) / 86400000);
}

export function dDayLabel(end: string | null | undefined): string {
    const d = daysUntilBidEnd(end);
    if (d === null) return '-';
    if (d < 0) return '마감';
    if (d === 0) return 'D-DAY';
    return `D-${d}`;
}

/** 입찰보증금 비율 — 압류재산 10%, 국유·공유·수탁 5% (온비드 공매 공고 기준). */
export function depositRate(prptDiv: string | null | undefined): number {
    return prptDiv && ['국유', '공유', '수탁'].includes(prptDiv) ? 5 : 10;
}

export interface CostBreakdown {
    low: number;
    depositRate: number;
    deposit: number;
    tax: number;
    total: number;
}

/** 최저입찰가 기준 보증금 + 취득세(4.6%) 참고 계산. 법정 취득세율은 용도·지역에 따라 달라진다. */
export function costBreakdown(low: number | null | undefined, prptDiv: string | null | undefined): CostBreakdown | null {
    if (!low || low <= 0) return null;
    const rate = depositRate(prptDiv);
    const deposit = Math.round((low * rate) / 100);
    const tax = Math.round(low * 0.046);
    return { low, depositRate: rate, deposit, tax, total: deposit + tax };
}

export function onbidDetailUrl(item: Pick<OnbidItem, 'onbid_cltrno' | 'onbid_pbanc_no' | 'pbct_no' | 'pbct_cdtn_no'>): string {
    if (item.onbid_cltrno && item.onbid_pbanc_no && item.pbct_no && item.pbct_cdtn_no) {
        return (
            'https://www.onbid.co.kr/op/cltrpbancinf/cltrdtl/CltrDtlController/mvmnCltrDtl.do' +
            `?onbidCltrno=${item.onbid_cltrno}&onbidPbancNo=${item.onbid_pbanc_no}` +
            `&pbctNo=${item.pbct_no}&pbctCdtnNo=${item.pbct_cdtn_no}`
        );
    }
    return 'https://www.onbid.co.kr/';
}

export function mapSearchUrl(item: Pick<OnbidItem, 'name' | 'addr'>): string {
    const q = (item.addr || item.name || '').replace(/\s+/g, ' ').trim();
    return `https://map.kakao.com/?q=${encodeURIComponent(q)}`;
}

/** 전용률 한 줄: 호실 단위면 '84.2㎡ · 87%', 표본이면 범위로. */
export function areaRatioLabel(item: OnbidItem): string | null {
    const ex = item.detail?.expos;
    if (!ex) return null;
    if (ex.m === '호실') {
        const area = `${ex.ex.toLocaleString('ko-KR')}㎡`;
        return ex.ratio != null ? `${area} · 전용률 ${ex.ratio}%` : `${area} · 전용률 -`;
    }
    if (ex.ratio_min != null && ex.ratio_max != null) {
        return `전용률 ${ex.ratio_min}~${ex.ratio_max}%`;
    }
    return ex.ratio != null ? `전용률 ${ex.ratio}%` : null;
}

export function locationLabel(item: OnbidItem): string {
    const jijigu = item.detail?.jijigu_use;
    if (jijigu) return jijigu;
    return item.scls || '';
}

export function shortAddress(item: OnbidItem): string {
    return (item.addr || item.name || '').replace(/\s+/g, ' ').trim();
}
