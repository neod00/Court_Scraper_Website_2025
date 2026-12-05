-- 온비드 공매 물건 (전국) — 로옥션 /onbid
--
-- 실행 위치: Supabase 대시보드 → SQL Editor (또는 psql)
-- 여러 번 실행해도 안전하도록 작성했습니다(if not exists / create or replace).
--
-- 수집 스크립트: scripts_onbid/onbid_scraper.py
--   - 서비스 롤 키로 upsert 하므로 RLS 를 우회합니다.
--   - 웹사이트는 anon 키 + 아래 SELECT 정책으로 읽습니다.
--
-- 지도(🗺️ /onbid/map)는 아래 lat/lng 가 있으면 그 자리에 핀을 찍고,
-- 없으면 주소(시도·시군구·읍면동)의 중심 좌표로 근사해 그립니다.
-- 그래서 이 스크립트를 다시 돌리지 않아도 지도가 비지 않습니다.

create table if not exists public.onbid_items (
    id uuid primary key default gen_random_uuid(),
    cltr_mng_no text not null,              -- 온비드 물건관리번호 (물건 단위 고유키)
    pbct_cdtn_no text,                      -- 공고조건번호 (회차)
    onbid_cltrno text,                      -- 온비드 물건번호
    onbid_pbanc_no text,                    -- 온비드 공고번호
    pbct_no text,                           -- 입찰번호
    name text not null,                     -- 물건명
    sido text,                              -- 시도 (온비드 표기 그대로)
    sigungu text,                           -- 시군구
    addr text,                              -- 소재지 (시도 + 시군구 + 읍면동)
    scls text,                              -- 소분류 (대지·근린생활시설 등)
    category text check (category in ('토지', '상가', '주거', '기타')),
    tags jsonb not null default '[]'::jsonb, -- 카드 배지: 압류/국유·수의계약/법정지상권/용도지역 등
    apsl_amt bigint,                        -- 감정평가금액 (원)
    low_amt bigint,                         -- 최저입찰가 (원)
    ratio int,                              -- 최저입찰가 / 감정평가금액 * 100
    usbd_cnt int,                           -- 유찰횟수
    land_sqms numeric,                      -- 토지면적 (㎡)
    bld_sqms numeric,                       -- 건물면적 (㎡)
    bid_start text,                         -- 입찰 시작 (YYYYMMDDHHMI)
    bid_end text,                           -- 입찰 마감 (YYYYMMDDHHMI)
    stat text,                              -- 물건상태 (입찰준비중·입찰진행중 등)
    prpt_div text,                          -- 재산구분 (압류·국유·공유·수탁·기타)
    pvct_yn text,                           -- 수의계약 대상 여부 Y/N
    has_ebr boolean not null default false, -- 법정지상권 기재 여부
    lease_status text,                      -- 임차인없음 / 후순위임차(n) / 대항력의심(n)
    evc_target text,                        -- 매수자 부담 항목 (명도책임 등)
    apsl_url text,                          -- 감정평가서 다운로드 링크
    thumb_url text,                         -- 대표 사진
    photo_urls jsonb not null default '[]'::jsonb,
    detail jsonb not null default '{}'::jsonb, -- 권리·임차·배당요구·건축물대장·낙찰통계 등 상세
    lat double precision,                   -- 지도 위도 (정확 좌표 또는 시군구 근사)
    lng double precision,                   -- 지도 경도
    geo_precision text,                     -- exact | sigungu (근사 여부 표기용)
    updated_at timestamptz not null default now(),
    constraint onbid_items_cltr_mng_no_key unique (cltr_mng_no)
);

-- 이미 운영 중인 테이블에도 지도용 좌표 컬럼을 더합니다.
-- (Supabase SQL Editor 에서 이 세 줄만 따로 실행해도 됩니다.)
alter table public.onbid_items add column if not exists lat double precision;
alter table public.onbid_items add column if not exists lng double precision;
alter table public.onbid_items add column if not exists geo_precision text;

create index if not exists idx_onbid_items_sido on public.onbid_items (sido);
create index if not exists idx_onbid_items_category on public.onbid_items (category);
create index if not exists idx_onbid_items_low_amt on public.onbid_items (low_amt);
create index if not exists idx_onbid_items_ratio on public.onbid_items (ratio);
create index if not exists idx_onbid_items_bid_end on public.onbid_items (bid_end);

-- 목록 화면은 "진행 중"만 조회하므로 (입찰마감, 최저가) 묶음 인덱스를 하나 더 둡니다.
create index if not exists idx_onbid_items_active on public.onbid_items (bid_end, low_amt);

-- 지도: 화면 영역(lat/lng 범위)으로 걸러 읽을 때 씁니다.
create index if not exists idx_onbid_items_geo
    on public.onbid_items (lat, lng)
    where lat is not null and lng is not null;

-- 읽기 전용 공개 정책 (anon 키로 SELECT)
alter table public.onbid_items enable row level security;

drop policy if exists "Allow public read access" on public.onbid_items;
create policy "Allow public read access" on public.onbid_items
    for select to public using (true);

-- 목록 상단 요약 KPI (평균 최저가율 등) — 집계는 서버에서 한 번에 계산합니다.
-- 테이블이 비어 있으면 total 0 을 돌려주고, 웹사이트는 그대로 "집계 전" 상태를 보여 줍니다.
create or replace function public.onbid_overview()
returns json
language sql
stable
security definer
set search_path = public
as $$
    with active as (
        select *
        from public.onbid_items
        where bid_end >= to_char(now() at time zone 'Asia/Seoul', 'YYYYMMDDHH24MI')
    )
    select json_build_object(
        'total', count(*),
        'avg_ratio', round(avg(ratio)::numeric, 1),
        'under50', count(*) filter (where ratio is not null and ratio <= 50),
        'pvct', count(*) filter (where pvct_yn = 'Y'),
        'ebr', count(*) filter (where has_ebr),
        'updated', max(updated_at)
    )
    from active;
$$;

grant execute on function public.onbid_overview() to anon, authenticated;

-- 참고: 수집 스크립트는 SUPABASE_SERVICE_ROLE_KEY 로 insert/update/delete 하며 RLS 를 우회합니다.
-- 참고: 입찰이 끝난 물건은 스크립트가 7일 뒤 삭제합니다(웹사이트는 bid_end 기준으로 이미 제외).
