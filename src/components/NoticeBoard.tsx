'use client';

// 정렬·탭·페이지 넘김이 되는 공고 목록 — 홈·법원별·자산 유형별 페이지 공용.
// 서버가 넘긴 BoardItem 배열을 브라우저에서 정렬한다(추가 요청 없음).
import { useMemo, useRef, useState } from 'react';
import NoticeBoardRows, { type BoardItem } from '@/components/NoticeBoardRows';

export type SortKey = 'posted' | 'expiry' | 'expiryLate' | 'price' | 'drop';

const SORTS: { key: SortKey; label: string }[] = [
    { key: 'posted', label: '최신 게시순' },
    { key: 'expiryLate', label: '만료 여유순' },
    { key: 'expiry', label: '만료 임박순' },
    { key: 'price', label: '최저가 낮은순' },
    { key: 'drop', label: '1회차 대비 많이 내린순' },
];

export interface BoardView {
    key: string;
    label: string;
    heading: string;
    sub: string;
    items: BoardItem[];
    empty: string;
}

/** 부동산 공고: 지역(시도)·지목(또는 건물 종류) 선택지와 건수. 원문에서 읽지 못한 공고는 어느 선택지에도 없다. */
function propertyFacets(items: BoardItem[]) {
    const region = new Map<string, number>();
    const kind = new Map<string, number>();
    for (const it of items) {
        const p = it.property;
        if (!p) continue;
        if (p.region) region.set(p.region, (region.get(p.region) ?? 0) + 1);
        for (const k of new Set([...p.land, ...(p.building ? [p.building] : [])])) kind.set(k, (kind.get(k) ?? 0) + 1);
    }
    const ordered = (m: Map<string, number>) => [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'));
    return { region: ordered(region), kind: ordered(kind) };
}

function matchesProperty(it: BoardItem, region: string, kind: string): boolean {
    if (!region && !kind) return true;
    const p = it.property;
    if (!p) return false;
    if (region && p.region !== region) return false;
    if (kind && !p.land.includes(kind) && p.building !== kind) return false;
    return true;
}

function sortItems(items: BoardItem[], key: SortKey): BoardItem[] {
    const byPosted = (a: BoardItem, b: BoardItem) => b.posted.localeCompare(a.posted) || a.expiry.localeCompare(b.expiry);
    const s = [...items];
    switch (key) {
        case 'expiry':
            return s.sort((a, b) => a.expiry.localeCompare(b.expiry) || byPosted(a, b));
        case 'expiryLate':
            return s.sort((a, b) => b.expiry.localeCompare(a.expiry) || byPosted(a, b));
        case 'price': // 회차표가 없는 공고는 뒤로
            return s.sort((a, b) => (a.round?.priceValue ?? Infinity) - (b.round?.priceValue ?? Infinity) || byPosted(a, b));
        case 'drop':
            return s.sort((a, b) => (a.round?.ratio ?? Infinity) - (b.round?.ratio ?? Infinity) || byPosted(a, b));
        default:
            return s.sort(byPosted);
    }
}

export default function NoticeBoard({
    views,
    defaultSort = 'posted',
    pageSize = 20,
    showCourt = true,
    headingNo,
    headingId,
    propertyFilters = false,
}: {
    views: BoardView[];
    defaultSort?: SortKey;
    pageSize?: number;
    showCourt?: boolean;
    headingNo?: string;
    headingId: string;
    /** 부동산 목록에서만 켠다: 원문에서 읽은 지역(시도)·지목으로 거르기. 여러 자산이 섞인 목록에서는 끈다. */
    propertyFilters?: boolean;
}) {
    const [viewKey, setViewKey] = useState(views[0]?.key);
    const [sort, setSort] = useState<SortKey>(defaultSort);
    const [page, setPage] = useState(1);
    const [region, setRegion] = useState('');
    const [kind, setKind] = useState('');
    const topRef = useRef<HTMLDivElement>(null);
    const view = views.find((v) => v.key === viewKey) ?? views[0];
    const facets = useMemo(() => {
        const f = propertyFacets(view?.items ?? []);
        // 탭을 바꿔도 고른 값은 유지한다. 새 탭에 그 값이 없으면 (0)으로 남겨 둔다.
        if (region && !f.region.some(([n]) => n === region)) f.region.push([region, 0]);
        if (kind && !f.kind.some(([n]) => n === kind)) f.kind.push([kind, 0]);
        return f;
    }, [view, region, kind]);
    // 여러 자산이 섞인 목록(홈): 지역·지목은 부동산 공고에만 있으니 '부동산' 이라고 밝힌다.
    const mixed = useMemo(() => (view?.items ?? []).some((it) => it.category !== 'real_estate'), [view]);
    const hasFacets = propertyFilters && (facets.region.length > 1 || facets.kind.length > 1);
    const filtered = useMemo(
        () => (view?.items ?? []).filter((it) => matchesProperty(it, region, kind)),
        [view, region, kind],
    );
    const filtering = Boolean(region || kind);
    const sorted = useMemo(() => sortItems(filtered, sort), [filtered, sort]);
    const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
    const current = Math.min(page, pageCount);
    const shown = sorted.slice((current - 1) * pageSize, current * pageSize);

    const goTo = (n: number) => {
        setPage(Math.min(pageCount, Math.max(1, n)));
        // 페이지를 넘기면 목록 맨 위로 올려 준다(고정 헤더 높이만큼 여유).
        const el = topRef.current;
        if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 84, behavior: 'smooth' });
    };

    // 현재 페이지 앞뒤 2쪽 + 처음·끝. 건너뛴 구간은 … 로 표시한다.
    const pages: (number | 'gap')[] = [];
    for (let n = 1; n <= pageCount; n++) {
        const near = n === 1 || n === pageCount || Math.abs(n - current) <= 2;
        // 한 쪽만 건너뛰게 되는 자리(예: 1 2 3 … 5)는 … 대신 그 쪽 번호를 보여 준다.
        const lonely = (n === 2 && current - 2 === 3) || (n === pageCount - 1 && current + 2 === pageCount - 2);
        if (near || lonely) pages.push(n);
        else if (pages[pages.length - 1] !== 'gap') pages.push('gap');
    }

    return (
        <div ref={topRef}>
            <div className="flex flex-wrap items-end justify-between gap-4 pb-3.5 border-b-2 border-[#161616]">
                <div className="flex items-baseline gap-4">
                    {headingNo && <span className="num text-[44px] font-bold tracking-[-0.05em] leading-none">{headingNo}</span>}
                    <span className="flex flex-col gap-1">
                        <h2 id={headingId} className="text-[26px] font-extrabold tracking-[-0.05em]">
                            {view?.heading} <span className="num">{(view?.items.length ?? 0).toLocaleString('ko-KR')}</span>건
                            {filtering && <span className="ml-2 text-base font-bold text-[#57534E]">중 <span className="num">{sorted.length.toLocaleString('ko-KR')}</span>건</span>}
                        </h2>
                        <span className="text-sm text-[#3A3A3A]">{view?.sub}</span>
                    </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {views.length > 1 && (
                        <div role="group" aria-label="목록 기준" className="flex flex-wrap">
                            {views.map((v, i) => {
                                const on = v.key === view?.key;
                                return (
                                    <button
                                        key={v.key}
                                        type="button"
                                        aria-pressed={on}
                                        onClick={() => { setViewKey(v.key); setPage(1); }}
                                        className={`min-h-10 px-3.5 border border-[#161616] ${i > 0 ? 'border-l-0' : ''} text-sm font-bold transition-colors ${on ? 'bg-[#161616] text-[#FAF7EC]' : 'hover:bg-[#FAF7EC]'}`}
                                    >
                                        {v.label}
                                    </button>
                                );
                            })}
                        </div>
                    )}
                    {hasFacets && (
                        <>
                            {facets.region.length > 1 && (
                                <label className="flex items-center gap-2 text-sm font-bold">
                                    <span className="sr-only sm:not-sr-only">지역</span>
                                    <select
                                        value={region}
                                        onChange={(e) => { setRegion(e.target.value); setPage(1); }}
                                        className="min-h-10 border border-[#161616] bg-[#FAF7EC] px-2.5 text-sm font-bold"
                                        aria-label="지역(시도)으로 거르기"
                                    >
                                        <option value="">{mixed ? '부동산 지역 전체' : '전체 지역'}</option>
                                        {facets.region.map(([name, n]) => <option key={name} value={name}>{name} ({n})</option>)}
                                    </select>
                                </label>
                            )}
                            {facets.kind.length > 1 && (
                                <label className="flex items-center gap-2 text-sm font-bold">
                                    <span className="sr-only sm:not-sr-only">지목</span>
                                    <select
                                        value={kind}
                                        onChange={(e) => { setKind(e.target.value); setPage(1); }}
                                        className="min-h-10 border border-[#161616] bg-[#FAF7EC] px-2.5 text-sm font-bold"
                                        aria-label="지목·건물 종류로 거르기"
                                    >
                                        <option value="">{mixed ? '부동산 지목 전체' : '전체 지목·건물'}</option>
                                        {facets.kind.map(([name, n]) => <option key={name} value={name}>{name} ({n})</option>)}
                                    </select>
                                </label>
                            )}
                        </>
                    )}
                    <label className="flex items-center gap-2 text-sm font-bold">
                        <span className="sr-only sm:not-sr-only">정렬</span>
                        <select
                            value={sort}
                            onChange={(e) => { setSort(e.target.value as SortKey); setPage(1); }}
                            className="min-h-10 border border-[#161616] bg-[#FAF7EC] px-2.5 text-sm font-bold"
                        >
                            {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                        </select>
                    </label>
                </div>
            </div>

            {filtering && (
                <p className="py-2.5 border-b border-[#C9C2B4] text-[13px] text-[#3A3A3A]">
                    {mixed && '지역·지목 거르기는 부동산 공고에만 적용돼, 거르는 동안 다른 자산 공고는 보이지 않습니다. '}
                    지역·지목은 원문에서 읽은 값입니다. 원문에서 주소나 지목을 찾지 못한 공고는 거를 때 빠집니다.{' '}
                    <button type="button" onClick={() => { setRegion(''); setKind(''); setPage(1); }} className="font-bold underline underline-offset-2">
                        거르기 해제
                    </button>
                </p>
            )}

            <NoticeBoardRows
                items={shown}
                mode={sort === 'expiry' || sort === 'expiryLate' ? 'expiry' : 'new'}
                showCourt={showCourt}
                empty={filtering ? '조건에 맞는 공고가 없습니다.' : view?.empty}
            />

            {pageCount > 1 && (
                <nav aria-label="공고 목록 페이지" className="mt-5 flex flex-wrap items-center justify-between gap-3">
                    <span className="num text-sm text-[#3A3A3A]">
                        {((current - 1) * pageSize + 1).toLocaleString('ko-KR')}–{Math.min(current * pageSize, sorted.length).toLocaleString('ko-KR')} / 전체 {sorted.length.toLocaleString('ko-KR')}건
                    </span>
                    <ul className="flex flex-wrap">
                        <li>
                            <button
                                type="button"
                                onClick={() => goTo(current - 1)}
                                disabled={current === 1}
                                className="min-w-11 min-h-11 px-3 border border-[#161616] text-sm font-bold bg-[#FAF7EC] hover:bg-[#161616] hover:text-[#FAF7EC] disabled:opacity-40 disabled:hover:bg-[#FAF7EC] disabled:hover:text-[#161616]"
                            >
                                이전
                            </button>
                        </li>
                        {pages.map((n, i) => (
                            <li key={n === 'gap' ? `gap-${i}` : n}>
                                {n === 'gap' ? (
                                    <span className="num inline-flex items-center justify-center min-w-9 min-h-11 border-y border-r border-[#161616] text-sm" aria-hidden="true">…</span>
                                ) : (
                                    <button
                                        type="button"
                                        onClick={() => goTo(n)}
                                        aria-current={n === current ? 'page' : undefined}
                                        aria-label={`${n}쪽`}
                                        className={`num min-w-11 min-h-11 px-2 border-y border-r border-[#161616] text-sm font-bold ${n === current ? 'bg-[#161616] text-[#FAF7EC]' : 'bg-[#FAF7EC] hover:bg-[#E9E4D8]'}`}
                                    >
                                        {n}
                                    </button>
                                )}
                            </li>
                        ))}
                        <li>
                            <button
                                type="button"
                                onClick={() => goTo(current + 1)}
                                disabled={current === pageCount}
                                className="min-w-11 min-h-11 px-3 border-y border-r border-[#161616] text-sm font-bold bg-[#FAF7EC] hover:bg-[#161616] hover:text-[#FAF7EC] disabled:opacity-40 disabled:hover:bg-[#FAF7EC] disabled:hover:text-[#161616]"
                            >
                                다음
                            </button>
                        </li>
                    </ul>
                </nav>
            )}
        </div>
    );
}
