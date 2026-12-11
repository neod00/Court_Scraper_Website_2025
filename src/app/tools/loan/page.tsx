'use client';

import { useState } from 'react';
import { CALC_RULES_CHECKED_AT, loanSchedule, type LoanMethod } from '@/lib/calcRules';
import { Choice, Field, MoneyInput, NumberInput, Panels, ResultRows, EmptyResult, ToolHeader, digits, wonText } from '@/components/calc/CalcUI';
import ToolGuide from '@/components/calc/ToolGuide';

export default function LoanPage() {
    const [principal, setPrincipal] = useState('');
    const [rate, setRate] = useState('4.5');
    const [years, setYears] = useState('30');
    const [grace, setGrace] = useState('0');
    const [method, setMethod] = useState<LoanMethod>('annuity');
    const [showAll, setShowAll] = useState(false);

    const months = Math.min(600, Math.round((Number(years) || 0) * 12));
    const r = loanSchedule(digits(principal), Number(rate) || 0, months, method, Math.round((Number(grace) || 0) * 12));
    const rows = r ? (showAll ? r.rows : r.rows.slice(0, 12)) : [];

    return (
        <div className="max-w-5xl mx-auto px-4 py-8">
            <ToolHeader
                title="대출 이자·상환 계산기"
                intro="잔금을 대출로 낼 때 상환 방식(원리금균등·원금균등·만기일시)에 따라 매달 내는 돈과 전체 이자를 계산합니다. 거치기간도 넣을 수 있습니다."
                checked={CALC_RULES_CHECKED_AT}
            />
            <Panels
                input={
                    <>
                        <Field id="ln-p" label="대출 원금"><MoneyInput id="ln-p" value={principal} onChange={setPrincipal} /></Field>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                            <Field id="ln-r" label="연 금리"><NumberInput id="ln-r" value={rate} onChange={setRate} unit="%" /></Field>
                            <Field id="ln-y" label="기간"><NumberInput id="ln-y" value={years} onChange={setYears} unit="년" /></Field>
                            <Field id="ln-g" label="거치"><NumberInput id="ln-g" value={grace} onChange={setGrace} unit="년" /></Field>
                        </div>
                        <Field id="ln-m" label="상환 방식">
                            <Choice label="상환 방식" value={method} onChange={setMethod} options={[{ value: 'annuity', label: '원리금균등' }, { value: 'equal_principal', label: '원금균등' }, { value: 'bullet', label: '만기일시' }]} />
                        </Field>
                    </>
                }
                result={
                    r ? (
                        <>
                            <p className="text-sm text-[#CFC8B8] mb-1">첫 달 납입액</p>
                            <p className="num text-3xl font-extrabold mb-5">{wonText(r.firstPayment)}</p>
                            <ResultRows rows={[
                                { label: '가장 많이 내는 달', value: wonText(r.maxPayment) },
                                { label: '총이자', value: wonText(r.totalInterest) },
                                { label: '총상환액', value: wonText(r.totalPayment), strong: true },
                            ]} />
                        </>
                    ) : (
                        <EmptyResult text="대출 원금과 기간을 입력하면 바로 계산합니다." />
                    )
                }
            />
            {r && (
                <section aria-labelledby="schedule" className="mt-8">
                    <h2 id="schedule" className="text-xl font-extrabold tracking-[-0.04em] pb-2 mb-3 border-b-2 border-[#161616]">월별 상환표</h2>
                    <div className="overflow-x-auto border border-[#161616] bg-[#FAF7EC]">
                        <table className="w-full text-sm num">
                            <thead><tr className="text-left text-xs"><th scope="col" className="px-3 py-2">회차</th><th scope="col" className="px-3 py-2 text-right">납입액</th><th scope="col" className="px-3 py-2 text-right">원금</th><th scope="col" className="px-3 py-2 text-right">이자</th><th scope="col" className="px-3 py-2 text-right">남은 원금</th></tr></thead>
                            <tbody>
                                {rows.map((x) => (
                                    <tr key={x.month} className="border-t border-[#C9C2B4]">
                                        <td className="px-3 py-1.5">{x.month}</td>
                                        <td className="px-3 py-1.5 text-right font-bold">{x.payment.toLocaleString('ko-KR')}</td>
                                        <td className="px-3 py-1.5 text-right">{x.principal.toLocaleString('ko-KR')}</td>
                                        <td className="px-3 py-1.5 text-right">{x.interest.toLocaleString('ko-KR')}</td>
                                        <td className="px-3 py-1.5 text-right">{x.balance.toLocaleString('ko-KR')}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    {r.rows.length > 12 && (
                        <button type="button" onClick={() => setShowAll((v) => !v)} className="mt-3 min-h-11 px-4 border border-[#161616] bg-[#FAF7EC] text-sm font-bold hover:bg-[#161616] hover:text-[#FAF7EC]">
                            {showAll ? '처음 12개월만 보기' : `전체 ${r.rows.length}개월 보기`}
                        </button>
                    )}
                </section>
            )}
            <ToolGuide
                checkedAt={CALC_RULES_CHECKED_AT}
                how={
                    <>
                        <p className="font-bold text-[#161616]">원리금균등</p>
                        <p>매달 같은 금액을 냅니다. 월 납입액 = 원금 × 월이율 × (1 + 월이율)^개월 ÷ ((1 + 월이율)^개월 − 1). 처음에는 이자 비중이 크고 갈수록 원금 비중이 커집니다.</p>
                        <p className="font-bold text-[#161616]">원금균등</p>
                        <p>매달 같은 원금(원금 ÷ 개월)에 남은 원금의 이자를 더해 냅니다. 첫 달 부담이 가장 크고 점점 줄며, 총이자는 원리금균등보다 적습니다.</p>
                        <p className="font-bold text-[#161616]">만기일시</p>
                        <p>기간 동안 이자만 내고 마지막 달에 원금을 한 번에 갚습니다. 월 납입액은 가장 적지만 총이자는 가장 큽니다.</p>
                        <p>월이율 = 연이율 ÷ 12이고, 이자는 그 달 초의 남은 원금에 월이율을 곱해 구합니다. 거치기간에는 이자만 내고, 거치가 끝난 뒤 남은 기간에 선택한 방식으로 원금을 갚습니다.</p>
                    </>
                }
                basis={
                    <>
                        <p>
                            상환액은 위 산식에 따른 산술 계산이며, 금리는 이용자가 입력한 값이 만기까지 그대로 유지된다고 가정합니다.
                            실제 금융기관 상환액은 일할 계산, 중도상환, 금리 변동에 따라 달라지므로 대출 약정서와 은행 상환계획표가 기준입니다.
                        </p>
                        <p>
                            감정가·최저입찰가와 대출 가능 금액은 별개입니다. 관재인 매각 물건의 담보대출은 소유권 이전 시점과 권리관계에 따라 금융기관이 판단하므로, 잔금 기한 안에 실행 가능한지 먼저 확인해야 합니다.
                        </p>
                    </>
                }
                sources={[
                    { title: '국가법령정보센터 — 민사집행법 제144조(매각대금 지급 뒤의 조치)', href: 'https://www.law.go.kr/법령/민사집행법' },
                    { title: '/tools/bid-deposit — 입찰보증금·잔금 계산기', href: '/tools/bid-deposit' },
                ]}
                example={
                    <div className="border border-[#161616] bg-[#FAF7EC] p-5 text-sm leading-relaxed">
                        <p className="font-bold text-[#161616] mb-2">1억 원을 연 4.5%로 20년(240개월) 상환</p>
                        <p>원리금균등이면 월 632,649원씩, 총상환액 1억 5,183만 5,760원, 총이자 5,183만 5,857원입니다.</p>
                        <p className="mt-2">원금균등이면 첫 달 791,667원에서 시작해 매달 줄어들고, 총이자는 4,518만 7,440원으로 원리금균등보다 약 665만 원 적습니다. 만기일시는 월 375,000원(이자)만 내다가 마지막에 1억 원을 갚으며 총이자는 9,000만 원입니다.</p>
                    </div>
                }
                faq={[
                    { q: '관재인 매각 물건도 담보대출이 되나요?', a: '소유권 이전 전후 시점, 물건 상태, 권리관계에 따라 금융기관 판단이 다릅니다. 잔금 기한이 짧은 공고가 많으므로 입찰 전에 대출 가능 여부와 실행 일정을 먼저 확인하세요.' },
                    { q: '금리가 바뀌는 변동금리도 계산되나요?', a: '이 계산기는 입력한 금리가 끝까지 유지된다고 가정합니다. 변동금리는 금리를 바꿔 가며 여러 번 계산해 범위를 보세요.' },
                ]}
                excludes={[
                    '중도상환수수료, 인지세, 보증료 등 부대비용은 넣지 않았습니다.',
                    '거치기간 이후 금리 변동, 상환 유예, 일할 계산 차이는 반영하지 않습니다.',
                    '실제 상환액은 금융기관의 계산 방식에 따라 몇 원 달라질 수 있습니다.',
                ]}
                related={[
                    { href: '/tools/bid-deposit', label: '입찰보증금·잔금 계산기' },
                    { href: '/tools/roi-calculator', label: '매도·임대 손익 계산기' },
                    { href: '/tools/acquisition-tax', label: '취득세 계산기' },
                ]}
            />
        </div>
    );
}
