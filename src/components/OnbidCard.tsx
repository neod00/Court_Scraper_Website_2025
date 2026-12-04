import Link from 'next/link';
import {
    areaRatioLabel,
    costBreakdown,
    dDayLabel,
    formatBidWindow,
    formatKrw,
    locationLabel,
    mapSearchUrl,
    onbidDetailUrl,
    shortAddress,
    type OnbidItem,
} from '@/lib/onbid';

/**
 * 온비드 공매 물건 카드 — 로옥션 편집형 카드(먹선 + 종이 바탕).
 * 표기하는 값은 모두 공개 자료(공고·건축물대장·낙찰결과)에서 온 사실값이고,
 * 매수 권유나 수익 전망은 쓰지 않는다.
 */
export default function OnbidCard({ item }: { item: OnbidItem }) {
    const cost = costBreakdown(item.low_amt, item.prpt_div);
    const stats = item.detail?.bid_stats;
    const area = areaRatioLabel(item);
    const loc = locationLabel(item);
    const lease = item.lease_status;
    const warning = Boolean(lease && lease.startsWith('대항력'));

    const tags = (item.tags ?? []).filter((t) => t !== '기타').slice(0, 3);
    if (item.has_ebr && !tags.includes('법정지상권')) tags.push('법정지상권');

    return (
        <article className="flex flex-col border border-[#161616] bg-[#FAF7EC]">
            <Link
                href={`/onbid/${item.cltr_mng_no}`}
                className="relative block aspect-[4/3] overflow-hidden border-b border-[#161616] bg-[#E4DED1]"
                aria-label={`${item.name} 상세 보기`}
            >
                {item.thumb_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                        src={item.thumb_url}
                        alt={`${shortAddress(item)} 물건 사진`}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03]"
                    />
                ) : (
                    <div className="flex h-full w-full items-center justify-center">
                        <span className="text-[13px] font-semibold tracking-[0.2em] text-[#8B8375]">사진 없음</span>
                    </div>
                )}
                <span className="absolute left-0 top-0 border-b border-r border-[#161616] bg-[#FAF7EC] px-2 py-1 text-[11px] font-bold tracking-[0.08em]">
                    {item.category ?? '기타'}
                </span>
                <span className="num absolute right-2 top-2 border border-[#161616] bg-[#161616] px-2 py-0.5 text-[11px] font-bold text-[#FAF7EC]">
                    {dDayLabel(item.bid_end)}
                </span>
            </Link>

            <div className="flex flex-1 flex-col gap-2.5 p-4">
                <div className="flex flex-wrap gap-1">
                    {tags.map((t) => (
                        <span key={t} className="border border-[#161616] px-1.5 py-0.5 text-[11px] font-semibold">
                            {t}
                        </span>
                    ))}
                    {warning && (
                        <span className="border border-[#8A2B12] px-1.5 py-0.5 text-[11px] font-bold text-[#8A2B12]">
                            {lease}
                        </span>
                    )}
                </div>

                <h3 className="line-clamp-2 text-[15px] font-bold leading-snug">
                    <Link href={`/onbid/${item.cltr_mng_no}`} className="hover:underline decoration-1 underline-offset-2">
                        {item.name.replace(/\s+/g, ' ').trim()}
                    </Link>
                </h3>
                <p className="line-clamp-1 text-[12px] text-[#57534E]">{shortAddress(item)}</p>

                <div className="mt-0.5 flex items-end justify-between gap-2 border-t border-[#C9C2B4] pt-2.5">
                    <div>
                        <p className="text-[11px] font-semibold tracking-[0.08em] text-[#57534E]">최저입찰가</p>
                        <p className="num text-[19px] font-extrabold leading-tight">{formatKrw(item.low_amt)}</p>
                    </div>
                    <p className="num text-right text-[11px] leading-tight text-[#57534E]">
                        감정 {formatKrw(item.apsl_amt)}
                        {item.ratio != null && (
                            <span className="ml-1 border border-[#161616] px-1 py-0.5 text-[11px] font-bold text-[#161616]">
                                {item.ratio}%
                            </span>
                        )}
                    </p>
                </div>

                <ul className="space-y-1 text-[12px] leading-snug text-[#3A3A3A]">
                    {loc && (
                        <li>
                            <span className="text-[#8B8375]">위치·용도</span> {loc}
                            {item.scls && loc !== item.scls ? ` · ${item.scls}` : ''}
                        </li>
                    )}
                    {area && (
                        <li>
                            <span className="text-[#8B8375]">면적</span> {area}
                        </li>
                    )}
                    {stats && (
                        <li>
                            <span className="text-[#8B8375]">60일 낙찰가율</span>{' '}
                            <span className="num font-semibold">{stats.ratio ?? '-'}%</span>
                            {stats.bidders != null && <span className="num"> · 평균 {stats.bidders}명</span>}
                            <span className="text-[#8B8375]"> ({stats.scope} {stats.n}건)</span>
                        </li>
                    )}
                    <li>
                        <span className="text-[#8B8375]">입찰</span> {formatBidWindow(item.bid_start, item.bid_end)}
                    </li>
                    {cost && (
                        <li>
                            <span className="text-[#8B8375]">보증금·취득세</span>{' '}
                            <span className="num">
                                {formatKrw(cost.deposit)}({cost.depositRate}%) + {formatKrw(cost.tax)}(4.6%) ≈{' '}
                                {formatKrw(cost.total)}
                            </span>
                        </li>
                    )}
                </ul>

                <div className="mt-auto grid grid-cols-4 border-t border-[#C9C2B4] pt-2.5 text-center text-[11px] font-semibold">
                    <a
                        href={mapSearchUrl(item)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="border-r border-[#C9C2B4] py-1 hover:bg-[#E9E4D8]"
                    >
                        지도
                    </a>
                    <a
                        href={onbidDetailUrl(item)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="border-r border-[#C9C2B4] py-1 hover:bg-[#E9E4D8]"
                    >
                        온비드
                    </a>
                    {item.apsl_url ? (
                        <a
                            href={item.apsl_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="border-r border-[#C9C2B4] py-1 hover:bg-[#E9E4D8]"
                        >
                            감정서
                        </a>
                    ) : (
                        <span className="cursor-not-allowed border-r border-[#C9C2B4] py-1 text-[#B0A896]">감정서</span>
                    )}
                    <Link href={`/onbid/${item.cltr_mng_no}`} className="py-1 font-bold hover:bg-[#E9E4D8]">
                        상세
                    </Link>
                </div>
            </div>
        </article>
    );
}
