'use client';

/**
 * 온비드 지도(🗺️ 지도 보기) — "지도 보면서 검색".
 *
 * - 왼쪽(모바일 위) 지도에 물건별 최저가 말풍선 핀. 유형별 점 색으로 구분합니다.
 * - 겹치지 않도록 현재 줌에서 화면 픽셀 격자로 묶어 클러스터(건수)로 보여 줍니다.
 * - 지도를 옮기면 그 영역의 물건을 다시 불러오고(자동), 끄면 아래 버튼으로 직접
 *   재검색합니다. 필터(유형·가격·저감률·검색어)는 목록 화면과 같은 주소로 넘깁니다.
 * - 핀을 누르면 물건 요약 팝업(이름·소재지·감정가/최저가/비율·상세 링크)이 열리고,
 *   오른쪽(아래) 목록의 같은 물건이 강조됩니다.
 *
 * 타일은 OpenStreetMap + CARTO Positron — 별도 지도 API 키 없이 동작합니다.
 * 표시 문구는 공개 자료 사실값이며 매수 권유·수익 전망은 쓰지 않습니다.
 */
import 'leaflet/dist/leaflet.css';
import './onbid-map.css';
import L from 'leaflet';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { OnbidFilters } from '@/lib/onbid';
import {
    categoryColor,
    ddayLabel,
    GEO_LABEL,
    krwLabel,
    pinPriceLabel,
    shortBidEnd,
    type OnbidMapPoint,
    type OnbidMapResult,
} from '@/lib/onbidMapTypes';

interface Props {
    initial: OnbidMapResult;
    filters: OnbidFilters;
    center: [number, number];
    zoom: number;
}

function esc(text: string): string {
    return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function popupHtml(p: OnbidMapPoint): string {
    const ratio = p.ratio != null ? `${p.ratio}%` : '-';
    const price = krwLabel(p.lowAmt);
    return `
<div class="onbid-pop">
    <div class="pop-top">
        <span class="pop-cat" style="--pin:${categoryColor(p.category)}"><i></i>${esc(p.category ?? '기타')}</span>
        <span class="pop-dday">${esc(ddayLabel(p.bidEnd))} · ${esc(shortBidEnd(p.bidEnd))}</span>
    </div>
    <a class="pop-name" href="/onbid/${encodeURIComponent(p.cltrMngNo)}">${esc(p.name)}</a>
    <p class="pop-addr">${esc(p.addr ?? p.sigungu ?? '-')}</p>
    <dl>
        <div class="pop-row"><dt>최저입찰가</dt><dd>${esc(price)}</dd></div>
        <div class="pop-row"><dt>감정가</dt><dd>${esc(krwLabel(p.apslAmt))}</dd></div>
        <div class="pop-row"><dt>감정가 대비</dt><dd>${esc(ratio)}</dd></div>
    </dl>
    <p class="pop-geo">${esc(GEO_LABEL[p.precision])}</p>
    <a class="onbid-pop-more" href="/onbid/${encodeURIComponent(p.cltrMngNo)}">물건 상세 보기 →</a>
</div>`;
}

export default function OnbidMapView({ initial, filters, center, zoom }: Props) {
    const mapEl = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<L.Map | null>(null);
    const layerRef = useRef<L.LayerGroup | null>(null);
    const markersById = useRef<Map<string, L.Marker>>(new Map());
    const searchRef = useRef<() => void>(() => {});
    const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const listRef = useRef<HTMLUListElement | null>(null);

    const [points, setPoints] = useState<OnbidMapPoint[]>(initial.points);
    const [meta, setMeta] = useState({
        matched: initial.matched,
        poolTotal: initial.poolTotal,
        partial: initial.partial,
        state: initial.state,
    });
    const [selected, setSelected] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [autoSearch, setAutoSearch] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [tick, setTick] = useState(0);
    const autoRef = useRef(true);
    const suppressRef = useRef(false);

    useEffect(() => {
        autoRef.current = autoSearch;
    }, [autoSearch]);

    // ---------------------------------------------------------------- 재검색
    const runSearch = useCallback(async () => {
        const map = mapRef.current;
        if (!map) return;
        const b = map.getBounds();
        const params = new URLSearchParams();
        params.set('s', b.getSouth().toFixed(4));
        params.set('w', b.getWest().toFixed(4));
        params.set('n', b.getNorth().toFixed(4));
        params.set('e', b.getEast().toFixed(4));
        if (filters.sido) params.set('sido', filters.sido);
        if (filters.category) params.set('cat', filters.category);
        if (filters.price) params.set('price', filters.price);
        if (filters.cond) params.set('cond', filters.cond);
        if (filters.q) params.set('q', filters.q);

        setLoading(true);
        setError(null);
        try {
            const res = await fetch(`/api/onbid/map?${params.toString()}`, { cache: 'no-store' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = (await res.json()) as OnbidMapResult;
            setPoints(data.points);
            setMeta({ matched: data.matched, poolTotal: data.poolTotal, partial: data.partial, state: data.state });
            setSelected((prev) => (prev && data.points.some((p) => p.id === prev) ? prev : null));
            setTick((t) => t + 1);
        } catch (e) {
            setError(e instanceof Error ? e.message : '검색 실패');
        } finally {
            setLoading(false);
        }
    }, [filters]);

    useEffect(() => {
        searchRef.current = () => {
            if (timerRef.current) clearTimeout(timerRef.current);
            timerRef.current = setTimeout(() => {
                void runSearch();
            }, 350);
        };
    }, [runSearch]);

    // ---------------------------------------------------------------- 지도 초기화
    useEffect(() => {
        const el = mapEl.current;
        if (!el || mapRef.current) return;
        const map = L.map(el, {
            center,
            zoom,
            zoomControl: true,
            scrollWheelZoom: true,
            attributionControl: true,
        });
        mapRef.current = map;
        L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
            subdomains: 'abcd',
            maxZoom: 19,
            attribution:
                '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> 기여자 &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener">CARTO</a>',
        }).addTo(map);
        layerRef.current = L.layerGroup().addTo(map);

        map.on('moveend', () => {
            if (suppressRef.current) return;
            if (autoRef.current) searchRef.current();
        });
        map.on('zoomend', () => setTick((t) => t + 1));

        const onResize = () => {
            map.invalidateSize();
            setTick((t) => t + 1);
        };
        window.addEventListener('resize', onResize);
        return () => {
            window.removeEventListener('resize', onResize);
            if (timerRef.current) clearTimeout(timerRef.current);
            map.remove();
            mapRef.current = null;
            layerRef.current = null;
        };
        // center/zoom 은 최초 1회만 씁니다(이후에는 사용자가 옮긴 위치를 지킵니다).
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // ---------------------------------------------------------------- 핀 그리기
    useEffect(() => {
        const map = mapRef.current;
        const layer = layerRef.current;
        if (!map || !layer) return;
        layer.clearLayers();
        markersById.current.clear();
        if (points.length === 0) return;

        const zoomNow = map.getZoom();
        const cell = zoomNow >= 14 ? 0 : zoomNow >= 11 ? 46 : zoomNow >= 9 ? 58 : 72;

        const groups = new Map<string, { lat: number; lng: number; items: OnbidMapPoint[] }>();
        for (const p of points) {
            const pt = map.latLngToContainerPoint([p.lat, p.lng]);
            const key = cell > 0 ? `${Math.floor(pt.x / cell)}:${Math.floor(pt.y / cell)}` : p.id;
            const g = groups.get(key);
            if (g) {
                g.items.push(p);
                g.lat += p.lat;
                g.lng += p.lng;
            } else {
                groups.set(key, { lat: p.lat, lng: p.lng, items: [p] });
            }
        }

        for (const g of groups.values()) {
            if (g.items.length === 1) {
                const p = g.items[0];
                const isSel = p.id === selected;
                const icon = L.divIcon({
                    className: 'onbid-pin-wrap',
                    html: `<div class="onbid-pin${isSel ? ' is-selected' : ''}" style="--pin:${categoryColor(
                        p.category,
                    )}"><span class="dot"></span>${esc(pinPriceLabel(p.lowAmt))}</div>`,
                    iconSize: [0, 0],
                    iconAnchor: [0, 0],
                });
                const marker = L.marker([p.lat, p.lng], {
                    icon,
                    title: `${p.name} · ${krwLabel(p.lowAmt)}`,
                    riseOnHover: true,
                });
                marker.bindPopup(popupHtml(p), { minWidth: 244, maxWidth: 244, autoPanPadding: [28, 28] });
                marker.on('click', () => setSelected(p.id));
                marker.addTo(layer);
                markersById.current.set(p.id, marker);
            } else {
                const n = g.items.length;
                const lat = g.lat / n;
                const lng = g.lng / n;
                const dominant = g.items.reduce<Record<string, number>>((acc, p) => {
                    const key = p.category ?? '기타';
                    acc[key] = (acc[key] ?? 0) + 1;
                    return acc;
                }, {});
                const top = Object.entries(dominant).sort((a, b) => b[1] - a[1])[0]?.[0] ?? '기타';
                const icon = L.divIcon({
                    className: 'onbid-pin-wrap',
                    html: `<div class="onbid-pin is-cluster" style="--pin:${categoryColor(
                        top,
                    )}"><span class="dot"></span>${n}건</div>`,
                    iconSize: [0, 0],
                    iconAnchor: [0, 0],
                });
                const marker = L.marker([lat, lng], {
                    icon,
                    title: `${n}건 — 눌러서 확대`,
                    zIndexOffset: 500,
                });
                marker.on('click', () => {
                    map.setView([lat, lng], Math.min(map.getZoom() + 2, 16), { animate: true });
                });
                marker.addTo(layer);
            }
        }

        // 고른 물건의 팝업을 열어 둡니다.
        if (selected) {
            const marker = markersById.current.get(selected);
            if (marker) marker.openPopup();
        }
    }, [points, selected, tick]);

    // 고른 목록 항목이 보이도록 스크롤
    useEffect(() => {
        if (!selected || !listRef.current) return;
        const node = listRef.current.querySelector<HTMLElement>(`[data-id="${selected}"]`);
        node?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, [selected]);

    const shownNote = useMemo(() => {
        if (meta.state === 'unconfigured') return '온비드 데이터가 아직 연결되지 않았습니다.';
        if (meta.state === 'missing_table') return '온비드 물건 테이블이 아직 없습니다.';
        if (meta.state === 'error') return '물건을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.';
        const parts = [`이 지역 ${meta.matched.toLocaleString('ko-KR')}건${meta.partial ? ' 이상' : ''}`];
        if (meta.matched > points.length) parts.push(`지도에 ${points.length}건 표시`);
        if (meta.partial && meta.poolTotal > meta.matched) {
            parts.push(`필터 전체 ${meta.poolTotal.toLocaleString('ko-KR')}건`);
        }
        if (meta.partial) parts.push('확대하면 더 정확합니다');
        return parts.join(' · ');
    }, [meta, points.length]);

    const pick = (p: OnbidMapPoint) => {
        setSelected(p.id);
        const map = mapRef.current;
        if (map) {
            suppressRef.current = true;
            map.setView([p.lat, p.lng], Math.max(map.getZoom(), 14), { animate: true });
            setTimeout(() => {
                suppressRef.current = false;
            }, 800);
        }
        const marker = markersById.current.get(p.id);
        marker?.openPopup();
    };

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border border-[#161616] bg-[#FAF7EC] px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => void runSearch()}
                        className="border border-[#161616] bg-[#161616] px-3 py-1.5 text-[12px] font-bold text-[#FAF7EC] hover:bg-[#3A3A3A]"
                    >
                        🔄 이 지역 재검색
                    </button>
                    <label className="flex cursor-pointer items-center gap-1.5 text-[12px] font-semibold text-[#3A3A3A]">
                        <input
                            type="checkbox"
                            checked={autoSearch}
                            onChange={(e) => setAutoSearch(e.target.checked)}
                            className="h-3.5 w-3.5 accent-[#161616]"
                        />
                        지도를 옮기면 자동 검색
                    </label>
                </div>
                <div className="flex items-center gap-2">
                    {loading && (
                        <span className="text-[11px] font-bold tracking-[0.08em] text-[#8A2B12]">불러오는 중…</span>
                    )}
                    <span className="num text-[12px] font-bold text-[#3A3A3A]">{shownNote}</span>
                </div>
            </div>

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
                <div className="onbid-map relative h-[380px] overflow-hidden border border-[#161616] bg-[#EFEADE] sm:h-[460px] lg:h-[calc(100vh-230px)] lg:min-h-[520px]">
                    <div ref={mapEl} className="h-full w-full" aria-label="온비드 공매 물건 지도" />
                    {points.length === 0 && !loading && (
                        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                            <div className="max-w-xs border border-[#161616] bg-[#FAF7EC]/95 px-4 py-3 text-center">
                                <p className="text-[13px] font-bold">이 지역에 조건에 맞는 물건이 없습니다</p>
                                <p className="mt-1 text-[11px] leading-relaxed text-[#57534E]">
                                    지도를 줄이거나 옮겨 보세요. 위 필터에서 지역·가격을 넓힐 수도 있습니다.
                                </p>
                            </div>
                        </div>
                    )}
                    {error && (
                        <div className="absolute bottom-2 left-2 right-2 border border-[#8A2B12] bg-[#FAF7EC]/95 px-3 py-1.5 text-[11px] font-semibold text-[#8A2B12]">
                            {error} — 🔄 이 지역 재검색으로 다시 시도해 주세요.
                        </div>
                    )}
                    <div className="pointer-events-none absolute right-2 top-2 z-[500] border border-[#161616] bg-[#FAF7EC]/95 px-2 py-1">
                        <div className="flex items-center gap-2.5 text-[10px] font-bold text-[#3A3A3A]">
                            {(['토지', '상가', '주거', '기타'] as const).map((c) => (
                                <span key={c} className="flex items-center gap-1">
                                    <i
                                        className="block h-2 w-2"
                                        style={{ backgroundColor: categoryColor(c) }}
                                        aria-hidden
                                    />
                                    {c}
                                </span>
                            ))}
                        </div>
                    </div>
                </div>

                <div className="flex min-h-0 flex-col border border-[#161616] bg-[#FAF7EC]">
                    <div className="flex items-center justify-between border-b border-[#161616] px-3 py-2">
                        <h2 className="text-[13px] font-extrabold">이 지역 물건</h2>
                        <span className="num text-[11px] text-[#8B8375]">
                            {points.length.toLocaleString('ko-KR')}건
                        </span>
                    </div>
                    {points.length === 0 ? (
                        <p className="px-3 py-6 text-center text-[12px] text-[#57534E]">
                            지도에 보이는 물건이 없습니다.
                        </p>
                    ) : (
                        <ul
                            ref={listRef}
                            className="max-h-[420px] divide-y divide-[#C9C2B4] overflow-y-auto lg:max-h-[calc(100vh-290px)]"
                        >
                            {points.map((p) => {
                                const active = p.id === selected;
                                return (
                                    <li key={p.id} data-id={p.id}>
                                        <button
                                            type="button"
                                            onClick={() => pick(p)}
                                            aria-pressed={active}
                                            className={`flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition-colors ${
                                                active ? 'bg-[#161616] text-[#FAF7EC]' : 'hover:bg-[#E9E4D8]'
                                            }`}
                                        >
                                            <span
                                                className="mt-1 block h-2.5 w-2.5 shrink-0"
                                                style={{ backgroundColor: categoryColor(p.category) }}
                                                aria-hidden
                                            />
                                            <span className="min-w-0 flex-1">
                                                <span className="flex items-baseline justify-between gap-2">
                                                    <span className="truncate text-[12px] font-bold">{p.name}</span>
                                                    <span className="num shrink-0 text-[11px] font-bold">
                                                        {pinPriceLabel(p.lowAmt)}
                                                    </span>
                                                </span>
                                                <span
                                                    className={`mt-0.5 block truncate text-[11px] ${
                                                        active ? 'text-[#C9C2B4]' : 'text-[#57534E]'
                                                    }`}
                                                >
                                                    {p.addr ?? p.sigungu ?? '-'}
                                                </span>
                                                <span
                                                    className={`mt-0.5 flex items-center gap-2 text-[10px] ${
                                                        active ? 'text-[#C9C2B4]' : 'text-[#8B8375]'
                                                    }`}
                                                >
                                                    <span className="num">{ddayLabel(p.bidEnd)}</span>
                                                    <span>{p.category ?? '기타'}</span>
                                                    {p.ratio != null && <span className="num">감정가 {p.ratio}%</span>}
                                                    <span>{GEO_LABEL[p.precision].replace(' 중심 근사', '')}</span>
                                                </span>
                                            </span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                    <div className="border-t border-[#C9C2B4] px-3 py-2 text-[11px] leading-relaxed text-[#8B8375]">
                        핀 위치는 지번 좌표가 있으면 그 자리에, 없으면 읍·면·동·시군구 중심에 조금 흩어서
                        표시합니다. 실제 필지 경계와 다를 수 있으니 상세 화면의 지도 링크로 다시 확인하세요.
                    </div>
                </div>
            </div>
        </div>
    );
}
