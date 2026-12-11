// 공고 상세의 확인 체크포인트(FAQ)를 공고마다 다르게 만든다.
//
// 2026-12-11 이전에는 403개 공고에 같은 4문항이 그대로 붙어 페이지 간 중복 신호가 강했다.
// 여기서는 ① 자산 유형(부동산·차량·기계설비·채권·주식·특허·기타)과 ② 회차표 유무로 문항을 나누고,
// ③ 첨부 원문에서 읽어낸 그 공고의 값(감정가·최저입찰가·기일·보증금 비율·물건 식별 정보)을 답변에 인용한다.
// 값은 원문 표기에서 읽은 것만 쓰고, 읽지 못한 항목은 '원문에서 확인되지 않음'이라고 밝힌다.
import type { RoundRow } from '@/lib/noticeText';

export type NoticeFaqKind = 'real_estate' | 'vehicle' | 'machinery' | 'bond' | 'share' | 'ip' | 'other';

export interface NoticeFaqInput {
    title: string;
    category: string;
    court_name: string;
    date_posted: string;
    department?: string | null;
    expiry_date?: string | null;
    original_text?: string | null;
    rounds?: RoundRow[] | null;
    phone?: string | null;
    today?: string; // YYYY-MM-DD (KST)
}

export interface NoticeFaqItem {
    q: string;
    a: string;
}

export interface NoticeFact {
    label: string;
    value: string;
}

const KIND_LABEL: Record<NoticeFaqKind, string> = {
    real_estate: '부동산',
    vehicle: '차량',
    machinery: '기계설비·유체동산',
    bond: '채권',
    share: '주식·지분',
    ip: '특허·상표',
    other: '기타 자산',
};

const won = (n: number) => `${n.toLocaleString('ko-KR')}원`;

function kstToday(): string {
    return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
}

/** 제목을 먼저 보고, 제목이 애매할 때만 DB category → 원문 앞부분 순서로 자산 종류를 정한다.
 *  원문에는 채권자 목록·보증금 같은 낱말이 흔히 섞여 있어 원문 낱말을 먼저 보면 유형이 틀린다. */
export function noticeFaqKind(input: NoticeFaqInput): NoticeFaqKind {
    const title = input.title || '';
    const body = (input.original_text || '').slice(0, 1500);
    if (/특허|상표|실용신안|디자인권|지식재산/.test(title)) return 'ip';
    if (/채권|매출채권|대여금|공사대금|구상권|어음/.test(title)) return 'bond';
    if (/주식|주권|지분|출자증권/.test(title)) return 'share';
    // 건설기계는 차량 등록 대상이 아니므로 기계설비로 본다.
    if (/굴삭기|지게차|포크레인|크레인|로더|덤프트럭|건설기계/.test(title)) return 'machinery';
    if (/차량|자동차|승용차|이륜차|오토바이|화물차|승합차|버스|트럭/.test(title)) return 'vehicle';
    if (/기계|설비|장치|금형|프레스|공작기계|생산라인|유체동산|집기|비품|재고/.test(title)) return 'machinery';

    if (input.category === 'real_estate') return 'real_estate';
    if (input.category === 'vehicle') return 'vehicle';

    if (/특허|상표|실용신안|지식재산/.test(body)) return 'ip';
    if (/채권|매출채권|대여금|공사대금|구상권|어음/.test(body)) return 'bond';
    if (/주식|주권|출자증권/.test(body)) return 'share';
    if (/굴삭기|지게차|크레인|로더|건설기계/.test(body)) return 'machinery';
    if (/차량|자동차|승용차|이륜차|화물차|승합차|트럭/.test(body)) return 'vehicle';
    if (/기계|설비|장치|금형|프레스|유체동산|비품|재고/.test(body)) return 'machinery';
    return 'other';
}

export function noticeFaqKindLabel(kind: NoticeFaqKind): string {
    return KIND_LABEL[kind];
}

/** 라벨 뒤 가까운 곳의 첫 금액을 읽는다. 라벨을 우선순위 순서로 보고, 같은 라벨이 여러 번이면 가장 가까운 값을 쓴다. */
function amountNearLabel(text: string, labels: string[], window = 40): number | null {
    for (const label of labels) {
        const labelPositions = [...text.matchAll(new RegExp(`(?:${label})`, 'g'))].map((m) => m.index ?? -1);
        if (labelPositions.length === 0) continue;
        for (const m of text.matchAll(/(\d{1,3}(?:,\d{3})+|\d{4,})\s*원?/g)) {
            const n = Number(m[1].replace(/,/g, ''));
            if (!(n >= 10_000)) continue;
            const at = m.index ?? -1;
            const gaps = labelPositions.filter((p) => at > p && at - p <= window).map((p) => at - p);
            if (gaps.length > 0) return n;
        }
    }
    return null;
}

/** '보증금은 최저매각가격의 10%' 같은 표기에서 라벨 뒤 첫 비율을 읽는다. 라벨 우선순위 순서로 본다. */
function percentNearLabel(text: string, labels: string[], window = 30): number | null {
    for (const label of labels) {
        const labelPositions = [...text.matchAll(new RegExp(`(?:${label})`, 'g'))].map((m) => m.index ?? -1);
        if (labelPositions.length === 0) continue;
        for (const m of text.matchAll(/(\d{1,3})\s*[%％]/g)) {
            const n = Number(m[1]);
            if (!(n > 0 && n <= 100)) continue;
            const at = m.index ?? -1;
            const gaps = labelPositions.filter((p) => at > p && at - p <= window).map((p) => at - p);
            if (gaps.length > 0) return n;
        }
    }
    return null;
}

function firstMatch(text: string, re: RegExp): string | null {
    const m = text.match(re);
    return m ? m[0] : null;
}

export interface NoticeFaqFacts {
    kind: NoticeFaqKind;
    kindLabel: string;
    items: NoticeFaqItem[];
    facts: NoticeFact[];
    hasRounds: boolean;
}

export function buildNoticeFaq(input: NoticeFaqInput): NoticeFaqFacts {
    const kind = noticeFaqKind(input);
    const text = input.original_text || '';
    const today = input.today || kstToday();
    const rounds = input.rounds && input.rounds.length >= 2 ? input.rounds : null;
    const court = input.court_name || input.department || '해당 법원';

    const appraised = amountNearLabel(text, ['감정(?:가|평가액|평가가액|평가금액)', '감정평가액', '감정가격']);
    const salePrice = amountNearLabel(text, ['매각\\s*(?:예정)?\\s*가격', '매각최저가격', '최저입찰가|최저매각가격|최저매각금액|최저입찰가격']);
    const faceAmount = amountNearLabel(text, ['액면가액|액면금액|액면|채권금액']);
    const firstRound = rounds?.[0]?.price ?? null;
    const lastRound = rounds ? rounds[rounds.length - 1].price : null;
    // 보증금 비율은 표기가 제각각이라(입찰가의 10%, 보증금 10% (최저입찰가 기준) …) 명시적 패턴을 먼저 본다.
    // '잔금 매매금액의 90%'처럼 다른 항목의 비율을 보증금으로 오독하지 않게 하는 장치다.
    const depositRate = (() => {
        const patterns = [
            /입찰가의\s*(\d{1,3})\s*[%％]/,
            /입찰보증금[^%\n]{0,12}?(\d{1,3})\s*[%％]/,
            /최저(?:입찰|매각)가(?:격)?의\s*(\d{1,3})\s*[%％]/,
            /참가보증금[^%\n]{0,12}?(\d{1,3})\s*[%％]/,
        ];
        for (const re of patterns) {
            const m = text.match(re);
            if (m) {
                const n = Number(m[1]);
                if (n > 0 && n <= 50) return n;
            }
        }
        return percentNearLabel(text, ['입찰보증금', '매수신청보증금', '보증금'], 20);
    })();

    // 다음 입찰 기일: 회차표 일정 중 오늘 이후 첫 날짜.
    const nextRound = rounds?.find((r) => {
        const m = r.schedule[0]?.match(/(20\d{2})\.\s*(\d{1,2})\.\s*(\d{1,2})/);
        return m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` >= today : false;
    }) ?? null;
    // 회차표가 없는 공고는 원문에 적힌 날짜 중 오늘 이후 첫 날짜를 일정 후보로만 제시한다.
    const textDate = rounds ? null : (() => {
        for (const m of text.matchAll(/(20\d{2})\.\s*(\d{1,2})\.\s*(\d{1,2})/g)) {
            const iso = `${m[1]}-${String(Number(m[2])).padStart(2, '0')}-${String(Number(m[3])).padStart(2, '0')}`;
            if (iso >= today) return `${m[1]}. ${Number(m[2])}. ${Number(m[3])}.`;
        }
        return null;
    })();

    const facts: NoticeFact[] = [];
    if (appraised) facts.push({ label: '감정가(원문)', value: won(appraised) });
    if (faceAmount) facts.push({ label: '채권 액면(원문)', value: won(faceAmount) });
    if (salePrice && !firstRound) facts.push({ label: '매각 예정가격(원문)', value: won(salePrice) });
    if (firstRound) facts.push({ label: `1회차 최저입찰가(회차표)`, value: won(firstRound) });
    if (rounds && lastRound && rounds.length > 1) {
        facts.push({ label: `${rounds[rounds.length - 1].round}회차 최저입찰가(회차표)`, value: won(lastRound) });
    }
    if (nextRound) facts.push({ label: '다음 입찰 일정(회차표)', value: `${nextRound.round}회차 ${nextRound.schedule[0] || ''}`.trim() });
    if (depositRate) facts.push({ label: '입찰보증금 비율(원문)', value: `${depositRate}%` });
    if (input.expiry_date) facts.push({ label: '법원 게시 만료일', value: input.expiry_date });

    const priceSentence = (() => {
        const parts: string[] = [];
        if (faceAmount) parts.push(`채권 액면 ${won(faceAmount)}`);
        if (appraised) parts.push(`감정가 ${won(appraised)}`);
        if (firstRound) parts.push(`${rounds![0].round}회차 최저입찰가 ${won(firstRound)}`);
        if (rounds && lastRound && rounds.length > 1) parts.push(`마지막 ${rounds[rounds.length - 1].round}회차 ${won(lastRound)}`);
        if (parts.length === 0 && salePrice) parts.push(`원문에 적힌 매각 예정가격 ${won(salePrice)}`);
        if (parts.length === 0) return '첨부 원문에서 가격 표기를 읽지 못했습니다. 공고 원문(첨부파일)의 매각조건 항목에서 확인해야 합니다.';
        return `${parts.join(', ')}입니다.`;
    })();

    const roundSentence = rounds
        ? `원문 회차표에는 ${rounds.length}개 회차가 적혀 있습니다.${nextRound ? ` 다음 일정은 ${nextRound.round}회차 ${nextRound.schedule[0] || ''}입니다.` : ' 오늘 이후 일정이 표에 없어 추가 입찰 여부는 관재인 사무실에 확인해야 합니다.'}`
        : '첨부 원문에서 회차별 최저입찰가 표를 확인하지 못했습니다. 이 공고는 회차 정보 없이 매각 조건만 적혀 있을 수 있으므로 첨부 공고문과 관재인 안내를 봐야 합니다.';

    const depositSentence = depositRate
        ? `원문에 입찰보증금 비율이 ${depositRate}%로 적혀 있습니다. 기준 금액(최저입찰가 기준인지 입찰가 기준인지)과 납부 방법은 같은 문단에서 확인하세요.`
        : '보증금 비율은 원문에서 읽지 못했습니다. 공고마다 5~20%로 다르고 기준 금액도 달라, 첨부 공고문의 매각조건을 봐야 합니다.';

    const contact = input.phone ? `문의처(${input.phone})` : `${court} 관재인 사무소`;
    const expiry = input.expiry_date ? `법원 게시 만료일은 ${input.expiry_date}입니다. ` : '';

    let items: NoticeFaqItem[];
    switch (kind) {
        case 'real_estate':
            items = [
                {
                    q: '이 공고의 매각 가격은 얼마인가요?',
                    a: `${priceSentence} ${roundSentence}`,
                },
                {
                    q: '다음 입찰 일정은 언제인가요?',
                    a: nextRound
                        ? `원문 회차표 기준으로 ${nextRound.round}회차 일정이 ${nextRound.schedule[0] || ''}으로 적혀 있습니다. ${nextRound.round > 1 ? '앞 회차에서 낙찰됐을 수 있으므로 ' : ''}진행 여부와 입찰 장소는 ${contact}에 확인하세요. ${expiry}`
                        : textDate
                            ? `회차표는 없지만 원문에 ${textDate} 일정이 적혀 있습니다. 입찰 장소와 방법은 첨부 공고문과 ${contact} 안내로 확인하세요. ${expiry}`
                            : `${expiry}회차표에서 오늘 이후 일정을 읽지 못했습니다. 입찰일과 장소는 첨부 공고문과 ${contact} 안내가 기준입니다.`,
                },
                {
                    q: '권리관계와 점유 상태는 무엇으로 확인하나요?',
                    a: `법원 경매 공고라면 매각물건명세서·현황조사서·등기사항전부증명서를 서로 대조하고, 회생·파산 자산매각이라면 공고 원문의 매각조건과 ${court} 관재인 안내를 확인해야 합니다. 이 페이지의 요약은 원문을 대신하지 않습니다.`,
                },
                {
                    q: '보증금과 잔금은 어떻게 확인하나요?',
                    a: `${depositSentence} 잔금 기한과 납부 계좌는 공고 원문 또는 계약서에 적힌 값이 기준입니다.`,
                },
            ];
            break;
        case 'vehicle': {
            const carNo = firstMatch(text, /\d{2,3}\s*[가-힣]\s*\d{4}/);
            const year = firstMatch(text, /(19|20)\d{2}\s*년\s*식/);
            const km = firstMatch(text, /[\d,]+\s*km/i);
            const idParts = [carNo ? `차량번호 ${carNo.replace(/\s/g, '')}` : null, year ? `연식 ${year}` : null, km ? `주행거리 ${km}` : null].filter(Boolean);
            items = [
                {
                    q: '차량 정보는 무엇으로 확인하나요?',
                    a: idParts.length > 0
                        ? `원문에 ${idParts.join(', ')}가 적혀 있습니다. 차종·사양·사고 이력은 첨부 공고문과 자동차등록원부로 다시 확인해야 합니다.`
                        : '첨부 원문에서 차량번호·연식·주행거리를 읽지 못했습니다. 공고 원문의 차량 표시 항목과 자동차등록원부를 확인해야 합니다.',
                },
                {
                    q: '압류·저당·체납은 누가 정리하나요?',
                    a: '경매로 산 차량은 매각허가 후 법원 촉탁으로 말소되는 것이 원칙이지만, 관재인·관리인 매각은 공고와 계약서에 정한 조건을 따릅니다. 자동차세·과태료·보험료의 승계 범위도 같은 문서에서 확인해야 합니다.',
                },
                {
                    q: '차량은 어디서 인도받나요?',
                    a: `보관 장소와 열쇠·서류 인계 방법은 공고 원문에 적혀 있습니다. 현장 확인 가능 여부와 출고 시간은 ${contact}에 문의해야 하며, 견인·탁송 비용은 별도로 계산해야 합니다.`,
                },
                {
                    q: '이전등록 기한과 취득세는 어떻게 되나요?',
                    a: '등록된 자동차를 양수하면 매수한 날부터 15일 이내에 이전등록을 신청해야 합니다(자동차관리법 제12조). 취득세는 승용차 비영업용 7%, 승합·화물 비영업용 5%, 영업용 4% 등 차종·용도별로 다르며, 이전 비용은 /tools/vehicle-transfer에서 계산해 볼 수 있습니다.',
                },
            ];
            break;
        }
        case 'machinery':
            items = [
                {
                    q: '품목과 수량은 무엇인가요?',
                    a: `공고 제목은 “${input.title}”입니다. 품목·수량·모델명은 첨부 공고문의 물건 목록에 적혀 있으므로, 원문 목록과 이 페이지의 요약을 대조해야 합니다. ${roundSentence}`,
                },
                {
                    q: '철거·반출은 누가 책임지나요?',
                    a: /매수인\s*부담|매수자\s*부담|철거|반출/.test(text)
                        ? '원문에 철거·반출 부담에 관한 문구가 있습니다. 매수인 부담인지, 설치된 건물의 임대차 종료 시점이 언제인지에 따라 운송·원상복구 비용이 달라지므로 계약 전에 확인해야 합니다.'
                        : '원문에서 철거·반출 책임 문구를 확인하지 못했습니다. 설치 장소의 건물 관계와 반출 시점은 관재인 사무소에 문의해야 합니다.',
                },
                {
                    q: '가동 상태나 현장 확인은 가능한가요?',
                    a: '기계설비는 현상대로 매각되고 성능을 보장하지 않는 경우가 많습니다. 현장 확인 가능 여부와 조건은 공고와 관재인 안내에 따르며, 허가 없이 출입해서는 안 됩니다.',
                },
                {
                    q: '가격과 보증금은 어떻게 확인하나요?',
                    a: `${priceSentence} ${depositSentence} 부가가치세가 매각가에 포함인지 별도인지도 같은 문단에서 확인해야 합니다.`,
                },
            ];
            break;
        case 'bond':
            items = [
                {
                    q: '매각 대상 채권의 액면과 가격은 얼마인가요?',
                    a: `${priceSentence} 채권 액면(원금)과 매각 예정가, 이자·지연손해금 표기는 원문 채권 목록에서 확인해야 합니다.`,
                },
                {
                    q: '채무자와 담보·소멸시효는 어떻게 확인하나요?',
                    a: `채무자 명칭, 담보·보증 유무, 이미 받은 판결·지급명령, 마지막 이행 요구 시점을 채권 목록과 관련 서류로 확인해야 합니다. 소멸시효 진행 상황은 채권마다 달라 일괄로 단정할 수 없습니다.`,
                },
                {
                    q: '채권을 사면 바로 받을 수 있나요?',
                    a: '채권양도 사실을 채무자에게 통지하거나 채무자의 승낙을 받아야 채무자에게 대항할 수 있습니다(민법 제450조). 통지는 보통 양도인인 관재인이 하며, 계약서에 방법이 적혀 있습니다.',
                },
                {
                    q: '회수 가능성과 비용은 어떻게 계산하나요?',
                    a: `회수율은 보장되지 않습니다. 예상 회수율과 회수 비용을 넣어 손익분기 회수율을 /tools/bond-recovery에서 계산해 볼 수 있습니다. ${depositSentence}`,
                },
            ];
            break;
        case 'share':
            items = [
                {
                    q: '매각 대상 주식은 몇 주인가요?',
                    a: `${priceSentence} 주식 수와 지분율은 원문 목록의 표기를 기준으로 확인해야 하며, 소수 지분인지 경영권과 연결되는지도 함께 봐야 합니다.`,
                },
                {
                    q: '정관의 양도 제한은 없나요?',
                    a: '주식 양도를 이사회 승인 등으로 제한하는 정관 조항이 있으면 매수 후 명의개서가 거절될 수 있습니다(상법 제335조). 발행회사 정관과 주주명부를 확인해야 합니다.',
                },
                {
                    q: '명의개서와 권리 행사는 어떻게 하나요?',
                    a: '주권이 발행된 주식은 주권 교부와 주주명부 명의개서가 필요하고, 명의개서 전에는 회사에 대항할 수 없습니다(상법 제337조). 배당·의결권 행사 시점도 명의개서 이후입니다.',
                },
                {
                    q: '가격은 어떻게 판단하나요?',
                    a: '비상장주식은 시세가 없어 상속세 및 증여세법의 보충적 평가방법(순자산가치·순손익가치)으로 시가를 산정하는 경우가 많습니다(같은 법 제63조). 감정가와 이 평가액이 다를 수 있으므로 회사 재무제표와 함께 확인해야 합니다.',
                },
            ];
            break;
        case 'ip':
            items = [
                {
                    q: '어떤 권리가 매각 대상인가요?',
                    a: `${priceSentence} 특허·상표의 등록번호, 권리 범위(청구항·지정상품), 공유 지분 여부를 원문에서 확인해야 합니다.`,
                },
                {
                    q: '존속기간과 연차료는 어떻게 되나요?',
                    a: '특허권·상표권은 존속기간과 연차료(등록료) 납부가 권리 유지의 조건입니다. 미납이 있으면 권리가 소멸했을 수 있으므로, 등록원부와 특허청 안내에서 상태를 확인해야 합니다.',
                },
                {
                    q: '이전등록은 어떻게 하나요?',
                    a: '권리 이전은 이전등록을 마쳐야 효력이 생기는 것이 원칙입니다. 필요한 서류와 절차는 특허청 등록 안내와 관재인 안내로 확인해야 합니다.',
                },
                {
                    q: '보증금과 잔금은 어떻게 확인하나요?',
                    a: `${depositSentence} ${expiry}입찰·계약 일정은 첨부 공고문을 기준으로 확인하세요.`,
                },
            ];
            break;
        default:
            items = [
                {
                    q: '이 공고의 매각 가격은 얼마인가요?',
                    a: `${priceSentence} ${roundSentence}`,
                },
                {
                    q: '무엇이 매각 대상인가요?',
                    a: `공고 제목은 “${input.title}”이고 ${court}가 게시했습니다. 대상 물건의 표시는 첨부 공고문의 물건 목록과 대조해야 합니다.`,
                },
                {
                    q: '입찰 방법과 일정은 어떻게 확인하나요?',
                    a: nextRound
                        ? `원문 회차표에 ${nextRound.round}회차 ${nextRound.schedule[0] || ''} 일정이 적혀 있습니다. 제출 방법과 장소는 공고 원문과 ${contact} 안내를 따라야 합니다.`
                        : `회차표에서 일정을 읽지 못했습니다. 입찰 방법·일정·제출 서류는 첨부 공고문과 ${contact} 안내가 기준입니다. ${expiry}`,
                },
                {
                    q: '보증금과 잔금은 어떻게 확인하나요?',
                    a: `${depositSentence} 낙찰 후 대금 납부 기한과 계약 조건은 공고 원문에 적힌 값이 기준입니다.`,
                },
            ];
    }

    return { kind, kindLabel: KIND_LABEL[kind], items, facts, hasRounds: Boolean(rounds) };
}
