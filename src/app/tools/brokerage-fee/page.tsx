'use client';

import { useState } from 'react';
import { CALC_RULES_CHECKED_AT, brokerageFee, leaseAmount, type BrokerKind } from '@/lib/calcRules';
import { Choice, Field, MoneyInput, Panels, ResultRows, EmptyResult, ToolHeader, digits, wonText } from '@/components/calc/CalcUI';
import ToolGuide from '@/components/calc/ToolGuide';

type Deal = 'sale' | 'jeonse' | 'monthly';
type Target = 'house' | 'officetel' | 'other';

const SALE_TABLE = [
    ['5천만 원 미만', '0.6%', '25만 원'],
    ['5천만 ~ 2억 원 미만', '0.5%', '80만 원'],
    ['2억 ~ 9억 원 미만', '0.4%', '-'],
    ['9억 ~ 12억 원 미만', '0.5%', '-'],
    ['12억 ~ 15억 원 미만', '0.6%', '-'],
    ['15억 원 이상', '0.7%', '-'],
];
const LEASE_TABLE = [
    ['5천만 원 미만', '0.5%', '20만 원'],
    ['5천만 ~ 1억 원 미만', '0.4%', '30만 원'],
    ['1억 ~ 6억 원 미만', '0.3%', '-'],
    ['6억 ~ 12억 원 미만', '0.4%', '-'],
    ['12억 ~ 15억 원 미만', '0.5%', '-'],
    ['15억 원 이상', '0.6%', '-'],
];

export default function BrokerageFeePage() {
    const [target, setTarget] = useState<Target>('house');
    const [deal, setDeal] = useState<Deal>('sale');
    const [price, setPrice] = useState('');
    const [deposit, setDeposit] = useState('');
    const [monthly, setMonthly] = useState('');

    const amount = deal === 'monthly' ? leaseAmount(digits(deposit), digits(monthly)) : digits(price);
    const kind: BrokerKind = target === 'other' ? 'other'
        : target === 'officetel' ? (deal === 'sale' ? 'officetel_sale' : 'officetel_lease')
            : (deal === 'sale' ? 'house_sale' : 'house_lease');
    const r = amount > 0 ? brokerageFee(kind, amount) : null;

    return (
        <div className="max-w-5xl mx-auto px-4 py-8">
            <ToolHeader
                title="중개보수 계산기"
                intro="부동산을 사고팔거나 전세·월세로 내놓을 때 공인중개사에게 내는 중개보수의 법정 상한을 계산합니다. 관재인 매각으로 산 집을 되팔거나 임대할 때 미리 비용을 잡아 보세요."
                checked={CALC_RULES_CHECKED_AT}
            />
            <Panels
                input={
                    <>
                        <Field id="bf-target" label="중개대상물">
                            <Choice label="중개대상물" value={target} onChange={setTarget} options={[{ value: 'house', label: '주택' }, { value: 'officetel', label: '오피스텔' }, { value: 'other', label: '토지·상가 등' }]} />
                        </Field>
                        <Field id="bf-deal" label="거래 종류">
                            <Choice label="거래 종류" value={deal} onChange={setDeal} options={[{ value: 'sale', label: '매매' }, { value: 'jeonse', label: '전세' }, { value: 'monthly', label: '월세' }]} />
                        </Field>
                        {deal === 'monthly' ? (
                            <>
                                <Field id="bf-dep" label="보증금"><MoneyInput id="bf-dep" value={deposit} onChange={setDeposit} /></Field>
                                <Field id="bf-mon" label="월세"><MoneyInput id="bf-mon" value={monthly} onChange={setMonthly} /></Field>
                            </>
                        ) : (
                            <Field id="bf-price" label={deal === 'sale' ? '매매가' : '전세 보증금'}><MoneyInput id="bf-price" value={price} onChange={setPrice} /></Field>
                        )}
                    </>
                }
                result={
                    r ? (
                        <>
                            <p className="text-sm text-[#CFC8B8] mb-1">중개보수 상한 (부가세 별도)</p>
                            <p className="num text-3xl font-extrabold mb-5">{wonText(r.fee)}</p>
                            <ResultRows rows={[
                                { label: '거래금액', value: wonText(r.amount) },
                                { label: '상한 요율', value: `${r.rate}%` },
                                { label: '한도액', value: r.cap ? wonText(r.cap) : '없음' },
                                { label: '부가세 포함(일반과세 중개사)', value: wonText(r.fee + r.vat), strong: true },
                            ]} />
                            <p className="mt-4 text-xs text-[#CFC8B8] leading-relaxed">{r.note}</p>
                        </>
                    ) : (
                        <EmptyResult text="거래 금액을 입력하면 바로 계산합니다." />
                    )
                }
            />
            <ToolGuide
                checkedAt={CALC_RULES_CHECKED_AT}
                how={
                    <>
                        <p>거래금액을 먼저 정합니다. 매매·전세는 그 금액이고, 월세는 <strong>보증금 + 월세 × 100</strong>을 거래금액으로 봅니다. 그 값이 5천만 원 미만이면 <strong>보증금 + 월세 × 70</strong>으로 다시 계산합니다.</p>
                        <p>중개보수 상한 = 거래금액 × 구간별 상한 요율이며, 구간별 한도액이 있으면 그 금액을 넘지 않습니다. 일반과세 중개사라면 여기에 부가세 10%가 붙습니다.</p>
                        <p>상한 요율은 주택 매매·임대차 구간표, 전용 85㎡ 이하 주거용 오피스텔, 그 밖의 중개대상물(0.9% 이내 협의)로 나뉩니다.</p>
                        <div className="pt-2 grid grid-cols-1 md:grid-cols-2 gap-4">
                            {[{ title: '주택 매매·교환', rows: SALE_TABLE }, { title: '주택 임대차(전세·월세)', rows: LEASE_TABLE }].map((t) => (
                                <div key={t.title} className="border border-[#161616] bg-[#FAF7EC] overflow-x-auto">
                                    <table className="w-full text-sm">
                                        <caption className="text-left px-3 py-2 font-bold border-b border-[#161616]">{t.title} 상한 요율</caption>
                                        <thead><tr className="text-left text-xs"><th scope="col" className="px-3 py-2">거래금액</th><th scope="col" className="px-3 py-2">상한 요율</th><th scope="col" className="px-3 py-2">한도액</th></tr></thead>
                                        <tbody>{t.rows.map((r) => <tr key={r[0]} className="border-t border-[#C9C2B4]"><td className="px-3 py-2">{r[0]}</td><td className="px-3 py-2 num">{r[1]}</td><td className="px-3 py-2 num">{r[2]}</td></tr>)}</tbody>
                                    </table>
                                </div>
                            ))}
                        </div>
                    </>
                }
                basis={
                    <>
                        <p>
                            요율과 한도액은 공인중개사법 시행규칙 별표 1(2021년 10월 19일 시행)의 주택 중개보수 상한을 기준으로 정리했습니다.
                            시·도 조례가 같은 사항을 정할 수 있고, 실제 요율은 상한 안에서 중개사와 협의해 정합니다.
                        </p>
                        <p>
                            월세 거래금액을 보증금 + 월세 × 100(5천만 원 미만이면 × 70)으로 환산하는 것은 시행규칙 별표의 계산 방식입니다.
                        </p>
                    </>
                }
                sources={[
                    { title: '국가법령정보센터 — 공인중개사법 시행규칙 별표 1', href: 'https://www.law.go.kr/법령/공인중개사법시행규칙' },
                    { title: '국가법령정보센터 — 공인중개사법', href: 'https://www.law.go.kr/법령/공인중개사법' },
                ]}
                example={
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm leading-relaxed">
                        <div className="border border-[#161616] bg-[#FAF7EC] p-5">
                            <p className="font-bold text-[#161616] mb-2">주택 매매 6억 원</p>
                            <p>상한 요율 0.4%를 적용하면 중개보수 상한은 240만 원입니다. 일반과세 중개사라면 부가세 24만 원이 붙어 264만 원이 됩니다.</p>
                        </div>
                        <div className="border border-[#161616] bg-[#FAF7EC] p-5">
                            <p className="font-bold text-[#161616] mb-2">월세 보증금 1,000만 원 · 월 50만 원</p>
                            <p>거래금액은 1,000만 + 50만 × 100 = 6,000만 원입니다. 5천만 원 이상이므로 0.4% 구간이 적용되어 상한 24만 원, 부가세 포함 26만 4,000원입니다.</p>
                        </div>
                    </div>
                }
                faq={[
                    { q: '법원 경매나 관재인 매각으로 살 때도 중개보수를 내나요?', a: '낙찰받아 사는 과정에는 중개사가 끼지 않으므로 중개보수가 없습니다. 다만 입찰 대리나 컨설팅을 맡기면 별도 수수료가 생기고, 산 뒤 되팔거나 임대할 때는 이 계산기의 중개보수가 듭니다.' },
                    { q: '상한보다 적게 낼 수 있나요?', a: '표의 요율은 상한입니다. 실제 요율은 그 범위 안에서 중개사와 협의해 정하고, 중개대상물 확인·설명서에 적습니다.' },
                ]}
                excludes={[
                    '시·도 조례가 시행규칙과 다르게 정한 경우는 반영하지 않습니다.',
                    '간이과세자 중개사의 부가세율 차이는 반영하지 않습니다.',
                    '법무사 보수, 등기 비용, 세금은 포함하지 않습니다.',
                ]}
                related={[
                    { href: '/tools/roi-calculator', label: '매도·임대 손익 계산기' },
                    { href: '/tools/acquisition-tax', label: '취득세 계산기' },
                    { href: '/tools/loan', label: '대출 이자·상환 계산기' },
                ]}
            />
        </div>
    );
}
