// 계산기 페이지 공용 설명부. 모든 계산기(/tools/*)가 같은 순서로 같은 항목을 갖도록 고정한다.
//   1) 계산 방법과 산식   2) 근거와 확인일   3) 계산 예시   4) 계산하지 않는 것과 주의사항   (5) 자주 묻는 질문
// 페이지마다 설명이 달라도 구조는 같아야 검토자가 '도구 설명이 붙은 페이지'로 읽는다.
import Link from 'next/link';
import type { ReactNode } from 'react';

export interface ToolGuideSource {
    title: string;
    href: string;
}

export interface ToolGuideProps {
    /** 산식·계산 기준. 표를 곁들이려면 이 안에 넣는다. */
    how: ReactNode;
    /** 어떤 법령·고시·자료를 기준으로 어떤 값을 넣었는지. */
    basis: ReactNode;
    /** 규칙을 마지막으로 확인한 날짜(YYYY-MM-DD). lib 쪽 상수와 같은 값을 넘긴다. */
    checkedAt: string;
    /** 공식 출처 링크. 국가법령정보센터·위택스 등. */
    sources?: ToolGuideSource[];
    /** 실제 숫자를 넣은 계산 예시. */
    example: ReactNode;
    /** 계산에 포함하지 않은 항목과 이용 시 주의사항. */
    excludes: string[];
    faq?: { q: string; a: string }[];
    /** 하단 관련 링크. */
    related?: { href: string; label: string }[];
}

const sectionTitle = 'text-xl font-extrabold tracking-[-0.04em] pb-2 mb-4 border-b-2 border-[#161616]';

export default function ToolGuide({ how, basis, checkedAt, sources, example, excludes, faq, related }: ToolGuideProps) {
    return (
        <>
            <section id="how" aria-labelledby="how-heading" className="mt-12">
                <h2 id="how-heading" className={sectionTitle}>계산 방법과 산식</h2>
                <div className="text-[15px] leading-relaxed text-[#2E2B27] space-y-3">{how}</div>
            </section>

            <section id="basis" aria-labelledby="basis-heading" className="mt-10">
                <h2 id="basis-heading" className={sectionTitle}>근거와 확인일</h2>
                <div className="text-[15px] leading-relaxed text-[#2E2B27] space-y-3">
                    {basis}
                    <p className="text-sm text-[#57534E]">
                        이 페이지의 계산 규칙은 <strong className="text-[#161616]">{checkedAt}</strong>에 확인한 값입니다.
                        법령·고시·요율이 바뀌면 결과가 달라지므로, 실제 금액은 관할 기관에서 다시 확인해야 합니다.
                    </p>
                </div>
                {sources && sources.length > 0 && (
                    <ul className="mt-4 space-y-2 text-sm">
                        {sources.map((s) => (
                            <li key={s.href}>
                                <Link href={s.href} className="text-[#1F3D7A] underline underline-offset-2">
                                    {s.title}
                                </Link>
                                {!s.href.startsWith('/') && <span className="text-[#57534E]"> ↗</span>}
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section id="example" aria-labelledby="example-heading" className="mt-10">
                <h2 id="example-heading" className={sectionTitle}>계산 예시</h2>
                <div className="text-[15px] leading-relaxed text-[#2E2B27] space-y-3">{example}</div>
            </section>

            {faq && faq.length > 0 && (
                <section id="faq" aria-labelledby="faq-heading" className="mt-10">
                    <h2 id="faq-heading" className={sectionTitle}>자주 묻는 질문</h2>
                    <div className="space-y-2">
                        {faq.map((f) => (
                            <details key={f.q} className="border border-[#161616] bg-[#FAF7EC] p-4">
                                <summary className="font-bold cursor-pointer">{f.q}</summary>
                                <p className="mt-2 text-sm leading-relaxed text-[#2E2B27]">{f.a}</p>
                            </details>
                        ))}
                    </div>
                </section>
            )}

            <section id="limits" aria-labelledby="limits-heading" className="mt-10 border border-[#161616] bg-[#F6F1C4] p-5">
                <h2 id="limits-heading" className="text-base font-extrabold mb-2">계산하지 않는 것과 주의사항</h2>
                <ul className="text-sm leading-relaxed space-y-1">
                    {excludes.map((t) => <li key={t}>• {t}</li>)}
                    <li>• 결과는 입력값에 따른 산술 계산이며, 물건의 상태나 권리관계, 실제 거래 가능성을 판단하지 않습니다.</li>
                    <li>• 로옥션은 특정 가격·물건·거래를 권하지 않으며, 실제 세액과 비용은 관할 기관의 확인이 기준입니다.</li>
                </ul>
            </section>

            {related && related.length > 0 && (
                <div className="mt-8 flex flex-wrap gap-2">
                    {related.map((l) => (
                        <Link key={l.href} href={l.href} className="inline-flex items-center min-h-11 px-4 border border-[#161616] bg-[#FAF7EC] text-sm font-bold hover:bg-[#161616] hover:text-[#FAF7EC]">
                            {l.label} →
                        </Link>
                    ))}
                </div>
            )}
        </>
    );
}
