'use client';

import { useState } from 'react';
import Link from 'next/link';
import { RULES_CHECKED_AT, bondCost, vehicleTax, type VehicleKind, type VehicleUse } from '@/lib/acquisitionTax';
import ToolGuide from '@/components/calc/ToolGuide';

const formatNumber = (value: string) => {
    const num = value.replace(/[^0-9]/g, '');
    return num ? parseInt(num, 10).toLocaleString('ko-KR') : '';
};
const parseNumber = (value: string) => parseInt(value.replace(/,/g, ''), 10) || 0;
const parsePct = (value: string) => {
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : 0;
};
const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`;

const KINDS: { value: VehicleKind; label: string; hint: string }[] = [
    { value: 'light', label: '경차', hint: '1,000cc 미만' },
    { value: 'passenger', label: '승용차', hint: '경차 외' },
    { value: 'van_truck', label: '승합·화물', hint: '승합차·트럭' },
];

const FAQ = [
    {
        q: '공채 매입률은 어디서 확인하나요?',
        a: '자동차를 등록할 때 사는 지역개발채권·도시철도채권의 매입 비율은 시·도 조례로 정하며 차종과 배기량, 신규·이전 등록 여부에 따라 다릅니다. 등록할 시·도의 차량등록사업소나 위택스 안내에서 비율을 확인해 입력하세요. 면제 대상이면 0을 넣습니다.',
    },
    {
        q: '공채 할인율은 무엇인가요?',
        a: '대부분 공채를 사자마자 은행에 되팔고 그 차액만 부담합니다. 할인율은 액면 대비 손실 비율이며 채권 금리에 따라 매일 바뀝니다. 등록 당일 은행 창구나 등록사업소에서 알려 줍니다.',
    },
    {
        q: '법원 매각 차량에 붙은 압류와 저당은 누가 지우나요?',
        a: '경매로 산 차량은 매각허가 후 법원 촉탁으로 말소되는 것이 원칙입니다. 관재인 매각은 공고와 계약서에 정한 조건을 따르므로, 말소 책임과 비용 부담 주체를 입찰 전에 공고 원문에서 확인하세요.',
    },
];

export default function VehicleTransferPage() {
    const [vehiclePrice, setVehiclePrice] = useState('');
    const [kind, setKind] = useState<VehicleKind>('passenger');
    const [use, setUse] = useState<VehicleUse>('personal');
    const [bondRate, setBondRate] = useState('');
    const [bondDiscount, setBondDiscount] = useState('');
    const [otherCost, setOtherCost] = useState('');

    const price = parseNumber(vehiclePrice);
    const tax = price ? vehicleTax(price, kind, use) : null;
    const bond = price ? bondCost(price, parsePct(bondRate), parsePct(bondDiscount)) : null;
    const other = parseNumber(otherCost);
    const totalCost = tax && bond ? tax.tax + bond.cost + other : 0;

    return (
        <div className="max-w-4xl mx-auto px-4 py-8">
            <nav className="flex items-center gap-2 text-sm text-[#57534E] mb-8" aria-label="breadcrumb">
                <Link href="/" className="hover:text-[#1F3D7A]">홈</Link>
                <span>/</span>
                <Link href="/tools" className="hover:text-[#1F3D7A]">계산기</Link>
                <span>/</span>
                <span className="text-[#161616] font-medium">차량 이전비 계산기</span>
            </nav>

            <header className="mb-8">
                <h1 className="text-3xl font-bold text-[#161616]">차량 이전비 계산기</h1>
                <p className="text-[#3A3A3A] mt-2 leading-relaxed">
                    회생·파산 매각이나 경매로 산 차량을 내 이름으로 이전 등록할 때 드는 취득세, 공채 부담액, 기타 비용을 합산합니다.
                    취득세는 법령 세율로 계산하고, 지역마다 다른 공채 비율은 직접 입력합니다. 세율 확인일 {RULES_CHECKED_AT}.
                </p>
            </header>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                <div className="bg-[#FAF7EC] rounded-none border border-[#C9C2B4] p-6 space-y-5">
                    <h2 className="text-lg font-bold text-[#161616]">차량 정보 입력</h2>

                    <div>
                        <p className="block text-sm font-medium text-[#2E2B27] mb-2">차종</p>
                        <div className="grid grid-cols-3 gap-2">
                            {KINDS.map((k) => (
                                <button
                                    key={k.value}
                                    type="button"
                                    aria-pressed={kind === k.value}
                                    onClick={() => setKind(k.value)}
                                    className={`py-2 px-2 rounded-none text-sm font-medium border transition-colors ${kind === k.value ? 'bg-[#161616] text-white border-[#161616]' : 'bg-[#FAF7EC] text-[#2E2B27] border-[#161616] hover:border-[#161616]'}`}
                                >
                                    {k.label}
                                    <span className={`block text-[11px] mt-0.5 ${kind === k.value ? 'text-[#CFC8B8]' : 'text-[#6B655C]'}`}>{k.hint}</span>
                                </button>
                            ))}
                        </div>
                    </div>

                    <div>
                        <p className="block text-sm font-medium text-[#2E2B27] mb-2">용도</p>
                        <div className="grid grid-cols-2 gap-2">
                            {([['personal', '비영업용'], ['business', '영업용']] as const).map(([v, label]) => (
                                <button
                                    key={v}
                                    type="button"
                                    aria-pressed={use === v}
                                    onClick={() => setUse(v)}
                                    className={`py-2 px-2 rounded-none text-sm font-medium border transition-colors ${use === v ? 'bg-[#161616] text-white border-[#161616]' : 'bg-[#FAF7EC] text-[#2E2B27] border-[#161616] hover:border-[#161616]'}`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>
                    </div>

                    <div>
                        <label htmlFor="vt-price" className="block text-sm font-medium text-[#2E2B27] mb-2">취득가액 (낙찰가)</label>
                        <div className="relative">
                            <input
                                id="vt-price"
                                type="text"
                                inputMode="numeric"
                                value={vehiclePrice}
                                onChange={(e) => setVehiclePrice(formatNumber(e.target.value))}
                                placeholder="0"
                                className="w-full px-4 py-3 pr-12 border border-[#161616] rounded-none focus:ring-2 focus:ring-[#161616] text-right text-lg"
                            />
                            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[#57534E]">원</span>
                        </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label htmlFor="vt-bond" className="block text-sm font-medium text-[#2E2B27] mb-2">공채 매입률 (%)</label>
                            <input
                                id="vt-bond"
                                type="text"
                                inputMode="decimal"
                                value={bondRate}
                                onChange={(e) => setBondRate(e.target.value.replace(/[^0-9.]/g, ''))}
                                placeholder="예: 0"
                                className="w-full px-3 py-2.5 border border-[#161616] rounded-none text-right"
                            />
                        </div>
                        <div>
                            <label htmlFor="vt-disc" className="block text-sm font-medium text-[#2E2B27] mb-2">공채 할인율 (%)</label>
                            <input
                                id="vt-disc"
                                type="text"
                                inputMode="decimal"
                                value={bondDiscount}
                                onChange={(e) => setBondDiscount(e.target.value.replace(/[^0-9.]/g, ''))}
                                placeholder="예: 0"
                                className="w-full px-3 py-2.5 border border-[#161616] rounded-none text-right"
                            />
                        </div>
                    </div>
                    <p className="text-xs text-[#57534E] -mt-2">등록할 시·도 차량등록사업소에서 확인한 값을 넣으세요. 비워 두면 0으로 계산합니다.</p>

                    <div>
                        <label htmlFor="vt-other" className="block text-sm font-medium text-[#2E2B27] mb-2">기타 비용 (번호판·인지·대행 수수료 등)</label>
                        <div className="relative">
                            <input
                                id="vt-other"
                                type="text"
                                inputMode="numeric"
                                value={otherCost}
                                onChange={(e) => setOtherCost(formatNumber(e.target.value))}
                                placeholder="0"
                                className="w-full px-4 py-2.5 pr-12 border border-[#161616] rounded-none text-right"
                            />
                            <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[#57534E]">원</span>
                        </div>
                    </div>
                </div>

                <div className="bg-[#161616] rounded-none p-6 text-white" aria-live="polite">
                    <h2 className="text-lg font-bold mb-6">예상 이전 비용</h2>
                    {tax && bond ? (
                        <div className="space-y-4">
                            <div className="bg-white/10 rounded-none p-4">
                                <div className="text-[#CFC8B8] text-sm">취득세율</div>
                                <div className="text-3xl font-bold">{tax.rate}%</div>
                                <div className="text-[#CFC8B8] text-xs mt-1">{tax.basis}</div>
                            </div>
                            <dl className="space-y-3">
                                <div className="flex justify-between"><dt className="text-[#CFC8B8]">취득세</dt><dd className="font-medium">{won(tax.tax)}</dd></div>
                                {tax.relief > 0 && (
                                    <div className="flex justify-between text-sm"><dt className="text-[#CFC8B8]">경차 감면 반영</dt><dd>−{won(tax.relief)}</dd></div>
                                )}
                                <div className="flex justify-between"><dt className="text-[#CFC8B8]">공채 부담액</dt><dd className="font-medium">{won(bond.cost)}</dd></div>
                                {bond.face > 0 && (
                                    <div className="flex justify-between text-sm"><dt className="text-[#CFC8B8]">공채 액면</dt><dd>{won(bond.face)}</dd></div>
                                )}
                                <div className="flex justify-between"><dt className="text-[#CFC8B8]">기타 비용</dt><dd className="font-medium">{won(other)}</dd></div>
                            </dl>
                            <div className="border-t border-white/20 pt-4">
                                <div className="flex justify-between items-center">
                                    <span className="text-lg">이전 비용 합계</span>
                                    <span className="text-2xl font-bold">{won(totalCost)}</span>
                                </div>
                                <div className="text-[#CFC8B8] text-sm text-right mt-1">낙찰가 포함 {won(price + totalCost)}</div>
                            </div>
                        </div>
                    ) : (
                        <p className="text-center text-[#CFC8B8] py-12">취득가액을 입력하면 바로 계산합니다.</p>
                    )}
                </div>
            </div>

            <ToolGuide
                checkedAt={RULES_CHECKED_AT}
                how={
                    <>
                        <ol className="list-decimal pl-5 space-y-2">
                            <li><strong>취득세</strong> = 취득가액(낙찰가) × 차종·용도별 세율. 승용차 비영업용 7%·영업용 4%, 승합·화물 비영업용 5%·영업용 4%, 경자동차 4%입니다.</li>
                            <li><strong>경차 감면</strong>은 비영업용 경자동차의 산출세액 중 75만 원까지 빼 줍니다.</li>
                            <li><strong>공채 부담액</strong> = 취득가액 × 매입률 × 할인율. 매입률은 시·도 조례에 따라 차종·배기량·등록 종류별로 다르고, 할인율은 매도 당일의 채권 금리에 따라 달라집니다.</li>
                            <li><strong>총 이전비</strong> = 취득세 + 공채 부담액 + 기타 비용(번호판·등록 수수료·탁송·수리 등 입력값).</li>
                        </ol>
                        <div className="pt-2">
                            <h3 className="text-base font-bold text-[#161616] mb-3">차량 취득세율 (지방세법 제12조)</h3>
                            <div className="overflow-x-auto border border-[#161616] bg-[#FAF7EC]">
                                <table className="w-full text-sm">
                                    <caption className="sr-only">차종과 용도에 따른 자동차 취득세율</caption>
                                    <thead className="bg-[#F4F0E6] text-[#3A3A3A]">
                                        <tr>
                                            <th scope="col" className="text-left px-4 py-3 font-medium">차종</th>
                                            <th scope="col" className="text-right px-4 py-3 font-medium">비영업용</th>
                                            <th scope="col" className="text-right px-4 py-3 font-medium">영업용</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        <tr className="border-t border-[#C9C2B4]"><th scope="row" className="text-left px-4 py-3 font-normal">승용차</th><td className="text-right px-4 py-3">7%</td><td className="text-right px-4 py-3">4%</td></tr>
                                        <tr className="border-t border-[#C9C2B4]"><th scope="row" className="text-left px-4 py-3 font-normal">승합·화물차</th><td className="text-right px-4 py-3">5%</td><td className="text-right px-4 py-3">4%</td></tr>
                                        <tr className="border-t border-[#C9C2B4]"><th scope="row" className="text-left px-4 py-3 font-normal">경자동차</th><td className="text-right px-4 py-3">4% (75만 원까지 감면)</td><td className="text-right px-4 py-3">4%</td></tr>
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </>
                }
                basis={
                    <>
                        <p>
                            세율은 지방세법 제12조(자동차 취득세율), 경차 감면은 지방세특례제한법 제67조를 기준으로 합니다.
                            자동차 취득에는 지방교육세와 농어촌특별세가 붙지 않습니다.
                        </p>
                        <p>
                            공채(지역개발채권·도시철도채권) 매입률은 지방자치단체 조례로 정하고, 할인율은 채권 시세에 따라 매일 바뀌므로 계산기에 고정값으로 넣지 않았습니다.
                            등록할 시·도의 차량등록사업소나 위택스에서 그날의 비율과 할인율을 확인해 입력해야 합니다.
                        </p>
                    </>
                }
                sources={[
                    { title: '국가법령정보센터 — 지방세법', href: 'https://www.law.go.kr/법령/지방세법' },
                    { title: '국가법령정보센터 — 지방세특례제한법 제67조(경차 감면)', href: 'https://www.law.go.kr/법령/지방세특례제한법' },
                    { title: '위택스 — 자동차 취득세·등록 안내', href: 'https://www.wetax.go.kr' },
                    { title: '자동차민원 대국민포털 — 이전등록 안내', href: 'https://www.ecar.go.kr' },
                ]}
                example={
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm leading-relaxed">
                        <div className="border border-[#161616] bg-[#FAF7EC] p-5">
                            <p className="font-bold text-[#161616] mb-2">비영업용 승용차 1,200만 원 낙찰</p>
                            <p>취득세는 1,200만 × 7% = 84만 원입니다. 공채 매입률 8%·할인율 10%를 넣으면 공채 액면 96만 원, 실제 부담 9만 6,000원이 더해집니다.</p>
                            <p className="mt-2">번호판·등록 수수료를 3만 원으로 보면 총 이전비는 96만 6,000원입니다.</p>
                        </div>
                        <div className="border border-[#161616] bg-[#FAF7EC] p-5">
                            <p className="font-bold text-[#161616] mb-2">비영업용 경차 1,200만 원 낙찰</p>
                            <p>산출세액은 1,200만 × 4% = 48만 원이고, 75만 원 한도 감면이 적용되어 취득세는 0원입니다.</p>
                            <p className="mt-2">감면은 적용기한이 있는 조항이므로 등록 시점에 위택스에서 적용 여부를 확인해야 합니다.</p>
                        </div>
                    </div>
                }
                faq={FAQ}
                excludes={[
                    '공채 매입률·할인율과 기타 비용은 입력값을 그대로 더합니다.',
                    '하이브리드·전기차 등 다른 감면, 법인 차량, 영업용 전환에 따른 세율 차이는 반영하지 않습니다.',
                    '자동차보험료, 과태료·자동차세 체납액, 수리비는 입력하지 않으면 합계에 들어가지 않습니다.',
                    '실제 금액은 등록할 시·도 차량등록사업소에서 확정됩니다.',
                ]}
                related={[
                    { href: '/tools/acquisition-tax', label: '취득세 계산기' },
                    { href: '/tools/bid-calculator', label: '입찰가 계산기' },
                    { href: '/category/vehicle', label: '차량 매각 공고 보기' },
                ]}
            />

            <section className="mt-10 bg-[#D7E7DF] rounded-none p-6 border border-[#161616]" aria-labelledby="doc-heading">
                <h2 id="doc-heading" className="text-base font-bold text-[#1F3D7A] mb-3">법원 매각 차량 이전 등록 준비물</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-[#1F3D7A]">
                    <div>
                        <h3 className="font-bold mb-1">서류</h3>
                        <ul className="space-y-0.5">
                            <li>• 경매로 샀다면 매각허가결정 정본과 대금완납 증명</li>
                            <li>• 관재인·관리인 매각이면 매매계약서와 법원 허가서 사본 등 관재인이 안내하는 서류</li>
                            <li>• 공통으로 신분증, 자동차보험 가입증명서</li>
                        </ul>
                    </div>
                    <div>
                        <h3 className="font-bold mb-1">입찰 전 확인</h3>
                        <ul className="space-y-0.5">
                            <li>• 압류·저당 말소 책임과 비용을 누가 지는지</li>
                            <li>• 체납 과태료와 자동차세가 따라오는지</li>
                            <li>• 차량 인도 장소와 열쇠·서류 인계 방법</li>
                        </ul>
                    </div>
                </div>
            </section>

            <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/tools/acquisition-tax" className="inline-flex items-center gap-2 bg-[#E9E4D8] text-[#2E2B27] px-5 py-3 rounded-none font-medium hover:bg-[#DCD6C8]">취득세 계산기 →</Link>
                <Link href="/category/vehicle" className="inline-flex items-center gap-2 bg-[#E9E4D8] text-[#2E2B27] px-5 py-3 rounded-none font-medium hover:bg-[#DCD6C8]">차량 매각 공고 보기 →</Link>
            </div>
        </div>
    );
}
