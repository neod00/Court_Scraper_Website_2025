// 홈 상단 편집 블록(2026-12-11) — 대시보드(01~04) 위에 서비스 소개·이번 주 공고 요약·첫 확인 3단계·
// 출처·갱신·한계를 먼저 보여 준다. 첫 방문자와 애드센스 심사자가 '자동 수집 목록'이 아니라
// '공고를 읽어 도구로 정리하는 서비스'임을 바로 알 수 있게 하는 것이 목적이다.
//
// 수치는 모두 HomeDashboard 가 noticeIndex(법원 게시판 기준)에서 계산해 넘긴 실제 값이다.
// 투자 권유·수익 전망·매수 추천 문구는 넣지 않는다(AGENTS.md, column_guard.py).
import Link from 'next/link';

interface TypeCount {
    name: string;
    slug: string;
    count: number;
}

interface Props {
    today: string; // YYYY-MM-DD (KST)
    active: number; // 법원 게시판 게시 중
    weekNew: number; // 최근 7일 새 공고(게시 중)
    roundReady: number; // 게시 중이면서 첨부 원문에서 회차표를 읽어낸 공고
    courtCount: number; // 공고가 있는 법원 수
    latestDate: string | null; // 가장 최근 공고 작성일
    types: TypeCount[];
}

const STEPS = [
    {
        n: '1',
        title: '일정과 조건',
        body: '공고 원문에서 입찰 일시·입찰보증금·제출 방법·잔금 기한을 확인합니다. 각 공고 화면의 원문 링크와 첨부파일 목록이 법원·온비드 원문으로 연결됩니다.',
        links: [{ href: '/faq', label: '자주 묻는 질문' }],
    },
    {
        n: '2',
        title: '권리관계와 점유',
        body: '등기사항전부증명서와 매각물건명세서·현황조사를 보고, 임차인의 전입일·확정일자를 말소기준권리와 비교합니다. 공고 화면의 권리·임차·배당요구 표는 공개 자료에 적힌 값 그대로입니다.',
        links: [
            { href: '/glossary/rights-analysis', label: '권리분석' },
            { href: '/glossary/registry-extract', label: '등기사항전부증명서' },
        ],
    },
    {
        n: '3',
        title: '비용',
        body: '취득세·입찰보증금·잔금·중개보수를 계산해 총액을 확인합니다. 계산기는 산식과 근거 법령·확인일을 페이지에 함께 적어 두었고, 계산하지 않는 항목도 밝혀 둡니다.',
        links: [
            { href: '/tools/acquisition-tax', label: '취득세 계산기' },
            { href: '/tools', label: '계산기 10종' },
        ],
    },
];

export default function HomeEditorial({ today, active, weekNew, roundReady, courtCount, latestDate, types }: Props) {
    const ymd = `${Number(today.slice(0, 4))}년 ${Number(today.slice(5, 7))}월 ${Number(today.slice(8, 10))}일`;
    return (
        <section aria-labelledby="service-title" className="border border-[#161616] bg-[#FAF7EC]">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b-2 border-[#161616] px-5 py-3.5">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="text-[11px] font-bold tracking-[0.12em] text-[#57534E]">서비스 소개</span>
                    <h2 id="service-title" className="text-[22px] font-extrabold tracking-[-0.04em]">
                        로옥션은 무엇을 하는 곳인가
                    </h2>
                </div>
                <span className="text-[12px] leading-snug text-[#57534E]">
                    법원·법원행정처와 제휴하지 않은 1인 운영 민간 정보 서비스
                </span>
            </div>

            <div className="grid grid-cols-1 gap-px bg-[#C9C2B4] lg:grid-cols-2">
                {/* ① 하는 일 */}
                <div className="bg-[#FAF7EC] p-5">
                    <h3 className="text-[15px] font-extrabold">① 하는 일</h3>
                    <ul className="mt-3 space-y-2.5 text-[13px] leading-relaxed text-[#3A3A3A]">
                        <li>
                            <b className="text-[#161616]">공고 수집</b> — 전국 회생법원·지방법원이 게시판에 따로
                            올리는 파산관재인·회생관리인 자산매각 공고를 하루 세 번 모읍니다. 기간·법원·자산 유형으로
                            한 번에 찾도록 정리하고, 목록의 숫자는 모두 법원 게시판의 작성일·공고만료일 기준입니다.
                        </li>
                        <li>
                            <b className="text-[#161616]">원문 정리</b> — 공고에 붙은 첨부 공고문(PDF·HWP)을 읽어
                            회차별 입찰일정과 최저입찰가를 표로 옮깁니다. 읽어 낸 원문을 같은 화면에 두어, 옮긴 값이
                            원문과 다르면 원문을 기준으로 대조할 수 있습니다.
                        </li>
                        <li>
                            <b className="text-[#161616]">계산과 해설</b> — 취득세·입찰보증금·총비용·손익·중개보수
                            계산기 10종, 용어사전, 절차를 설명하는 편집 글을 함께 둡니다. 특정 물건의 매수나 입찰을
                            권하지 않습니다.
                        </li>
                    </ul>
                    <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[12.5px] font-semibold">
                        <Link href="/about" className="underline underline-offset-[3px] hover:bg-[#E9E4D8]">소개</Link>
                        <Link href="/editorial-policy" className="underline underline-offset-[3px] hover:bg-[#E9E4D8]">데이터·편집 원칙</Link>
                        <Link href="/blog" className="underline underline-offset-[3px] hover:bg-[#E9E4D8]">가이드</Link>
                        <Link href="/glossary" className="underline underline-offset-[3px] hover:bg-[#E9E4D8]">용어사전</Link>
                    </p>
                </div>

                {/* ② 이번 주 공고 */}
                <div className="bg-[#D7E7DF] p-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <h3 className="text-[15px] font-extrabold">② 이번 주 공고</h3>
                        <span className="num text-[11.5px] text-[#3A3A3A]">{ymd} 기준 · 법원 게시판 공고만료일</span>
                    </div>
                    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3">
                        {[
                            { label: '법원 게시 중', value: active, unit: '건' },
                            { label: '이번 주 새 공고(7일)', value: weekNew, unit: '건' },
                            { label: '원문·회차표 정리', value: roundReady, unit: '건' },
                            { label: '공고가 있는 법원', value: courtCount, unit: '곳' },
                        ].map((s) => (
                            <div key={s.label}>
                                <dt className="text-[11.5px] font-semibold text-[#3A3A3A]">{s.label}</dt>
                                <dd className="num text-[23px] font-extrabold leading-tight tracking-[-0.03em]">
                                    {s.value.toLocaleString('ko-KR')}
                                    <span className="text-[13px] font-bold">{s.unit}</span>
                                </dd>
                            </div>
                        ))}
                    </dl>
                    <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1 border-t border-[#161616] pt-2.5 text-[12.5px]">
                        {types.map((t) => (
                            <li key={t.slug}>
                                <Link href={`/category/${t.slug}`} className="font-semibold underline underline-offset-[3px] hover:bg-[#FAF7EC]">
                                    {t.name} {t.count.toLocaleString('ko-KR')}
                                </Link>
                            </li>
                        ))}
                    </ul>
                    <p className="mt-2 text-[11.5px] leading-relaxed text-[#3A3A3A]">
                        &lsquo;원문·회차표 정리&rsquo;는 첨부 공고문에서 회차별 최저입찰가 표를 읽어낸 게시 중
                        공고입니다.{latestDate ? ` 가장 최근 공고는 ${latestDate}입니다.` : ''} 낙찰 결과는 법원이
                        공개하지 않아 표시하지 않습니다.
                    </p>
                </div>

                {/* ③ 첫 확인 3단계 */}
                <div className="bg-[#FAF7EC] p-5">
                    <h3 className="text-[15px] font-extrabold">③ 처음이라면 이 순서로 확인합니다</h3>
                    <ol className="mt-3 space-y-3">
                        {STEPS.map((s) => (
                            <li key={s.n} className="flex gap-3">
                                <span className="num mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center border border-[#161616] text-[12px] font-bold">
                                    {s.n}
                                </span>
                                <div className="min-w-0">
                                    <p className="text-[13.5px] font-bold">{s.title}</p>
                                    <p className="mt-0.5 text-[12.5px] leading-relaxed text-[#3A3A3A]">{s.body}</p>
                                    <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[12px] font-semibold">
                                        {s.links.map((l) => (
                                            <Link key={l.href} href={l.href} className="underline underline-offset-[3px] hover:bg-[#E9E4D8]">
                                                {l.label} →
                                            </Link>
                                        ))}
                                    </p>
                                </div>
                            </li>
                        ))}
                    </ol>
                    <p className="mt-3 text-[11.5px] leading-relaxed text-[#57534E]">
                        이 순서는 공고를 읽는 차례를 정리한 것이며, 매수 여부를 권하는 내용이 아닙니다.
                    </p>
                </div>

                {/* ④ 출처·갱신·한계 */}
                <div className="bg-[#FAF7EC] p-5">
                    <h3 className="text-[15px] font-extrabold">④ 자료 출처·갱신·한계</h3>
                    <dl className="mt-3 space-y-2 text-[12.5px] leading-relaxed">
                        <div>
                            <dt className="inline font-bold">출처 </dt>
                            <dd className="inline text-[#3A3A3A]">
                                대한민국 법원 공개 게시판(회생·파산 자산매각 공고), 온비드 공매 공개 자료
                                (공공데이터포털), 건축물대장(건축HUB).
                            </dd>
                        </div>
                        <div>
                            <dt className="inline font-bold">갱신 </dt>
                            <dd className="inline text-[#3A3A3A]">
                                법원 공고 수집 12:00·18:00·21:00, 요약 작성 22:00, 온비드 공매 04:00 (한국 시각,
                                하루 단위로 밀릴 수 있음).
                            </dd>
                        </div>
                        <div>
                            <dt className="inline font-bold">한계 </dt>
                            <dd className="inline text-[#3A3A3A]">
                                수집 시점의 값이라 원문과 다를 수 있고, 회차표의 2회차 이후 일정은 앞 회차가
                                유찰됐을 때만 열립니다. 낙찰 결과·실제 낙찰가는 공개되지 않아 다루지 않습니다.
                            </dd>
                        </div>
                    </dl>
                    <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 border-t border-[#C9C2B4] pt-2.5 text-[12.5px] font-semibold">
                        <Link href="/datalab" className="underline underline-offset-[3px] hover:bg-[#E9E4D8]">데이터랩</Link>
                        <Link href="/court" className="underline underline-offset-[3px] hover:bg-[#E9E4D8]">법원별 공고</Link>
                        <Link href="/onbid" className="underline underline-offset-[3px] hover:bg-[#E9E4D8]">온비드 공매</Link>
                        <Link href="/tools" className="underline underline-offset-[3px] hover:bg-[#E9E4D8]">계산기</Link>
                        <Link href="/contact" className="underline underline-offset-[3px] hover:bg-[#E9E4D8]">오류 신고</Link>
                    </p>
                </div>
            </div>
        </section>
    );
}
