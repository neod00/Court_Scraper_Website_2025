import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import Breadcrumbs from '@/components/Breadcrumbs';
import OnbidCard from '@/components/OnbidCard';
import {
    costBreakdown,
    daysUntilBidEnd,
    dDayLabel,
    formatBidWindow,
    formatKrw,
    locationLabel,
    mapSearchUrl,
    onbidDetailUrl,
    shortAddress,
    SIDO_OPTIONS,
    fetchOnbidItem,
    fetchRelatedItems,
    isIndexableOnbid,
    leaseLabel,
} from '@/lib/onbid';
import { AdSenseTag } from '@/components/AdSenseLoader';

export const revalidate = 300;

interface PageProps {
    params: Promise<{ id: string }>;
}

function formatYmd(value: string | null | undefined): string {
    if (!value || value.length < 8) return '-';
    return `${value.slice(0, 4)}.${value.slice(4, 6)}.${value.slice(6, 8)}`;
}

function maskAmount(value: number | null | undefined): string {
    return value ? formatKrw(value) : '-';
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
    const { id } = await params;
    const { item } = await fetchOnbidItem(decodeURIComponent(id));
    if (!item) {
        return { title: '온비드 공매 물건 | 로옥션', robots: { index: false, follow: true } };
    }
    const price = item.low_amt ? `최저입찰가 ${formatKrw(item.low_amt)}` : '최저입찰가 정보 없음';
    const ratio = item.ratio != null ? `(감정가 대비 ${item.ratio}%)` : '';
    return {
        title: `${item.name.replace(/\s+/g, ' ').trim()} 공매`,
        description: `${shortAddress(item)} 온비드 공매 물건. ${price}${ratio}, 입찰 ${formatBidWindow(item.bid_start, item.bid_end)}. 감정평가금액, 입찰보증금·취득세 참고치, 권리·임차 표시, 최근 60일 지역 낙찰가율을 정리했습니다.`,
        alternates: { canonical: `/onbid/${item.cltr_mng_no}` },
        robots: { index: isIndexableOnbid(item), follow: true },
    };
}

function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
    return (
        <section className="border border-[#161616] bg-[#FAF7EC]">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#161616] px-4 py-2.5">
                <h2 className="text-[15px] font-extrabold">{title}</h2>
                {subtitle && <span className="text-[11.5px] text-[#8B8375]">{subtitle}</span>}
            </div>
            <div className="p-4">{children}</div>
        </section>
    );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
    return (
        <div className="flex gap-3 border-b border-[#E4DED1] py-1.5 last:border-b-0">
            <dt className="w-28 shrink-0 text-[12.5px] font-semibold text-[#57534E]">{label}</dt>
            <dd className="min-w-0 flex-1 text-[13px] leading-snug">{value || '-'}</dd>
        </div>
    );
}

export default async function OnbidDetailPage({ params }: PageProps) {
    const { id } = await params;
    const cltrMngNo = decodeURIComponent(id);
    const { item, state } = await fetchOnbidItem(cltrMngNo);

    if (state === 'unconfigured' || state === 'missing_table') {
        return (
            <div className="mx-auto max-w-2xl border border-[#161616] bg-[#FAF7EC] p-8 text-center">
                <h1 className="mb-2 text-xl font-bold">온비드 물건 데이터가 아직 연결되지 않았습니다</h1>
                <p className="text-[14px] text-[#3A3A3A]">목록 화면에서 안내하는 설정을 마치면 물건 상세가 열립니다.</p>
                <Link href="/onbid" className="mt-4 inline-block border border-[#161616] px-4 py-2 text-[13px] font-bold hover:bg-[#E9E4D8]">
                    온비드 공매 목록으로
                </Link>
            </div>
        );
    }
    if (!item) notFound();

    const detail = item.detail ?? {};
    const cost = costBreakdown(item.low_amt, item.prpt_div);
    const stats = detail.bid_stats;
    const photos = (detail.photo_urls?.length ? detail.photo_urls : item.photo_urls) ?? (item.thumb_url ? [item.thumb_url] : []);
    const related = await fetchRelatedItems(item, 3);
    const dday = daysUntilBidEnd(item.bid_end);
    const closed = dday != null && dday < 0;
    const rights = detail.rights ?? [];
    const leases = detail.leases ?? [];
    const ocpy = detail.ocpy ?? [];
    const dtbt = detail.dtbt ?? [];
    const bld = detail.bld;
    const jijigu = detail.jijigu ?? [];
    const expos = detail.expos;
    const lease = leaseLabel(item);
    const texts = detail.texts ?? {};
    const textBlocks = (
        [
            ['위치 및 부근 현황', texts.loc],
            ['현황조사 내용', texts.survey],
            ['유의사항', texts.pytn],
            ['부대조건', texts.icdl],
            ['기타 사항', texts.etc],
        ] as [string, string | undefined][]
    ).filter((b): b is [string, string] => Boolean(b[1]));

    const leaseTone =
        lease?.startsWith('대항력')
            ? 'border-[#8A2B12] text-[#8A2B12]'
            : lease?.startsWith('후순위')
              ? 'border-[#1F3D7A] text-[#1F3D7A]'
              : 'border-[#161616] text-[#161616]';

    // '이 물건에서 확인할 것' — 공개 자료에 적힌 이 물건의 값과, 입찰 전 원문에서 대조할 항목을 짝지어 보여 준다.
    // 물건마다 값이 달라 같은 틀의 빈 페이지가 되지 않고, 매수 권유 없이 확인 방법만 적는다.
    const leaseDeposit = leases.reduce((sum, l) => sum + (l.dep || 0), 0);
    const checks: { title: string; value: React.ReactNode; check: React.ReactNode }[] = [
        {
            title: '권리관계',
            value: detail.enriched ? (
                <>
                    말소기준권리 {detail.earliest_right ? formatYmd(detail.earliest_right) : '공개 자료에 기재 없음'} · 등기 권리{' '}
                    {rights.length}건
                </>
            ) : (
                '공매재산명세 수집 전'
            ),
            check: detail.enriched ? (
                <>
                    등기사항전부증명서에서 말소기준권리의 순위와 그 뒤 등기를 확인합니다. 임차인의 전입일·확정일자와
                    비교해야 대항력을 따질 수 있습니다. 제외 권리: {detail.paps?.ersr || '기재 없음'}
                    {detail.paps?.stty ? ` · 법정지상권: ${detail.paps.stty}` : ''}
                </>
            ) : (
                <>이 물건의 등기·말소기준권리는 아직 수집되지 않았습니다. 온비드 공고 원문의 공매재산명세와 등기사항전부증명서로 직접 확인해야 합니다.</>
            ),
        },
        {
            title: '임차·점유',
            value: detail.enriched ? (
                <>
                    {lease ?? '-'}
                    {leases.length > 0 ? ` · 보증금 합계 ${formatKrw(leaseDeposit)}` : ''}
                    {ocpy.length > 0 ? ` · 점유 ${ocpy.length}건` : ''}
                </>
            ) : (
                '수집 전'
            ),
            check: detail.enriched ? (
                <>
                    전입일이 말소기준권리({detail.earliest_right ? formatYmd(detail.earliest_right) : '미확인'})보다
                    빠른 임차인이 있으면 보증금 인수 여부를 공고 조건에서 확인해야 합니다. 점유 부분과 현황조사 내용도
                    함께 봐야 합니다.
                </>
            ) : (
                <>임차 내역은 공개 자료에 없습니다. 현장 점유 상황은 온비드 현황조사와 공고문에서 확인합니다.</>
            ),
        },
        {
            title: '배당요구',
            value: detail.enriched
                ? (detail.dtbt_cnt ?? dtbt.length) > 0
                    ? `공개 자료 ${detail.dtbt_cnt ?? dtbt.length}건`
                    : '공개 자료에 기재 없음'
                : '수집 전',
            check: detail.enriched ? (
                <>
                    배당요구 채권자·청구금액은 공고 시점 공개 값입니다. 실제 배당 순위와 금액은 법원 절차에서 정해지므로
                    입찰 전 공고 원문과 채권자 목록을 대조해야 합니다.
                </>
            ) : (
                <>배당요구 내역은 공개 자료에 없습니다. 공매공고안과 채권자 목록을 원문에서 확인합니다.</>
            ),
        },
        {
            title: '가격',
            value: (
                <>
                    감정평가 {maskAmount(item.apsl_amt)} → 최저입찰가 {maskAmount(item.low_amt)}
                    {item.ratio != null ? ` (감정가의 ${item.ratio}%)` : ''}
                    {item.usbd_cnt ? ` · 유찰 ${item.usbd_cnt}회` : ''}
                </>
            ),
            check: (
                <>
                    금액은 온비드 목록·공고의 공개 값입니다. 회차가 진행되면 최저입찰가가 내려가므로 입찰 직전
                    온비드 원문에서 회차와 금액을 다시 확인합니다.
                </>
            ),
        },
        {
            title: '입찰 조건',
            value: (
                <>
                    {formatBidWindow(item.bid_start, item.bid_end)}
                    {cost ? ` · 보증금 ${cost.depositRate}%` : ''}
                    {item.pvct_yn === 'Y' ? ' · 수의계약 대상' : ''}
                </>
            ),
            check: (
                <>
                    입찰보증금 납부 방법, 잔금 기한, 제출 서류는 공고마다 다릅니다. 매수자 부담 항목({item.evc_target || '공고 원문 참조'})도
                    온비드 공고 원문에서 확인합니다.
                </>
            ),
        },
        {
            title: '현장',
            value: shortAddress(item),
            check: (
                <>
                    {texts.survey ? `현황조사: ${texts.survey.replace(/\s+/g, ' ').slice(0, 120)}${texts.survey.length > 120 ? '…' : ''} ` : ''}
                    <a href={mapSearchUrl(item)} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-[3px]">
                        지도에서 위치 보기
                    </a>
                    {' '}· 건축물대장과 현장 사진으로 구조·사용 상태를 확인합니다.
                </>
            ),
        },
    ];

    return (
        <div className="space-y-6">
            {isIndexableOnbid(item) && <AdSenseTag />}
            <Breadcrumbs items={[{ label: '온비드 공매', href: '/onbid' }, { label: shortAddress(item), href: `/onbid/${item.cltr_mng_no}` }]} />

            <header className="border-b-2 border-[#161616] pb-4">
                <div className="mb-2 flex flex-wrap items-center gap-1.5">
                    <span className="border border-[#161616] bg-[#161616] px-2 py-0.5 text-[11px] font-bold text-[#FAF7EC]">
                        {item.category ?? '기타'}
                    </span>
                    {(item.tags ?? [])
                        .filter((t) => t !== '기타')
                        .map((t) => (
                            <span key={t} className="border border-[#161616] px-2 py-0.5 text-[11px] font-semibold">
                                {t}
                            </span>
                        ))}
                    {item.has_ebr && (
                        <span className="border border-[#161616] px-2 py-0.5 text-[11px] font-semibold">법정지상권</span>
                    )}
                    {lease && (
                        <span className={`border px-2 py-0.5 text-[11px] font-bold ${leaseTone}`}>{lease}</span>
                    )}
                    <span className="num border border-[#161616] px-2 py-0.5 text-[11px] font-bold">
                        {closed ? '입찰 마감' : dDayLabel(item.bid_end)}
                    </span>
                </div>
                <h1 className="text-2xl font-extrabold leading-snug sm:text-[28px]">{item.name.replace(/\s+/g, ' ').trim()}</h1>
                <p className="mt-1.5 text-[13.5px] text-[#57534E]">
                    {shortAddress(item)} · {item.scls ?? '용도 미기재'} · 물건관리번호{' '}
                    <span className="num">{item.cltr_mng_no}</span>
                </p>
            </header>

            {photos.length > 0 && (
                <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
                    <div className="flex gap-2">
                        {photos.slice(0, 6).map((src, i) => (
                            <a
                                key={src}
                                href={src}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="relative block h-[220px] w-[300px] shrink-0 overflow-hidden border border-[#161616] bg-[#E4DED1] sm:h-[260px] sm:w-[360px]"
                            >
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={src} alt={`${shortAddress(item)} 현장 사진 ${i + 1}`} loading={i === 0 ? 'eager' : 'lazy'} className="h-full w-full object-cover" />
                            </a>
                        ))}
                    </div>
                    <p className="mt-1.5 text-[11.5px] text-[#8B8375]">사진 {photos.length}장 · 온비드 공고 자료(클릭하면 원본)</p>
                </div>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
                <div className="space-y-6">
                    <Section title="이 물건에서 확인할 것" subtitle="공개 자료에 적힌 값 · 입찰 전 원문 대조">
                        <ol className="space-y-3.5">
                            {checks.map((c, i) => (
                                <li key={c.title} className="border-b border-[#E4DED1] pb-3.5 last:border-b-0 last:pb-0">
                                    <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                                        <span className="num border border-[#161616] px-1.5 text-[11px] font-bold">{i + 1}</span>
                                        <b className="text-[13px]">{c.title}</b>
                                        <span className="text-[13px] leading-snug">{c.value}</span>
                                    </p>
                                    <p className="mt-1 text-[12.5px] leading-relaxed text-[#3A3A3A]">{c.check}</p>
                                </li>
                            ))}
                        </ol>
                        <p className="mt-3 border-t border-[#C9C2B4] pt-3 text-[11.5px] leading-relaxed text-[#8B8375]">
                            이 목록은 공개 자료에 적힌 값을 항목별로 모은 것이며, 매수·입찰을 권하지 않습니다. 판단에
                            필요한 서류는{' '}
                            <Link href="/glossary/registry-extract" className="font-semibold underline underline-offset-[3px]">등기사항전부증명서</Link>
                            {' '}·{' '}
                            <Link href="/glossary/sale-specification" className="font-semibold underline underline-offset-[3px]">매각물건명세서</Link>
                            {' '}·{' '}
                            <Link href="/glossary/rights-analysis" className="font-semibold underline underline-offset-[3px]">권리분석</Link>
                            용어와 함께 원문에서 직접 확인해야 합니다. 비용은{' '}
                            <Link href="/tools" className="font-semibold underline underline-offset-[3px]">계산기</Link>
                            로 따로 계산해 볼 수 있습니다.
                        </p>
                    </Section>

                    <Section title="가격과 입찰 준비금" subtitle="최저입찰가 기준 참고 계산">
                        <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                            <Row label="감정평가금액" value={<span className="num">{maskAmount(item.apsl_amt)}</span>} />
                            <Row label="최저입찰가" value={<span className="num font-bold">{maskAmount(item.low_amt)}</span>} />
                            <Row
                                label="감정가 대비"
                                value={
                                    item.ratio != null ? (
                                        <span className="num font-bold">{item.ratio}%</span>
                                    ) : (
                                        <span className="text-[#8B8375]">목록에 감정가 미제공</span>
                                    )
                                }
                            />
                            <Row label="유찰횟수" value={item.usbd_cnt ? `${item.usbd_cnt}회` : '없음'} />
                            <Row label="입찰기간" value={<span className="num">{formatBidWindow(item.bid_start, item.bid_end)}</span>} />
                            <Row label="물건상태" value={item.stat ?? '-'} />
                        </dl>
                        {cost && (
                            <div className="mt-3 grid grid-cols-1 gap-2 border-t border-[#161616] pt-3 sm:grid-cols-3">
                                <div className="border border-[#C9C2B4] p-2.5">
                                    <p className="text-[11px] font-bold tracking-[0.08em] text-[#57534E]">입찰보증금 ({cost.depositRate}%)</p>
                                    <p className="num text-[15px] font-extrabold">{formatKrw(cost.deposit)}</p>
                                </div>
                                <div className="border border-[#C9C2B4] p-2.5">
                                    <p className="text-[11px] font-bold tracking-[0.08em] text-[#57534E]">취득세 참고 (4.6%)</p>
                                    <p className="num text-[15px] font-extrabold">{formatKrw(cost.tax)}</p>
                                </div>
                                <div className="border border-[#161616] bg-[#E9E4D8] p-2.5">
                                    <p className="text-[11px] font-bold tracking-[0.08em] text-[#57534E]">합계 참고</p>
                                    <p className="num text-[15px] font-extrabold">{formatKrw(cost.total)}</p>
                                </div>
                            </div>
                        )}
                        <p className="mt-2 text-[11.5px] leading-relaxed text-[#8B8375]">
                            보증금은 압류재산 10%·국유/공유/수탁 5%로 계산했습니다. 취득세 4.6%는 참고치이며 실제 세율은
                            취득 주체·면적·지역에 따라 달라집니다. 보증금은 낙찰 후 대금에 충당되지만, 낙찰 포기 시
                            돌려받지 못합니다.
                        </p>
                    </Section>

                    <Section title="물건 정보" subtitle="온비드 공고·목록 자료">
                        <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                            <Row label="재산구분" value={item.prpt_div ?? '-'} />
                            <Row label="용도" value={item.scls ?? '-'} />
                            <Row label="소재지" value={shortAddress(item)} />
                            <Row label="용도지역" value={detail.jijigu_use || '-'} />
                            <Row label="토지면적" value={item.land_sqms ? `${item.land_sqms.toLocaleString('ko-KR')}㎡` : '-'} />
                            <Row label="건물면적" value={item.bld_sqms ? `${item.bld_sqms.toLocaleString('ko-KR')}㎡` : '-'} />
                            <Row label="회차" value={detail.pbct_nsq ? `${detail.pbct_nsq}회차` : '-'} />
                            <Row label="최초공고일" value={formatYmd(detail.frst_pbanc)} />
                            <Row label="수의계약" value={item.pvct_yn === 'Y' ? '대상 (공고 조건 확인)' : '해당 없음'} />
                            <Row label="매수자 부담" value={item.evc_target ?? '-'} />
                        </dl>
                        {detail.utlz && (
                            <p className="mt-3 border-t border-[#C9C2B4] pt-3 text-[13px] leading-relaxed">
                                <b>현황:</b> {detail.utlz}
                            </p>
                        )}
                        {detail.sqms && detail.sqms.length > 0 && (
                            <p className="mt-1.5 text-[12.5px] text-[#57534E]">면적 구성: {detail.sqms.join(' / ')}</p>
                        )}
                    </Section>

                    {textBlocks.length > 0 && (
                        <Section title="공고 내용" subtitle="온비드 물건상세에 매각기관이 적은 내용 그대로">
                            <div className="space-y-3">
                                {textBlocks.map(([label, body]) => (
                                    <div key={label}>
                                        <h3 className="mb-1 text-[12.5px] font-bold">{label}</h3>
                                        <p className="whitespace-pre-line text-[13px] leading-relaxed text-[#3A3A3A]">{body}</p>
                                    </div>
                                ))}
                            </div>
                        </Section>
                    )}

                    <Section
                        title="권리·임차·배당요구"
                        subtitle={detail.enriched ? '온비드 물건상세(공고 시점)' : '상세 수집 전 — 온비드 원문 확인'}
                    >
                        {!detail.enriched ? (
                            <p className="text-[13px] leading-relaxed text-[#3A3A3A]">
                                이 물건의 등기 권리·임차 내역은 아직 수집되지 않았습니다(압류재산처럼 공매재산명세가 있는
                                물건부터, 마감이 가까운 순서로 매일 채웁니다). 입찰 전 온비드 공고 원문의 권리분석 자료와
                                등기사항전부증명서를 확인하세요.
                            </p>
                        ) : (
                            <div className="space-y-4">
                                <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                                    <Row
                                        label="임차인"
                                        value={
                                            <span className={lease?.startsWith('대항력') ? 'font-bold text-[#8A2B12]' : ''}>
                                                {lease ?? '-'}
                                                {detail.lease_count != null && lease !== '임차인없음' && lease !== '임차정보없음'
                                                    ? ` (전체 ${detail.lease_count}건)`
                                                    : ''}
                                            </span>
                                        }
                                    />
                                    <Row label="말소기준권리" value={detail.earliest_right ? formatYmd(detail.earliest_right) : '확인 필요'} />
                                    <Row label="법정지상권" value={detail.paps?.stty || (item.has_ebr ? '공고문 기재' : '기재 없음')} />
                                    <Row label="제외 권리" value={detail.paps?.ersr || '기재 없음'} />
                                </dl>

                                {rights.length > 0 && (
                                    <div>
                                        <h3 className="mb-1.5 text-[12.5px] font-bold">등기 권리</h3>
                                        <table className="w-full border border-[#C9C2B4] text-[12.5px]">
                                            <thead className="bg-[#E9E4D8] text-left">
                                                <tr>
                                                    <th className="border-b border-[#C9C2B4] px-2 py-1.5 font-bold">권리</th>
                                                    <th className="border-b border-[#C9C2B4] px-2 py-1.5 font-bold">등기일</th>
                                                    <th className="border-b border-[#C9C2B4] px-2 py-1.5 text-right font-bold">금액</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {rights.map((r, i) => (
                                                    <tr key={`${r.k}-${r.d}-${i}`} className="border-b border-[#E4DED1] last:border-b-0">
                                                        <td className="px-2 py-1.5">{r.k || '-'}</td>
                                                        <td className="num px-2 py-1.5">{formatYmd(r.d)}</td>
                                                        <td className="num px-2 py-1.5 text-right">{r.a ? formatKrw(r.a) : '-'}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}

                                {leases.length > 0 && (
                                    <div>
                                        <h3 className="mb-1.5 text-[12.5px] font-bold">임차 내역</h3>
                                        <table className="w-full border border-[#C9C2B4] text-[12.5px]">
                                            <thead className="bg-[#E9E4D8] text-left">
                                                <tr>
                                                    <th className="border-b border-[#C9C2B4] px-2 py-1.5 font-bold">구분</th>
                                                    <th className="border-b border-[#C9C2B4] px-2 py-1.5 font-bold">전입일</th>
                                                    <th className="border-b border-[#C9C2B4] px-2 py-1.5 font-bold">확정일자</th>
                                                    <th className="border-b border-[#C9C2B4] px-2 py-1.5 text-right font-bold">보증금</th>
                                                    <th className="border-b border-[#C9C2B4] px-2 py-1.5 text-right font-bold">월세</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {leases.map((l, i) => (
                                                    <tr key={`${l.k}-${l.in}-${i}`} className="border-b border-[#E4DED1] last:border-b-0">
                                                        <td className="px-2 py-1.5">{l.k || '-'}</td>
                                                        <td className="num px-2 py-1.5">{formatYmd(l.in)}</td>
                                                        <td className="num px-2 py-1.5">{formatYmd(l.cf)}</td>
                                                        <td className="num px-2 py-1.5 text-right">{l.dep ? formatKrw(l.dep) : '-'}</td>
                                                        <td className="num px-2 py-1.5 text-right">{l.m ? formatKrw(l.m) : '-'}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                        <p className="mt-1.5 text-[11.5px] text-[#8B8375]">
                                            전입일이 말소기준권리({detail.earliest_right ? formatYmd(detail.earliest_right) : '미확인'})보다
                                            빠르면 보증금을 인수할 수 있어 대항력 여부를 따져야 합니다.
                                        </p>
                                    </div>
                                )}

                                {ocpy.length > 0 && (
                                    <div>
                                        <h3 className="mb-1.5 text-[12.5px] font-bold">점유관계 (현황조사)</h3>
                                        <table className="w-full border border-[#C9C2B4] text-[12.5px]">
                                            <thead className="bg-[#E9E4D8] text-left">
                                                <tr>
                                                    <th className="border-b border-[#C9C2B4] px-2 py-1.5 font-bold">구분</th>
                                                    <th className="border-b border-[#C9C2B4] px-2 py-1.5 font-bold">전입일</th>
                                                    <th className="border-b border-[#C9C2B4] px-2 py-1.5 text-right font-bold">보증금</th>
                                                    <th className="border-b border-[#C9C2B4] px-2 py-1.5 font-bold">점유 부분</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {ocpy.map((o, i) => (
                                                    <tr key={`${o.k}-${o.in}-${i}`} className="border-b border-[#E4DED1] last:border-b-0">
                                                        <td className="px-2 py-1.5">{o.k || '-'}</td>
                                                        <td className="num px-2 py-1.5">{formatYmd(o.in)}</td>
                                                        <td className="num px-2 py-1.5 text-right">{o.dep ? formatKrw(o.dep) : '-'}</td>
                                                        <td className="px-2 py-1.5">{o.part || '-'}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}

                                {dtbt.length > 0 && (
                                    <div>
                                        <h3 className="mb-1.5 text-[12.5px] font-bold">배당요구 내역 ({detail.dtbt_cnt ?? dtbt.length}건)</h3>
                                        <table className="w-full border border-[#C9C2B4] text-[12.5px]">
                                            <thead className="bg-[#E9E4D8] text-left">
                                                <tr>
                                                    <th className="border-b border-[#C9C2B4] px-2 py-1.5 font-bold">관계</th>
                                                    <th className="border-b border-[#C9C2B4] px-2 py-1.5 font-bold">채권자</th>
                                                    <th className="border-b border-[#C9C2B4] px-2 py-1.5 text-right font-bold">청구금액</th>
                                                    <th className="border-b border-[#C9C2B4] px-2 py-1.5 font-bold">신청일</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {dtbt.map((d, i) => (
                                                    <tr key={`${d.r}-${d.y}-${i}`} className="border-b border-[#E4DED1] last:border-b-0">
                                                        <td className="px-2 py-1.5">{d.r || '-'}</td>
                                                        <td className="px-2 py-1.5">{d.c || '-'}</td>
                                                        <td className="num px-2 py-1.5 text-right">{d.a ? formatKrw(d.a) : '-'}</td>
                                                        <td className="num px-2 py-1.5">{formatYmd(d.y)}</td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                )}

                                {rights.length === 0 && leases.length === 0 && ocpy.length === 0 && dtbt.length === 0 && (
                                    <p className="text-[13px] text-[#3A3A3A]">
                                        등기 권리·임차·배당요구 내역이 공개 자료에 없습니다. 공고문에 &lsquo;공매공고안 참조&rsquo;로만
                                        적힌 물건은 온비드 원문에서 확인해야 합니다.
                                    </p>
                                )}
                            </div>
                        )}
                    </Section>

                    {(bld || jijigu.length > 0 || expos) && (
                        <Section title="건축물대장" subtitle="건축HUB 표제부·지역지구·전유공용면적">
                            {bld && (
                                <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                                    <Row label="건물명" value={bld.name || '-'} />
                                    <Row label="주용도" value={[bld.main, bld.etc].filter(Boolean).join(' / ') || '-'} />
                                    <Row label="사용승인일" value={formatYmd(bld.use)} />
                                    <Row label="층수" value={bld.grnd || bld.ugrnd ? `지상 ${bld.grnd ?? 0}층 / 지하 ${bld.ugrnd ?? 0}층` : '-'} />
                                    <Row label="연면적" value={bld.area ? `${bld.area.toLocaleString('ko-KR')}㎡` : '-'} />
                                    <Row label="위반건축물" value={bld.vltn === '1' ? '표시 있음' : '표시 없음'} />
                                </dl>
                            )}
                            {jijigu.length > 0 && (
                                <div className="mt-3 border-t border-[#C9C2B4] pt-3">
                                    <h3 className="mb-1.5 text-[12.5px] font-bold">지역·지구·구역</h3>
                                    <ul className="flex flex-wrap gap-1">
                                        {jijigu.map((j) => (
                                            <li key={`${j.g}-${j.n}`} className="border border-[#161616] px-2 py-0.5 text-[12px]">
                                                {j.n}
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                            {expos && (
                                <div className="mt-3 border-t border-[#C9C2B4] pt-3">
                                    <h3 className="mb-1.5 text-[12.5px] font-bold">전유·공용면적</h3>
                                    <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                                        <Row label="호실" value={expos.ho ?? `${expos.units ?? 0}개 호실 표본`} />
                                        <Row label="전유면적" value={`${expos.ex.toLocaleString('ko-KR')}㎡`} />
                                        <Row label="공용면적" value={expos.pu != null ? `${expos.pu.toLocaleString('ko-KR')}㎡` : '-'} />
                                        <Row
                                            label="전용률"
                                            value={
                                                expos.ratio != null
                                                    ? `${expos.ratio}%${expos.m === '대표' && expos.ratio_min != null ? ` (${expos.ratio_min}~${expos.ratio_max}%)` : ''}`
                                                    : '공용면적 없음'
                                            }
                                        />
                                    </dl>
                                    <p className="mt-1.5 text-[11.5px] text-[#8B8375]">
                                        전용률 = 전유면적 ÷ (전유 + 공용). {expos.m === '대표' ? '같은 건물 호실들의 중앙값입니다.' : '해당 호실 기준입니다.'}
                                    </p>
                                </div>
                            )}
                        </Section>
                    )}

                    {stats && (
                        <Section title="최근 60일 지역 낙찰 통계" subtitle={`${stats.scope} · ${stats.kind} · 표본 ${stats.n}건`}>
                            <dl className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                                <Row label="평균 낙찰가율" value={<span className="num font-bold">{stats.ratio ?? '-'}%</span>} />
                                <Row label="중앙값" value={<span className="num">{stats.med ?? '-'}%</span>} />
                                <Row
                                    label="낙찰가율 범위"
                                    value={stats.ratio_min != null && stats.ratio_max != null ? <span className="num">{stats.ratio_min}% ~ {stats.ratio_max}%</span> : '-'}
                                />
                                <Row
                                    label="평균 유효입찰자"
                                    value={
                                        stats.bidders != null
                                            ? <span className="num">{stats.bidders}명{stats.bidders_max != null ? ` (최대 ${stats.bidders_max}명)` : ''}</span>
                                            : '-'
                                    }
                                />
                            </dl>
                            <p className="mt-2 text-[11.5px] leading-relaxed text-[#8B8375]">
                                같은 지역·같은 용도에서 최근 {stats.window} 동안 낙찰된 물건의 통계입니다. 표본이 5건 미만이면
                                시도 전체로 넓혀 집계합니다. 과거 낙찰 결과는 이 물건의 낙찰가를 보장하지 않습니다.
                            </p>
                        </Section>
                    )}
                </div>

                <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
                    <div className="border border-[#161616] bg-[#FAF7EC]">
                        <div className="border-b border-[#161616] bg-[#E9E4D8] px-4 py-2.5">
                            <p className="text-[11px] font-bold tracking-[0.12em] text-[#57534E]">입찰 요약</p>
                            <p className="num mt-1 text-[24px] font-extrabold leading-none">{formatKrw(item.low_amt)}</p>
                            <p className="mt-1 text-[12px] text-[#57534E]">
                                최저입찰가 · 감정가 대비 {item.ratio != null ? `${item.ratio}%` : '-'}
                            </p>
                        </div>
                        <dl className="px-4 py-3">
                            <Row label="입찰기간" value={<span className="num">{formatBidWindow(item.bid_start, item.bid_end)}</span>} />
                            <Row label="남은 기간" value={<span className="num font-bold">{closed ? '마감' : dDayLabel(item.bid_end)}</span>} />
                            <Row label="위치·용도" value={locationLabel(item) || item.scls || '-'} />
                            <Row label="임차" value={lease ?? '수집 전'} />
                            {cost && <Row label="보증금+취득세" value={<span className="num">{formatKrw(cost.total)}</span>} />}
                        </dl>
                        <div className="grid grid-cols-1 gap-px border-t border-[#161616] bg-[#C9C2B4] text-center text-[12.5px] font-bold">
                            <a href={onbidDetailUrl(item)} target="_blank" rel="noopener noreferrer" className="bg-[#FAF7EC] py-2.5 hover:bg-[#E9E4D8]">
                                온비드 원문 공고
                            </a>
                            <a href={mapSearchUrl(item)} target="_blank" rel="noopener noreferrer" className="bg-[#FAF7EC] py-2.5 hover:bg-[#E9E4D8]">
                                다음 지도에서 위치
                            </a>
                            {item.apsl_url ? (
                                <a href={item.apsl_url} target="_blank" rel="noopener noreferrer" className="bg-[#FAF7EC] py-2.5 hover:bg-[#E9E4D8]">
                                    감정평가서 내려받기
                                </a>
                            ) : (
                                <span className="bg-[#FAF7EC] py-2.5 text-[#B0A896]">감정평가서 없음</span>
                            )}
                            <Link href={sameRegionUrl(item)} className="bg-[#FAF7EC] py-2.5 hover:bg-[#E9E4D8]">
                                같은 지역 물건 더 보기
                            </Link>
                        </div>
                    </div>

                    <div className="border border-[#C9C2B4] bg-[#FAF7EC] p-3.5 text-[11.5px] leading-relaxed text-[#57534E]">
                        <b className="text-[#161616]">확인하세요.</b> 이 화면은 공개 공고를 정리한 자료입니다. 금액·권리·면적은
                        수집 시점 기준이므로 입찰 전 온비드 공고 원문, 감정평가서, 등기사항전부증명서, 건축물대장을 직접
                        확인해야 합니다. 매수·입찰을 권유하는 내용이 아닙니다.
                    </div>

                    {detail.apsl_org && (
                        <p className="text-[11.5px] text-[#8B8375]">
                            감정평가: {detail.apsl_org} · {formatYmd(detail.apsl_ymd)}
                        </p>
                    )}
                </aside>
            </div>

            {related.length > 0 && (
                <section aria-labelledby="onbid-related" className="border-t-2 border-[#161616] pt-6">
                    <h2 id="onbid-related" className="mb-4 text-xl font-extrabold">
                        같은 시도·용도의 진행 중 물건
                    </h2>
                    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
                        {related.map((r) => (
                            <OnbidCard key={r.id} item={r} />
                        ))}
                    </div>
                </section>
            )}
        </div>
    );
}

function sameRegionUrl(item: { sido: string | null; category: string | null }): string {
    const params = new URLSearchParams();
    const sido = SIDO_OPTIONS.find((s) => item.sido && s.values.includes(item.sido));
    if (sido) params.set('sido', sido.label);
    if (item.category) params.set('cat', item.category);
    const qs = params.toString();
    return qs ? `/onbid?${qs}` : '/onbid';
}
