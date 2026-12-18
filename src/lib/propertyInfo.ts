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
    building: string | null; // 매각 대상 건물 종류(아파트 등)
    region: string | null; // 시도 약칭(서울·경기·광주·전남 …). 목록 필터용
}

// 시도 표기 → 약칭. 2026 광주·전남 통합특별시는 '광주·전남' 한 묶음으로 둔다(옛 표기도 같은 묶음).
const SIDO_SHORT: [RegExp, string][] = [
    [/^서울/, '서울'], [/^부산/, '부산'], [/^대구/, '대구'], [/^인천/, '인천'], [/^대전/, '대전'], [/^울산/, '울산'],
    [/^세종/, '세종'], [/^경기/, '경기'], [/^강원/, '강원'], [/^(?:충청북도|충북)/, '충북'], [/^(?:충청남도|충남)/, '충남'],
    [/^(?:전라북도|전북)/, '전북'], [/^(?:전남광주|광주|전라남도|전남)/, '광주·전남'],
    [/^(?:경상북도|경북)/, '경북'], [/^(?:경상남도|경남)/, '경남'], [/^제주/, '제주'],
];

// 시도 없이 시·군부터 적힌 주소용. 이름이 겹치는 곳(고성군 강원·경남, 광주시 경기·광주)은 넣지 않는다.
const CITY_SIDO: Record<string, string> = Object.fromEntries(
    ([
        ['경기', '수원 성남 의정부 안양 부천 광명 평택 동두천 안산 고양 과천 구리 남양주 오산 시흥 군포 의왕 하남 용인 파주 이천 안성 김포 화성 양주 포천 여주 연천 가평 양평'],
        ['강원', '춘천 원주 강릉 동해 태백 속초 삼척 홍천 횡성 영월 평창 정선 철원 화천 양구 인제 양양'],
        ['충북', '청주 충주 제천 보은 옥천 영동 증평 진천 괴산 음성 단양'],
        ['충남', '천안 공주 보령 아산 서산 논산 계룡 당진 금산 부여 서천 청양 홍성 예산 태안'],
        ['전북', '전주 군산 익산 정읍 남원 김제 완주 진안 무주 장수 임실 순창 고창 부안'],
        ['광주·전남', '목포 여수 순천 나주 광양 담양 곡성 구례 고흥 보성 화순 장흥 강진 해남 영암 무안 함평 영광 장성 완도 진도 신안'],
        ['경북', '포항 경주 김천 안동 구미 영주 영천 상주 문경 경산 의성 청송 영양 영덕 청도 고령 성주 칠곡 예천 봉화 울진 울릉 군위'],
        ['경남', '창원 진주 통영 사천 김해 밀양 거제 양산 의령 함안 창녕 남해 하동 산청 함양 거창 합천'],
        ['제주', '제주 서귀포'],
    ] as [string, string][]).flatMap(([sido, names]) => names.split(' ').map((n) => [n, sido])),
);

/** 주소 첫머리(시도 또는 시·군)로 시도 약칭을 정한다. 모르면 null. */
export function regionOf(address: string | null | undefined): string | null {
    if (!address) return null;
    const head = address.trim().split(/\s+/)[0] || '';
    for (const [re, short] of SIDO_SHORT) if (re.test(head)) return short;
    const city = head.replace(/(?:특례)?(?:시|군)$/, '');
    return CITY_SIDO[city] ?? null;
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
    return { address, more, land, building, region: regionOf(address) };
}

/** 카카오맵 검색 링크 */
export function kakaoMapUrl(address: string): string {
    return `https://map.kakao.com/link/search/${encodeURIComponent(address)}`;
}
