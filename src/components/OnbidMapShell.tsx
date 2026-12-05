'use client';

/**
 * 지도는 브라우저에서만 그립니다(Leaflet 은 window 를 씁니다) — ssr:false 동적 로드.
 * 서버 컴포넌트(app/onbid/map/page.tsx)가 처음 영역의 물건을 미리 받아 넘겨 줍니다.
 */
import dynamic from 'next/dynamic';
import type { OnbidFilters } from '@/lib/onbid';
import type { OnbidMapResult } from '@/lib/onbidMapTypes';

const OnbidMapView = dynamic(() => import('./OnbidMapView'), {
    ssr: false,
    loading: () => (
        <div className="flex h-[380px] items-center justify-center border border-[#161616] bg-[#FAF7EC] sm:h-[460px]">
            <p className="text-[13px] font-bold text-[#57534E]">지도를 불러오는 중…</p>
        </div>
    ),
});

export default function OnbidMapShell(props: {
    initial: OnbidMapResult;
    filters: OnbidFilters;
    center: [number, number];
    zoom: number;
}) {
    return <OnbidMapView {...props} />;
}
