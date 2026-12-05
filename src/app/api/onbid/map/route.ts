import { NextResponse } from 'next/server';
import { parseFilters } from '@/lib/onbid';
import { boundsFromSearchParams, clampBounds, fetchOnbidMapPoints } from '@/lib/onbidMap';
import type { MapBounds } from '@/lib/onbidMapTypes';

/**
 * 지도 이동·줌 뒤 화면 영역(bounds) 안의 물건을 다시 불러옵니다.
 * GET /api/onbid/map?s=..&w=..&n=..&e=..&sido=..&cat=..&price=..&cond=..&q=..
 * 같은 필터를 목록 화면(/onbid)과 공유합니다.
 */
export const dynamic = 'force-dynamic';

const KOREA_BOUNDS: MapBounds = { south: 33.0, west: 124.2, north: 38.8, east: 132.0 };

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url);
    const filters = parseFilters(Object.fromEntries(searchParams.entries()));
    const bounds = boundsFromSearchParams(searchParams) ?? clampBounds(KOREA_BOUNDS);
    const result = await fetchOnbidMapPoints(filters, bounds);
    return NextResponse.json(result, {
        headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' },
    });
}
