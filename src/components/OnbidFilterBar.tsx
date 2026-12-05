'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import {
    buildOnbidQuery,
    CATEGORY_OPTIONS,
    COND_OPTIONS,
    PRICE_OPTIONS,
    SIDO_OPTIONS,
    SORT_OPTIONS,
    type OnbidFilters,
} from '@/lib/onbid';

/**
 * 온비드 공매 목록 필터.
 * 조건은 전부 주소(URL)에 실어 서버 컴포넌트가 Supabase 에서 직접 골라 옵니다.
 * (전체 1만 건을 브라우저로 내리지 않기 위해서입니다.)
 */
export default function OnbidFilterBar({
    filters,
    total,
    basePath = '/onbid',
}: {
    filters: OnbidFilters;
    total: number;
    basePath?: string;
}) {
    const router = useRouter();
    const [pending, startTransition] = useTransition();
    const [keyword, setKeyword] = useState(filters.q);

    const apply = (patch: Partial<OnbidFilters>) => {
        const next: OnbidFilters = { ...filters, ...patch, page: 1 };
        startTransition(() => router.push(buildOnbidQuery(next, basePath), { scroll: false }));
    };

    const chipClass = (active: boolean) =>
        `px-3 py-1.5 text-[13px] font-semibold border border-[#161616] transition-colors ${
            active ? 'bg-[#161616] text-[#FAF7EC]' : 'bg-[#FAF7EC] hover:bg-[#E9E4D8]'
        }`;

    return (
        <section aria-label="물건 필터" className={`border border-[#161616] bg-[#FAF7EC] ${pending ? 'opacity-70' : ''}`}>
            <div className="divide-y divide-[#C9C2B4]">
                <div className="flex flex-wrap items-center gap-2 px-4 py-3">
                    <span className="w-16 shrink-0 text-[12px] font-bold tracking-[0.12em] text-[#57534E]">지역</span>
                    <button type="button" onClick={() => apply({ sido: '' })} className={chipClass(!filters.sido)}>
                        전체
                    </button>
                    {SIDO_OPTIONS.map((s) => (
                        <button
                            key={s.label}
                            type="button"
                            onClick={() => apply({ sido: s.label })}
                            className={chipClass(filters.sido === s.label)}
                        >
                            {s.label}
                        </button>
                    ))}
                </div>

                <div className="flex flex-wrap items-center gap-2 px-4 py-3">
                    <span className="w-16 shrink-0 text-[12px] font-bold tracking-[0.12em] text-[#57534E]">유형</span>
                    <button type="button" onClick={() => apply({ category: '' })} className={chipClass(!filters.category)}>
                        전체
                    </button>
                    {CATEGORY_OPTIONS.map((c) => (
                        <button
                            key={c}
                            type="button"
                            onClick={() => apply({ category: c })}
                            className={chipClass(filters.category === c)}
                        >
                            {c === '상가' ? '상가·근생' : c}
                        </button>
                    ))}
                </div>

                <div className="flex flex-wrap items-center gap-2 px-4 py-3">
                    <span className="w-16 shrink-0 text-[12px] font-bold tracking-[0.12em] text-[#57534E]">가격</span>
                    {PRICE_OPTIONS.map((p) => (
                        <button
                            key={p.value || 'all'}
                            type="button"
                            onClick={() => apply({ price: p.value })}
                            className={chipClass(filters.price === p.value)}
                        >
                            {p.label}
                        </button>
                    ))}
                    <span className="mx-1 hidden h-5 w-px bg-[#C9C2B4] sm:block" />
                    {COND_OPTIONS.map((c) => (
                        <button
                            key={c.value}
                            type="button"
                            onClick={() => apply({ cond: filters.cond === c.value ? '' : c.value })}
                            className={`${chipClass(filters.cond === c.value)} ${
                                filters.cond === c.value ? '' : 'border-dashed'
                            }`}
                        >
                            {c.label}
                        </button>
                    ))}
                </div>

                <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <form
                        className="flex min-w-0 flex-1 items-center gap-2"
                        onSubmit={(e) => {
                            e.preventDefault();
                            apply({ q: keyword.trim() });
                        }}
                    >
                        <label htmlFor="onbid-q" className="w-16 shrink-0 text-[12px] font-bold tracking-[0.12em] text-[#57534E]">
                            검색
                        </label>
                        <input
                            id="onbid-q"
                            type="search"
                            value={keyword}
                            onChange={(e) => setKeyword(e.target.value)}
                            placeholder="지역·물건명 (예: 근린생활시설, 중계동)"
                            className="min-w-0 flex-1 border border-[#161616] bg-white px-3 py-1.5 text-[13px] outline-none focus:bg-[#FFFDF6]"
                        />
                        <button type="submit" className="shrink-0 border border-[#161616] px-3 py-1.5 text-[13px] font-bold hover:bg-[#E9E4D8]">
                            검색
                        </button>
                    </form>

                    <div className="flex items-center gap-2">
                        <label htmlFor="onbid-sort" className="text-[12px] font-bold tracking-[0.12em] text-[#57534E]">
                            정렬
                        </label>
                        <select
                            id="onbid-sort"
                            value={filters.sort}
                            onChange={(e) => apply({ sort: e.target.value as OnbidFilters['sort'] })}
                            className="border border-[#161616] bg-white px-2 py-1.5 text-[13px] font-semibold outline-none"
                        >
                            {SORT_OPTIONS.map((s) => (
                                <option key={s.value} value={s.value}>
                                    {s.label}
                                </option>
                            ))}
                        </select>
                        <span className="num whitespace-nowrap text-[12px] text-[#57534E]">{total.toLocaleString('ko-KR')}건</span>
                    </div>
                </div>
            </div>
        </section>
    );
}
