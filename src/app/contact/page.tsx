import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
    title: '문의하기',
    description: '로옥션(LawAuction)에 공고·데이터 오류 정정, 광고·제휴, 개인정보 관련 문의를 보내는 방법과 처리 절차를 안내합니다.',
    alternates: { canonical: '/contact' },
};

const EMAIL = 'openbrain.main@gmail.com';

interface ContactSection {
    no: string;
    title: string;
    desc: string;
    subject: string;
    items: string[];
    process: string;
    links?: { href: string; label: string }[];
}

const SECTIONS: ContactSection[] = [
    {
        no: '01',
        title: '공고·데이터 오류 및 정정 요청',
        desc: '공고 정보, 회차별 최저입찰가, 편집 글·계산기의 내용이 원문과 다르거나 오래된 경우 알려 주세요.',
        subject: '[로옥션] 데이터 오류·정정 요청',
        items: [
            '문제가 있는 페이지 주소(URL) 또는 공고 관리번호',
            '원문과 다른 부분(예: 2회차 최저입찰가, 공고만료일, 법원명)',
            '확인할 수 있는 근거(법원 공고 원문, 첨부파일 화면, 법령 조문 링크)',
        ],
        process: '접수 후 첨부 원문과 대조해 사실 여부를 확인하고, 오류가 확인되면 페이지를 고친 뒤 회신합니다. 원문에 없는 내용은 추정으로 채우지 않습니다.',
        links: [{ href: '/editorial-policy', label: '데이터·편집 원칙' }],
    },
    {
        no: '02',
        title: '광고·제휴 문의',
        desc: '광고 게재, 데이터 제휴, 서비스 협력에 관한 문의를 받습니다.',
        subject: '[로옥션] 광고·제휴 문의',
        items: [
            '문의 목적과 제안 내용(광고, 데이터 제공, 제휴 등)',
            '회사·단체명과 담당자 연락처',
            '희망 일정과 조건',
        ],
        process: '광고는 Google AdSense를 통해 자동으로 게재되며, 로옥션은 개별 광고 상품을 직접 판매하지 않습니다. 광고 위치와 기준은 광고 게재 정책에 정리해 두었습니다. 제휴 제안은 내용을 검토한 뒤 회신하며, 검토 결과와 관계없이 편집 내용은 바꾸지 않습니다.',
        links: [{ href: '/ads-policy', label: '광고 게재 정책' }],
    },
    {
        no: '03',
        title: '개인정보 관련 문의',
        desc: '공고에 표시된 개인 이름, 쿠키·맞춤 광고, 개인정보 처리에 관한 문의를 받습니다.',
        subject: '[로옥션] 개인정보 문의',
        items: [
            '요청 종류(열람, 정정, 삭제, 처리 정지)',
            '해당 페이지 주소와 화면에 표시된 내용',
            '본인 확인에 필요한 최소한의 정보',
        ],
        process: '공고 원문에 포함된 개인 이름은 수집 단계에서 성만 남기도록 처리하고 있습니다. 그 밖에 삭제·정정이 필요한 정보가 있으면 확인 후 처리 결과를 회신합니다.',
        links: [{ href: '/privacy', label: '개인정보처리방침' }],
    },
];

export default function ContactPage() {
    return (
        <div className="max-w-4xl mx-auto">
            <h1 className="text-3xl font-bold text-[#161616] mb-4">문의하기</h1>
            <p className="text-[#3A3A3A] leading-relaxed mb-8">
                문의는 아래 세 가지로 나누어 받습니다. 해당하는 항목에 필요한 내용을 적어 보내 주시면
                원문과 대조해 확인합니다. 1인 운영 서비스이므로 답변까지 영업일 기준 1~3일이 걸릴 수 있습니다.
            </p>

            <div className="space-y-6">
                {SECTIONS.map((section) => (
                    <section key={section.no} className="bg-[#FAF7EC] border border-[#161616] rounded-none overflow-hidden">
                        <div className="px-6 py-4 bg-[#F4F0E6] border-b border-[#161616] flex items-baseline gap-3">
                            <span className="num text-sm font-bold text-[#57534E]">{section.no}</span>
                            <h2 className="text-lg font-bold text-[#161616]">{section.title}</h2>
                        </div>
                        <div className="p-6 space-y-4">
                            <p className="text-[#3A3A3A] leading-relaxed">{section.desc}</p>

                            <div>
                                <h3 className="text-sm font-bold text-[#161616] mb-2">보내 주실 내용</h3>
                                <ul className="space-y-1.5 text-sm text-[#2E2B27]">
                                    {section.items.map((item) => (
                                        <li key={item} className="flex gap-2">
                                            <span aria-hidden="true" className="mt-2 h-1 w-1 shrink-0 rounded-full bg-[#161616]" />
                                            <span>{item}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>

                            <div className="bg-[#D7E7DF] border border-[#161616] p-4 text-sm leading-relaxed text-[#1F4D3F]">
                                <strong className="text-[#161616]">처리 방법</strong>
                                <p className="mt-1">{section.process}</p>
                            </div>

                            <div className="flex flex-wrap items-center gap-3">
                                <a
                                    href={`mailto:${EMAIL}?subject=${encodeURIComponent(section.subject)}`}
                                    className="inline-flex items-center min-h-11 px-4 border border-[#161616] bg-[#161616] text-[#FAF7EC] text-sm font-bold hover:bg-[#FAF7EC] hover:text-[#161616]"
                                >
                                    이메일 보내기 · {section.title}
                                </a>
                                {section.links?.map((link) => (
                                    <Link
                                        key={link.href}
                                        href={link.href}
                                        className="inline-flex items-center min-h-11 px-4 border border-[#161616] bg-[#FAF7EC] text-sm font-bold hover:bg-[#E9E4D8]"
                                    >
                                        {link.label} →
                                    </Link>
                                ))}
                            </div>
                        </div>
                    </section>
                ))}
            </div>

            <section className="mt-8 bg-[#FAF7EC] border border-[#161616] p-6">
                <h2 className="text-lg font-bold text-[#161616] mb-3">운영자 정보</h2>
                <dl className="text-sm text-[#2E2B27] space-y-1">
                    <div className="flex gap-3"><dt className="w-28 shrink-0 text-[#57534E]">서비스명</dt><dd>로옥션(LawAuction)</dd></div>
                    <div className="flex gap-3"><dt className="w-28 shrink-0 text-[#57534E]">운영 형태</dt><dd>개인사업자(1인 운영)</dd></div>
                    <div className="flex gap-3"><dt className="w-28 shrink-0 text-[#57534E]">사업자등록번호</dt><dd className="num">199-06-02412</dd></div>
                    <div className="flex gap-3"><dt className="w-28 shrink-0 text-[#57534E]">이메일</dt><dd className="break-all"><a href={`mailto:${EMAIL}`} className="text-[#1F3D7A] underline">{EMAIL}</a></dd></div>
                </dl>
            </section>

            <section className="mt-6 border-t border-[#161616] pt-5 text-sm text-[#3A3A3A] leading-relaxed">
                <p>
                    로옥션은 법원과 제휴·보증 관계가 없는 민간 정보 서비스입니다. 법원 업무나 경매·공매 절차에 관한
                    공식 문의는{' '}
                    <a href="https://www.scourt.go.kr" target="_blank" rel="noreferrer" className="text-[#1F3D7A] underline">
                        대한민국 법원 대국민서비스
                    </a>
                    를 이용해 주세요. 개별 사건의 권리관계·세무 판단에 관한 상담은 하지 않습니다.
                </p>
            </section>
        </div>
    );
}
