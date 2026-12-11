import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
    title: '광고 게재 정책',
    description: '로옥션(LawAuction)의 광고 게재 기준, 광고와 편집의 분리, 광고가 표시되는 위치와 맞춤 광고·쿠키 설정 방법, 광고 관련 문의 절차를 안내합니다.',
    alternates: { canonical: '/ads-policy' },
};

export default function AdsPolicyPage() {
    return (
        <article className="max-w-4xl mx-auto bg-[#FAF7EC] border border-[#161616] p-6 sm:p-10">
            <h1 className="text-3xl font-bold text-[#161616] mb-4">광고 게재 정책</h1>
            <p className="text-[#3A3A3A] leading-relaxed mb-10">
                로옥션(LawAuction)은 공고 검색·정리와 계산기, 편집 가이드를 무료로 제공하기 위해 광고를 게재합니다.
                광고가 어떤 기준으로 표시되고, 편집 내용과 어떻게 분리되어 있는지 이 페이지에 정리합니다.
                최종 확인일은 2026-12-11입니다.
            </p>

            <div className="space-y-10 text-[#2E2B27] leading-relaxed">
                <section>
                    <h2 className="text-xl font-bold text-[#161616] mb-3">1. 광고 운영 주체</h2>
                    <p>
                        광고는 Google AdSense를 통해 게재됩니다. 로옥션은 광고 상품을 직접 판매하거나 광고주와 개별 계약을 맺고
                        광고를 넣지 않습니다. 어떤 광고가 표시되는지는 Google의 광고 시스템이 정하며, 광고의 내용·가격·거래 조건에 대해
                        로옥션은 관여하지 않습니다.
                    </p>
                    <p className="mt-3">
                        광고와 관련한 Google의 데이터 처리 방식은{' '}
                        <a href="https://policies.google.com/technologies/partner-sites?hl=ko" target="_blank" rel="noopener noreferrer" className="text-[#1F3D7A] underline">
                            Google 파트너 사이트의 데이터 사용 안내
                        </a>
                        에서 확인할 수 있습니다.
                    </p>
                </section>

                <section>
                    <h2 className="text-xl font-bold text-[#161616] mb-3">2. 광고와 편집의 분리</h2>
                    <ul className="list-disc pl-6 space-y-2">
                        <li>광고는 자동으로 배치되며, 기사·가이드·계산기 설명의 내용은 광고주나 광고 수익과 무관하게 작성합니다.</li>
                        <li>광고비를 받고 특정 공고·물건·업체를 소개하거나 순위를 조정하지 않습니다.</li>
                        <li>광고는 로옥션의 편집 의견이나 추천이 아니며, 광고에서 제시하는 수익·가격·조건을 로옥션이 확인하거나 보증하지 않습니다.</li>
                        <li>광고를 눌러 이동한 외부 사이트의 내용과 거래에 대한 책임은 해당 사이트 운영자에게 있습니다.</li>
                    </ul>
                </section>

                <section>
                    <h2 className="text-xl font-bold text-[#161616] mb-3">3. 광고가 표시되는 곳과 표시하지 않는 곳</h2>
                    <p className="mb-3">
                        광고는 읽을 내용이 충분한 페이지에만 배치합니다. 이용자가 눌러야 하는 입력칸·계산 결과·입찰 일정과
                        혼동되지 않는 위치에 두고, 내용이 적은 화면에는 넣지 않습니다.
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                        <div className="border border-[#161616] bg-[#D7E7DF] p-4">
                            <h3 className="font-bold text-[#161616] mb-2">광고가 표시되는 페이지</h3>
                            <ul className="space-y-1">
                                <li>• 첨부 공고문 원문과 회차표가 정리된 공고 상세</li>
                                <li>• 상세 정보가 보강된 온비드 물건 상세</li>
                                <li>• 계산기와 계산 방법·근거가 있는 도구 페이지</li>
                                <li>• 편집 가이드, 용어사전, 법원별·자산 유형별 모음</li>
                            </ul>
                        </div>
                        <div className="border border-[#161616] bg-[#E9E4D8] p-4">
                            <h3 className="font-bold text-[#161616] mb-2">광고를 넣지 않는 페이지</h3>
                            <ul className="space-y-1">
                                <li>• 검색 결과 목록</li>
                                <li>• 원문을 읽지 못해 내용이 적은 공고 상세</li>
                                <li>• 법원 게시가 끝난 공고 상세</li>
                                <li>• 오류 화면과 내부 이동 페이지</li>
                            </ul>
                        </div>
                    </div>
                </section>

                <section>
                    <h2 className="text-xl font-bold text-[#161616] mb-3">4. 맞춤 광고와 쿠키</h2>
                    <p>
                        Google과 제3자 광고 사업자는 쿠키를 사용해 이전 방문 기록에 기반한 맞춤 광고를 표시할 수 있습니다.
                        맞춤 광고를 원하지 않으면{' '}
                        <a href="https://adssettings.google.com/?hl=ko" target="_blank" rel="noopener noreferrer" className="text-[#1F3D7A] underline">
                            Google 광고 설정
                        </a>
                        에서 맞춤 광고를 끌 수 있고, 브라우저 설정에서 쿠키를 차단할 수도 있습니다.
                        쿠키와 개인정보 처리에 관한 자세한 내용은{' '}
                        <Link href="/privacy" className="text-[#1F3D7A] underline">개인정보처리방침</Link>
                        에 있습니다.
                    </p>
                </section>

                <section>
                    <h2 className="text-xl font-bold text-[#161616] mb-3">5. 부적절한 광고를 발견했을 때</h2>
                    <p>
                        공고나 편집 내용과 무관한 광고, 오해를 부르는 금융·투자 광고, 불법·선정적 광고가 표시되면
                        페이지 주소와 화면 내용을{' '}
                        <Link href="/contact" className="text-[#1F3D7A] underline">문의</Link>
                        로 알려 주세요. 확인 후 Google의 신고 절차에 따라 차단을 요청합니다.
                    </p>
                </section>

                <section className="border border-[#161616] bg-[#F6F1C4] p-5">
                    <h2 className="text-base font-bold text-[#161616] mb-2">함께 보기</h2>
                    <ul className="space-y-1 text-sm">
                        <li><Link href="/editorial-policy" className="text-[#1F3D7A] underline">편집·데이터 운영 원칙</Link></li>
                        <li><Link href="/privacy" className="text-[#1F3D7A] underline">개인정보처리방침</Link></li>
                        <li><Link href="/about" className="text-[#1F3D7A] underline">서비스 소개</Link></li>
                        <li><Link href="/terms" className="text-[#1F3D7A] underline">이용약관</Link></li>
                    </ul>
                </section>

                <section className="border-t border-[#161616] pt-6 text-sm">
                    <h2 className="text-base font-bold text-[#161616] mb-3">시행일</h2>
                    <p>이 정책은 2026-12-11부터 적용합니다. 내용이 바뀌면 이 페이지에 적용일과 함께 안내합니다.</p>
                </section>
            </div>
        </article>
    );
}
