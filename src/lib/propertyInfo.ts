// 부동산 공고 목록에 붙일 한 줄 요약: 매각 대상 주소(지도 링크용)와 지목(또는 건물 종류).
//
// 주소는 상세 페이지 지도와 같은 규칙(propertyAddress)을 쓴다.
// 지목은 원문 표에서 '지목 낱말 + 면적' 꼴(예: '임야 193㎡', '답 1,240', '묘지 929')만 읽는다.
// '전'·'답'·'대' 같은 한 글자 지목은 다른 글에도 흔하므로 바로 뒤에 면적이 올 때만 인정한다.
// 토지 지목이 없으면 매각 대상 구역에서 건물 종류(아파트·다세대주택 등)를 찾는다. 확신이 없으면 null.

import { extractPropertyAddress } from '@/lib/propertyAddress';

export interface PropertyInfo {
    address: string | null; // 지도 검색에 쓸 주소(시도~번지)
    more: number; // 같은 구역에서 더 찾은 주소 수(일괄 매각 등)
    land: string[]; // 지목(나온 순서, 최대 3개)
    building: string | null; // 토지 지목이 없을 때 건물 종류
}

// 공간정보관리법 28개 지목. 긴 이름을 먼저 둬서 '목장용지'가 '목장'·'용지'로 잘리지 않게 한다.
const LAND_KINDS = [
    '목장용지', '공장용지', '학교용지', '주유소용지', '창고용지', '철도용지', '수도용지', '체육용지', '종교용지',
    '과수원', '광천지', '양어장', '유원지', '사적지', '잡종지',
    '임야', '염전', '주차장', '도로', '제방', '하천', '구거', '유지', '공원', '묘지',
    '전', '답', '대',
];

// 지목 + 면적(쉼표·소수 허용) + 선택 단위. 앞은 줄 처음·공백·괄호·구분자, 뒤 숫자는 지번이 아니도록
// '-' 이나 '번지'가 붙지 않게 한다.
const LAND_RE = new RegExp(
    `(?:^|[\\s(|/·,])(${LAND_KINDS.join('|')})\\s+(\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?\\s*(㎡|m2|m²|제곱미터|평)?(?![\\d-]|\\s*번지)`,
    'g',
);

const BUILDING_RE = /(아파트|오피스텔|다세대\s*주택|연립\s*주택|다가구\s*주택|단독\s*주택|도시형\s*생활\s*주택|근린\s*생활\s*시설|공장|창고|상가|숙박\s*시설)/;

const ANCHOR_RE = /(매각\s*대상|매각\s*목적물|매각\s*물건|공매\s*부동산|대상\s*(?:부동산|물건|자산)|부동산의?\s*표시|물건의?\s*표시|목적물의?\s*표시|소\s*재\s*지|파산재단\s*내역|매각할\s*(?:부동산|재산)|표\s*제\s*부)/;

// 입찰서 양식·유의사항 줄 등 매각 대상이 아닌 구역
const STOP_RE = /(입찰\s*(?:방법|일시|장소|보증금)|매각\s*(?:방법|조건)|유의\s*사항|입\s*찰\s*서)/;

// 시도 없이 시·군부터 적힌 주소(예: '안성시 서운면 신촌리 27-7'). 매각 대상 구역 안에서만 쓴다.
const LOOSE_ADDRESS_RE =
    /[가-힣]{1,6}(?:시|군)\s+(?:[가-힣]{1,6}구\s+)?(?:[가-힣0-9]{1,6}(?:읍|면)\s+)?[가-힣0-9]{1,8}(?:동|리|가)\s*(?:산\s*)?\d{1,5}(?:\s*-\s*\d{1,5})?(?!\d)/;
const BAD_LINE_RE = /(사무실|사무소|법률|법무|관재인|변호사|입찰\s*장소|개찰\s*장소|제출|접수|우편|전화|팩스|TEL|FAX|☎|법원)/i;

function landFrom(lines: string[]): string[] {
    const out: string[] = [];
    for (const line of lines) {
        for (const m of line.matchAll(LAND_RE)) {
            const kind = m[1];
            const digits = m[2].replace(/,/g, '');
            const unit = m[3];
            // 한 글자 지목은 단위가 있거나 면적이 두 자리 이상일 때만('(전 3)' 같은 이전 지번 표기를 거른다)
            if (kind.length === 1 && !unit && digits.length < 2) continue;
            if (!out.includes(kind)) out.push(kind);
            if (out.length >= 3) return out;
        }
    }
    return out;
}

export function extractPropertyInfo(text: string | null | undefined): PropertyInfo | null {
    if (!text) return null;
    const place = extractPropertyAddress(text);
    const lines = text.split('\n').map((l) => l.trim());

    // 매각 대상 구역: 제목 줄부터 다음 큰 항목(입찰 방법 등) 전까지, 최대 30줄씩
    const zones: string[] = [];
    for (let i = 0; i < lines.length; i++) {
        if (!ANCHOR_RE.test(lines[i])) continue;
        for (let j = i; j < Math.min(lines.length, i + 30); j++) {
            if (j > i && STOP_RE.test(lines[j])) break;
            zones.push(lines[j]);
        }
    }

    const land = landFrom(zones);

    let address = place?.address ?? null;
    let more = place?.more ?? 0;
    let addressLine = place?.line ?? null;
    if (!address) {
        const found: { a: string; line: string }[] = [];
        for (const line of zones) {
            if (BAD_LINE_RE.test(line)) continue;
            const m = line.match(LOOSE_ADDRESS_RE);
            if (m) {
                const a = m[0].replace(/\s+/g, ' ').replace(/\s*-\s*/g, '-').trim();
                if (!found.some((f) => f.a === a)) found.push({ a, line });
            }
        }
        if (found.length) {
            address = found[0].a;
            more = found.length - 1;
            addressLine = found[0].line;
        }
    }

    // 건물 종류는 토지 지목과 함께 보여 준다(집합건물은 대지권 지목 '대'만으로는 무엇인지 알 수 없다).
    // 매각 대상 주소 줄과 그 아래 6줄에서만 찾는다 — 상속인·채권자 주소의 '○○아파트'를 잡지 않으려고.
    // 주소를 못 찾았으면 토지 지목도 없을 때만 매각 대상 구역 전체에서 찾는다.
    let building: string | null = null;
    const at = addressLine ? lines.indexOf(addressLine) : -1;
    // 판독(OCR) 원문은 빈 줄이 많아 빈 줄은 세지 않는다.
    const near = at >= 0 ? lines.slice(at).filter(Boolean).slice(0, 7) : land.length === 0 ? zones : [];
    for (const line of near) {
        if (BAD_LINE_RE.test(line) || /\d{6}\s*-\s*[\d*]/.test(line)) continue; // 주민번호가 있는 줄은 사람 정보
        const m = line.match(BUILDING_RE);
        if (m) {
            building = m[1].replace(/\s+/g, '');
            break;
        }
    }

    if (!address && land.length === 0 && !building) return null;
    return { address, more, land, building };
}

/** 카카오맵 검색 링크 */
export function kakaoMapUrl(address: string): string {
    return `https://map.kakao.com/link/search/${encodeURIComponent(address)}`;
}
