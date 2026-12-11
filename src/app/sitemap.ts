import { MetadataRoute } from 'next';
import { unstable_cache } from 'next/cache';
import { getPublicBlogPosts } from '@/data/blog-posts';
import { supabase } from '@/lib/supabase';
import { getNoticeIndex, withText } from '@/lib/noticeIndex';
import { isIndexableNotice } from '@/lib/noticeQuality';
import { isIndexableOnbid, nowKstStamp, type OnbidDetail } from '@/lib/onbid';
import { COURT_INDEX_MIN_NOTICES, courts } from '@/data/courts';
import { categories } from '@/data/categories';

// 2026-12-11: 빌드 시점에 만들어진 사이트맵이 그대로 캐시되어(마지막 생성 12-08, newest 공고 12-04)
// 그 뒤에 올라온 공고가 전부 빠져 있었다 — 페이지는 index 인데 사이트맵에는 없는 모순의 원인.
// 라우트는 요청마다 실행하고(force-dynamic), DB 조회 결과만 1시간 캐시한다(unstable_cache).
// 이렇게 하면 새 공고·마감된 공고가 한 시간 안에 사이트맵에 반영되고, 크롤러가 자주 와도 DB 부하는 그대로다.
export const dynamic = 'force-dynamic';

const baseUrl = 'https://www.courtauction.site';

function kstToday(): string {
    return new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
}

/**
 * 공고 상세 URL — 페이지의 색인 게이트(noticeQuality.isIndexableNotice)와 같은 함수로 거른다.
 * 사이트맵이 따로 기준을 갖지 않게 하는 것이 요점이다(사이트맵에 실렸는데 noindex 인 공고 0건).
 */
const loadNoticeUrls = unstable_cache(
    async (): Promise<{ id: string; date_posted: string | null }[]> => {
        const today = kstToday();
        // Supabase 는 요청 1번에 최대 1,000행만 돌려주므로 1,000건씩 나눠 받는다.
        const PAGE = 1000;
        const MAX_NOTICE_URLS = 5000;
        const rows: {
            id: string;
            date_posted: string | null;
            title: string | null;
            content_text: string | null;
            expiry_date: string | null;
        }[] = [];
        for (let from = 0; from < MAX_NOTICE_URLS; from += PAGE) {
            const { data, error } = await supabase
                .from('court_notices')
                .select('id, date_posted, title, content_text, expiry_date')
                .eq('source_type', 'notice')
                .not('content_text', 'is', null)
                .gte('expiry_date', today)
                .order('date_posted', { ascending: false })
                .order('id', { ascending: true })
                .range(from, from + PAGE - 1);
            if (error) throw error;
            rows.push(...(data || []));
            if (!data || data.length < PAGE) break;
        }
        return rows.filter(isIndexableNotice).map((n) => ({ id: n.id, date_posted: n.date_posted }));
    },
    ['sitemap-notice-urls-v4'],
    { revalidate: 3600 },
);

/**
 * 온비드 물건 상세 URL — 페이지의 색인 게이트(onbid.isIndexableOnbid)와 같은 함수로 거른다.
 * 2026-12-11: 이전 쿼리는 detail->>enriched / detail->>substantive 필터로 0건을 받아왔다(색인 가능한 물건이
 * 있는데도 사이트맵에 한 건도 없었다). 먼저 서버에서 걸러 작은 응답만 받고, 그 필터가 빈 결과·오류를 내면
 * 마감이 가까운 순으로 훑어 같은 함수로 다시 거른다(둘 다 1시간 캐시).
 */
const loadOnbidUrls = unstable_cache(
    async (): Promise<{ cltr_mng_no: string; updated_at: string | null }[]> => {
        type Row = { cltr_mng_no: string; updated_at: string | null; bid_end: string | null; detail: OnbidDetail | null };
        const now = nowKstStamp();
        const scan = () =>
            supabase
                .from('onbid_items')
                .select('cltr_mng_no, updated_at, bid_end, detail')
                .gte('bid_end', now)
                .order('bid_end', { ascending: true })
                .order('cltr_mng_no', { ascending: true });

        let rows: Row[] = [];
        const filtered = await scan()
            .eq('detail->>enriched', 'true')
            .eq('detail->>substantive', 'true')
            .limit(2000);
        if (filtered.error) {
            console.error('sitemap: onbid JSON filter failed, falling back to scan:', filtered.error.message);
        } else {
            rows = (filtered.data || []) as unknown as Row[];
        }
        if (rows.length === 0) {
            const all = await scan().limit(2000);
            if (all.error) {
                console.error('sitemap: onbid scan failed:', all.error.message);
                return [];
            }
            rows = (all.data || []) as unknown as Row[];
        }
        const kept = rows.filter((r) => isIndexableOnbid({ bid_end: r.bid_end, detail: r.detail }));
        if (kept.length === 0) console.warn('sitemap: no indexable onbid items');
        return kept.map((r) => ({ cltr_mng_no: r.cltr_mng_no, updated_at: r.updated_at }));
    },
    ['sitemap-onbid-urls-v4'],
    { revalidate: 3600 },
);

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    // 정적 페이지에는 lastModified 를 붙이지 않는다 — 실제 수정일을 추적하지 않는 페이지에 날짜를 꾸며 넣지 않는다.
    const reviewedPages: MetadataRoute.Sitemap = [
        { url: baseUrl, changeFrequency: 'weekly', priority: 1 },
        { url: `${baseUrl}/about`, changeFrequency: 'monthly', priority: 0.7 },
        { url: `${baseUrl}/authors/lawauction-editorial-team`, changeFrequency: 'monthly', priority: 0.7 },
        { url: `${baseUrl}/editorial-policy`, changeFrequency: 'monthly', priority: 0.8 },
        { url: `${baseUrl}/ads-policy`, changeFrequency: 'yearly', priority: 0.5 },
        { url: `${baseUrl}/privacy`, changeFrequency: 'yearly', priority: 0.4 },
        { url: `${baseUrl}/terms`, changeFrequency: 'yearly', priority: 0.4 },
        { url: `${baseUrl}/contact`, changeFrequency: 'yearly', priority: 0.5 },
        { url: `${baseUrl}/faq`, changeFrequency: 'monthly', priority: 0.6 },
        { url: `${baseUrl}/court`, changeFrequency: 'daily', priority: 0.9 },
        { url: `${baseUrl}/tools`, changeFrequency: 'monthly', priority: 0.9 },
        { url: `${baseUrl}/tools/acquisition-tax`, changeFrequency: 'monthly', priority: 0.9 },
        { url: `${baseUrl}/tools/bid-calculator`, changeFrequency: 'monthly', priority: 0.8 },
        { url: `${baseUrl}/tools/vehicle-transfer`, changeFrequency: 'monthly', priority: 0.8 },
        { url: `${baseUrl}/tools/roi-calculator`, changeFrequency: 'monthly', priority: 0.7 },
        { url: `${baseUrl}/tools/share-area`, changeFrequency: 'monthly', priority: 0.7 },
        { url: `${baseUrl}/tools/round-cost`, changeFrequency: 'monthly', priority: 0.7 },
        { url: `${baseUrl}/tools/bid-deposit`, changeFrequency: 'monthly', priority: 0.7 },
        { url: `${baseUrl}/tools/brokerage-fee`, changeFrequency: 'monthly', priority: 0.7 },
        { url: `${baseUrl}/tools/loan`, changeFrequency: 'monthly', priority: 0.7 },
        { url: `${baseUrl}/tools/bond-recovery`, changeFrequency: 'monthly', priority: 0.7 },
        { url: `${baseUrl}/datalab`, changeFrequency: 'daily', priority: 0.8 },
        { url: `${baseUrl}/onbid`, changeFrequency: 'daily', priority: 0.9 },
        { url: `${baseUrl}/onbid/map`, changeFrequency: 'daily', priority: 0.6 },
        { url: `${baseUrl}/blog`, changeFrequency: 'monthly', priority: 0.9 },
        { url: `${baseUrl}/glossary`, changeFrequency: 'monthly', priority: 0.7 },
    ];

    const reviewedBlogPages: MetadataRoute.Sitemap = getPublicBlogPosts().map((post) => ({
        url: `${baseUrl}/blog/${post.slug}`,
        lastModified: new Date(post.reviewedAt ?? post.updatedAt),
        changeFrequency: 'monthly' as const,
        priority: 0.8,
    }));

    let noticePages: MetadataRoute.Sitemap = [];
    try {
        noticePages = (await loadNoticeUrls()).map((n) => ({
            url: `${baseUrl}/notice/${n.id}`,
            ...(n.date_posted ? { lastModified: new Date(n.date_posted) } : {}),
            changeFrequency: 'monthly' as const,
            priority: 0.6,
        }));
    } catch (error) {
        console.error('Error fetching notices for sitemap:', error);
    }

    let onbidPages: MetadataRoute.Sitemap = [];
    try {
        onbidPages = (await loadOnbidUrls()).map((o) => ({
            url: `${baseUrl}/onbid/${o.cltr_mng_no}`,
            ...(o.updated_at ? { lastModified: new Date(o.updated_at) } : {}),
            changeFrequency: 'daily' as const,
            priority: 0.5,
        }));
    } catch (error) {
        console.error('Error fetching onbid items for sitemap:', error);
    }

    // 법원별·자산 유형별 랜딩 — 공고가 충분한 법원만(페이지 robots 와 같은 기준)
    const noticeIndex = withText(await getNoticeIndex());
    const courtPages: MetadataRoute.Sitemap = courts
        .filter((c) => noticeIndex.filter((n) => n.court === c.name).length >= COURT_INDEX_MIN_NOTICES)
        .map((c) => ({ url: `${baseUrl}/court/${c.slug}`, changeFrequency: 'daily' as const, priority: 0.8 }));
    const categoryPages: MetadataRoute.Sitemap = categories.map((c) => ({
        url: `${baseUrl}/category/${c.slug}`,
        changeFrequency: 'daily' as const,
        priority: 0.8,
    }));

    return [...reviewedPages, ...courtPages, ...categoryPages, ...reviewedBlogPages, ...noticePages, ...onbidPages];
}
