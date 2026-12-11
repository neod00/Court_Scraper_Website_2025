'use client';

import { useState } from 'react';
import { CALC_RULES_CHECKED_AT, bondRecovery } from '@/lib/calcRules';
import { Field, MoneyInput, NumberInput, Panels, ResultRows, EmptyResult, ToolHeader, digits, wonText } from '@/components/calc/CalcUI';
import ToolGuide from '@/components/calc/ToolGuide';

const pct = (n: number) => `${n.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}%`;

export default function BondRecoveryPage() {
    const [face, setFace] = useState('');
    const [price, setPrice] = useState('');
    const [recovery, setRecovery] = useState('30');
    const [costs, setCosts] = useState('');
    const [months, setMonths] = useState('12');

    const r = bondRecovery(digits(face), digits(price), Number(recovery) || 0, digits(costs), Number(months) || 0);

    return (
        <div className="max-w-5xl mx-auto px-4 py-8">
            <ToolHeader
                title="채권 회수율 계산기"
                intro="파산재단이 파는 매출채권·대여금채권을 살 때, 채권 액면 대비 얼마를 회수해야 손해를 보지 않는지(손익분기 회수율)와 예상 회수율별 손익을 계산합니다."
                checked={CALC_RULES_CHECKED_AT}
            />
            <Panels
                input={
                    <>
                        <Field id="br-face" label="채권 액면(원금)" hint="공고·채권 목록의 채권 금액 합계"><MoneyInput id="br-face" value={face} onChange={setFace} /></Field>
                        <Field id="br-price" label="매수(입찰) 가격"><MoneyInput id="br-price" value={price} onChange={setPrice} /></Field>
                        <Field id="br-rec" label="예상 회수율" hint="액면 대비 실제로 받아낼 것으로 보는 비율"><NumberInput id="br-rec" value={recovery} onChange={setRecovery} unit="%" /></Field>
                        <div className="grid grid-cols-2 gap-3">
                            <Field id="br-cost" label="회수 비용" hint="소송·집행·추심 비용"><MoneyInput id="br-cost" value={costs} onChange={setCosts} /></Field>
                            <Field id="br-mon" label="회수까지 기간"><NumberInput id="br-mon" value={months} onChange={setMonths} unit="개월" /></Field>
                        </div>
                    </>
                }
                result={
                    r ? (
                        <>
                            <p className="text-sm text-[#CFC8B8] mb-1">손익분기 회수율</p>
                            <p className="num text-3xl font-extrabold mb-1">액면의 {pct(r.breakEvenPct)}</p>
                            <p className="text-sm text-[#CFC8B8] mb-5">이 비율보다 많이 받아내야 이익입니다. 매수가는 액면의 {pct(r.pricePct)}입니다.</p>
                            <ResultRows rows={[
                                { label: '예상 회수액', value: wonText(r.recovery) },
                                { label: '총투입(매수가+비용)', value: wonText(digits(price) + digits(costs)) },
                                { label: '투입 대비 수익률', value: pct(r.roi) },
                                { label: '연 환산(단리)', value: r.annualized !== null ? pct(r.annualized) : '-' },
                                { label: '예상 손익', value: `${r.profit < 0 ? '−' : ''}${wonText(Math.abs(r.profit))}`, strong: true },
                            ]} />
                        </>
                    ) : (
                        <EmptyResult text="채권 액면과 매수 가격을 입력하면 바로 계산합니다." />
                    )
                }
            />
            <ToolGuide
                checkedAt={CALC_RULES_CHECKED_AT}
                how={
                    <>
                        <p>예상 회수액 = 채권 액면 × 예상 회수율입니다.</p>
                        <p>총투입 = 매수(입찰) 가격 + 회수 비용(소송·집행·추심 비용)이고, 예상 손익 = 예상 회수액 − 총투입입니다.</p>
                        <p>손익분기 회수율 = 총투입 ÷ 액면 × 100. 이 비율보다 많이 받아내야 본전이고, 투입 대비 수익률 = 예상 손익 ÷ 총투입 × 100입니다.</p>
                        <p>연 환산(단리) = 투입 대비 수익률 × 12 ÷ 회수까지 걸린 개월 수입니다.</p>
                    </>
                }
                basis={
                    <>
                        <p>
                            계산은 입력값에 대한 산술이며, 회수율은 공고와 채권 목록을 보고 이용자가 정하는 가정값입니다.
                            실제 회수 가능성은 채무자의 재산·소득, 담보·보증 유무, 소멸시효 진행, 이미 받은 판결 등에 따라 달라집니다.
                        </p>
                        <p>
                            채권을 양수하면 채권양도 사실을 채무자에게 통지(또는 승낙)해야 채무자에게 대항할 수 있습니다(민법 제450조). 통지는 보통 양도인인 파산관재인이 하며, 계약서에 방법이 적혀 있습니다.
                        </p>
                    </>
                }
                sources={[
                    { title: '국가법령정보센터 — 민법 제450조(지명채권양도의 대항요건)', href: 'https://www.law.go.kr/법령/민법' },
                    { title: '국가법령정보센터 — 민법 제162조(채권의 소멸시효)', href: 'https://www.law.go.kr/법령/민법' },
                    { title: '국가법령정보센터 — 민사집행법(강제집행 절차)', href: 'https://www.law.go.kr/법령/민사집행법' },
                ]}
                example={
                    <div className="border border-[#161616] bg-[#FAF7EC] p-5 text-sm leading-relaxed">
                        <p className="font-bold text-[#161616] mb-2">액면 1억 원 채권을 3,000만 원에 매수, 회수율 50%, 회수 비용 200만 원, 12개월</p>
                        <p>예상 회수액은 5,000만 원, 총투입은 3,200만 원, 예상 손익은 1,800만 원입니다.</p>
                        <p className="mt-2">투입 대비 수익률 56.25%, 손익분기 회수율 32%, 연 환산 56.25%입니다. 회수율이 32% 아래로 내려가면 손해가 됩니다.</p>
                    </div>
                }
                faq={[
                    { q: '회수율은 어떻게 짐작하나요?', a: '채무자의 현재 재산·소득, 담보·보증 여부, 소멸시효, 이미 받은 판결이 있는지에 따라 크게 다릅니다. 채권 목록과 관련 서류를 관재인에게 열람 요청해 확인한 뒤, 보수적인 회수율로 계산해 보세요.' },
                    { q: '채권을 사면 바로 받을 수 있나요?', a: '채권양도 사실을 채무자에게 통지해야 채무자에게 맞설 수 있습니다. 통지는 보통 양도인(파산관재인)이 하며, 계약서에 통지 방법이 적혀 있습니다.' },
                ]}
                excludes={[
                    '회수가 여러 번에 나눠 들어오는 경우의 시간가치(할인율)는 반영하지 않습니다.',
                    '채권 양수에 따른 세금·인지세는 넣지 않았습니다.',
                    '채무자의 지급 능력, 담보 실행 가능성, 소멸시효 완성 여부를 계산기가 판단하지 않습니다.',
                ]}
                related={[
                    { href: '/category/bonds', label: '채권·주식 공고 보기' },
                    { href: '/tools/round-cost', label: '회차별 총비용 비교' },
                    { href: '/tools/bid-deposit', label: '입찰보증금·잔금 계산기' },
                ]}
            />
        </div>
    );
}
