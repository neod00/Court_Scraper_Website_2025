import type { Metadata } from 'next';
import Link from 'next/link';
import OnbidCard from '@/components/OnbidCard';
import OnbidFilterBar from '@/components/OnbidFilterBar';
import OnbidViewToggle from '@/components/OnbidViewToggle';
import {
    buildOnbidQuery,
    fetchOnbidOverview,
    fetchOnbidPage,
    kstDateTimeLabel,
    ONBID_PAGE_SIZE,
    parseFilters,
    type OnbidFilters,
} from '@/lib/onbid';

export const revalidate = 300;

export const metadata: Metadata = {
    title: '전국 온비드 공매 물건 | 로옥션',
    description:
        '한국자산관리공사 온비드에서 공매 중인 전국 부동산(토지·상가·주거) 물건을 시도·유형·가격대로 찾아봅니다. 감정가 대비 최저입찰가 비율, 입찰보증금·취득세 참고치, 권리·임차 표시, 최근 60일 지역 낙찰가율을 함께 정리했습니다.',
    keywords: '온비드, 공매, 온비드 공매, 공매 물건, 국유재산, 압류재산, 캠코, 공매 입찰, 상가 공매, 토지 공매',
    alternates: { canonical: '/onbid' },
};

interface PageProps {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function pageWindow(current: number, totalPages: number): number[] {
    const pages = new Set<number>([1, totalPages]);
    for (let p = current - 1; p <= current + 1; p += 1) {
        if (p >= 1 && p <= totalPages) pages.add(p);
    }
    return [...pages].sort((a, b) => a - b);
}

function KpiCell({ label, value, unit, note }: { label: string; value: string; unit?: string; note?: string }) {
    return (
        <div className="flex flex-col gap-1 px-4 py-4">
            <span className="text-[11px] font-bold tracking-[0.12em] text-[#57534E]">{label}</span>
            <span className="num text-[26px] font-extrabold leading-none">
                {value}
                {unit && <span className="ml-1 text-[13px] font-bold">{unit}</span>}
            </span>
            {note && <span className="text-[11px] leading-snug text-[#8B8375]">{note}</span>}
        </div>
    );
}

function StateNotice({ state, message, filters }: { state: string; message?: string; filters: OnbidFilters }) {
    if (state === 'unconfigured') {
        return (
            <div className="border border-[#161616] bg-[#FAF7EC] p-8 text-center">
                <h3 className="mb-2 text-lg font-bold">온비드 데이터 연결 전입니다</h3>
                <p className="mx-auto max-w-xl text-[14px] leading-relaxed text-[#3A3A3A]">
                    Supabase 환경변수(<code className="border border-[#C9C2B4] px-1">NEXT_PUBLIC_SUPABASE_URL</code>,{' '}
                    <code className="border border-[#C9C2B4] px-1">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>)가 설정되면 전국 공매
                    물건이 표시됩니다.
                </p>
            </div>
        );
    }
    if (state === 'missing_table') {
        return (
            <div className="border border-[#161616] bg-[#FAF7EC] p-8 text-center">
                <h3 className="mb-2 text-lg font-bold">온비드 물건 테이블이 아직 없습니다</h3>
                <p className="mx-auto max-w-xl text-[14px] leading-relaxed text-[#3A3A3A]">
                    저장소의 <code className="border border-[#C9C2B4] px-1">supabase_onbid_schema.sql</code> 을 Supabase
                    SQL Editor 에서 실행하고, 수집 스크립트(<code className="border border-[#C9C2B4] px-1">scripts_onbid/onbid_scraper.py</code>)를
                    한 번 돌리면 목록이 채워집니다.
                </p>
            </div>
        );
    }
    if (state === 'error') {
        return (
            <div className="border border-[#8A2B12] bg-[#FAF7EC] p-8 text-center">
                <h3 className="mb-2 text-lg font-bold">물건을 불러오지 못했습니다</h3>
                <p className="text-[14px] text-[#3A3A3A]">잠시 후 다시 시도해 주세요. {message && <span className="text-[12px] text-[#8B8375]">({message})</span>}</p>
            </div>
        );
    }
    return (
        <div className="border border-[#161616] bg-[#FAF7EC] p-10 text-center">
            <h3 className="mb-2 text-lg font-bold">조건에 맞는 공매 물건이 없습니다</h3>
            <p className="mb-4 text-[14px] text-[#3A3A3A]">지역·유형·가격 조건을 넓히거나 검색어를 바꿔 보세요.</p>
            <Link href={buildOnbidQuery({ ...filters, sido: '', category: '', price: '', cond: '', q: '', page: 1 })} className="inline-block border border-[#161616] px-4 py-2 text-[13px] font-bold hover:bg-[#E9E4D8]">
                필터 초기화
            </Link>
        </div>
    );
}

export default async function OnbidPage({ searchParams }: PageProps) {
    const sp = await searchParams;
    const filters = parseFilters(sp);
    const [page, overview] = await Promise.all([fetchOnbidPage(filters), fetchOnbidOverview()]);

    const totalPages = Math.max(1, Math.ceil(page.total / ONBID_PAGE_SIZE));
    const hasFilter = Boolean(filters.sido || filters.category || filters.price || filters.cond || filters.q);
    const ov = overview.data;
    const updatedLabel = ov?.updated ? kstDateTimeLabel(ov.updated) : null;
    const under50Share = ov && ov.total > 0 ? Math.min(100, Math.round((ov.under50 / ov.total) * 1000) / 10) : null;

    return (
        <div className="space-y-8">
            <header className="border-b-2 border-[#161616] pb-5">
                <p className="mb-2 text-[12px] font-bold tracking-[0.18em] text-[#57534E]">ONBID · 한국자산관리공사 공매</p>
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <h1 className="text-3xl font-extrabold leading-tight sm:text-4xl">전국 온비드 공매 물건</h1>
                    <OnbidViewToggle filters={filters} view="list" />
                </div>
                <p className="mt-3 max-w-3xl text-[15px] leading-relaxed text-[#3A3A3A]">
                    온비드에서 매각 공고 중인 전국 부동산(토지·상가·주거)을 시도·유형·가격대로 골라 봅니다. 감정평가금액 대비
                    최저입찰가 비율, 입찰보증금과 취득세 참고치, 임차·권리 표시, 최근 60일 같은 지역 낙찰가율을 공개 자료
                    그대로 정리했습니다. 매수 판단과 입찰 조건은 온비드 공고 원문과 감정평가서에서 다시 확인해야 합니다.
                </p>
                <p className="mt-3 text-[12px] text-[#8B8375]">
                    자료 출처: 공공데이터포털 온비드 물건목록·물건상세·낙찰결과, 건축물대장(건축HUB).
                    {updatedLabel ? ` 최근 수집 ${updatedLabel} KST.` : ''} 매일 04:00(KST) 갱신.
                </p>
            </header>

            <section aria-label="요약" className="grid grid-cols-2 divide-[#161616] border border-[#161616] bg-[#FAF7EC] sm:grid-cols-4 sm:divide-x">
                <div className="border-b border-[#161616] sm:border-b-0">
                    <KpiCell
                        label="전국 진행 중"
                        value={ov ? ov.total.toLocaleString('ko-KR') : '—'}
                        unit="건"
                        note="입찰 마감이 남은 물건"
                    />
                </div>
                <div className="border-b border-[#161616] sm:border-b-0">
                    <KpiCell
                        label="평균 최저가율"
                        value={ov && ov.avg_ratio != null ? String(ov.avg_ratio) : '—'}
                        unit="%"
                        note="최저입찰가 ÷ 감정평가금액"
                    />
                </div>
                <div className="border-b border-[#161616] sm:border-b-0">
                    <KpiCell
                        label="감정가 50% 이하"
                        value={ov ? ov.under50.toLocaleString('ko-KR') : '—'}
                        unit="건"
                        note={under50Share != null ? `전체의 ${under50Share}%` : '반복 유찰 물건 포함'}
                    />
                </div>
                <div>
                    <KpiCell
                        label="수의계약 대상"
                        value={ov ? ov.pvct.toLocaleString('ko-KR') : '—'}
                        unit="건"
                        note="온비드 공고 기준 표시"
                    />
                </div>
            </section>

            <OnbidFilterBar filters={filters} total={page.total} />

            {page.state !== 'ok' ? (
                <StateNotice state={page.state === 'empty' && !hasFilter ? 'empty' : page.state} message={page.message} filters={filters} />
            ) : (
                <>
                    <section aria-label="물건 목록" className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                        {page.rows.map((item) => (
                            <OnbidCard key={item.id} item={item} />
                        ))}
                    </section>

                    {totalPages > 1 && (
                        <nav aria-label="페이지" className="flex items-center justify-center gap-1 pt-2">
                            {filters.page > 1 && (
                                <Link
                                    href={buildOnbidQuery({ ...filters, page: filters.page - 1 })}
                                    className="border border-[#161616] px-3 py-1.5 text-[13px] font-semibold hover:bg-[#E9E4D8]"
                                >
                                    이전
                                </Link>
                            )}
                            {pageWindow(filters.page, totalPages).map((p, i, arr) => (
                                <span key={p} className="flex items-center">
                                    {i > 0 && arr[i - 1] !== p - 1 && <span className="px-1 text-[#8B8375]">…</span>}
                                    <Link
                                        href={buildOnbidQuery({ ...filters, page: p })}
                                        aria-current={p === filters.page ? 'page' : undefined}
                                        className={`num border border-[#161616] px-3 py-1.5 text-[13px] font-semibold ${
                                            p === filters.page ? 'bg-[#161616] text-[#FAF7EC]' : 'hover:bg-[#E9E4D8]'
                                        }`}
                                    >
                                        {p}
                                    </Link>
                                </span>
                            ))}
                            {filters.page < totalPages && (
                                <Link
                                    href={buildOnbidQuery({ ...filters, page: filters.page + 1 })}
                                    className="border border-[#161616] px-3 py-1.5 text-[13px] font-semibold hover:bg-[#E9E4D8]"
                                >
                                    다음
                                </Link>
                            )}
                        </nav>
                    )}
                    <p className="text-center text-[12px] text-[#8B8375]">
                        전체 {page.total.toLocaleString('ko-KR')}건 중 {(filters.page - 1) * ONBID_PAGE_SIZE + 1}–
                        {Math.min(filters.page * ONBID_PAGE_SIZE, page.total)}건
                    </p>
                </>
            )}

            <section aria-labelledby="onbid-guide" className="border-t-2 border-[#161616] pt-6">
                <h2 id="onbid-guide" className="mb-4 text-xl font-extrabold">
                    카드에 적힌 숫자는 이렇게 계산합니다
                </h2>
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-4">
                    <div>
                        <h3 className="mb-1.5 border-b border-[#161616] pb-1 text-[14px] font-bold">감정가 대비 비율</h3>
                        <p className="text-[13px] leading-relaxed text-[#3A3A3A]">
                            최저입찰가 ÷ 감정평가금액 × 100. 회차가 진행되며 입찰가가 내려간 물건은 비율도 함께 낮아집니다.
                            온비드 목록에서 감정평가금액이 제공되지 않는 물건은 비율을 표시하지 않습니다.
                        </p>
                    </div>
                    <div>
                        <h3 className="mb-1.5 border-b border-[#161616] pb-1 text-[14px] font-bold">보증금·취득세</h3>
                        <p className="text-[13px] leading-relaxed text-[#3A3A3A]">
                            입찰보증금은 압류재산 10%, 국유·공유·수탁재산 5%로 계산했습니다. 취득세는 4.6%를 곱한 참고치이며
                            실제 세율은 취득 주체·면적·지역에 따라 달라집니다. 두 값을 더한 금액은 입찰 전 준비해야 할
                            현금의 대략적인 크기입니다.
                        </p>
                    </div>
                    <div>
                        <h3 className="mb-1.5 border-b border-[#161616] pb-1 text-[14px] font-bold">60일 지역 낙찰가율</h3>
                        <p className="text-[13px] leading-relaxed text-[#3A3A3A]">
                            같은 시군구·같은 용도에서 최근 60일 동안 낙찰된 물건의 평균 낙찰가율입니다. 표본이 5건 미만이면
                            시도 전체로 넓혀 집계하며, 괄호에 범위와 표본 수를 적었습니다. 낙찰가율 = 낙찰가격 ÷ 감정평가금액.
                        </p>
                    </div>
                    <div>
                        <h3 className="mb-1.5 border-b border-[#161616] pb-1 text-[14px] font-bold">권리·임차 표시</h3>
                        <p className="text-[13px] leading-relaxed text-[#3A3A3A]">
                            등기 권리와 임차인의 전입일을 비교해 <b>대항력의심</b>·<b>후순위임차</b>·<b>임차인없음</b>으로
                            나눕니다. 등기부·임대차 내용은 공고 시점 자료이므로 변동될 수 있고, 최종 확인은 온비드 공고
                            원문과 현장 조사로 해야 합니다. 배당요구 내역은 이름을 가린 뒤 금액과 날짜만 옮겼습니다.
                        </p>
                    </div>
                </div>
                <div className="mt-6 border border-[#C9C2B4] bg-[#FAF7EC] p-4 text-[12.5px] leading-relaxed text-[#57534E]">
                    <b className="text-[#161616]">알려 둡니다.</b> 이 화면은 공개된 공매 공고를 정리한 정보 서비스이며,
                    특정 물건의 매수·입찰을 권유하지 않습니다. 표시된 금액과 권리는 수집 시점 기준이므로 입찰 전 온비드
                    공고 원문, 감정평가서, 등기사항전부증명서, 건축물대장을 직접 확인해야 합니다. 로옥션은 이를 근거로 한
                    거래의 결과에 책임지지 않습니다.
                </div>
            </section>
        </div>
    );
}

