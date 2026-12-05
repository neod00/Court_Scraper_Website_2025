import type { Metadata } from 'next';
import Link from 'next/link';
import OnbidFilterBar from '@/components/OnbidFilterBar';
import OnbidMapShell from '@/components/OnbidMapShell';
import OnbidViewToggle from '@/components/OnbidViewToggle';
import { buildOnbidQuery, parseFilters, SIDO_OPTIONS } from '@/lib/onbid';
import { clampBounds, fetchOnbidMapPoints } from '@/lib/onbidMap';
import { sidoCenter, sidoShort } from '@/lib/onbidGeo';
import { MAX_MAP_POINTS, type MapBounds } from '@/lib/onbidMapTypes';

export const revalidate = 300;

export const metadata: Metadata = {
    title: '온비드 공매 지도 검색 | 로옥션',
    description:
        '한국자산관리공사 온비드에서 공매 중인 전국 부동산을 지도에서 바로 찾아봅니다. 지도를 옮기면 그 지역 물건을 다시 불러오고, 최저입찰가 말풍선과 유형별 색으로 감정가 대비 비율·마감일을 함께 봅니다.',
    keywords: '온비드 지도, 공매 지도, 온비드 공매 지도검색, 공매 물건 지도, 캠코 공매, 상가 공매, 토지 공매',
    alternates: { canonical: '/onbid/map' },
};

interface PageProps {
    searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const KOREA_BOUNDS: MapBounds = { south: 33.0, west: 124.2, north: 38.8, east: 132.0 };
const KOREA_CENTER: [number, number] = [36.4, 127.9];

/** 지역 칩이 있으면 그 시도 중심에서 시작합니다. */
function initialView(sidoLabel: string): { center: [number, number]; zoom: number; bounds: MapBounds } {
    if (!sidoLabel) return { center: KOREA_CENTER, zoom: 7, bounds: KOREA_BOUNDS };
    const option = SIDO_OPTIONS.find((s) => s.label === sidoLabel);
    const short = sidoShort(option?.values[0] ?? null);
    const center = sidoCenter(short);
    if (!center) return { center: KOREA_CENTER, zoom: 7, bounds: KOREA_BOUNDS };
    return {
        center: [center[0], center[1]],
        zoom: 9,
        bounds: clampBounds({
            south: center[0] - 0.72,
            west: center[1] - 0.85,
            north: center[0] + 0.72,
            east: center[1] + 0.85,
        }),
    };
}

export default async function OnbidMapPage({ searchParams }: PageProps) {
    const sp = await searchParams;
    const filters = parseFilters(sp);
    const view = initialView(filters.sido);
    const initial = await fetchOnbidMapPoints(filters, view.bounds);
    const hasFilter = Boolean(filters.sido || filters.category || filters.price || filters.cond || filters.q);

    return (
        <div className="space-y-6">
            <header className="border-b-2 border-[#161616] pb-5">
                <p className="mb-2 text-[12px] font-bold tracking-[0.18em] text-[#57534E]">ONBID · 지도에서 찾기</p>
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <h1 className="text-3xl font-extrabold leading-tight sm:text-4xl">온비드 공매 지도 검색</h1>
                    <OnbidViewToggle filters={filters} view="map" />
                </div>
                <p className="mt-2 max-w-3xl text-[14px] leading-relaxed text-[#3A3A3A]">
                    지도를 옮기면 보이는 지역의 공매 물건을 그때그때 불러옵니다. 핀의 숫자는 최저입찰가이고, 색으로
                    토지·상가·주거를 구분합니다. 핀을 누르면 감정가 대비 비율·마감일·상세 링크가 열립니다.
                </p>
                <p className="mt-1.5 text-[12px] text-[#8B8375]">
                    자료 출처: 공공데이터포털 온비드 물건목록·물건상세·낙찰결과, 건축물대장(건축HUB). 매일 04:00(KST) 갱신.
                </p>
            </header>

            <OnbidFilterBar filters={filters} total={initial.poolTotal} basePath="/onbid/map" />

            <OnbidMapShell
                key={buildOnbidQuery(filters, '/onbid/map')}
                initial={initial}
                filters={filters}
                center={view.center}
                zoom={view.zoom}
            />

            {hasFilter && (
                <p className="text-[12px] text-[#8B8375]">
                    필터가 걸려 있습니다 —{' '}
                    <Link
                        href={buildOnbidQuery(
                            { ...filters, sido: '', category: '', price: '', cond: '', q: '', page: 1 },
                            '/onbid/map',
                        )}
                        className="font-bold text-[#161616] underline"
                    >
                        필터 초기화
                    </Link>
                </p>
            )}

            <section aria-labelledby="onbid-map-guide" className="border-t-2 border-[#161616] pt-6">
                <h2 id="onbid-map-guide" className="mb-4 text-xl font-extrabold">
                    지도에 적힌 것을 읽는 법
                </h2>
                <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                    <div>
                        <h3 className="mb-1.5 border-b border-[#161616] pb-1 text-[14px] font-bold">핀과 묶음</h3>
                        <p className="text-[13px] leading-relaxed text-[#3A3A3A]">
                            핀의 숫자는 최저입찰가입니다(예: <b>2,300만</b>, <b>1.4억</b>). 물건이 겹칠 만큼 지도를
                            줄이면 <b>12건</b> 같은 묶음으로 보이고, 묶음을 누르면 그 근처로 확대됩니다. 한 화면에는
                            최대 {MAX_MAP_POINTS}건까지 그리며, 그보다 많으면 “이 지역 N건” 으로 전체 건수를 알려
                            줍니다.
                        </p>
                    </div>
                    <div>
                        <h3 className="mb-1.5 border-b border-[#161616] pb-1 text-[14px] font-bold">핀 위치의 정확도</h3>
                        <p className="text-[13px] leading-relaxed text-[#3A3A3A]">
                            물건에 좌표(지번·도로명)가 있으면 그 자리에 찍고, 없으면 읍·면·동 → 시군구 → 시도 중심에
                            조금 흩어서 표시합니다. 팝업 아래에 <b>좌표 확인</b>인지 <b>동 중심 근사</b>인지 적어 두었
                            습니다. 근사 위치는 필지 경계와 다르므로 상세 화면의 카카오맵·네이버 지도 링크로 다시 확인
                            하세요.
                        </p>
                    </div>
                    <div>
                        <h3 className="mb-1.5 border-b border-[#161616] pb-1 text-[14px] font-bold">자동·수동 재검색</h3>
                        <p className="text-[13px] leading-relaxed text-[#3A3A3A]">
                            기본은 지도를 옮길 때마다 그 영역을 다시 불러옵니다. 자동 검색을 끄면 위의{' '}
                            <b>🔄 이 지역 재검색</b> 버튼으로 직접 갱신할 수 있습니다. 지역·유형·가격·저감률·검색어
                            필터는 목록 화면과 똑같이 동작하며, 조건은 주소에 남아 공유할 수 있습니다.
                        </p>
                    </div>
                </div>
                <div className="mt-6 border border-[#C9C2B4] bg-[#FAF7EC] p-4 text-[12.5px] leading-relaxed text-[#57534E]">
                    <b className="text-[#161616]">알려 둡니다.</b> 이 화면은 공개된 공매 공고를 정리한 정보
                    서비스이며, 특정 물건의 매수·입찰을 권유하지 않습니다. 지도 위치는 근사값일 수 있고 금액·권리는
                    수집 시점 기준이므로, 입찰 전 온비드 공고 원문·감정평가서·등기사항전부증명서를 직접 확인해야
                    합니다. 로옥션은 이를 근거로 한 거래의 결과에 책임지지 않습니다.
                </div>
            </section>
        </div>
    );
}
