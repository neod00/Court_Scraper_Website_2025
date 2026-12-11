'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { houseTax, nonHouseTax } from '@/lib/acquisitionTax';
import { CALC_RULES_CHECKED_AT, parsePriceList, roundPrices } from '@/lib/calcRules';
import { Choice, Field, MoneyInput, NumberInput, Panels, EmptyResult, ToolHeader, digits, shortWonText, withComma } from '@/components/calc/CalcUI';
import ToolGuide from '@/components/calc/ToolGuide';

type Kind = 'house' | 'building' | 'farmland';

function RoundCost() {
    const params = useSearchParams();
    // 공고 상세의 회차표에서 넘어오면 ?prices=3949580,2764700,... 로 채운다.
    const initialList = params.get('prices') || '';
    const [mode, setMode] = useState<'list' | 'rate'>(initialList ? 'list' : 'rate');
    const [list, setList] = useState(initialList.split(',').filter(Boolean).map((n) => withComma(n)).join(' / '));
    const [first, setFirst] = useState('');
    const [rounds, setRounds] = useState('5');
    const [drop, setDrop] = useState('20');
    const [kind, setKind] = useState<Kind>(params.get('kind') === 'building' ? 'building' : 'house');
    const [extra, setExtra] = useState('');

    const prices = useMemo(() => {
        if (mode === 'list') return parsePriceList(list);
        const f = digits(first);
        const n = Math.min(20, Math.max(2, Number(rounds) || 0));
        return f > 0 ? roundPrices(f, n, Number(drop) || 0, 'rate') : null;
    }, [mode, list, first, rounds, drop]);

    const extraCost = digits(extra);
    const rows = prices?.map((p, i) => {
        const tax = kind === 'house' ? houseTax({ price: p, housesAfter: 1, regulated: false, over85: false }).total : nonHouseTax(p, kind).total;
        return { round: i + 1, price: p, tax, total: p + tax + extraCost, ratio: Math.round((p / prices[0]) * 100) };
    });

    return (
            <Panels
                input={
                    <>
                        <Field id="rc-mode" label="최저가 입력 방식">
                            <Choice label="최저가 입력 방식" value={mode} onChange={setMode} options={[{ value: 'list', label: '공고 금액 그대로' }, { value: 'rate', label: '인하율로 계산' }]} />
                        </Field>
                        {mode === 'list' ? (
                            <Field id="rc-list" label="회차별 최저입찰가" hint="공고 회차표의 금액을 순서대로 붙여 넣으세요. 쉼표·슬래시·줄바꿈 모두 됩니다.">
                                <textarea id="rc-list" value={list} onChange={(e) => setList(e.target.value)} rows={3} placeholder="3,949,580 / 2,764,700 / 1,935,290" className="w-full border border-[#161616] bg-[#FAF7EC] p-3 text-base num" />
                            </Field>
                        ) : (
                            <>
                                <Field id="rc-first" label="1회차 최저입찰가"><MoneyInput id="rc-first" value={first} onChange={setFirst} /></Field>
                                <div className="grid grid-cols-2 gap-3">
                                    <Field id="rc-rounds" label="회차 수"><NumberInput id="rc-rounds" value={rounds} onChange={setRounds} unit="회" /></Field>
                                    <Field id="rc-drop" label="회차당 인하율" hint="직전 회차 대비"><NumberInput id="rc-drop" value={drop} onChange={setDrop} unit="%" /></Field>
                                </div>
                            </>
                        )}
                        <Field id="rc-kind" label="물건 종류(취득세)" hint="주택은 1주택·비조정대상지역·85㎡ 이하 기준">
                            <Choice label="물건 종류" value={kind} onChange={setKind} options={[{ value: 'house', label: '주택' }, { value: 'building', label: '상가·토지' }, { value: 'farmland', label: '농지' }]} />
                        </Field>
                        <Field id="rc-extra" label="기타 비용 (명도·수리·등기 등)"><MoneyInput id="rc-extra" value={extra} onChange={setExtra} /></Field>
                    </>
                }
                result={
                    rows && rows.length >= 2 ? (
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm num">
                                <thead>
                                    <tr className="text-left text-[#CFC8B8] border-b border-[#FAF7EC]/30">
                                        <th scope="col" className="py-2 pr-2 font-semibold">회차</th>
                                        <th scope="col" className="py-2 px-2 font-semibold text-right">최저가</th>
                                        <th scope="col" className="py-2 px-2 font-semibold text-right">취득세 등</th>
                                        <th scope="col" className="py-2 pl-2 font-semibold text-right">총비용</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map((r) => (
                                        <tr key={r.round} className="border-b border-[#FAF7EC]/15">
                                            <td className="py-2 pr-2 font-bold">{r.round}회 <span className="font-normal text-[#CFC8B8]">{r.ratio}%</span></td>
                                            <td className="py-2 px-2 text-right">{shortWonText(r.price)}</td>
                                            <td className="py-2 px-2 text-right">{shortWonText(r.tax)}</td>
                                            <td className="py-2 pl-2 text-right font-extrabold">{shortWonText(r.total)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            <p className="mt-3 text-xs text-[#CFC8B8]">퍼센트는 1회차 최저가 대비입니다. 2회차 이후는 앞 회차가 유찰돼야 열립니다.</p>
                        </div>
                    ) : (
                        <EmptyResult text="회차별 금액을 넣거나 1회차 최저가와 인하율을 입력하세요." />
                    )
                }
            />

    );
}

export default function RoundCostPage() {
    // 계산기 패널만 useSearchParams 를 쓰므로 Suspense 안에 두고, 제목·설명·계산 방법은
    // 서버에서 미리 그려 검색엔진과 첫 방문자가 내용 없는 화면을 만나지 않게 한다.
    return (
        <div className="max-w-5xl mx-auto px-4 py-8">
            <ToolHeader
                title="회차별 총비용 비교"
                intro="회생·파산 매각 공고는 유찰될 때마다 최저입찰가가 내려갑니다. 회차마다 최저가에 취득세와 기타 비용을 더한 총비용을 나란히 놓고, 몇 회차에서 예산에 들어오는지 봅니다."
                checked={CALC_RULES_CHECKED_AT}
            />
            <Suspense fallback={<p className="border border-[#161616] bg-[#FAF7EC] p-6 text-sm leading-relaxed">계산기를 불러오는 중입니다. 회차별 최저입찰가와 기타 비용을 넣으면 총비용을 비교할 수 있습니다. 잠시 후에도 보이지 않으면 새로 고침해 주세요.</p>}>
                <RoundCost />
            </Suspense>
            <ToolGuide
                checkedAt={CALC_RULES_CHECKED_AT}
                how={
                    <>
                        <p>회차마다 그 회차 최저입찰가로 낙찰된다고 가정하고, 최저가에 취득세·지방교육세·농어촌특별세를 더한 뒤 기타 비용(명도·수리·등기 등)을 합쳐 총비용을 구합니다.</p>
                        <p>취득세는 <Link href="/tools/acquisition-tax" className="text-[#1F3D7A] underline">취득세 계산기</Link>와 같은 규칙을 씁니다. 주택은 1주택·비조정대상지역·85㎡ 이하 기준이고, 상가·토지는 4.6%, 농지는 3.4%입니다.</p>
                        <p>인하율로 계산할 때는 직전 회차 최저가에서 같은 비율을 계속 빼는 정률 인하입니다. 정액 인하나 다른 비율을 쓰는 공고도 있으므로, 가능하면 공고 회차표의 금액을 그대로 붙여 넣는 편이 정확합니다.</p>
                        <p>표시되는 퍼센트는 1회차 최저가 대비 비율입니다. 2회차 이후는 앞 회차가 유찰되어야 열립니다.</p>
                    </>
                }
                basis={
                    <>
                        <p>
                            취득세 부분은 지방세법 제11조와 농어촌특별세법 제5조, 지방교육세는 지방세법 제151조를 기준으로 한 취득세 계산 규칙을 그대로 씁니다.
                            회차별 최저입찰가와 인하 방식은 법령이 아니라 각 공고가 정하는 매각 조건이므로, 공고 원문(회차표)이 기준입니다.
                        </p>
                        <p>
                            공고 상세의 회차표에서 넘어오면 금액이 자동으로 채워집니다. 회차표를 읽지 못한 공고는 최저가와 인하율을 직접 넣어 비교해야 합니다.
                        </p>
                    </>
                }
                sources={[
                    { title: '국가법령정보센터 — 지방세법', href: 'https://www.law.go.kr/법령/지방세법' },
                    { title: '국가법령정보센터 — 농어촌특별세법', href: 'https://www.law.go.kr/법령/농어촌특별세법' },
                    { title: '/tools/acquisition-tax — 같은 세율 규칙의 취득세 계산기', href: '/tools/acquisition-tax' },
                ]}
                example={
                    <div className="border border-[#161616] bg-[#FAF7EC] p-5 text-sm leading-relaxed">
                        <p className="font-bold text-[#161616] mb-2">1회차 최저가 3,949,580원인 상가, 회차당 20% 인하</p>
                        <p>2회차 3,159,664원 · 3회차 2,527,731원 · 4회차 2,022,184원으로 내려갑니다.</p>
                        <p className="mt-2">취득세 등 4.6%와 기타 비용을 0원으로 두면 총비용은 1회차 413만 1,260원, 2회차 330만 5,007원, 3회차 264만 4,005원, 4회차 211만 5,203원입니다. 회차가 하나 내려갈 때마다 총비용이 약 62만~72만 원씩 줄어듭니다.</p>
                    </div>
                }
                faq={[
                    { q: '마지막 회차까지 기다리면 가장 싸게 살 수 있나요?', a: '앞 회차에서 누군가 낙찰받으면 뒤 회차는 열리지 않습니다. 법원은 낙찰 여부를 공개하지 않으므로 회차마다 관재인 사무실에 진행 여부를 확인해야 합니다.' },
                    { q: '최저가보다 높게 써야 하나요?', a: '최저입찰가 이상이면 응찰할 수 있고, 같은 회차에 여러 명이 응찰하면 가장 높은 금액이 낙찰됩니다. 경쟁이 예상되면 최저가보다 높게 쓰는 것이 일반적입니다.' },
                ]}
                excludes={[
                    '다주택 중과·조정대상지역·85㎡ 초과 농어촌특별세는 반영하지 않습니다(취득세 계산기에서 따로 확인).',
                    '부가가치세가 별도인 공고는 그 금액을 기타 비용에 넣어야 합니다.',
                    '앞 회차의 낙찰 여부, 입찰 경쟁, 유찰 가능성은 계산에 들어가지 않습니다.',
                ]}
                related={[
                    { href: '/tools/acquisition-tax', label: '취득세 계산기' },
                    { href: '/tools/bid-deposit', label: '입찰보증금·잔금 계산기' },
                    { href: '/tools/bid-calculator', label: '입찰가 계산기' },
                ]}
            />
        </div>
    );
}
