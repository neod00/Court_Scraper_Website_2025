'use client';

import { useState, useRef, useCallback } from 'react';
import Link from 'next/link';
import ToolGuide from '@/components/calc/ToolGuide';

type InvestmentType = 'resale' | 'rental';

const formatNumber = (value: string) => {
    const num = value.replace(/[^0-9]/g, '');
    return num ? parseInt(num).toLocaleString() : '';
};

const parseNumber = (value: string) => {
    return parseInt(value.replace(/,/g, '')) || 0;
};

// InputField를 외부 컴포넌트로 분리하여 리렌더 시 재생성 방지
function InputField({ label, value, onChange, placeholder = '0', unit = '원', hint }: {
    label: string; value: string; onChange: (v: string) => void; placeholder?: string; unit?: string; hint?: string;
}) {
    const inputRef = useRef<HTMLInputElement>(null);

    const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        const input = e.target;
        const cursorPos = input.selectionStart || 0;

        // 커서 위치 전까지의 숫자 개수를 세어 둠
        const digitsBeforeCursor = input.value.slice(0, cursorPos).replace(/[^0-9]/g, '').length;

        const formatted = formatNumber(input.value);
        onChange(formatted);

        // 포맷팅 후 커서 위치를 숫자 기준으로 복원
        requestAnimationFrame(() => {
            if (inputRef.current) {
                let digitCount = 0;
                let newPos = 0;
                for (let i = 0; i < formatted.length; i++) {
                    if (/[0-9]/.test(formatted[i])) {
                        digitCount++;
                    }
                    if (digitCount >= digitsBeforeCursor) {
                        newPos = i + 1;
                        break;
                    }
                }
                if (digitCount < digitsBeforeCursor) newPos = formatted.length;
                inputRef.current.setSelectionRange(newPos, newPos);
            }
        });
    }, [onChange]);

    return (
        <div>
            <label className="block text-sm font-medium text-[#2E2B27] mb-1.5">{label}</label>
            <div className="relative">
                <input
                    ref={inputRef}
                    type="text"
                    inputMode="numeric"
                    value={value}
                    onChange={handleChange}
                    placeholder={placeholder}
                    className="w-full px-4 py-2.5 pr-12 border border-[#161616] rounded-none focus:ring-2 focus:ring-[#161616] focus:border-[#161616] text-right"
                />
                <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[#6B655C] text-sm">{unit}</span>
            </div>
            {hint && <p className="text-xs text-[#6B655C] mt-1">{hint}</p>}
        </div>
    );
}

export default function ROICalculatorPage() {
    const [investmentType, setInvestmentType] = useState<InvestmentType>('resale');

    // 공통 입력
    const [purchasePrice, setPurchasePrice] = useState<string>('');
    const [acquisitionTax, setAcquisitionTax] = useState<string>('');
    const [registrationFee, setRegistrationFee] = useState<string>('');
    const [repairCost, setRepairCost] = useState<string>('');
    const [movingCost, setMovingCost] = useState<string>('');

    // 매도형 입력
    const [expectedSalePrice, setExpectedSalePrice] = useState<string>('');
    const [holdingPeriod, setHoldingPeriod] = useState<string>('12');
    const [sellingCost, setSellingCost] = useState<string>('');

    // 임대형 입력
    const [deposit, setDeposit] = useState<string>('');
    const [monthlyRent, setMonthlyRent] = useState<string>('');
    const [managementFee, setManagementFee] = useState<string>('');
    const [vacancyRate, setVacancyRate] = useState<string>('5');
    const [annualMaintenance, setAnnualMaintenance] = useState<string>('');

    // 매도 손익 계산
    const calculateResale = () => {
        const purchase = parseNumber(purchasePrice);
        if (!purchase) return null;

        const tax = parseNumber(acquisitionTax);
        const regFee = parseNumber(registrationFee);
        const repair = parseNumber(repairCost);
        const moving = parseNumber(movingCost);
        const salePrice = parseNumber(expectedSalePrice);
        const months = parseInt(holdingPeriod) || 12;
        const sellCost = parseNumber(sellingCost);

        const totalInvestment = purchase + tax + regFee + repair + moving;
        const totalSellExpense = sellCost;
        const netProfit = salePrice - totalInvestment - totalSellExpense;
        const roi = totalInvestment > 0 ? (netProfit / totalInvestment) * 100 : 0;
        const annualizedROI = months > 0 ? (roi / months) * 12 : 0;
        const monthlyProfit = months > 0 ? netProfit / months : 0;

        return {
            totalInvestment,
            salePrice,
            totalSellExpense,
            netProfit,
            roi,
            annualizedROI,
            monthlyProfit,
            months,
            isProfitable: netProfit > 0,
        };
    };

    // 임대 손익 계산
    const calculateRental = () => {
        const purchase = parseNumber(purchasePrice);
        if (!purchase) return null;

        const tax = parseNumber(acquisitionTax);
        const regFee = parseNumber(registrationFee);
        const repair = parseNumber(repairCost);
        const moving = parseNumber(movingCost);
        const dep = parseNumber(deposit);
        const rent = parseNumber(monthlyRent);
        const mgmt = parseNumber(managementFee);
        const vacancy = parseFloat(vacancyRate) || 5;
        const maintenance = parseNumber(annualMaintenance);

        const totalInvestment = purchase + tax + regFee + repair + moving;
        const actualInvestment = totalInvestment - dep; // 보증금 차감

        const annualGrossRent = rent * 12;
        const effectiveRent = annualGrossRent * (1 - vacancy / 100);
        const annualExpenses = (mgmt * 12) + maintenance;
        const annualNetIncome = effectiveRent - annualExpenses;

        const grossYield = totalInvestment > 0 ? (annualGrossRent / totalInvestment) * 100 : 0;
        const netYield = totalInvestment > 0 ? (annualNetIncome / totalInvestment) * 100 : 0;
        const netYieldOnEquity = actualInvestment > 0 ? (annualNetIncome / actualInvestment) * 100 : 0;
        const monthlyNetIncome = annualNetIncome / 12;
        const paybackYears = annualNetIncome > 0 ? actualInvestment / annualNetIncome : 0;

        return {
            totalInvestment,
            actualInvestment,
            annualGrossRent,
            effectiveRent,
            annualExpenses,
            annualNetIncome,
            monthlyNetIncome,
            grossYield,
            netYield,
            netYieldOnEquity,
            paybackYears,
            isProfitable: annualNetIncome > 0,
        };
    };

    const resaleResult = investmentType === 'resale' ? calculateResale() : null;
    const rentalResult = investmentType === 'rental' ? calculateRental() : null;

    return (
        <div className="max-w-5xl mx-auto px-4 py-8">
            {/* 브레드크럼 */}
            <nav className="flex items-center gap-2 text-sm text-[#57534E] mb-8">
                <Link href="/" className="hover:text-[#1F3D7A]">홈</Link>
                <span>/</span>
                <Link href="/tools" className="hover:text-[#1F3D7A]">도구</Link>
                <span>/</span>
                <span className="text-[#161616] font-medium">매도·임대 손익 계산기</span>
            </nav>

            {/* 헤더 */}
            <header className="mb-8">
                <h1 className="text-3xl font-bold text-[#161616]">
                    매도·임대 손익 계산기
                </h1>
                <p className="text-[#3A3A3A] mt-2">
                    매도가 또는 임대 조건과 총비용을 비교해 손익을 단순 계산합니다.
                </p>
            </header>

            {/* 계산 유형 탭 */}
            <div className="flex border-b border-[#161616] mb-8">
                <button
                    onClick={() => setInvestmentType('resale')}
                    className={`px-6 py-3 font-medium text-sm border-b-2 transition-colors ${investmentType === 'resale'
                        ? 'border-[#161616] text-[#1F3D7A]'
                        : 'border-transparent text-[#57534E] hover:text-[#2E2B27]'
                        }`}
                >
                    매도 차익형
                </button>
                <button
                    onClick={() => setInvestmentType('rental')}
                    className={`px-6 py-3 font-medium text-sm border-b-2 transition-colors ${investmentType === 'rental'
                        ? 'border-[#161616] text-[#1F3D7A]'
                        : 'border-transparent text-[#57534E] hover:text-[#2E2B27]'
                        }`}
                >
                    임대형
                </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
                {/* 입력 폼 */}
                <div className="lg:col-span-3 space-y-6">
                    {/* 매입 비용 */}
                    <div className="bg-[#FAF7EC] rounded-none border border-[#C9C2B4] p-6">
                        <h2 className="text-lg font-bold text-[#161616] mb-5 flex items-center gap-2">
                            <span className="bg-[#D7E7DF] text-[#1F3D7A] w-7 h-7 rounded-none flex items-center justify-center text-sm font-bold">1</span>
                            매입 비용
                        </h2>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div className="sm:col-span-2">
                                <InputField label="매입가 (낙찰가)" value={purchasePrice} onChange={setPurchasePrice} hint="법원 매각 낙찰가" />
                            </div>
                            <InputField label="취득세" value={acquisitionTax} onChange={setAcquisitionTax} hint="취득세 계산기 활용" />
                            <InputField label="등기/이전 비용" value={registrationFee} onChange={setRegistrationFee} hint="법무사 수수료 포함" />
                            <InputField label="수리/리모델링비" value={repairCost} onChange={setRepairCost} />
                            <InputField label="명도비/이사비" value={movingCost} onChange={setMovingCost} />
                        </div>
                    </div>

                    {/* 매도형 입력 */}
                    {investmentType === 'resale' && (
                        <div className="bg-[#FAF7EC] rounded-none border border-[#C9C2B4] p-6">
                            <h2 className="text-lg font-bold text-[#161616] mb-5 flex items-center gap-2">
                                <span className="bg-[#D7E7DF] text-[#1F4D3F] w-7 h-7 rounded-none flex items-center justify-center text-sm font-bold">2</span>
                                매도 계획
                            </h2>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div className="sm:col-span-2">
                                    <InputField label="예상 매도가" value={expectedSalePrice} onChange={setExpectedSalePrice} hint="네이버 부동산, KB시세 참고" />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-[#2E2B27] mb-1.5">보유 기간</label>
                                    <div className="relative">
                                        <input
                                            type="text"
                                            value={holdingPeriod}
                                            onChange={(e) => setHoldingPeriod(e.target.value.replace(/[^0-9]/g, ''))}
                                            className="w-full px-4 py-2.5 pr-12 border border-[#161616] rounded-none focus:ring-2 focus:ring-[#161616] focus:border-[#161616] text-right"
                                        />
                                        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[#6B655C] text-sm">개월</span>
                                    </div>
                                </div>
                                <InputField label="매도 비용" value={sellingCost} onChange={setSellingCost} hint="중개수수료 등(양도소득세는 별도)" />
                            </div>
                        </div>
                    )}

                    {/* 임대형 입력 */}
                    {investmentType === 'rental' && (
                        <div className="bg-[#FAF7EC] rounded-none border border-[#C9C2B4] p-6">
                            <h2 className="text-lg font-bold text-[#161616] mb-5 flex items-center gap-2">
                                <span className="bg-[#D7E7DF] text-[#1F3D7A] w-7 h-7 rounded-none flex items-center justify-center text-sm font-bold">2</span>
                                임대 조건
                            </h2>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <InputField label="보증금" value={deposit} onChange={setDeposit} />
                                <InputField label="월 임대료" value={monthlyRent} onChange={setMonthlyRent} />
                                <InputField label="월 관리비 (임대인 부담)" value={managementFee} onChange={setManagementFee} />
                                <div>
                                    <label className="block text-sm font-medium text-[#2E2B27] mb-1.5">공실률</label>
                                    <div className="relative">
                                        <input
                                            type="text"
                                            value={vacancyRate}
                                            onChange={(e) => setVacancyRate(e.target.value.replace(/[^0-9.]/g, ''))}
                                            className="w-full px-4 py-2.5 pr-12 border border-[#161616] rounded-none focus:ring-2 focus:ring-[#161616] focus:border-[#161616] text-right"
                                        />
                                        <span className="absolute right-4 top-1/2 -translate-y-1/2 text-[#6B655C] text-sm">%</span>
                                    </div>
                                    <p className="text-xs text-[#6B655C] mt-1">예시값</p>
                                </div>
                                <InputField label="연간 유지보수비" value={annualMaintenance} onChange={setAnnualMaintenance} hint="재산세, 보험료 등" />
                            </div>
                        </div>
                    )}
                </div>

                {/* 결과 */}
                <div className="lg:col-span-2">
                    <div className={`rounded-none  p-6 text-white sticky top-4 ${investmentType === 'resale'
                        ? ' bg-[#161616] '
                        : ' bg-[#161616] '
                        }`}>
                        <h2 className="text-lg font-bold mb-6">
                            {investmentType === 'resale' ? '매도 손익 계산 결과' : '임대 손익 계산 결과'}
                        </h2>

                        {investmentType === 'resale' && resaleResult ? (
                            <div className="space-y-4">
                                <div className={`rounded-none p-4 ${resaleResult.isProfitable ? 'bg-white/10' : 'bg-red-500/20'}`}>
                                    <div className="text-[#CFC8B8] text-sm">매도 손익(비용 차감 후)</div>
                                    <div className={`text-3xl font-bold ${resaleResult.isProfitable ? '' : 'text-red-200'}`}>
                                        {resaleResult.netProfit >= 0 ? '+' : ''}{resaleResult.netProfit.toLocaleString()}원
                                    </div>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div className="bg-white/10 rounded-none p-3">
                                        <div className="text-[#CFC8B8] text-xs">총비용 대비 손익 비율</div>
                                        <div className="text-xl font-bold">{resaleResult.roi.toFixed(1)}%</div>
                                    </div>
                                    <div className="bg-white/10 rounded-none p-3">
                                        <div className="text-[#CFC8B8] text-xs">연 환산 손익 비율</div>
                                        <div className="text-xl font-bold">{resaleResult.annualizedROI.toFixed(1)}%</div>
                                    </div>
                                </div>

                                <div className="space-y-2 text-sm">
                                    <div className="flex justify-between">
                                        <span className="text-[#CFC8B8]">총비용</span>
                                        <span>{resaleResult.totalInvestment.toLocaleString()}원</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-[#CFC8B8]">예상 매도가</span>
                                        <span>{resaleResult.salePrice.toLocaleString()}원</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-[#CFC8B8]">매도 비용</span>
                                        <span>-{resaleResult.totalSellExpense.toLocaleString()}원</span>
                                    </div>
                                    <div className="flex justify-between border-t border-white/20 pt-2">
                                        <span className="text-[#CFC8B8]">월평균 손익</span>
                                        <span className="font-bold">{Math.round(resaleResult.monthlyProfit).toLocaleString()}원</span>
                                    </div>
                                </div>

                                {/* 계산 조건 */}
                                <div className="rounded-none p-3 text-xs bg-white/10 text-[#CFC8B8]">
                                    {resaleResult.isProfitable
                                        ? '입력한 매도가가 총비용과 매도 비용의 합계를 넘는 경우의 계산값입니다.'
                                        : '입력한 매도가가 총비용과 매도 비용의 합계에 미치지 못합니다.'}
                                    {' '}양도소득세와 보유 기간 중 비용은 포함되지 않았습니다.
                                </div>
                            </div>
                        ) : investmentType === 'rental' && rentalResult ? (
                            <div className="space-y-4">
                                <div className="bg-white/10 rounded-none p-4">
                                    <div className="text-[#CFC8B8] text-sm">임대 순수입 비율(총비용 대비)</div>
                                    <div className="text-3xl font-bold">{rentalResult.netYield.toFixed(2)}%</div>
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div className="bg-white/10 rounded-none p-3">
                                        <div className="text-[#CFC8B8] text-xs">임대료 합계 비율(총비용 대비)</div>
                                        <div className="text-xl font-bold">{rentalResult.grossYield.toFixed(2)}%</div>
                                    </div>
                                    <div className="bg-white/10 rounded-none p-3">
                                        <div className="text-[#CFC8B8] text-xs">보증금 차감 후 비용 대비 순수입 비율</div>
                                        <div className="text-xl font-bold">{rentalResult.netYieldOnEquity.toFixed(2)}%</div>
                                    </div>
                                </div>

                                <div className="space-y-2 text-sm">
                                    <div className="flex justify-between">
                                        <span className="text-[#CFC8B8]">총비용</span>
                                        <span>{rentalResult.totalInvestment.toLocaleString()}원</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-[#CFC8B8]">보증금 차감 후 비용</span>
                                        <span>{rentalResult.actualInvestment.toLocaleString()}원</span>
                                    </div>
                                    <div className="flex justify-between border-t border-white/20 pt-2">
                                        <span className="text-[#CFC8B8]">연간 순수입</span>
                                        <span className="font-bold">{Math.round(rentalResult.annualNetIncome).toLocaleString()}원</span>
                                    </div>
                                    <div className="flex justify-between">
                                        <span className="text-[#CFC8B8]">월 순수입</span>
                                        <span className="font-bold">{Math.round(rentalResult.monthlyNetIncome).toLocaleString()}원</span>
                                    </div>
                                    {rentalResult.paybackYears > 0 && (
                                        <div className="flex justify-between">
                                            <span className="text-[#CFC8B8]">비용 회수 기간(단순 계산)</span>
                                            <span className="font-bold">{rentalResult.paybackYears.toFixed(1)}년</span>
                                        </div>
                                    )}
                                </div>

                                {/* 계산 조건 */}
                                <div className="rounded-none p-3 text-xs bg-white/10 text-[#CFC8B8]">
                                    {rentalResult.isProfitable
                                        ? '입력한 임대료에서 공실률과 비용을 뺀 연간 순수입이 양수인 경우의 계산값입니다.'
                                        : '입력한 임대료에서 공실률과 비용을 빼면 연간 순수입이 0 이하입니다.'}
                                    {' '}재산세, 종합부동산세, 임대소득세는 포함되지 않았습니다.
                                </div>
                            </div>
                        ) : (
                            <div className="text-center py-12 opacity-70">
                                <p>매입가와 조건을 입력하면</p>
                                <p>손익이 계산됩니다</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            <ToolGuide
                checkedAt="2026-12-11"
                how={
                    <>
                        <p className="font-bold text-[#161616]">매도 손익(되팔기)</p>
                        <ul className="list-disc pl-5 space-y-1">
                            <li>총비용 = 매입가 + 취득세 + 등기·이전 비용 + 수리비 + 명도비</li>
                            <li>순손익 = 예상 매도가 − 총비용 − 매도 비용(중개보수 등)</li>
                            <li>총비용 대비 손익 비율 = 순손익 ÷ 총비용 × 100</li>
                            <li>연 환산 손익 비율 = 총비용 대비 손익 비율 × 12 ÷ 보유 개월</li>
                        </ul>
                        <p className="font-bold text-[#161616] pt-2">임대 손익(보유하며 임대)</p>
                        <ul className="list-disc pl-5 space-y-1">
                            <li>연간 순수입 = 월 임대료 × 12 × (1 − 공실률) − (월 관리비 × 12 + 연간 유지보수비)</li>
                            <li>임대 순수입 비율 = 연간 순수입 ÷ 총비용 × 100</li>
                            <li>보증금 차감 후 수익률 = 연간 순수입 ÷ (총비용 − 보증금) × 100</li>
                            <li>비용 회수 기간 = (총비용 − 보증금) ÷ 연간 순수입</li>
                        </ul>
                        <p>
                            두 계산 모두 입력한 값이 그대로 실현된다는 전제의 산술 계산입니다. 공실률·유지보수비처럼 시점에 따라 달라지는 값은 기본값(공실률 5%)이 들어가 있으므로 직접 바꿔 보아야 합니다.
                        </p>
                    </>
                }
                basis={
                    <>
                        <p>
                            이 계산기는 세율을 스스로 정하지 않고, 이용자가 넣은 취득세·등기비용·수리비를 그대로 더합니다.
                            취득세는 <Link href="/tools/acquisition-tax" className="text-[#1F3D7A] underline">취득세 계산기</Link> 결과를 넣는 방식이며, 그 계산기는 지방세법 제11조·제12조와 농어촌특별세법 제5조를 기준으로 2026-11-10에 확인한 규칙을 씁니다.
                        </p>
                        <p>
                            매도가·임대료·공실률·유지보수비는 정해진 값이 아니라 시장 상황에 따라 달라지는 가정값입니다.
                            중개보수는 <Link href="/tools/brokerage-fee" className="text-[#1F3D7A] underline">중개보수 계산기</Link>에서 상한 요율로 확인해 매도 비용에 넣을 수 있습니다.
                        </p>
                    </>
                }
                sources={[
                    { title: '국가법령정보센터 — 지방세법', href: 'https://www.law.go.kr/법령/지방세법' },
                    { title: '/tools/acquisition-tax — 취득세 계산기(세율 규칙)', href: '/tools/acquisition-tax' },
                    { title: '/tools/brokerage-fee — 중개보수 상한 요율', href: '/tools/brokerage-fee' },
                ]}
                example={
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm leading-relaxed">
                        <div className="border border-[#161616] bg-[#FAF7EC] p-5">
                            <p className="font-bold text-[#161616] mb-2">매도: 2억 원에 낙찰, 8개월 뒤 2억 4천만 원에 매도</p>
                            <p>매입가 2억 + 취득세 922만 원(상가 4.6%) + 등기 100만 원 + 수리 500만 원 + 명도 200만 원 = 총비용 2억 1,722만 원.</p>
                            <p className="mt-2">매도 비용 300만 원을 빼면 순손익 1,978만 원, 총비용 대비 9.1%, 연 환산 13.7%입니다.</p>
                        </div>
                        <div className="border border-[#161616] bg-[#FAF7EC] p-5">
                            <p className="font-bold text-[#161616] mb-2">임대: 총비용 2억, 보증금 2천만 원, 월세 70만 원</p>
                            <p>연간 임대료 840만 원에 공실률 5%를 적용하면 798만 원, 관리비·유지보수 150만 원을 빼면 연간 순수입 648만 원입니다.</p>
                            <p className="mt-2">총비용 대비 3.24%, 보증금을 뺀 1억 8천만 원 기준 3.6%이고, 단순 회수 기간은 27.8년입니다.</p>
                        </div>
                    </div>
                }
                faq={[
                    { q: '양도소득세는 어디에 넣나요?', a: '이 계산기에는 넣지 않았습니다. 보유 기간·주택 수·조정대상지역 여부에 따라 크게 달라지는 세금이라 단순 비율로 더하면 오히려 오해를 부릅니다. 매도 전 세무 상담으로 확인한 금액을 매도 비용에 포함해 별도로 계산해 보세요.' },
                    { q: '공실률은 어떻게 정하나요?', a: '주변 같은 유형의 공실 기간을 기준으로 보수적으로 잡는 것이 좋습니다. 기본값 5%는 연중 약 18일이 비어 있다는 가정입니다.' },
                ]}
                excludes={[
                    '양도소득세, 종합부동산세, 임대소득세 등 세금은 포함하지 않았습니다.',
                    '대출 이자, 보험료, 법무사 비용의 실제 견적 차이는 반영하지 않습니다.',
                    '시세·임대료·공실률·금리는 시점과 지역에 따라 달라지므로 직접 확인한 값을 넣어야 합니다.',
                ]}
                related={[
                    { href: '/tools/acquisition-tax', label: '취득세 계산기' },
                    { href: '/tools/bid-calculator', label: '입찰가 계산기' },
                    { href: '/tools/loan', label: '대출 이자·상환 계산기' },
                ]}
            />

            {/* 관련 도구 */}
            <div className="mt-8 flex flex-wrap gap-4">
                <Link
                    href="/tools/acquisition-tax"
                    className="inline-flex items-center gap-2 bg-[#E9E4D8] text-[#2E2B27] px-6 py-3 rounded-none font-medium hover:bg-[#DCD6C8] transition-colors"
                >
                    취득세 계산기
                </Link>
                <Link
                    href="/tools/vehicle-transfer"
                    className="inline-flex items-center gap-2 bg-[#E9E4D8] text-[#2E2B27] px-6 py-3 rounded-none font-medium hover:bg-[#DCD6C8] transition-colors"
                >
                    차량 이전비 계산기
                </Link>
            </div>
        </div>
    );
}
