# 계정에 저장하는 화면 설정·공유 프리뷰 실제 값·화면에서 숨기는 항목 설계

- 작성일: 2026-12-29
- 상태: 설계. 작업자 판단은 사용자 검토 전. 구현 안 함
- 기준 커밋: 7c2e353f
- 쓰는 결정 번호: DEC-332~337 (결정 문서 `docs/design/12-decisions-and-open-issues.md`는 고치지 않았다)
- Flyway: **새 마이그레이션 없음**(V31은 비워 둔다)
- 앞 설계와의 의존: `2026-12-29-settings-persistence-design.md`의 구역별 저장 순서 줄과 경력 스위치 2개 제거, `2026-12-29-admin-moderation-design.md`의 관리자 메뉴 숨김 표시를 함께 쓴다. 먼저 구현하는 쪽이 만들고 나중 쪽이 가져다 쓴다

경로 줄임: `BE/` = `backend/src/main/java/kr/timebar/diary/`, `FE/` = `frontend/src/`.

## 1. 의도·목표·제외 범위

**의도.** 브라우저에만 남던 설정을 계정에 따라다니게 하고, 화면에 예시 값이나 동작하지 않는 항목이 보이지 않게 한다.

**목표**

1. 공유 이미지(`/share/preview`)의 처음 값이 내 실제 점수·연속일·골든타임이다. 값이 없으면 지어내지 않는다.
2. 글양식, 통계 보드 구성, 점수 숨기기, 경력 보안 설정(회사명 가리기·워터마크·접근 기록)이 계정에 저장된다.
3. 한 브라우저를 여러 계정이 써도 값이 섞이지 않는다.
4. 갓생 리포트 메일 스위치, 머니로그 연동 검토 내용, '지원하지 않음' 행, 관리자 '전체 화면' 메뉴가 보이지 않는다.

**제외 범위.** 밀도·글자 크기·모션 줄이기의 계정 저장(기기 설정으로 둔다). 홈 위젯·메뉴·테마(이미 계정 저장). 직접 백업 범위 바꾸기. 로그아웃 상태 예시의 포트폴리오 공개 범위. 메일 발송, 은행·카드 연동. 새 의존성.

**하지 말 것**

- 브라우저의 옛 값을 묻지 않고 계정에 올리지 않는다(점수 숨김 유지는 화면에만 적용한다).
- 계정 값을 `localStorage`에 쓰지 않는다(DEC-104).
- 불러오기에 실패한 상태의 화면 값으로 계정 값을 덮어쓰지 않는다.
- 숨기는 항목의 코드·라우트·저장 값은 지우지 않는다.

## 2. 지금 상태

| 항목 | 지금 |
| --- | --- |
| 공유 프리뷰 | 제목·강조 숫자·설명이 고정 예시다(`FE/views/share/SharePreviewView.vue:20-22`). 세 칸은 고칠 수 있다 |
| 경력 보안 설정 | `timeflow.workPrivacy.v1`에 저장(`FE/store/workPrivacy.js:12,47-57`). 접근 기록을 더하는 함수는 `logAccess`(`:74-81`) |
| 접근 기록을 남기는 곳 | 경력기술서 문장 생성·공개 범위 변경(`FE/views/work/CareerDocsView.vue:370,440`), 인수인계 문서 생성(`FE/views/work/WorkHistoryView.vue:111`) |
| 워터마크를 만드는 곳 | `CareerDocsView.vue:376`, `WorkHistoryView.vue:114` |
| 글양식 | `timeflow.formProfile.v1`에 버전 이력(`FE/store/formProfile.js:86-119`). 작성 창이 `currentVersion()`을 연 시점에 읽는다(`FE/components/PostComposer.vue:76`, `FE/views/routines/RoutineListView.vue:111,141`) |
| 통계 보드 구성 | `timeflow.statsPortlets.v2`(`FE/store/statsPortlets.js:51-90`). 보드와 글양식 화면이 바꾼다 |
| 점수 숨기기 | `timeflow.appearance.v1` 안에 밀도·글자 크기·모션과 함께(`FE/store/appearance.js:37,48-59`) |
| 서버 설정 구역 | `form-style`·`stats-portlets`·`work-privacy`·`appearance`가 이미 있다(`BE/operations/SettingsService.java:20`). 이 화면들은 아직 쓰지 않는다. `appearance`는 테마가 쓴다(`FE/features/settings/themeAccount.mjs:7`) |
| 저장 한도 | 배열 500개, 문자열 20,000자(`BE/feature/FeatureInput.java:424-438`), 한 행 128KiB(`BE/feature/FeatureStore.java:32`) |
| 내려받기·삭제 | 계정 내려받기는 모든 `FeatureType`을 싣고(`SettingsService.java:185`), 계정 삭제는 `feature_record`를 지운다(`BE/operations/AccountPurge.java:50`) |
| 갓생 메일 스위치 | `FE/views/stats/StatsGodlifeView.vue:172`와 자동화 규칙 목록의 `weekly-report`(`FE/store/automations.js:40-46`) |
| 머니로그 '외부 연동' | 창 하나에 연동 검토 목록과 **CSV 가져오기**가 함께 있다. CSV를 고르는 곳은 이 창뿐이다(`FE/views/money/MoneyLogView.vue:148,196-221`) |
| 관리자 '지원하지 않음' | `policySections`가 5개 키의 행을 만든다(`FE/features/admin/policy.mjs:28-35,41`) |
| 관리자 '전체 화면' | `adminGroups`의 `/sitemap` 항목이 메뉴와 라우터를 함께 만든다(`FE/admin/menu.js`, `FE/admin/router.js:11`, `FE/AdminApp.vue:88`) |

## 3. 검토한 방식

**저장 위치**

| 방식 | 판단 |
| --- | --- |
| A. 기존 설정 구역(`/api/settings/{section}`)에 저장 | **선택.** 서버·표·계약 변경이 없고 내려받기·삭제가 이미 된다 |
| B. 접근 기록만 새 표(V31)와 서버 기록 API | 서버가 적는 감사 기록이 필요해지면. 지금 기록은 화면에서 만드는 내 활동 메모다 |
| C. 네 가지를 `general` 한 구역에 합침 | 한 행의 `version`을 다섯 화면이 다투게 된다 |

**브라우저의 옛 값**

| 방식 | 판단 |
| --- | --- |
| A. 빈 계정에 자동으로 올림 | 사용자 확인 없이 올리지 않는다(DEC-105) |
| B. 올리지 않고, 계정 값이 없을 때 '가져오기' 버튼을 보임 | **선택.** 사용자가 알고 고를 때만 옮긴다 |
| C. 옛 값을 지움 | 로그아웃 상태 설정을 유지해야 한다 |

DEC-98의 옮기기 창(`FE/store/migration.js`)은 기록 종류를 옮기는 구조라 설정에는 쓰지 않는다(작업자 판단).

## 4. 결정

### 사용자 결정(2026-12-29)

- 글양식·통계 보드 구성·점수 숨기기·경력 보안 설정(가리기·워터마크·접근 기록)은 모두 계정에 저장한다.
- 공유 프리뷰는 실제 값으로 채운다.
- 주간 갓생 리포트 메일 스위치, 머니로그 '외부 연동 검토' 창, 관리자 설정의 '지원하지 않음' 행, 관리자 '전체 화면' 메뉴는 숨긴다.
- 점수를 숨겨 둔 브라우저에서는 계정 값이 정해지기 전까지 '숨김'을 자동으로 유지한다.

### 작업자 판단(사용자 검토 전)

**DEC-332 공유 프리뷰의 값**

| 칸 | 처음 값 |
| --- | --- |
| 제목 | 점수가 있으면 '이번 주 갓생 점수', 없으면 '이번 주 갓생 기록' |
| 강조 숫자 | `godlifeScore(current, routines, weeks).total`점. 갓생 리포트 화면 '이번 주'와 같은 함수·같은 자료 |
| 설명 | 연속일 문구와 골든타임 문구 중 있는 것만 ` · `로 잇는다 |

- **연속일**: 계정 시간대·하루 시작 시각의 오늘에서 거꾸로, 실제 기록(`sources.actual[].date`)이 있는 날이 이어지는 수. 오늘 기록이 아직 없으면 어제부터 센다. `statsClient.period(오늘-366, 오늘)`로 읽는다(서버 한도 367일). 367이면 '367일 이상 연속 기록 중'. 2일 미만이면 문구를 뺀다.
- **골든타임**: `goldenHour(hourTotals(records, current))`가 값을 주면 '골든타임 {h}시', `null`이면 뺀다. '오전 골든타임 최적화' 문구는 없앤다.
- 점수가 `null`(이번 주 셀 기록 없음)이면 강조 숫자는 빈칸이다. 0점으로 쓰지 않는다.
- 점수 숨기기가 켜져 있거나 아직 모르면 점수를 넣지 않는다.
- 세 칸은 지금처럼 고칠 수 있다. 늦게 온 값은 사용자가 손댄 칸을 덮지 않는다. 계정이 바뀌면 세 칸과 '손댐' 표시를 비운다.
- 강조 숫자가 비어 있으면 '이미지 저장'·'복사' 버튼을 비활성화한다.

**DEC-333 저장 방식**

| 구역 | 내 키 | 내용 |
| --- | --- | --- |
| `form-style` | `versions` | 버전 목록. 새 번호는 마지막 `version` + 1, 최근 50개만 남긴다 |
| `stats-portlets` | `portlets` | `[{ id, visible }]`. 모르는 `id`는 화면에서만 빼고, 새 항목은 뒤에 붙인다 |
| `appearance` | `hideScores` | boolean. 같은 행의 `theme`은 건드리지 않는다 |
| `work-privacy` | `maskCompanyNames`, `watermarkExports`, `accessLog` | `portfolioVisibility`·`portfolioSharedIds`는 로그아웃 상태 예시 값이라 올리지 않는다 |

- 공통 도우미 하나(`FE/features/settings/accountSection.mjs`)를 쓴다. `readForSave`(`FE/features/start/startAccount.mjs:47`)로 다시 읽고, 내 키만 바꿔, `version`과 함께 보낸다. 읽는 사이 계정이 바뀌면 저장하지 않는다.
- 같은 구역의 저장은 한 줄로 순서대로 보낸다. 테마 저장도 이 줄을 쓴다.
- 저장 요청은 **줄에 넣을 때의 계정 ID**를 함께 갖는다. 보내기 직전과 409 재시도 직전에 지금 계정과 다르면 버린다.
- `work-privacy`는 이번에 바꾼 키만 바꾸고, 나머지 키는 다시 읽은 서버 값을 그대로 보낸다. 화면이 가진 값을 함께 싣지 않는다.
- 모르는 포틀릿 `id`는 화면에서만 뺀다. 저장할 때 다시 읽은 서버 값의 그 항목을 그대로 돌려보낸다.
- 새 버전 저장은 **서버에서 다시 읽은 목록**에 덧붙인다. 409면 저장하지 못했다고 알리고 목록을 다시 읽는다. 편집하던 값은 남긴다.
- 통계 구성은 누를 때마다 화면에 먼저 반영하고 줄에 넣는다. 저장에 실패하면 계정 값으로 되돌리고 알린다. 두 기기에서 바꾸면 나중에 저장한 배치가 남는다.
- '저장했어요' 문구는 서버 성공 뒤에만 보인다.
- 로그인 중에는 네 저장소의 watcher가 `localStorage`에 쓰지 않는다. `appearance`는 밀도·글자 크기·모션을 계속 쓰되 `hideScores`는 로그아웃 상태의 값을 그대로 둔다.

**DEC-334 옛 브라우저 값의 처리**

- `timeflow.formProfile.v1`, `timeflow.statsPortlets.v2`, `timeflow.appearance.v1`은 **로그아웃 상태 값**으로 계속 쓴다. 지우지 않는다.
- 계정 구역에 내 키가 없고 브라우저 값이 기본값과 다르면, 그 설정 화면에 '이 브라우저에 있던 설정 가져오기' 버튼을 보인다(글양식, 화면 구성의 통계, 환경 설정의 점수 숨기기). 누를 때만 올린다. 누르면 계정 값을 다시 읽고, 그 사이 값이 생겼으면 올리지 않고 계정 값을 보인다. 계정에 값이 생기면 버튼은 사라진다.
- 경력 보안 설정은 가져오기를 두지 않는다. 계정은 가리기·워터마크 켬에서 시작한다.
- **점수 숨김만의 예외**(유지는 사용자 결정, 방식은 작업자 판단): 로그인했고 계정 `appearance`에 `hideScores` 키가 없으며 브라우저 값이 `true`면 화면에서만 숨긴다. 계정에는 올리지 않는다(DEC-105).
  - 계정에 키가 있으면(`true`·`false`) 그 값을 따른다.
  - 환경 설정의 체크는 켜짐으로 보인다. 끄면 그 계정에 `false`를 저장하고 브라우저 값은 그대로 둔다.
  - 로그아웃 상태는 지금처럼 브라우저 값을 따른다. 같은 브라우저의 다른 계정도 키가 없으면 숨김으로 시작하고, 각자 끌 수 있다.
  - '가져오기'를 누르면 `true`를 계정에 저장해 다른 기기에서도 숨긴다. 누르기 전에는 다른 기기에 적용되지 않는다.
  - 갓생 리포트·통계 보드·공유 프리뷰는 같은 `appearance.hideScores`를 읽어 함께 따른다. 탭 사본에는 계정 값(없으면 없음)만 둔다.

**DEC-335 접근 기록**

- 모양은 `{ id, at, what }`. `id`는 무작위 문자열, `at`은 시간대가 있는 ISO 시각, `what`은 200자에서 자른다. `who`·`from`은 없앤다.
- 화면은 보는 기기의 현지 시각으로 보인다(설정 저장 설계의 날짜·시간 형식이 먼저 구현돼 있으면 그 함수를 쓴다).
- 최근 100건만 남긴다. 새 것이 위다.
- 덧붙이기는 다시 읽어 앞에 넣고, 409면 한 번 더 한다. 그래도 실패하면 '접근 기록을 저장하지 못했어요'를 알린다. 문서 만들기·내보내기는 막지 않는다.
- 로그아웃 상태의 기록은 새 키 `timeflow.workPrivacy.v2`에만 남기고 로그인할 때 올리지 않는다.
- 앱을 시작할 때 `v1`이 있으면: `v2`가 없을 때만 `maskCompanyNames`·`watermarkExports`·`portfolioVisibility`·`portfolioSharedIds`를 `v2`로 옮긴다. `v2`가 있으면 옮기지 않는다. 그리고 `v1`을 지운다. `accessLog`·`excludeFromRanking`·`excludeFromAi`는 옮기지 않는다.
- 접근 기록은 그것을 만든 계정에만 저장한다. 계정 ID는 문서 만들기를 시작한 시점의 것이다.
- 접근 기록은 탭 사본에 두지 않는다.

**DEC-336 로그아웃·불러오는 중·실패의 기본값**

- 계정이 바뀌는 즉시(`session.userId` watch, `flush: 'sync'`) 네 저장소를 로그아웃 상태 값으로 되돌리고 탭 사본을 지운다(DEC-102와 같다).
- 로그인 중에 아직 모르는 값은 **안전한 쪽**이다: 회사명 가리기 켬, 워터마크 켬, 점수 숨김.
- 점수 숨기기만 탭 사본(`sessionStorage`, 계정 ID 함께)을 둔다. 새로 고칠 때 점수가 잠깐 보이거나 사라지지 않게 한다.
- 글양식은 불러오기 전·실패 때 작성 창이 기본 항목을 보인다.
- 글양식 화면의 편집 사본(`draftFields`, `statsLayout`)은 `homeLayout`(`FE/views/settings/SettingsFormStyleView.vue:77`)처럼 계정 값을 따라간다. 계정이 바뀌면 무조건, 값이 늦게 온 것이면 손대지 않았을 때만 바꾼다.
- 인수인계 워터마크 이름은 계정 닉네임이다. 로그아웃 상태면 이름을 뺀다.
- 로그인 중 `portfolioVisibility`는 기본값 `private`이다. 내보내기의 '공개 범위' 줄(`CareerDocsView.vue:409`)은 코드를 바꾸지 않는다.

**DEC-337 숨기는 방식**

| 항목 | 방식 |
| --- | --- |
| 갓생 메일 | `weekly-report`에 `hidden: true`. `automationsByDomain()`이 거르면 '리포트' 제목도 함께 사라진다. 갓생 리포트 화면의 메일 카드 전체를 같은 값으로 감춘다. 목록 항목과 저장 값은 남긴다. AI 연동의 `weekly-report`(`FE/store/aiSettings.js`)는 다른 기능이라 그대로다 |
| 머니로그 | **창은 남기고 검토 내용만 감춘다**(`SHOW_INTEGRATION_REVIEW = false`). 버튼·창 제목을 'CSV 가져오기'로 바꾼다. 창째 감추면 CSV 가져오기가 없어진다 |
| 지원하지 않음 | `AdminSettingsView`가 `current.rows`에서 `unsupported` 행을 거른다. `policy.mjs`와 서버 응답은 그대로다 |
| 전체 화면 | 메뉴 항목에 `hidden: true`, `AdminApp.vue`의 `visibleGroups`가 거른다. `/sitemap` 경로는 남는다. '구독/결제 관리'(IMP-118)와 같은 표시다 |

## 5. 화면

### 5-1. 공유 프리뷰

배치는 그대로다. 입력 칸 아래에 상태 줄 하나를 더한다.

| 상태 | 강조 숫자 | 상태 줄 |
| --- | --- | --- |
| 비로그인 | 빈칸 | '로그인하면 내 점수와 연속 기록이 채워져요' |
| 불러오는 중 | 빈칸, 입력 가능 | '내 기록을 불러오는 중이에요' (`role="status"`) |
| 실패 | 빈칸 | `statsErrorText` 문구와 '다시 시도'. 직접 적으면 저장할 수 있다 |
| 이번 주 기록 없음 | 빈칸 | '이번 주 기록이 아직 없어 점수를 만들 수 없어요' |
| 점수 숨김 | 빈칸 | '점수 숨기기를 켜서 점수를 넣지 않았어요' |

### 5-2. 설정 화면

| 화면 | 불러오는 중 | 불러오기 실패 | 저장 실패 |
| --- | --- | --- | --- |
| 글양식 | 항목 버튼·저장 비활성 | 안내 + 다시 시도. 저장 비활성 | 안내, 편집 값 유지 |
| 통계 보드·구성 | 보드 자리에 불러오는 중 | 기본 구성 표시, 구성 바꾸기 비활성 + 다시 시도 | 되돌리고 안내 |
| 환경 설정의 점수 숨기기 | 체크 비활성 | 비활성 + 다시 시도 | 되돌리고 안내 |
| 경력 보안 | 두 체크 비활성(켬으로 보임) | 비활성 + 다시 시도 | 되돌리고 안내 |
| 접근 기록 | '불러오는 중' | 안내 + 다시 시도('기록 없음'으로 보이지 않는다) | 4절 DEC-335 |

- 갓생 리포트: 점수 숨기기 값을 모르면 '점수를 숨겨 두었어요' 대신 '설정을 불러오는 중이에요'를, 실패하면 '점수 표시 설정을 불러오지 못했어요'와 다시 시도를 보인다.
- 빈 상태: 접근 기록이 없으면 지금 문구('아직 남은 기록이 없어요.')를 쓴다.
- 권한: 모두 본인 설정이다. 다른 사용자의 값을 읽는 길은 없다. 관리자 메뉴·정책 화면의 역할 조건은 그대로다.
- 키보드: 새 컨트롤은 '가져오기'·'다시 시도' `button`뿐이고 읽는 순서에 둔다. 저장 결과 줄은 `role="status"`, 실패는 `role="alert"`.
- 390·320px: 새 버튼과 상태 줄은 한 열로 줄바꿈한다. 가로 넘침 없음. 접근 기록의 긴 제목은 줄바꿈한다.

### 5-3. 문구(한·영)

| 한국어 | English |
| --- | --- |
| 로그인하면 내 점수와 연속 기록이 채워져요 | Sign in to fill in your score and streak |
| 내 기록을 불러오는 중이에요 | Loading your records |
| 이번 주 기록이 아직 없어 점수를 만들 수 없어요 | No records this week yet, so there's no score |
| 점수 숨기기를 켜서 점수를 넣지 않았어요 | Score left out because scores are hidden |
| 이 브라우저에서 숨겨 두어 계속 숨겨요. 다른 기기에서도 숨기려면 가져오기를 누르세요. | Still hidden because this browser hid scores. Import to hide them on other devices too. |
| 이번 주 갓생 기록 | My week |
| {n}점 | {n} pts |
| {n}일 연속 기록 중 | {n}-day streak |
| {n}일 이상 연속 기록 중 | {n}+ day streak |
| 골든타임 {h}시 | Peak hour {h}:00 |
| 이 브라우저에 있던 설정 가져오기 | Import this browser's settings |
| 설정을 저장하지 못했어요. 다시 시도해 주세요. | Couldn't save. Please try again. |
| 설정을 불러오는 중이에요 | Loading settings |
| 점수 표시 설정을 불러오지 못했어요 | Couldn't load your score setting |
| 접근 기록을 저장하지 못했어요 | Couldn't save the activity record |
| 내 계정에서 경력 문장·인수인계 문서를 만든 기록이에요. 최근 100건까지 남고, 다른 사람이 공개 링크를 연 기록은 남지 않아요. | Career statements and handover documents made in your account. Keeps the latest 100. Public link visits aren't recorded. |
| CSV 가져오기 | Import CSV |
| 파일 자체는 서버로 보내지 않아요. 읽은 내역은 머니로그에 저장돼요. | The file isn't uploaded. The entries read from it are saved to your money log. |

'저장돼요' 안내를 로그인 상태에 맞춘다. 로그인: '계정에 저장돼요.' 비로그인: '이 브라우저에만 저장돼요. 로그인해도 자동으로 올라가지 않아요.' 대상은 `SettingsEnvView.vue:117` 아래 설명, `FE/views/stats/StatsBoardView.vue:265`, `CareerDocsView.vue:649`, 글양식 화면의 저장 안내다. 머니로그의 파일 처리 문장은 위 표의 문장으로 바꾼다. 안 쓰게 된 사전 항목(`87점`, `12일 연속 기록 중 · 오전 골든타임 최적화`)은 뺀다.

## 6. API

새 API 없음. `GET·POST /api/settings/{form-style|stats-portlets|appearance|work-privacy}`를 지금 계약(`value`, `version`, 첫 저장은 `version` 없음)으로 쓴다. 프리뷰는 기존 `GET /api/stat/plan-actual`, 루틴 이력, `GET /api/planner/recordings`를 쓴다. 서버 코드는 바꾸지 않는다. 구역 내용은 화면이 읽을 때 검사한다(모양이 다르면 기본값).

## 7. 저장

- 표·Flyway: 새 마이그레이션 없음. `feature_record`의 `SETTING` 행을 쓴다.
- 크기: 버전 50개와 기록 100건은 128KiB 안이다.
- 계정 삭제·탈퇴: `AccountPurge`가 지운다. 수정 없음.
- 내려받기: 계정 내려받기에 `SETTING`이 실린다. 접근 기록도 포함된다. 직접 백업에는 넣지 않는다(설정 저장 설계의 사용자 결정 '지금대로'와 같다).
- 휴지통: 해당 없음.
- 처리방침: `FE/components/LegalDocument.vue` 1절에 '화면 설정과 경력 문서를 만든 기록' 한 줄을 더한다(작업자 판단). 판 번호·시행일은 같은 시기의 다른 개정과 묶는다.

## 8. 고칠 파일·시험·배포

### 8-1. 파일

| 영역 | 파일 |
| --- | --- |
| 공통 | `FE/features/settings/accountSection.mjs`(새), `themeAccount.mjs`·`FE/store/theme.js`(같은 저장 줄) |
| 저장소 | `FE/store/workPrivacy.js`, `formProfile.js`, `statsPortlets.js`, `appearance.js` |
| 화면 | `views/settings/SettingsFormStyleView.vue`, `SettingsEnvView.vue`, `views/stats/StatsBoardView.vue`, `StatsGodlifeView.vue`, `views/work/CareerDocsView.vue`, `WorkHistoryView.vue` |
| 프리뷰 | `views/share/SharePreviewView.vue`, `features/stats/godlife.mjs`(현재 연속일 함수) |
| 숨김 | `store/automations.js`, `views/money/MoneyLogView.vue`, `views/admin/AdminSettingsView.vue`, `admin/menu.js`, `AdminApp.vue` |
| 문구 | `features/i18n/dictionary.mjs`, `components/LegalDocument.vue` |

### 8-2. 시험

- 새 `tests/account-saved-settings.test.mjs`: 계정 A의 값이 로그아웃·B 로그인 뒤 남지 않음 / 늦게 온 A 응답이 B에 적용되지 않음 / 로그인 중 `localStorage`에 네 값이 쓰이지 않음 / 옛 값이 자동으로 POST되지 않음 / 가져오기는 눌렀을 때만 / 불러오기 실패 뒤 저장이 계정 값을 덮지 않음 / 모르는 상태에서 가리기·워터마크·숨김 켬 / `theme`이 `hideScores` 저장 뒤에도 남음 / 접근 기록 100건 상한·409 한 번 재시도 / `v1`은 시작 때 지워지고 `v2`가 있으면 덮지 않으며 `portfolioSharedIds`가 옮겨짐 / 줄에서 기다리는 동안 또는 409 재시도 전에 계정이 바뀌면 보내지 않음 / 문서 만들기 중 계정이 바뀌면 접근 기록을 다음 계정에 저장하지 않음 / `work-privacy`의 바꾸지 않은 키는 서버 값 유지 / 가져오기를 누른 사이 생긴 계정 값을 덮지 않음 / 모르는 포틀릿 `id`가 저장 뒤에도 남음 / 계정에 `hideScores` 키가 없고 브라우저 값이 `true`면 숨김이고 POST 없음 / 계정 `false`가 브라우저 `true`보다 앞섬 / 끄면 계정에만 `false`, 브라우저 값 유지 / 로그아웃·다른 계정 전환 뒤 각 규칙대로.
- 새 `tests/share-preview.test.mjs`: 연속일(오늘 있음, 어제까지, 끊김, 0·1일, 367일) / 점수 `null`이면 빈칸 / 골든타임 `null` / 숨김이면 점수 없음 / 손댄 칸 유지.
- 함께 고칠 기존 시험: `frontend/tests/hide-scores.test.mjs`. `appearance.hideScores` 이름, 로그아웃 문구 '이 브라우저에만 저장돼요', 숨김 분기 문구는 유지하고, 환경 설정 시험에 로그인 문구(계정 저장)를, 갓생 리포트 시험에 불러오는 중·실패 분기를 더한다.
- 확인할 기존 시험: `settings-automation-tabs.test.mjs`·`imp109-screens.test.mjs`(항목은 남아 통과해야 함), `save-blob.test.mjs:378`(`download()` 안에는 빈 값 막기를 넣지 않고 버튼만 비활성), `admin-app.test.mjs`·`mentor-review.test.mjs`(메뉴 항목이 남아 통과), `admin-policy.test.mjs`(`policy.mjs`를 안 바꿔 통과), `design-tokens.test.mjs:89`, `i18n-dictionary.test.mjs`, `portfolio-bundles.test.mjs`, `tb-modal-batch1.test.mjs`(`showIntegration` 유지).
- 백엔드: 변경 없음. 시험 추가 없음.
- 브라우저: 390·320px, 두 계정 전환, 두 기기(같은 계정)에서 저장 후 새로 고침.

### 8-3. 수용 기준

1. 기기 1에서 바꾼 네 설정이 기기 2 로그인 뒤 같다.
2. 로그아웃하면 새 판에서 로그인 중에 받거나 바꾼 네 값이 화면과 `localStorage`·`sessionStorage`에 남지 않는다.
3. 프리뷰의 점수는 갓생 리포트 '이번 주'와 같고, 기록이 없으면 지어낸 값이 없다.
4. 머니로그에서 CSV 가져오기가 계속 된다.
5. 숨긴 네 항목이 보이지 않고 `/sitemap`·`/admin/settings`는 열린다.
6. 점수를 숨겨 둔 브라우저에서 새 판에 로그인하면, 계정 값이 정해지기 전까지 점수가 보이지 않고 계정 요청은 저장을 보내지 않는다.

### 8-4. 배포와 되돌리기

프런트엔드만 배포한다. 되돌리면 이전 판은 브라우저 값을 다시 읽는다. 계정에 저장한 값은 서버에 남고 다시 배포하면 이어 쓴다. `workPrivacy.v1`을 지운 것은 되돌릴 수 없다(이전 판은 기본값으로 시작한다).

## 9. 앞 설계에서 고칠 문장

- `2026-12-29-settings-persistence-design.md`의 경력 스위치 행 "나머지 두 스위치는 그대로다" → "나머지 두 스위치(회사명 가리기·워터마크)는 계정에 저장한다(DEC-333)". 저장 키는 `workPrivacy.v2`(로그아웃)와 `work-privacy` 구역이다.
- 같은 문서의 구역별 저장 순서 줄은 `appearance`의 테마·점수 숨기기에도 적용한다.
- `2026-12-29-automation-bugreport-design.md`의 "주간 메일 카드만 지금처럼 브라우저 값을 쓴다" → "주간 메일 카드는 화면에 보이지 않는다(DEC-337)". 규칙 탭 안내 문장도 '리포트' 항목이 없는 상태에 맞춘다.

## 10. 남은 확인

- 사용자 검토: (1) 옛 값을 '가져오기' 버튼으로 옮길지, 버튼 없이 처음부터 다시 고르게 할지(DEC-334). (2) 옛 접근 기록을 옮기지 않는 것(DEC-335). (3) 머니로그는 검토 내용만 감추고 CSV 가져오기를 남기는 것(DEC-337).
- 사용자 결정으로 닫음: 점수를 숨겨 둔 브라우저에서는 계정 값이 정해지기 전까지 숨김을 유지한다(DEC-334, 2026-12-29).
- 처리방침 개정 절차가 이 한 줄에도 별도 판을 요구하는지: 확인 안 함.
- 로그인 상태의 포트폴리오 내보내기 '공개 범위' 줄이 실제 공개 링크 상태를 따르게 할지는 이 설계 밖이다.
- 연속일은 367일 조회 한 번을 더한다. 응답 시간은 재지 않았다.
