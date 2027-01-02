# 화면 목록과 사용자 동선 (UI 전면 개편 1단계 조사)

작성일 2026-12-18. 수정일 2026-12-26(선배 인증 화면 2개를 3절·6절 표에 더함). 2027-01-02 2절 배지 열을 지금 `MENU_STATUS`에 맞춤. 다른 내용과 개수는 2026-12-18 조사 시점 그대로다.

상태: 1단계 조사 결과(코드 변경 없음). 채택된 설계가 아니다. 브랜치 `docs/ui-redesign-audit` 기준.

함께 읽을 문서는 [UI 감사](UI_AUDIT.md), [현재 아키텍처](CURRENT_ARCHITECTURE.md), [개편 요구사항](REDESIGN_REQUIREMENTS.md)이다. 경로 자동 목록은 [screen-catalog](../product/screen-catalog.md)에 있다.

## 목차

- [근거와 확인 방법](#근거와-확인-방법)
- [1. 범례와 플랫폼 공통 사항](#1-범례와-플랫폼-공통-사항)
- [2. 사용자 메뉴 화면 50개](#2-사용자-메뉴-화면-50개)
- [3. 메뉴 밖 사용자 화면](#3-메뉴-밖-사용자-화면)
- [4. 환경설정 15구역](#4-환경설정-15구역)
- [5. 셸 밖 화면 9개](#5-셸-밖-화면-9개)
- [6. 관리자 화면 11개](#6-관리자-화면-11개)
- [7. 라우트가 아닌 전역 화면 요소](#7-라우트가-아닌-전역-화면-요소)
- [8. 핵심 사용자 동선](#8-핵심-사용자-동선)
- [9. 고아·URL 전용·중복·막다른 화면](#9-고아url-전용중복막다른-화면)
- [10. 기존 문서와 코드의 불일치](#10-기존-문서와-코드의-불일치)

## 근거와 확인 방법

| 구분 | 내용 | 결과 |
| --- | --- | --- |
| 라우터·뷰 정독 | `frontend/src/router/index.js`, `router/settingsSections.js`, `App.vue`, `AdminApp.vue`, 각 뷰의 store import와 화면 문구 | 확인한 사실 |
| 브라우저 | 로그아웃 시연 상태, headless Chrome 1440·1024·768·390px, 22개 경로(캡처는 저장소 밖, 미보관) | 확인한 사실 |
| 로그인 상태 화면, 관리자 계정 화면, 실기기·시뮬레이터 | 실행하지 않음 | NOT_RUN |

저장 방식은 store import와 화면 안내 문구로 판정했다. 자식 컴포넌트에 저장을 맡긴 화면 일부는 실행 확인이 필요하다.

## 1. 범례와 플랫폼 공통 사항

### 플랫폼

- **웹, iOS, Android, Electron은 같은 화면 집합을 보여준다(사실).** 네이티브 전용 화면이나 플랫폼 분기 코드가 없다. 플랫폼 차이는 CSS 폭 구간뿐이다([아키텍처 4절](CURRENT_ARCHITECTURE.md#4-웹모바일데스크톱-포장-구조)).
- Electron 창 최소 폭이 1024px라 데스크톱 앱에서는 모바일 레이아웃이 나오지 않는다.
- 모바일 전용으로 기획된 화면(`/share/preview`, `/system/permission`)도 실제로는 같은 웹 레이아웃이다.

### 인증

라우터 가드가 없다. 모든 사용자 화면이 로그아웃 상태로 열리고, 로그인 요구는 화면마다 다르다. 관리자 화면은 `AdminApp.vue`가 서버 응답으로 막는다.

### 저장 방식

| 표기 | 뜻 |
| --- | --- |
| 듀얼 | 로그인은 서버 API, 로그아웃은 브라우저 `localStorage` 시연 목록(`features/records/syncedCollection.mjs`) |
| 서버 | 로그인 필요. 로그아웃이면 로그인 안내나 빈 화면 |
| 로컬 | 이 브라우저에만 저장. 계정 저장 없음 |
| 시연 | 고정 예시 데이터. 저장 안 됨 |
| 미연결 | 외부 제공자 없음(503 경계) 안내 화면 |
| 파생 | 다른 기록으로 계산만 함 |

로컬·시연 화면을 계정 서버 저장이 끝난 화면으로 소개하지 않는다.

## 2. 사용자 메뉴 화면 50개

정의는 `router/index.js:115-203`의 `navGroups` 7묶음 50항목이다. LNB 렌더에서 `/chat`, `/planner`를 빼므로(`App.vue:198`) 실제 메뉴 버튼은 48개다. 배지 열은 `features/start/personas.mjs`의 `MENU_STATUS`다.

**배지 열만 2027-01-02에 맞췄다.** 지금 `MENU_STATUS`에는 `/insight`·`/sync`(연결 전) 2개뿐이고, 숨긴 화면은 메뉴에 나오지 않아 배지도 보이지 않는다. 설정 구역은 `billing`·`integrations`를 숨긴다(D10). 조사 때 배지가 있던 다른 화면은 실제 자료로 바뀌어 메뉴에 다시 올렸다. `/chat`도 지금은 '모든 메뉴'에 보인다. 화면 수·"저장" 열은 조사 시점 그대로다.

### 메인

| 경로 | 화면 | 뷰 | 주 기능 | 저장 |
| --- | --- | --- | --- | --- |
| `/` | 홈 | `views/home/HomeView.vue` | 오늘 요약, 빠른 기록, 위젯 대시보드 | 듀얼 + 위젯 배치 로컬 + 위젯 5종 시연 |
| `/notifications` | 알림 | `views/home/NotificationsView.vue` | 알림 확인·처리, 모두 읽음 | 서버(로그인) / 시연 |
| `/calendar` | 캘린더 | `views/home/CalendarView.vue` | 일정·D-Day 월 보기 | 파생 |
| `/dday` | D-Day | `views/home/DdayView.vue` | D-Day 카드 | 듀얼 |
| `/mentions` | 멘션함 | `features/inbox/views/UnifiedInbox.vue` | 채팅 멘션 + 글 멘션 | 혼합(채팅 서버, 글 로컬) |

### 커리어

| 경로 | 화면 | 뷰 | 주 기능 | 저장 |
| --- | --- | --- | --- | --- |
| `/career` | 커리어 대시보드 | `views/career/CareerDashboardView.vue` | 목표·마감·최근 활동 | 서버 |
| `/career/activities` | 활동 타임라인 | `views/career/CareerActivitiesView.vue` | 활동 기록 | 서버 |
| `/work/career` | 경력·포트폴리오 | `views/work/CareerDocsView.vue` | 경력·이력서·자기소개서·포트폴리오·공개 링크 | 듀얼, AI 미연결 |
| `/career/applications` | 취업·이직 지원 | `views/career/JobApplicationsView.vue` | 공고·지원 단계·면접 | 서버 |

### 플래너

| 경로 | 화면 | 뷰 | 주 기능 | 저장 | 배지 |
| --- | --- | --- | --- | --- | --- |
| `/planner` | 플래너 | 리다이렉트(`plannerLanding()`) | 기본 보기로 이동. 묶음 머리글 클릭 | - | |
| `/planner/templates` | 템플릿 관리 | `views/planner/PlannerTemplatesView.vue` | 하루 템플릿 저장·적용 | 서버 | |
| `/planner/canvas` | 프로젝트 캔버스 | `views/planner/ProjectCanvasView.vue` | 칸반 | 로컬 | |
| `/focus` | 집중 모드 | `views/focus/FocusView.vue` | 포모도로·카운트다운·스톱워치 | 서버 | |
| `/focus/together` | 같이 집중 | `views/focus/FocusView.vue`의 `components/focus/FocusTogether.vue` 카드 | 서버(참여는 Redis, 시간은 실제 기록) | 서버 | 메뉴 없음, 집중 화면의 카드로 이동(DEC-269) |

### 업무·프로젝트

| 경로 | 화면 | 뷰 | 주 기능 | 저장 | 배지 |
| --- | --- | --- | --- | --- | --- |
| `/work/wbs` | WBS | `views/work/WbsView.vue` | 작업 분해 | 듀얼 | |
| `/work` | 업무 리포트 | `views/work/WorkReportView.vue` | 시간 정리 | 시연 | |
| `/work/wiki` | 업무 위키 | `views/work/WorkWikiView.vue` | 문서 | 듀얼 | |
| `/work/labor` | 공수 계산 | `views/work/LaborReportView.vue` | 공수 확정 | 시연 | |

### 기록

| 경로 | 화면 | 뷰 | 주 기능 | 저장 | 배지 |
| --- | --- | --- | --- | --- | --- |
| `/events` | 일정 | `views/events/EventListView.vue` | 일정 목록·상세 | 듀얼 | |
| `/events/dday` | D-Day 관리 | `views/events/DdayManageView.vue` | D-Day 표 | 듀얼(`/dday`와 같은 저장소) | |
| `/events/templates` | 일정 템플릿 | `views/events/EventTemplatesView.vue` | 일정 템플릿 | 시연 | |
| `/tasks` | 할 일 | `views/tasks/TaskListView.vue` | 목록·완료 | 듀얼 + 오프라인 대기열 | |
| `/routines` | 루틴 | `views/routines/RoutineListView.vue` | 요일·목표·연속 기록 | 듀얼 | |
| `/routines/history` | 루틴 히스토리 | `views/routines/RoutineHistoryView.vue` | 기록 보기 | 시연 | |
| `/diary` | 다이어리 | `views/diary/DiaryListView.vue` | 목록·달력 | 듀얼 | |
| `/diary/summary` | 기간 요약 | `views/diary/DiarySummaryView.vue` | 요약 | 시연 | |
| `/memos` | 메모 | `views/memo/MemoInboxView.vue` | 인박스·변환 | 듀얼 + 오프라인 대기열 | |
| `/tags` | 태그 모아보기 | `features/inbox/views/UnifiedInbox.vue` | 해시태그 글 | 혼합 | |
| `/my-posts` | 내 글 | `views/tags/MyPostsView.vue` | 내가 쓴 글 | 로컬 | |
| `/money` | 머니로그 | `views/money/MoneyLogView.vue` | 수입·지출 | 듀얼 | |

### 인사이트

| 경로 | 화면 | 뷰 | 주 기능 | 저장 | 배지 |
| --- | --- | --- | --- | --- | --- |
| `/stats` | 통계 보드 | `views/stats/StatsBoardView.vue` | 포틀릿 통계 | 서버 집계 일부 + 시연 포틀릿 | |
| `/stats/daily` | 일간 통계 | `views/stats/StatsDailyView.vue` | | 시연 | |
| `/stats/category` | 카테고리 통계 | `views/stats/StatsCategoryView.vue` | | 시연, 화면 안 라벨 없음 | |
| `/stats/compare` | 비교 분석 | `views/stats/StatsCompareView.vue` | 계획 대비 실제 | 시연(난수 합성), 화면 안 라벨 없음 | |
| `/stats/godlife` | 갓생 리포트 | `views/stats/StatsGodlifeView.vue` | 점수 | 파생 | |
| `/insight` | AI 리포트 | `views/insight/AiInsightView.vue` | 제공자 없음 안내 | 미연결 | 연결 전 |
| `/work/history` | 업무 히스토리 | `views/work/WorkHistoryView.vue` | 인수인계 문서 | 시연 | |

### 소셜

| 경로 | 화면 | 뷰 | 주 기능 | 저장 | 배지 |
| --- | --- | --- | --- | --- | --- |
| `/share` | 공유 | `views/share/FriendsView.vue` | 친구 | 서버 | |
| `/share/groups` | 캘린더 그룹 | `views/share/ShareGroupsView.vue` | 그룹 | 서버 | |
| `/share/visibility` | 공유 가시성 | `views/share/ShareVisibilityView.vue` | 공개 범위 | 서버 | |
| `/share/files` | 공유 첨부 | `views/share/SharedFilesView.vue` | 파일 | 서버 | |
| `/share/preview` | 공유 프리뷰 | `views/share/SharePreviewView.vue` | SNS 이미지 만들기 | 로컬 | |
| `/share/blocked` | 차단 목록 | `views/share/BlockListView.vue` | 차단 | 서버 | |
| `/address` | 주소록 | `views/address/AddressBookView.vue` | 연락처 | 듀얼(로그아웃은 고정 예시) | |
| `/chat` | 채팅 | `features/chat/views/ChatWorkspace.vue` | DM·그룹 | 서버 | |
| `/community` | 커뮤니티 | `views/community/CommunityFeedView.vue` | 찾기 | 서버 | |
| `/community/new` | 커뮤니티 만들기 | `views/community/CommunityCreateView.vue` | 모달 열기용 리다이렉트 | - | |
| `/community/ranking` | 랭킹 | `views/community/RankingView.vue` | | 서버 | |
| `/community/challenge` | 커뮤니티 챌린지 | `views/community/ChallengeView.vue` | | 서버 | |
| `/sync` | 동기화 | `views/sync/SyncStatusView.vue` | 외부 캘린더 상태 | 미연결 | 연결 전 |

## 3. 메뉴 밖 사용자 화면

플래너 보기 4개와 직접 선언 라우트다(`router/index.js:266-376`).

| 경로 | 화면 | 뷰 | 진입 | 저장 |
| --- | --- | --- | --- | --- |
| `/planner/daily` | 일간 플래너 | `views/planner/PlannerDailyView.vue` | `/planner` 리다이렉트, 보기 전환 | 일정 듀얼, 실제 기록 서버 전용, 회고 로컬 |
| `/planner/weekly` | 주간 플래너 | `views/planner/PlannerWeeklyView.vue` | 보기 전환 | 시연(배지 없음) |
| `/planner/monthly` | 월간 플래너 | `views/planner/PlannerMonthlyView.vue` | 보기 전환 | 서버 / 시연 |
| `/planner/yearly` | 연간 플래너 | `views/planner/PlannerYearlyView.vue` | 보기 전환 | 서버 / 시연 |
| `/tasks/:id` | 할 일 상세 | `views/tasks/TaskDetailView.vue` | 목록 행 클릭(마우스 전용) | 듀얼 |
| `/dday/:id` | D-Day 상세 | `views/home/DdayDetailView.vue` | 카드, 캘린더 칸 | 듀얼 |
| `/diary/entry` | 일간 다이어리 | `views/diary/DiaryEntryView.vue` | 목록 `열기`, 달력 칸 | 듀얼 |
| `/share/groups/:id` | 그룹 상세 | `views/share/GroupDetailView.vue` | 그룹 목록 | 서버 |
| `/community/home`, `/board`, `/members`, `/chat`, `/join`, `/approvals` | 커뮤니티 하위 6개 | `views/community/*` | 커뮤니티 탭 | 서버 |
| `/stats/sources` | 통계 원본 | `views/stats/StatsSourcesView.vue` | 통계 수치 클릭 | 서버 |
| `/chat/mentions`, `/chat/tags` | 이름 없음 | `UnifiedInbox` | 호출부 없는 SidePanel 분기 | 죽은 경로 |
| `/chat/room` | 채팅방 | `views/chat/ChatRoomView.vue` | 옛 링크 | `/chat`으로 보내는 리다이렉트 |
| `/address/profile` | 프로필 상세 | `views/address/ProfileCardView.vue` | 옛 링크 | `/address`로 보내고 모달 |
| `/screens/:id` | 화면 상세 | `views/ScreenDetail.vue` | `/sitemap` | 관리자 셸, 기획 패턴 예시 |
| `/settings/:section?` | 환경설정 | `views/settings/SettingsView.vue` | LNB 하단, 계정 칩 | 4절 |
| `/mentors/me` | 선배 인증(2026-12-26 추가) | `views/mentor/MentorMeView.vue` | 알림, 주소 직접 입력(메뉴 없음) | 서버 |

## 4. 환경설정 15구역

`router/settingsSections.js`의 5묶음 15구역(내 계정 3, 화면·작성 5, 알림·자동화 2, 데이터 4, 도움 1)이다. 라우트가 아니라 `/settings/<id>`가 셸 안 구역을 바꾼다. 760px 이하에서는 좌측 메뉴를 숨기고 `<select>`로 바꾼다.

| id | 구역 | 저장 |
| --- | --- | --- |
| `profile` | 프로필(기본) | 시연 |
| `security` | 보안·계정 | 로그아웃만 서버, 나머지 시연 |
| `billing` | 구독·멤버십 | 미연결(결제) |
| `env` | 환경 설정 | 로컬·계정 일부, 일부 항목 저장 안 됨 |
| `forms` | 글양식·화면 구성 | 로컬 |
| `theme` | 테마·디자인 | 로컬 + 로그인 시 계정 |
| `widgets` | 위젯 설정 | 로컬 |
| `menu` | 내 메뉴 | 계정·로컬 |
| `notifications` | 알림 설정 | 로컬 + 알림톡 시연 |
| `automation` | 자동화·AI | 로컬 + AI 미연결 |
| `category` | 카테고리 | 시연("바꿔도 저장되지 않아요") |
| `integrations` | 연동 설정 | 미연결 |
| `data` | 데이터 관리 | 서버(로그인 후 백업) |
| `trash` | 휴지통 | 시연 |
| `support` | 고객지원 | 서버(로그인 시 1:1 문의) |

## 5. 셸 밖 화면 9개

`meta.bare` 화면이며 사이드바와 떠 있는 채팅 버튼이 없다.

| 경로 | 뷰 | 진입 | 비고 |
| --- | --- | --- | --- |
| `/auth/login` | `views/auth/LoginView.vue` | 사이드바 계정 칸, 세션 만료 배너 | `?redirect=` 지원. 소셜 버튼은 누른 뒤에야 미연결 안내 |
| `/auth/signup` | `features/auth/views/SignupView.vue` | 로그인 화면 링크 | 성공 시 자동 로그인 후 온보딩 |
| `/auth/reset-password` | `views/auth/PasswordResetView.vue` | 로그인 화면 링크 | 메일 미연결로 막다른 길 |
| `/auth/social` | `views/auth/SocialLoginView.vue` | URL 전용 | 시연 |
| `/auth/onboarding` | `views/auth/OnboardingView.vue` | 가입 직후만 | 건너뛰면 재진입 UI 없음 |
| `/system/maintenance` | `views/system/MaintenanceView.vue` | URL 전용 | 자동 이동 없음 |
| `/system/permission` | `views/system/PermissionRequestView.vue` | URL 전용 | 브라우저 권한 안내문을 앱에서도 그대로 보임 |
| `/legal` | `views/legal/LegalViewerView.vue` | 가입 약관, 고객지원 | `?doc=` |
| `/p/:token` | `views/share/PublicPortfolioView.vue` | 외부 공유 링크 | 로그인 없이 열림 |

## 6. 관리자 화면 11개

`meta.admin` 화면은 `AdminApp.vue` 셸에서 렌더하고, 사용자 셸의 `관리자 콘솔` 버튼이 새 창(`window.open`)으로 연다. 서버가 역할을 검사한다.

| 경로 | 화면 | 필요 역할 | 저장 |
| --- | --- | --- | --- |
| `/admin` | 사용자 관리 | ADMIN_OPS | 서버 |
| `/admin/cs` | CS 관리 | ADMIN_OPS | 서버 |
| `/admin/billing` | 구독·결제 관리 | ADMIN_OPS | 시연 |
| `/admin/moderation` | 커뮤니티 관리 | ADMIN_OPS | 서버 |
| `/admin/mentor-review` | 선배 심사(2026-12-26 추가) | ADMIN_MENTOR_REVIEW | 서버 |
| `/admin/content` | 콘텐츠 관리 | ADMIN_CONTENT | 서버 |
| `/admin/notices` | 공지·팝업 | OPS·CONTENT | 서버 |
| `/admin/stats` | 관리자 통계 | 관리자 | 서버(일부 미수집 안내) |
| `/admin/logs` | 로그·모니터링 | ADMIN_SYSTEM | 서버 |
| `/admin/audit` | 감사 로그 | ADMIN_SYSTEM | 서버 |
| `/admin/settings` | 관리자 설정 | ADMIN_SYSTEM | 서버(읽기 전용) |
| `/sitemap` | 전체 화면 | 관리자 | 기획 카탈로그(`data/screens.js`) |

추정(NOT_RUN): Electron의 `setWindowOpenHandler`가 `https://` 외 주소를 막으므로 데스크톱 앱에서 관리자 콘솔 새 창이 열리지 않을 수 있다.

## 7. 라우트가 아닌 전역 화면 요소

`App.vue`가 모든 셸 화면 위에 띄운다. 개편 때 화면처럼 설계해야 한다.

| 요소 | 파일 | 역할 |
| --- | --- | --- |
| 통합 검색 | `GlobalSearchModal`, `SearchPanel` | 할 일·일정·위키·설정·채팅 검색. 헤더 아이콘이 유일한 진입점, 단축키 없음 |
| 알림 패널 | `components/SidePanel.vue` | 헤더 종 아이콘. 실제로는 `Modal` 안에 들어가 제목·닫기가 두 번 보임 |
| 새 글 작성 | `components/PostComposer.vue` | 종류 10개(일정·할 일·루틴·다이어리·메모·D-Day·머니로그·회고·업무 기록·업무 위키). 호출부 17곳 |
| 떠 있는 채팅 | `features/chat/components/FloatingChat.vue` | 드래그 가능한 원형 버튼. 채팅의 사실상 주 진입점 |
| 프로필·커뮤니티 만들기·로컬 이관 | `ProfileModal`, `CommunityCreateModal`, `LocalMigrationPrompt` | 모달 |
| 배너 | `NoticeBanner`, `OutboxPanel`, 세션 만료 안내 | 본문 위 |

## 8. 핵심 사용자 동선

클릭 수는 데스크톱 기준이며 모바일은 햄버거 1회가 더해진다.

### 첫 방문에서 가입·홈까지

1. `/`에 들어오면 가드가 없어 로그아웃 홈(시연 시드)이 바로 열린다. 첫 방문 안내는 홈의 사용자 유형 배너뿐이다.
2. 사이드바 하단 `로그인` → `/auth/login` → `회원가입` → `/auth/signup`(입력 5개) → 자동 로그인 → `/auth/onboarding` → 유형 선택 → `/career` 또는 `/`.
3. 문제는 비밀번호 재설정 막다른 길, 소셜 버튼이 누른 뒤에야 미연결을 알림, 온보딩을 건너뛰면 다시 들어올 UI가 없음(홈 배너는 `/settings/env`로 보냄)이다.

### 계획과 실제 기록 (서비스 핵심)

1. 계획 만들기는 네 경로다. 헤더 `새 글 작성` → 일정(저장 후 `/events`로 이동), `/events`, 할 일 상세 `일정에 배치`, 플래너 템플릿 적용. 일간 플래너 안에는 계획 추가 버튼이 없다.
2. 실제 기록은 `/planner/daily`의 `기록할 활동` 입력 → `지금부터 기록` → `기록 종료`다. 같은 기록을 `/focus`, 할 일 상세 `기록 시작`에서도 시작한다. 로그아웃이면 기록할 수 없다.
3. 비교는 `/planner/daily` 타임바(점선 계획, 실선 실제, 모두·계획·실제 전환)다. 주간 플래너와 `/stats/compare`는 시연이라 실제 비교 흐름이 일간에서 끝난다.

### 할 일

1. 만들기는 `/tasks` `+ 새 할 일`, 헤더 새 글 작성, 플래너 `+`(→ `/tasks?new=`), 홈 빠른 기록 네 곳이다.
2. 완료는 `/tasks` 체크, 플래너 오늘의 할 일 체크, 상세 `완료`다.
3. 상세는 목록 행 클릭(마우스 전용)으로만 열린다. 오른쪽 상세 패널은 항상 첫 번째 할 일을 보이고 1150px 이하에서 숨는다.

### 루틴

1. `/routines` `+ 새 루틴` 또는 헤더 새 글 작성 → 모달 저장 → `/routines`.
2. 완료는 `/routines` 체크 또는 홈 오늘의 루틴 위젯 체크다. `/routines/history`는 시연이라 기록이 쌓이지 않는다.

### 다이어리

1. `/diary` `다이어리 작성` → 컴포저 모달 저장 → `/diary?month=`.
2. 전체 편집은 목록 `열기` 또는 달력 칸 → `/diary/entry?id=`. 쓰기 경로 두 개의 입력 항목이 다르다.
3. 플래너 항목을 일기에 넣는 기능은 `/diary/entry` 오른쪽 카드에만 있고 1150px 이하에서 숨는다.

### 커리어

1. 온보딩 목표 유형 → `/career` → `활동 기록하기` → `/career/activities?new=1`(로그인 필요).
2. 경력·문서는 `/work/career` 한 화면(탭 4, 모달 3)에서 처리하고 공개 링크 `/p/:token`을 만든다. 지원 관리는 `/career/applications`다.
3. 로그아웃 상태에서는 본문이 로그인 안내뿐인데 헤더 주 버튼 `활동 기록하기`는 활성이다.

### 채팅

1. 떠 있는 채팅 버튼 → 임베드 워크스페이스. `/chat` 전체 화면은 LNB에 없고 검색·프로필·커뮤니티 채팅에서만 들어간다.
2. 멘션·태그는 `/mentions`, `/tags`이며 채팅(서버)과 글(로컬)이 한 목록에 섞인다.

### 설정·테마

1. LNB 하단 `환경설정` → `/settings`(프로필) → 15구역 이동.
2. 테마는 `/settings/theme`에서 미리보기·적용·취소·되돌리기를 하고 로그인 시 계정에 저장한다.
3. 위젯 관리(설정·홈 편집), 내 메뉴 편집(설정·LNB), 사용자 유형 선택(온보딩·환경 설정)이 각각 두 곳이다.

### 관리자

1. 관리자 역할일 때만 LNB 하단 `관리자 콘솔` → 새 창 `/admin` → 역할별 메뉴. `사용자 화면으로`는 같은 창에서 `/`로 이동한다.

## 9. 고아·URL 전용·중복·막다른 화면

| 분류 | 화면 | 근거 |
| --- | --- | --- |
| 고아 뷰(어디서도 import 안 됨) | `views/chat/ChatListView.vue`, `features/chat/views/ChatInbox.vue`, `views/settings/SettingsMenu.vue`(2027-01-02 삭제) | 전체 grep |
| URL 전용 | `/auth/social`, `/system/maintenance`, `/system/permission`, `/chat/mentions`, `/chat/tags`, `/chat/room`, `/address/profile` | UI 링크 없음 |
| 관리자 셸 안 기획 화면 | `/sitemap`, `/screens/:id` | `meta.admin` |
| 같은 컴포넌트 여러 경로 | `UnifiedInbox` 4경로(`/mentions`, `/tags`, `/chat/mentions`, `/chat/tags`) | 라우터 |
| 같은 데이터 여러 화면 | D-Day 3종(`/dday`, `/events/dday`, `/dday/:id`), 템플릿 2종(`/planner/templates` 서버, `/events/templates` 시연) | store |
| 같은 기능 두 형태 | 알림(`/notifications` 전체 화면, 헤더 종 모달), 멘션(LNB, 헤더 `@`) | `App.vue` |
| 막다른 길 | 비밀번호 재설정, 소셜 로그인, AI 리포트, 동기화, 구독, 온보딩 재진입 | 각 뷰 |
| 이름으로 기능을 짐작하기 어려움 | `공유`(친구), `공유 프리뷰`(이미지 만들기), `업무 히스토리`(인수인계 문서), `태그 모아보기`·`멘션함`·`내 글` | LNB |
| 묶음 경계가 흐림 | `/work/*`가 커리어·업무·인사이트 세 묶음에 흩어짐, 소셜에 공유·주소록·커뮤니티·외부 캘린더 동기화가 섞임 | `router/index.js` |
| 배지 누락 시연 화면 | 루틴 히스토리, 기간 요약, 공수 계산, 주간 플래너 | 조사 시점에 `MENU_STATUS`에 없음. 2027-01-02 현재 앞의 셋은 실제 자료 화면이다 |

## 10. 기존 문서와 코드의 불일치

| 문서 | 문서 내용 | 코드 사실 |
| --- | --- | --- |
| [screen-catalog](../product/screen-catalog.md) | 경로 91개(2026-10-31 생성) | 라우터도 91개. 경로별 대조는 하지 않음 |
| `frontend/src/data/screens.js` | 주석 "81개", "87개 화면 모두 구현 완료" | 항목 89개, 라우트 91개. 실제 라우트 24개가 카탈로그에 없음 |
| [메뉴 구조 제안](../design/03-menu-structure.md) 2절 | 최상위 홈·커리어·플래너·업무·기록·인사이트·소셜·환경설정 | 실제 `메인` 묶음에 알림·캘린더·D-Day·멘션함 포함 |
| 같은 문서 3절 | `/career/documents`, `/career/portfolio`, `/projects` 등 후보 | 라우터에 없음(문서가 "후보"로 표기) |
| 같은 문서 7절 | 모바일 하단 목적지 4~5개 검토 | 하단 탭 없음. 햄버거 드로어만 |
| 같은 문서 8절 | 메뉴를 바꾸면 문서 행을 함께 갱신 | `/calendar`, `/mentions`, `/tags`, `/my-posts`, `/events/dday`, `/stats/godlife` 행이 없음 |
| [화면 명세](../product/screen-design.md) | 모바일은 내비게이션을 접고 핵심 내용과 작성 행동을 먼저 보여줌 | 390px 홈 첫 화면은 사용자 유형 배너와 새 글 작성이 차지하고 대시보드는 첫 화면 밖 |
| `docs/design/figma/timebar-screens.json` | 시안 8프레임(1440 4개, 390 4개) | 91개 라우트 중 4개 화면만 시안 있음 |
| `DESIGN.md` 4장 Navigation | LNB 항목 36px, 처음엔 `메인`만 펼침 | 항목 최소 40px(`typography.css`), 접힘 기본값 없음(`store/navCollapse.js`가 빈 Set) |
| `DESIGN.md` 8장 Breakpoints | 760–959px에서 LNB 축소·오프캔버스 | 760px 초과면 248px LNB 상시 노출 |
| `CLAUDE.md` 6절 | DESIGN.md 부록 B에 목표와 코드 차이 | DESIGN.md에 부록 B 없음. 9장 Known gaps만 있음 |
