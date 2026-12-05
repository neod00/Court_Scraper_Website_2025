# 온비드 공매 수집 (전국) — scripts_onbid

로옥션 `/onbid`(전국 온비드 공매) 화면의 데이터를 만드는 수집기입니다.
공공데이터포털 온비드 OpenAPI 만 사용하며(크롤링 없음), 결과는 Supabase `public.onbid_items` 에 upsert 합니다.

> **워크플로 파일 위치 안내**
> 매일 자동 수집을 돌리는 GitHub Actions 정의는 `scripts_onbid/daily_onbid.workflow.yml` 에 있습니다.
> 저장소 연결 앱에 워크플로 파일 쓰기 권한이 없어 `.github/workflows/` 아래에 직접 커밋하지 못했습니다.
> GitHub 웹에서 **Add file → Create new file** 로 `.github/workflows/daily_onbid.yml` 을 만들고 이 파일 내용을
> 그대로 붙여 넣으면 됩니다(그 뒤 이 복사본은 지워도 됩니다).

## 처음 한 번만 하면 되는 일

1. **Supabase SQL 실행** — 저장소 루트의 `supabase_onbid_schema.sql` 을 Supabase 대시보드 → SQL Editor 에서 실행합니다.
   (테이블 · 인덱스 · 공개 읽기 정책 · 요약 함수 `onbid_overview()` 가 함께 만들어집니다.)
2. **GitHub Secrets 등록** — 저장소 Settings → Secrets and variables → Actions
   | 이름 | 값 |
   |---|---|
   | `ONBID_API_KEY` | 공공데이터포털 서비스키 (온비드 물건목록/상세/낙찰결과 + 건축HUB 사용 승인) |
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase 프로젝트 URL |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase 서비스 롤 키 (쓰기용, 절대 공개 금지) |
3. **첫 수집 실행** — Actions → `Daily Onbid Scrape` → Run workflow.
   매일 04:00(KST) 에 자동으로 돕니다.

## 손으로 돌려 보기

```bash
export ONBID_API_KEY=...
export NEXT_PUBLIC_SUPABASE_URL=...
export SUPABASE_SERVICE_ROLE_KEY=...

# 1) Supabase 없이 결과만 확인
python scripts_onbid/onbid_scraper.py --dry-run --out /tmp/onbid.json --detail-limit 20

# 2) 실제 저장
python scripts_onbid/onbid_scraper.py --detail-limit 200
```

| 옵션 | 뜻 |
|---|---|
| `--days 30` | 오늘부터 30일 안에 입찰이 있는 물건만 수집 |
| `--detail-limit 200` | 한 번에 상세(권리·건축물대장)를 보강할 최대 물건 수 |
| `--geo-limit 250` | 한 번에 지도 좌표(lat/lng)를 채울 최대 물건 수. `0` 이면 끔 |
| `--max-seconds 1500` | 실행 시간 상한(초). 넘으면 상세 보강을 멈추고 저장 |
| `--list-max-pages 60` | 목록 청크당 최대 페이지(100건/페이지) |
| `--dry-run --out FILE` | Supabase 에 쓰지 않고 JSON 으로 저장 |

## 동작 방식

1. **목록** `OnbidRlstListSrvc2/getRlstCltrList2` — 전국, 재산구분 전체, 매각·전자입찰, 입찰기간 오늘~+30일.
   용도(토지·상가용및업무용건물·주거용건물) × 수의계약대상(N/Y) 로 나눠 받고, 같은 물건이 여러 회차로 오면
   **입찰 마감이 가장 이른 회차**만 남깁니다.
2. **낙찰 통계** `OnbidCltrBidRsltListSrvc2/getCltrBidRsltList2` — 최근 60일 시도·시군구·용도별 평균 낙찰가율과
   평균 유효입찰자수. 표본 5건 미만이면 시도 전체로 넓힙니다.
3. **상세 보강** `OnbidRlstDtlSrvc2/getRlstDtlInf2` + 건축HUB(`BldRgstHubService`)
   — 등기 권리, 임차(전입일), 배당요구, 감정평가서 링크, 사진, 건축물대장 표제부·지역지구·전유공용면적.
   하루 호출량을 `--detail-limit` 으로 제한하고, 이미 보강한 물건은 다시 부르지 않습니다.
   - 순서: 압류·국유·공유·수탁·파산 재산 먼저, 그다음 '기타'(신탁사 일반재산). 신탁사 물건은 이 API 가
     권리·임차·현황조사를 주지 않습니다(2026-12-05 실제 응답 확인).
   - 상세 형식 버전 `DETAIL_VERSION`(현재 2)을 `detail.v` 에 적습니다. 올리면 이전 버전 물건을 다시 보강합니다.
   - 실제 응답 항목: 권리 `rgstPrmrInfList`(설정금액 `inprStngAmt`), 임대차 `leasInfList`(보증금 `bidGrteeAmt`,
     월세 `mthrAmt`, 확정일자 `cfmtnYmd`), 점유관계 `ocpyRelList`, 배당요구 `dtbtRqrMtrsList`,
     공고 서술 `locVntyPscdCont`·`pytnMtrsCont`·`cltrEtcCont`·`icdlCdtnCont`, 현황조사 `papsInf[0].etcSmryCont`.
   - '임차인없음'은 공매재산명세(`papsInf`)가 있는데 임대차·점유 목록이 비었을 때만 씁니다. 명세가 없으면 '임차정보없음'.
   - `detail.substantive`: 권리·임차·점유·배당요구나 서술문(150자 이상)이 있는 물건. 웹사이트는 이 값이 참이고
     입찰이 끝나지 않은 물건만 검색 색인·광고·사이트맵에 넣습니다(`src/lib/onbid.ts` `isIndexableOnbid`).
4. **좌표(지도)** — 지도 보기(`/onbid/map`)의 핀 위치. 주소를 V-WORLD → 카카오 REST → 무료 Nominatim
   순서로 지오코딩해 `lat`/`lng` 에 저장하고, 모두 실패하면 시군구 중심 좌표를 `geo_precision='sigungu'` 로
   남깁니다. 호출량은 `--geo-limit` 으로 제한하며, 이미 좌표가 있는 물건은 다시 부르지 않습니다.
   `lat`/`lng` 컬럼이 DB 에 없으면 좌표 저장을 건너뛰고, 웹이 주소 기반 근사 좌표로 지도를 그립니다.

### 좌표 키(선택)

| 환경변수 | 설명 |
|---|---|
| `VWORLD_API_KEY` | [V-WORLD](https://www.vworld.kr) 인증키. 한국 지번 주소에 가장 정확합니다. |
| `KAKAO_REST_API_KEY` | 카카오 디벨로퍼스 **REST API 키**. V-WORLD 실패 시 사용합니다. |
| `GEOCODE_NOMINATIM` | `1`(기본)/`0`. 무료 Nominatim 폴백 사용 여부(1초에 1회 이하). |

좌표 표를 다시 만들려면(행정구역 개편 반영) `python3 scripts_onbid/build_geo_centers.py` 를 돌립니다.
`src/lib/onbidGeoData.ts` 와 `scripts_onbid/geo_centers.json` 이 함께 갱신됩니다.

## 주의 — 공공데이터포털 일일 호출 한도

서비스(오퍼레이션)별로 하루 호출 한도가 있습니다. 한도를 넘기면 `LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR`
가 오는데, 스크립트는 이때 **그 서비스만 건너뛰고** 이미 받은 자료로 저장을 마칩니다(한 번에 몰아 부르지 않고
호출 사이 간격을 둡니다). 물건이 많은 날 상세 보강이 덜 채워지면 `detail.enriched` 가 없는 물건으로 남고,
다음 실행에서 마감이 가까운 순서로 이어서 채웁니다. 장기 운영에는 **운영(상용) 계정 서비스키**로 한도를
늘리는 것을 권합니다.

## 저장 규칙

- 물건 단위 고유키는 `cltr_mng_no` 입니다.
- `detail`(권리·건축물대장·낙찰통계)은 별도 upsert 로 채웁니다. 목록만 갱신되는 날에도 기존 상세는 지워지지 않습니다.
- 입찰이 끝나고 7일이 지난 행은 지웁니다(웹사이트는 `bid_end` 기준으로 이미 제외).
