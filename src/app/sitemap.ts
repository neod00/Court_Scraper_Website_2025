import { MetadataRoute } from 'next';
import { getPublicBlogPosts } from '@/data/blog-posts';
import { supabase } from '@/lib/supabase';
import { getNoticeIndex, withText } from '@/lib/noticeIndex';
import { COURT_INDEX_MIN_NOTICES, courts } from '@/data/courts';
import { categories } from '@/data/categories';
import { nowKstStamp } from '@/lib/onbid';

export const revalidate = 3600;

const baseUrl = 'https://www.courtauction.site';

// 공고는 법원 게시판에 아직 게시 중인 것(공고만료일 ≥ 오늘)만 싣는다(2026-11-14).
// 게시가 끝난 공고는 페이지가 noindex 라 사이트맵에 넣지 않는다 — 기준은 noticeQuality.isIndexableNotice 와 같다.

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    // 정적 페이지에는 lastModified 를 붙이지 않는다 — 실제 수정일을 추적하지 않는 페이지에 날짜를 꾸며 넣지 않는다.
    const reviewedPages: MetadataRoute.Sitemap = [
        { url: baseUrl, changeFrequency: 'weekly', priority: 1 },
        { url: `${baseUrl}/about`, changeFrequency: 'monthly', priority: 0.7 },
        { url: `${baseUrl}/authors/lawauction-editorial-team`, changeFrequency: 'monthly', priority: 0.7 },
        { url: `${baseUrl}/editorial-policy`, changeFrequency: 'monthly', priority: 0.8 },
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
        { url: `${baseUrl}/blog`, changeFrequency: 'monthly', priority: 0.9 },
        { url: `${baseUrl}/glossary`, changeFrequency: 'monthly', priority: 0.7 },
    ];

    const reviewedBlogPages: MetadataRoute.Sitemap = getPublicBlogPosts().map((post) => ({
        url: `${baseUrl}/blog/${post.slug}`,
        lastModified: new Date(post.reviewedAt ?? post.updatedAt),
        changeFrequency: 'monthly' as const,
        priority: 0.8,
    }));

    // 공고 상세 — 게시 중이고 첨부 원문(content_text)이 저장된 공고만. content_text 는 attachment_text_extractor 가
    // '읽을 만한 원문'일 때만 채우므로 NULL 여부만으로 거르고, 본문은 내려받지 않는다(egress 절약).
    // 페이지 자체도 noticeQuality 게이트로 한 번 더 확인해 robots 를 정한다.
    let noticePages: MetadataRoute.Sitemap = [];
    try {
        const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10); // 한국 시각
        // Supabase 는 요청 1번에 최대 1,000행만 돌려주므로(.limit 이 커도 동일) 1,000건씩 나눠 받는다.
        const PAGE = 1000;
        const MAX_NOTICE_URLS = 5000;
        const data: { id: string; date_posted: string | null }[] = [];
        for (let from = 0; from < MAX_NOTICE_URLS; from += PAGE) {
            const { data: batch, error } = await supabase
                .from('court_notices')
                .select('id, date_posted')
                .eq('source_type', 'notice')
                .not('content_text', 'is', null)
                .gte('expiry_date', today)
                .order('date_posted', { ascending: false })
                .order('id', { ascending: true })
                .range(from, from + PAGE - 1);
            if (error) throw error;
            data.push(...(batch || []));
            if (!batch || batch.length < PAGE) break;
        }
        noticePages = data.map((n: { id: string; date_posted: string | null }) => ({
            url: `${baseUrl}/notice/${n.id}`,
            ...(n.date_posted ? { lastModified: new Date(n.date_posted) } : {}),
            changeFrequency: 'monthly' as const,
            priority: 0.6,
        }));
    } catch (error) {
        console.error('Error fetching notices for sitemap:', error);
    }

    // 온비드 물건 상세 — 공매재산명세·공고 서술문이 있는 진행 중 물건만(페이지 robots·광고와 같은 기준, onbid.isIndexableOnbid).
    let onbidPages: MetadataRoute.Sitemap = [];
    try {
        const { data, error } = await supabase
            .from('onbid_items')
            .select('cltr_mng_no, updated_at')
            .gte('bid_end', nowKstStamp())
            .eq('detail->>enriched', 'true')
            .eq('detail->>substantive', 'true')
            .order('bid_end', { ascending: true })
            .limit(1000);
        if (error) throw error;
        onbidPages = (data || []).map((o: { cltr_mng_no: string; updated_at: string | null }) => ({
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
