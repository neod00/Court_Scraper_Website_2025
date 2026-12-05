import Link from 'next/link';
import { buildOnbidQuery, type OnbidFilters } from '@/lib/onbid';

/**
 * 목록 보기 / 지도 보기 전환 — 필터(지역·유형·가격·검색어)를 그대로 들고 이동합니다.
 * /onbid 에서는 지도로, /onbid/map 에서는 목록으로.
 */
export default function OnbidViewToggle({ filters, view }: { filters: OnbidFilters; view: 'list' | 'map' }) {
    const item = (active: boolean) =>
        `inline-flex items-center gap-1.5 border border-[#161616] px-3 py-1.5 text-[13px] font-bold transition-colors ${
            active ? 'bg-[#161616] text-[#FAF7EC]' : 'bg-[#FAF7EC] hover:bg-[#E9E4D8]'
        }`;
    return (
        <nav aria-label="보기 방식" className="flex items-center gap-0">
            <Link
                href={buildOnbidQuery(filters, '/onbid')}
                aria-current={view === 'list' ? 'page' : undefined}
                className={`${item(view === 'list')} -mr-px`}
            >
                📋 목록 보기
            </Link>
            <Link
                href={buildOnbidQuery(filters, '/onbid/map')}
                aria-current={view === 'map' ? 'page' : undefined}
                className={item(view === 'map')}
            >
                🗺️ 지도 보기
            </Link>
        </nav>
    );
}
