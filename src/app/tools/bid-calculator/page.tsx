'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
    RULES_CHECKED_AT,
    houseTax,
    maxBidWithinBudget,
    nonHouseTax,
    vehicleTax,
    type VehicleKind,
    type VehicleUse,
} from '@/lib/acquisitionTax';
import ToolGuide from '@/components/calc/ToolGuide';

type PropertyType = 'house' | 'building' | 'farmland';

const formatNumber = (value: string) => {
    const num = value.replace(/[^0-9]/g, '');
    return num ? parseInt(num, 10).toLocaleString('ko-KR') : '';
};
const parseNumber = (value: string) => parseInt(value.replace(/,/g, ''), 10) || 0;
const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`;
const pct = (a: number, b: number) => (b > 0 ? `${((a / b) * 100).toFixed(1)}%` : '-');

function MoneyField({ id, label, hint, value, onChange }: { id: string; label: string; hint?: string; value: string; onChange: (v: string) => void }) {
    return (
        <div>
            <label htmlFor={id} className="block text-sm font-medium text-[#2E2B27] mb-1">{label}</label>
            {hint && <p className="text-xs text-[#57534E] mb-1.5">{hint}</p>}
            <div className="relative">
                <input
                    id={id}
                    type="text"
                    inputMode="numeric"
                    value={value}
                    onChange={(e) => onChange(formatNumber(e.target.value))}
                    placeholder="0"
                    className="w-full px-4 py-2.5 pr-12 border border-[#161616] rounded-none focus:ring-2 focus:ring-[#161616] text-right"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[#57534E]">원</span>
            </div>
        </div>
    );
}

function Toggle<T extends string | number | boolean>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
    return (
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
            {options.map((o) => (
                <button
                    key={String(o.value)}
                    type="button"
                    aria-pressed={value === o.value}
                    onClick={() => onChange(o.value)}
                    className={`py-2 px-2 rounded-none text-sm font-medium border transition-colors ${value === o.value ? 'bg-[#161616] text-white border-[#161616]' : 'bg-[#FAF7EC] text-[#2E2B27] border-[#161616] hover:border-[#161616]'}`}
                >
                    {o.label}
                </button>
            ))}
        </div>
    );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
    return (
        <div className="flex justify-between gap-4">
            <dt className="text-[#CFC8B8]">{label}</dt>
            <dd className={strong ? 'font-bold' : 'font-medium'}>{value}</dd>
        </div>
    );
}

export default function BidCalculatorPage() {
    const [activeTab, setActiveTab] = useState<'property' | 'vehicle'>('property');

    // 부동산
    const [propertyType, setPropertyType] = useState<PropertyType>('house');
    const [appraisedValue, setAppraisedValue] = useState('');
    const [minimumBid, setMinimumBid] = useState('');
    const [marketPrice, setMarketPrice] = useState('');
    const [repairCost, setRepairCost] = useState('');
    const [otherCost, setOtherCost] = useState('');
    const [housesAfter, setHousesAfter] = useState(1);
    const [regulated, setRegulated] = useState(false);
    const [over85, setOver85] = useState(false);
    const [targetProfit, setTargetProfit] = useState(15);

    // 차량
    const [vehicleKind, setVehicleKind] = useState<VehicleKind>('passenger');
    const [vehicleUse, setVehicleUse] = useState<VehicleUse>('personal');
    const [vehicleMarket, setVehicleMarket] = useState('');
    const [vehicleMinimum, setVehicleMinimum] = useState('');
    const [vehicleRepair, setVehicleRepair] = useState('');
    const [vehicleOther, setVehicleOther] = useState('');
    const [targetDiscount, setTargetDiscount] = useState(15);

    const propertyResult = useMemo(() => {
        const appraised = parseNumber(appraisedValue);
        const minimum = parseNumber(minimumBid);
        const market = parseNumber(marketPrice) || appraised;
        const extra = parseNumber(repairCost) + parseNumber(otherCost);
        if (!market) return null;

        const taxOf = (price: number) =>
            propertyType === 'house'
                ? houseTax({ price, housesAfter, regulated, over85 }).total
                : nonHouseTax(price, propertyType).total;

        // 총 투입(낙찰가 + 세금 + 비용) × (1 + 목표 이익률) = 예상 매도가 가 되는 낙찰가
        const budget = market / (1 + targetProfit / 100) - extra;
        const maxBid = maxBidWithinBudget(budget, taxOf);
        const belowMinimum = minimum > 0 && maxBid < minimum;
        const bid = belowMinimum ? minimum : maxBid;
        const tax = taxOf(bid);
        const invest = bid + tax + extra;
        const profit = market - invest;
        return { appraised, minimum, market, extra, maxBid, bid, tax, invest, profit, belowMinimum };
    }, [appraisedValue, minimumBid, marketPrice, repairCost, otherCost, propertyType, housesAfter, regulated, over85, targetProfit]);

    const vehicleResult = useMemo(() => {
        const market = parseNumber(vehicleMarket);
        const minimum = parseNumber(vehicleMinimum);
        const extra = parseNumber(vehicleRepair) + parseNumber(vehicleOther);
        if (!market) return null;
        const taxOf = (price: number) => vehicleTax(price, vehicleKind, vehicleUse).tax;
        // 총 투입이 시세보다 목표 할인율만큼 낮아지는 낙찰가
        const budget = market * (1 - targetDiscount / 100) - extra;
        const maxBid = maxBidWithinBudget(budget, taxOf);
        const belowMinimum = minimum > 0 && maxBid < minimum;
        const bid = belowMinimum ? minimum : maxBid;
        const tax = taxOf(bid);
        const invest = bid + tax + extra;
        return { market, minimum, extra, maxBid, bid, tax, invest, saving: market - invest, belowMinimum };
    }, [vehicleMarket, vehicleMinimum, vehicleRepair, vehicleOther, vehicleKind, vehicleUse, targetDiscount]);

    return (
        <div className="max-w-4xl mx-auto px-4 py-8">
            <nav className="flex items-center gap-2 text-sm text-[#57534E] mb-8" aria-label="breadcrumb">
                <Link href="/" className="hover:text-[#1F3D7A]">홈</Link>
                <span>/</span>
                <Link href="/tools" className="hover:text-[#1F3D7A]">계산기</Link>
                <span>/</span>
                <span className="text-[#161616] font-medium">입찰가 계산기</span>
            </nav>

            <header className="mb-8">
                <h1 className="text-3xl font-bold text-[#161616]">입찰가 계산기</h1>
                <p className="text-[#3A3A3A] mt-2 leading-relaxed">
                    예상 매도가와 목표 이익률을 넣으면 취득세와 수리·명도 비용을 빼고 써낼 수 있는 입찰가 상한을 거꾸로 계산합니다.
                    회차마다 최저입찰가가 내려가는 회생·파산 매각 공고에서 몇 회차부터 조건이 맞는지 가늠할 때 씁니다.
                </p>
            </header>

            <div className="flex border-b border-[#161616] mb-8" role="tablist">
                {(['property', 'vehicle'] as const).map((tab) => (
                    <button
                        key={tab}
                        type="button"
                        role="tab"
                        aria-selected={activeTab === tab}
                        onClick={() => setActiveTab(tab)}
                        className={`px-6 py-3 font-medium text-sm border-b-2 transition-colors ${activeTab === tab ? 'border-[#161616] text-[#1F3D7A]' : 'border-transparent text-[#57534E] hover:text-[#2E2B27]'}`}
                    >
                        {tab === 'property' ? '부동산' : '차량'}
                    </button>
                ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div className="bg-[#FAF7EC] rounded-none border border-[#C9C2B4] p-6 space-y-5">
                    {activeTab === 'property' ? (
                        <>
                            <div>
                                <p className="block text-sm font-medium text-[#2E2B27] mb-2">물건 종류</p>
                                <Toggle value={propertyType} onChange={setPropertyType} options={[{ value: 'house', label: '주택' }, { value: 'building', label: '상가·토지' }, { value: 'farmland', label: '농지' }]} />
                            </div>
                            <MoneyField id="bc-market" label="예상 매도가 (시세)" hint="비워 두면 감정가를 시세로 씁니다." value={marketPrice} onChange={setMarketPrice} />
                            <div className="grid grid-cols-2 gap-3">
                                <MoneyField id="bc-appraised" label="감정가" value={appraisedValue} onChange={setAppraisedValue} />
                                <MoneyField id="bc-min" label="현재 최저입찰가" value={minimumBid} onChange={setMinimumBid} />
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <MoneyField id="bc-repair" label="수리비" value={repairCost} onChange={setRepairCost} />
                                <MoneyField id="bc-other" label="명도·기타 비용" value={otherCost} onChange={setOtherCost} />
                            </div>
                            {propertyType === 'house' && (
                                <>
                                    <div>
                                        <p className="block text-sm font-medium text-[#2E2B27] mb-2">취득 후 세대 주택 수</p>
                                        <Toggle value={housesAfter} onChange={setHousesAfter} options={[{ value: 1, label: '1주택' }, { value: 2, label: '2주택' }, { value: 3, label: '3주택' }, { value: 4, label: '4+' }]} />
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <Toggle value={regulated} onChange={setRegulated} options={[{ value: false, label: '비조정' }, { value: true, label: '조정지역' }]} />
                                        <Toggle value={over85} onChange={setOver85} options={[{ value: false, label: '85㎡ 이하' }, { value: true, label: '85㎡ 초과' }]} />
                                    </div>
                                </>
                            )}
                            <div>
                                <label htmlFor="bc-profit" className="block text-sm font-medium text-[#2E2B27] mb-2">
                                    목표 이익률: <span className="text-[#1F3D7A] font-bold">{targetProfit}%</span>
                                </label>
                                <input id="bc-profit" type="range" min={0} max={50} step={1} value={targetProfit} onChange={(e) => setTargetProfit(Number(e.target.value))} className="w-full accent-[#161616]" />
                                <div className="flex justify-between text-xs text-[#6B655C]"><span>0% (손익분기)</span><span>50%</span></div>
                            </div>
                        </>
                    ) : (
                        <>
                            <div>
                                <p className="block text-sm font-medium text-[#2E2B27] mb-2">차종</p>
                                <Toggle value={vehicleKind} onChange={setVehicleKind} options={[{ value: 'light', label: '경차' }, { value: 'passenger', label: '승용차' }, { value: 'van_truck', label: '승합·화물' }]} />
                            </div>
                            <div>
                                <p className="block text-sm font-medium text-[#2E2B27] mb-2">용도</p>
                                <Toggle value={vehicleUse} onChange={setVehicleUse} options={[{ value: 'personal', label: '비영업용' }, { value: 'business', label: '영업용' }]} />
                            </div>
                            <MoneyField id="bc-vmarket" label="중고차 시세" hint="같은 연식·주행거리 매물의 시세를 직접 조사해 넣으세요." value={vehicleMarket} onChange={setVehicleMarket} />
                            <MoneyField id="bc-vmin" label="현재 최저입찰가" value={vehicleMinimum} onChange={setVehicleMinimum} />
                            <div className="grid grid-cols-2 gap-3">
                                <MoneyField id="bc-vrepair" label="수리비" value={vehicleRepair} onChange={setVehicleRepair} />
                                <MoneyField id="bc-vother" label="이전·탁송 등" value={vehicleOther} onChange={setVehicleOther} />
                            </div>
                            <div>
                                <label htmlFor="bc-disc" className="block text-sm font-medium text-[#2E2B27] mb-2">
                                    시세 대비 목표 절감률: <span className="text-[#1F3D7A] font-bold">{targetDiscount}%</span>
                                </label>
                                <input id="bc-disc" type="range" min={0} max={40} step={1} value={targetDiscount} onChange={(e) => setTargetDiscount(Number(e.target.value))} className="w-full accent-[#161616]" />
                                <div className="flex justify-between text-xs text-[#6B655C]"><span>0%</span><span>40%</span></div>
                            </div>
                        </>
                    )}
                </div>

                <div className="bg-[#161616] rounded-none p-6 text-white" aria-live="polite">
                    <h2 className="text-lg font-bold mb-6">계산 결과</h2>
                    {activeTab === 'property' && propertyResult ? (
                        <div className="space-y-4">
                            <div className="bg-white/10 rounded-none p-4">
                                <div className="text-[#CFC8B8] text-sm">입찰가 상한</div>
                                <div className="text-3xl font-bold">{propertyResult.maxBid > 0 ? won(propertyResult.maxBid) : '조건 불충족'}</div>
                                <div className="text-[#CFC8B8] text-xs mt-1">
                                    감정가 대비 {pct(propertyResult.maxBid, propertyResult.appraised)} · 최저입찰가 대비 {pct(propertyResult.maxBid, propertyResult.minimum)}
                                </div>
                            </div>
                            {propertyResult.belowMinimum && (
                                <p className="rounded-none bg-[#161616] border border-amber-200/40 px-3 py-2 text-sm">
                                    목표 이익률로는 현재 최저입찰가보다 낮게 써야 합니다. 아래는 최저입찰가로 낙찰받을 때의 결과입니다.
                                </p>
                            )}
                            <dl className="space-y-3">
                                <Row label="계산한 낙찰가" value={won(propertyResult.bid)} />
                                <Row label="취득세 합계" value={won(propertyResult.tax)} />
                                <Row label="수리·명도·기타" value={won(propertyResult.extra)} />
                                <Row label="총 투입" value={won(propertyResult.invest)} strong />
                            </dl>
                            <div className="border-t border-white/20 pt-4 flex justify-between items-center">
                                <span>예상 차익</span>
                                <span className="text-2xl font-bold">{won(propertyResult.profit)}</span>
                            </div>
                            <p className="text-xs text-[#CFC8B8] text-right">총 투입 대비 {pct(propertyResult.profit, propertyResult.invest)}</p>
                        </div>
                    ) : activeTab === 'vehicle' && vehicleResult ? (
                        <div className="space-y-4">
                            <div className="bg-white/10 rounded-none p-4">
                                <div className="text-[#CFC8B8] text-sm">입찰가 상한</div>
                                <div className="text-3xl font-bold">{vehicleResult.maxBid > 0 ? won(vehicleResult.maxBid) : '조건 불충족'}</div>
                                <div className="text-[#CFC8B8] text-xs mt-1">시세 대비 {pct(vehicleResult.maxBid, vehicleResult.market)}</div>
                            </div>
                            {vehicleResult.belowMinimum && (
                                <p className="rounded-none bg-[#161616] border border-amber-200/40 px-3 py-2 text-sm">
                                    목표 절감률로는 현재 최저입찰가보다 낮게 써야 합니다. 아래는 최저입찰가로 낙찰받을 때의 결과입니다.
                                </p>
                            )}
                            <dl className="space-y-3">
                                <Row label="계산한 낙찰가" value={won(vehicleResult.bid)} />
                                <Row label="취득세" value={won(vehicleResult.tax)} />
                                <Row label="수리·이전 등" value={won(vehicleResult.extra)} />
                                <Row label="총 투입" value={won(vehicleResult.invest)} strong />
                            </dl>
                            <div className="border-t border-white/20 pt-4 flex justify-between items-center">
                                <span>시세 대비 절감</span>
                                <span className="text-2xl font-bold">{won(vehicleResult.saving)}</span>
                            </div>
                        </div>
                    ) : (
                        <p className="text-center text-[#CFC8B8] py-12">
                            {activeTab === 'property' ? '예상 매도가나 감정가를 입력하면 바로 계산합니다.' : '중고차 시세를 입력하면 바로 계산합니다.'}
                        </p>
                    )}
                </div>
            </div>

            <ToolGuide
                checkedAt={RULES_CHECKED_AT}
                how={
                    <>
                        <ol className="list-decimal pl-5 space-y-2">
                            <li>예상 매도가를 (1 + 목표 이익률)로 나눠 쓸 수 있는 총 투입 한도를 구합니다.</li>
                            <li>한도에서 수리비와 명도·기타 비용을 뺍니다.</li>
                            <li>남은 금액 안에서 ‘낙찰가 + 그 낙찰가에 붙는 취득세’가 한도를 넘지 않는 가장 높은 낙찰가를 찾습니다. 주택은 가격 구간마다 세율이 달라 한 번에 나누지 않고 반복 계산한 뒤 만 원 단위로 내립니다.</li>
                            <li>차량 탭은 같은 방식으로 ‘중고차 시세 × (1 − 목표 절감률) − 비용’을 한도로 삼아 취득세를 포함한 입찰가 상한을 구합니다.</li>
                        </ol>
                        <p>
                            회생·파산 매각 공고는 유찰될 때마다 최저입찰가를 일정 비율로 낮추는 경우가 많습니다.
                            공고 상세의 회차별 최저입찰가 표에서 각 회차 금액을 현재 최저입찰가 칸에 넣어 보면, 입찰가 상한이 최저입찰가보다 높아지는 첫 회차를 찾을 수 있습니다.
                            다만 앞 회차에서 다른 사람이 낙찰받으면 다음 회차는 열리지 않습니다.
                        </p>
                    </>
                }
                basis={
                    <>
                        <p>
                            취득세는 <Link href="/tools/acquisition-tax" className="text-[#1F3D7A] underline">취득세 계산기</Link>와 같은 규칙(지방세법 제11조·제12조, 농어촌특별세법 제5조, 지방세특례제한법 제67조)을 씁니다.
                            목표 이익률·절감률, 시세, 수리비, 명도 비용은 정해진 값이 아니라 이용자가 직접 넣는 가정값입니다. 계산기는 이 가정이 그대로 실현된다는 전제에서 역산만 합니다.
                        </p>
                        <p>
                            반복 계산으로 입찰가 상한을 찾는 이유는 주택 취득세율이 6억·9억 원 경계에서 달라지기 때문입니다.
                            입찰가가 경계를 넘으면 세율이 올라 상한이 다시 내려갈 수 있어, 한 번의 나눗셈으로는 정확한 값이 나오지 않습니다.
                        </p>
                    </>
                }
                sources={[
                    { title: '국가법령정보센터 — 지방세법', href: 'https://www.law.go.kr/법령/지방세법' },
                    { title: '국가법령정보센터 — 지방세특례제한법', href: 'https://www.law.go.kr/법령/지방세특례제한법' },
                    { title: '위택스 — 지방세 안내', href: 'https://www.wetax.go.kr' },
                    { title: '/tools/acquisition-tax — 같은 세율 규칙의 취득세 계산기', href: '/tools/acquisition-tax' },
                ]}
                example={
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm leading-relaxed">
                        <div className="border border-[#161616] bg-[#FAF7EC] p-5">
                            <p className="font-bold text-[#161616] mb-2">부동산: 시세 3억 원, 목표 이익률 15%</p>
                            <p>총 투입 한도는 3억 ÷ 1.15 = 2억 5,586만 9,565원이고, 여기서 수리비 300만 원과 명도비 200만 원(합계 500만 원)을 빼면 2억 5,086만 9,565원입니다.</p>
                            <p className="mt-2">이 한도 안에서 취득세(1주택 비조정·85㎡ 이하, 총 1.1%)를 포함한 입찰가 상한은 <strong>2억 5,308만 원</strong>입니다. 이때 취득세는 278만 3,880원, 총투입은 2억 6,086만 3,880원, 시세와의 차이는 3,913만 6,120원(총투입 대비 15.0%)입니다.</p>
                        </div>
                        <div className="border border-[#161616] bg-[#FAF7EC] p-5">
                            <p className="font-bold text-[#161616] mb-2">차량: 시세 1,500만 원, 목표 절감률 15%</p>
                            <p>한도는 1,500만 × 0.85 = 1,275만 원입니다. 비영업용 승용차 취득세 7%를 포함한 입찰가 상한은 <strong>1,191만 원</strong>, 취득세는 83만 3,700원입니다.</p>
                            <p className="mt-2">수리·탁송비를 넣지 않았을 때 총투입 1,274만 3,700원으로 시세보다 225만 6,300원 낮습니다. 실제로는 수리비와 이전비가 붙으므로 그만큼 상한이 내려갑니다.</p>
                        </div>
                    </div>
                }
                faq={[
                    { q: '감정가를 시세로 넣어도 되나요?', a: '감정가는 감정평가서 작성 시점의 추정가이고 실제 매도가와 다를 수 있습니다. 시세 칸을 비우면 감정가를 시세로 쓰지만, 매도 계획이 있다면 같은 단지·연식의 최근 실거래나 매물가를 직접 확인해 넣는 편이 낫습니다.' },
                    { q: '입찰가 상한보다 높게 쓰면 어떻게 되나요?', a: '낙찰되면 목표한 이익률에 못 미치거나 손실이 날 수 있다는 뜻입니다. 상한은 ‘이 가격을 넘으면 목표가 깨진다’는 기준선일 뿐, 그 가격에 낙찰된다는 보장이 아닙니다.' },
                    { q: '결과가 만 원 단위로 떨어지는 이유는 무엇인가요?', a: '입찰서에 쓰는 금액을 만 원 단위로 정리하기 위해 계산 결과를 만 원 미만에서 버립니다. 공고가 원 단위 입찰을 요구하면 그 값을 그대로 쓰면 됩니다.' },
                ]}
                excludes={[
                    '시세, 수리비, 명도 비용은 직접 조사한 값을 넣어야 하며, 결과는 그 값이 그대로 실현된다는 가정입니다.',
                    '양도소득세, 보유세, 대출 이자, 중개보수, 등기비용은 넣지 않았습니다.',
                    '권리관계, 점유자, 체납·압류, 매각 조건의 해석은 계산기의 판단 범위가 아닙니다.',
                ]}
                related={[
                    { href: '/tools/acquisition-tax', label: '취득세 계산기' },
                    { href: '/tools/round-cost', label: '회차별 총비용 비교' },
                    { href: '/tools/roi-calculator', label: '매도·임대 손익 계산기' },
                ]}
            />

            <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/tools/acquisition-tax" className="inline-flex items-center gap-2 bg-[#E9E4D8] text-[#2E2B27] px-5 py-3 rounded-none font-medium hover:bg-[#DCD6C8]">취득세 계산기 →</Link>
                <Link href="/tools/roi-calculator" className="inline-flex items-center gap-2 bg-[#E9E4D8] text-[#2E2B27] px-5 py-3 rounded-none font-medium hover:bg-[#DCD6C8]">매도·임대 손익 계산기 →</Link>
            </div>
        </div>
    );
}
