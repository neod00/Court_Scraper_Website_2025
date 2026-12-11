import { buildNoticeFaq, type NoticeFaqInput } from '@/lib/noticeFaq';
import type { RoundRow } from '@/lib/noticeText';

interface NoticeFAQProps {
    notice: {
        title: string;
        category: string;
        court_name: string;
        date_posted: string;
        department?: string | null;
        expiry_date?: string | null;
        original_text?: string | null;
        rounds?: RoundRow[] | null;
        phone?: string | null;
    };
}

// 공고마다 다른 확인 체크포인트. 문항은 자산 유형과 회차표 유무로 나뉘고,
// 답변에는 그 공고의 원문에서 읽은 값(감정가·최저입찰가·기일·보증금 비율)만 인용한다.
export default function NoticeFAQ({ notice }: NoticeFAQProps) {
    const faq = buildNoticeFaq(notice as NoticeFaqInput);

    return (
        <section className="mt-12 bg-[#FAF7EC] border border-[#161616] rounded-none overflow-hidden" aria-labelledby="notice-faq-heading">
            <div className="bg-[#F4F0E6] px-6 py-4 border-b border-[#161616] flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h2 id="notice-faq-heading" className="text-lg font-bold text-[#161616]">이 공고에서 확인할 것</h2>
                <span className="text-xs font-bold text-[#57534E]">
                    {faq.kindLabel} · {faq.hasRounds ? '회차표 있음' : '회차표 없음'} · {notice.date_posted} 게시
                </span>
            </div>

            {faq.facts.length > 0 && (
                <div className="px-6 py-4 border-b border-[#C9C2B4] bg-[#FAF7EC]">
                    <h3 className="text-sm font-bold text-[#161616] mb-2">첨부 원문에서 읽은 값</h3>
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1 text-sm">
                        {faq.facts.map((f) => (
                            <div key={f.label} className="flex justify-between gap-3 border-b border-dashed border-[#C9C2B4] py-1">
                                <dt className="text-[#57534E]">{f.label}</dt>
                                <dd className="num font-semibold text-[#161616] text-right">{f.value}</dd>
                            </div>
                        ))}
                    </dl>
                    <p className="mt-2 text-xs text-[#57534E]">
                        값은 첨부 공고문에서 읽은 표기 그대로입니다. 원문에 없는 항목은 표시하지 않았습니다.
                    </p>
                </div>
            )}

            <div className="divide-y divide-[#C9C2B4]">
                {faq.items.map((item) => (
                    <div key={item.q} className="p-6">
                        <h3 className="font-bold text-[#161616] mb-2">Q. {item.q}</h3>
                        <p className="text-[#3A3A3A] leading-relaxed text-sm">A. {item.a}</p>
                    </div>
                ))}
            </div>
        </section>
    );
}
