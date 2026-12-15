# 결정·근거·인수인계 메모

- 현재 확인된 구현/설정: 브랜치 `feat/support-ticket-types`(시작 main `08cfd6c`, 코드 HEAD `948fdd2`). 코드 커밋 7개: `ceeeaf3`(서버 `category` 검증·기본값), `b3245ab`(API 계약 스크립트·명세), `cce8814`(모델 `tickets.mjs`·영어 사전·시험), `028fe89`(사용자 문의 화면의 유형 선택·이름표·버그 제보 안내), `8915576`(FAQ 6개 `faq.mjs`), `9b9bebf`(관리자 이름표·`filterTickets`·유형 거르기), `948fdd2`(유형 선택 세 열을 761px 이상에만). 백엔드 시험은 430 → 433개(새 3개), 프런트는 606 → 633개(증가분 27은 계산한 값, Task별 측정은 616·623·632·633).
- 선택한 대안/이유(결정):
  - 유형 값(Ruling 1): 서버 값 `GENERAL`(기본)·`BUG`·`IMPROVEMENT`, 화면 이름 일반 문의·버그 제보·개선 요청. DEC-29의 세 유형과 사용자 예시를 따랐다. 값 이름을 나중에 바꾸면 데이터를 고쳐야 한다. 빠지거나 null이면 서버가 GENERAL, 빈 글자·공백·소문자·숫자·목록 밖은 400.
  - 예전 문의(Ruling 2): Flyway·데이터 이전 없음. 문의는 `feature_record`의 JSON payload라 `category`는 스키마 열이 아니다. 없음·빈 글자·자유 글자는 DB를 바꾸지 않고 읽을 때 화면이 `GENERAL`로 읽는다(`categoryOf`). 비용: 예전 자유 글자("기능 문의" 등)는 관리자 유형 거르기에서 일반 문의에 섞인다. `git diff --stat 08cfd6c..948fdd2 -- backend/src/main/resources` 출력이 비어 있음을 확인했다.
  - FAQ(Ruling 3·4): 코드의 정적 목록 6개(관리자 편집 FAQ·FAQ 효과는 범위 밖). 옛 3줄(답 없음)은 소스로 확인한 답이 있는 목록으로 바꿨고, 확인되지 않은 약속(플랜 변경·삭제 유예·답변 시한)은 쓰지 않았다. 7개 상한 중 6개만 두었다.
  - 범위 밖(Ruling 3): 버그 제보의 자동 첨부(화면 주소·앱 버전·기기·브라우저)·스크린샷 첨부, 버그·개선 요청의 전용 상태 흐름·심각도·묶기, 유형별 수치, 관리자가 편집하는 FAQ(DEC-32 원안)·FAQ 효과. 사용자 요청이 형식 확대를 제한했고 DEC-32 원안은 더 크다. 비용: DEC-32는 일부만 전달됐고 backlog IMP-034에서 추적한다.
  - 유형 버튼의 체크 표시(Ruling): 넣지 않았다. 선택은 `.policy-row`의 `.selected`(테두리+링+틴트)를 재사용했고, 공용 패턴을 한 번에 바꾸는 것이 맞아 DESIGN.md 4장·Q-33 주제로 IMP-034 (6)에 남겼다. 비용: 이 컨트롤은 체크 표시 기준에 못 미친다(REVIEW).
  - 그 밖: 하나만 고르기는 PR-11 후속 기준(`radiogroup`+`radio`+`aria-checked`+`radioKeys`+선택 항목만 tabindex 0), 보기·필터는 `aria-pressed`. 유형 이름표는 윤곽선(유형)과 채움(상태)·다른 어휘로 구분해 색만 쓰지 않는다. 새 토큰·hex·radius·그림자·의존성 없음.
- 오탐/예외와 근거·승인 상태: 오탐 제외 없음. 브라우저 결과 PASS(주) 2행의 주석은 verification.md. 백엔드 `TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`가 `verify.sh` 첫 실행에서 실패했다(verification.md "문서·전체 검증"). 원인 미확인.
- 다음 작업·미확인: backlog IMP-034 (1)~(19). Safari·iOS·Firefox·실기기, 화면 낭독기, 200% 확대, 600~1024px 전체 화면은 NOT_RUN. 푸시·PR 생성은 하지 않았다.
- 마지막 실행 명령·종료 코드·증거 경로: verification.md의 "Task 5 브라우저 확인"(2026-12-15)과 "문서·전체 검증(Task 6)"(2026-12-16). 스크린샷 63장은 `screenshots/support-*.png`(추적 안 됨, 이 저장소에 커밋하지 않음).
- 완료한 체크리스트 항목과 남은 작업: checklist.md.
- 중단 원인과 재개 시 첫 명령: 중단 없음. 이어서 하려면 `git log --oneline 08cfd6c..HEAD`와 `bash .claude/skills/timeflow-dev-cycle/scripts/verify.sh`(Docker 불필요, 백엔드는 H2).
- 사용자 변경과 자체 변경 구분: 사용자의 미커밋 변경(`graphify-out/`·`screenshots/`)은 건드리지 않았다. 자체 변경은 위 코드 커밋 7개와 문서 커밋(07 v1.127, 10 v1.93, dev-docs README, 설계 17 v1.3, backlog 수정일 2026-12-16, 이 폴더). `docs/api`는 Task 1(`b3245ab`)이 스크립트로 다시 만든 뒤 Task 6에서 읽어 확인만 했다. 설계 12(DEC-29·DEC-32 행)는 구현 상태 칸이 없어 고치지 않았다.

## Task 1 소스 확인 (서버 category 검증)
- 검증 위치(변경 전): SupportController.ticket -> RecordService.create -> FeatureInput.validate. FeatureType.TICKET은 필드 "title body category", 필수 "title body"뿐이라 category는 일반 문자열 규칙(200자, 자유 글자)만 거쳤다. switch에 TICKET 분기가 없었다.
- 변경: FeatureInput에 TICKET_CATEGORIES(GENERAL, BUG, IMPROVEMENT) 상수 한 곳과 `case TICKET` 분기. category가 없거나 null이면 GENERAL을 채우고, 그 밖의 값(소문자, 공백, 빈 글자, 숫자)은 choice로 400(VALIDATION_FAILED).
- 다른 경로: FeatureType.TICKET을 쓰는 곳은 SupportController(사용자 목록·작성)와 AdminService(tickets 목록, reply, metrics 건수)뿐이다. 일반 records 컨트롤러·AdminService.create/update는 requireFor(type)으로 관리 종류만 받고, BackupService는 TYPES에 TICKET이 없다. 그래서 TICKET 생성 경로는 SupportController 하나이고 같은 validate를 거친다.
- 관리자 답변: AdminService.reply가 store.get -> payload 복사 -> reply·status·repliedBy만 덮어쓰고 store.replace 한다. category 키는 건드리지 않아 보존된다(시험으로 확인). reply는 FeatureInput.validate를 거치지 않으므로 예전 자유 글자 문의도 답변이 막히지 않는다.
- Flyway 불필요: feature 저장은 payload JSON 한 열이라 category는 스키마 열이 아니다. 예전 행은 그대로 두고 읽을 때 화면이 GENERAL로 읽는다(Ruling 2).
- 계약: frontend-api-contract.mjs가 FeatureType 필드에서 TICKETCreate를 만든다. category를 enum으로 좁히고 설명을 더했다. 응답(TICKETResponse)은 예전 자유 글자 때문에 enum으로 좁히지 않았다. openapi.json·specification.md는 생성물이라 스크립트로 다시 만들었다.

## Task 2 — 프런트 모델과 사용자 문의 화면 (2026-12-15)
- 모델(`frontend/src/features/support/tickets.mjs`): `TICKET_CATEGORIES`(GENERAL·BUG·IMPROVEMENT, label·hint·placeholder), `DEFAULT_CATEGORY`, `categoryOf`(목록 밖·없음·소문자·공백 포함 → GENERAL, 저장값은 안 바꿈), `categoryLabel`, `emptyDraft`. `create`는 항상 목록 안의 category를 보낸다(빈 글자는 서버가 400이라 보내지 않음). Task 4는 `categoryLabel`·`categoryOf`를 그대로 가져다 쓴다.
- 화면: 유형 선택은 `.policy-row`(공용 CSS)에 `type-row`를 더한 radiogroup(`aria-label` 문의 유형, radio·aria-checked·roving tabindex·radioKeys). 클릭은 로컬 `draft.category`만 바꾼다. 선택 표시는 기존 `.selected`(굵은 윤곽+옅은 틴트).
- 버그 제보 안내: 내용 칸 아래 `.input-field-help`(textarea `aria-describedby`)와 placeholder가 "무엇을 하다가 → 어떤 일이 생겼는지 → 기대한 결과". 본문은 body 한 칸, 자동 채우기·전송 형식 확대 없음. 화면 주소·기기 정보는 자동 첨부가 없음을 안내문에 사실대로 적음(범위 밖: Ruling 3).
- 이름표: 내 문의 행에 `.tag.tag-type`(윤곽선, 투명 배경)과 상태 `.tag`(채움)를 같이 둔다. 구분은 모양(윤곽/채움)과 글자(유형 이름 vs 상태 이름)이며 새 토큰·hex 없음(`--color-control-border`).
- 못 한 것: 브라우저 확인(Task 5). FAQ 3줄(`.trow`)은 건드리지 않음.

## Task 3 — FAQ 열고 닫는 질문 목록 (2026-12-15)
- 구현: 데이터 `frontend/src/features/support/faq.mjs`(id·question·answer·source, 6개), 화면 `SettingsSupportView.vue`의 `.faq-list`. 질문은 `<button type="button" aria-expanded aria-controls>`, 답은 `role="region"`+`aria-labelledby`+`hidden`. 열림은 `reactive({})` 로컬 값뿐(저장 없음, 여러 개 동시). 로그인 여부와 무관하게 보임. 열림 표시는 aria-expanded와 마커 글자 `+`/`−`(색·애니메이션 없음).
- 스타일: 새 토큰·hex·그림자 없음. 높이 44px(min-height), 구분선 `--color-hairline`, 포커스는 전역 `:focus-visible`(2px accent) 재사용. 공용 `.trow`는 `<b>`+`›`만 있는 정적 줄이라 버튼으로 못 쓰고 `.faq-*` 몇 줄을 화면 안에 더했다.
- 기존 시험 변경: support-ticket-types-view.test.mjs의 "FAQ 자리 세 줄" 검사는 줄이 바뀌어 로그인 안내·실패 문구 검사만 남겼다(Task 2 유형 선택 시험은 그대로).

### FAQ 후보표
| 질문 | 답(요약) | 근거(파일·절·확인 방법) | 정직 표기 |
|---|---|---|---|
| 내 기록은 어디에 저장되나요? (원래 "데이터는 얼마나 안전하게 보관되나요?") | 1:1 문의는 로그인 계정에 서버 저장. 많은 화면은 이 브라우저에만 남는 시연 저장. | README.md 60행("다수 화면은 로컬 시연 저장"), PROJECT_CONTEXT.md 적용 경계, frontend/src/store/localCollection.js(`timeflow.demo.v1.*`, "서버 권한/동기화 저장소가 아니다"), SettingsSupportView.vue(`/api/support/tickets`) 읽어서 확인 | 예. 원래 질문의 "안전하게/얼마나"는 소스·문서로 뒷받침할 수치·보증이 없어 질문을 바꿈(암호화·백업 수준을 약속하지 않음) |
| AI·음성·외부 캘린더 연동은 쓸 수 있나요? | 아직 못 씀. 실행하면 제공자 설정 필요 응답. 설정값이 있어도 연동된 것 아님. | IntegrationController.java(`unavailable()` → SERVICE_UNAVAILABLE "제공자 및 서버 어댑터 설정이 필요합니다"), docs/api/frontend-backend-2026-10-10/integrations.md(capabilities `available:false`, PROVIDER_REQUIRED, 503 예시), README.md 60행 | 예 |
| 플랜을 바꿀 수 있나요? (원래 "플랜을 변경하고 싶어요") | 아직 못 바꿈. 결제 서비스 미연결로 신청·변경·해지 불가, 이용권·결제 내역도 못 봄. | SettingsBillingView.vue(unavailable 문구), IntegrationController.java `POST /billing/checkout`·`/billing/cancel` → 503, 요금제 조회 API 없음 | 예. 요청문을 질문형으로 바꾸고 답은 "아직" |
| 계정을 삭제하면 어떻게 되나요? | 아직 직접 삭제 못 함(프로필 화면 삭제는 시연). 탈퇴 뒤 자료 처리는 아직 안내할 내용 없음. | SettingsProfileView.vue 7·49·62행(시연, 요청 안 보냄), AuthController.java(`/api/auth`는 signup·login·logout·refresh·me뿐), 설계 12 DEC-46·DEC-60(결정만. 12 문서 242행 "나머지는 구현 전이다"), 관리자가 상태 DELETED로 바꾸는 경로(AdminService.deleteUser)는 이용자 기능이 아님 | 예. 30일 유예는 결정일 뿐 구현 전이라 쓰지 않음 |
| 문의 답변은 어디서 보나요? | 로그인 계정으로 이 화면 아래 내 문의. 로그인 없으면 못 남기고 못 봄. | SettingsSupportView.vue(내 문의·답변은 `v-else`(signedIn)), tickets.mjs 상태 이름 | 예. 답변 시한·알림은 약속하지 않음 |
| 1:1 문의에 쓰면 안 되는 내용이 있나요? | 비밀번호·카드 번호 금지. 운영 관리자만 봄. 버그 제보는 화면 주소·기기 정보 자동 첨부 없음. | SettingsSupportView.vue 기존 form-note, Task 2 버그 제보 안내(hint) | 예 |

- 버린 것: "데이터는 얼마나 안전하게 보관되나요?"(보관 수준을 확인할 근거가 없어 저장 위치 질문으로 바꿈). 7개 중 6개만 둠(문의 유형 설명은 폼 안 안내가 있어 중복이라 뺌).
- 발견(범위 밖, Task 6 backlog 후보): LegalViewerView.vue 49행 약관은 "회원 탈퇴 시 즉시 파기하는 것을 원칙"인데 DEC-60은 30일 유예 뒤 삭제다. 구현 시 약관과 맞춰야 한다. FAQ에는 어느 쪽도 쓰지 않았다.
- 못 한 것: 브라우저 확인(Task 5). FAQ 안내가 영어 화면에서 길어지는지(줄바꿈 `overflow-wrap:anywhere`는 넣음)와 320px 폭은 눈으로 보지 않았다.

## Task 4 — 관리자 문의 화면 유형 이름표·유형 거르기 (2026-12-15)
- 모델: `tickets.mjs`에 `filterTickets(tickets, { status, category })`(기본 'ALL'=거르지 않음, 둘은 AND, 입력 불변·순서 유지, 유형은 `categoryOf`로 읽어 옛 문의는 일반 문의). 화면 `visible`은 `sortForTriage(filterTickets(...))`.
- 화면(`AdminCsView.vue`): "유형 거르기" 묶음(`role="group"`+aria-label, `aria-pressed`와 `.selected` 같은 조건, 전체·일반 문의·버그 제보·개선 요청)을 상태 거르기 옆에 더함. 행 `.cs-actions`에 `.tag.tag-type`(윤곽선, 투명 배경, `--color-control-border`)을 상태 `.tag`(채움) 앞에 둠. Task 2 사용자 화면과 같은 방식·같은 토큰이고, scoped CSS라 같은 한 줄을 이 화면에도 둠. 새 토큰·hex 없음.
- 수치: `ticketMetrics(tickets.value)`는 거르기 전 전체 문의를 세므로 그대로(전체·미답변·48시간 초과가 거르기와 무관). 정렬·48시간·답변 흐름 변경 없음.
- 빈 목록 문구: 조합 결과가 비면 기존 빈 상태 문구가 나오는데 "이 상태의 문의가 없어요"는 유형 조합에 안 맞아 "이 조건의 문의가 없어요. 다른 상태나 유형을 골라 보세요."로 바꿈(사전 키 교체, 다른 곳에서 쓰지 않음을 grep으로 확인).
- 관리자 접근: 라우트 `/admin/cs`는 `roles: ['ADMIN_OPS']`(router/index.js 215행), AdminApp 서버 경로 목록에 포함. 브라우저 확인은 Task 5.

## Task 5 — 브라우저 확인 (2026-12-15)
- 결과 표는 verification.md에 있다. 사용자 화면(FAQ·유형 선택·보내기 성공/실패·로그아웃·영어)과 관리자 화면(유형 거르기·이름표·옛 문의·답변 흐름)을 1440·390·320에서 실제 백엔드(격리 DB)로 확인했다.
- 결함 1건 고침: 영어 390·320px에서 유형 선택 세 열이 단어를 중간에서 끊음 → 세 열을 761px 이상에만 걸어 그 아래는 공용 `.policy-row` 한 열(커밋 948fdd2). 원인은 scoped `.type-row`가 공용 한 열 규칙을 덮어쓴 것.
- 관리자 권한을 얻은 방법(격리 개발 DB만): `user_role`에 ADMIN_OPS 행 INSERT와 `users.role='ADMIN'` UPDATE. 서버는 `/api/admin/**`에 users.role ADMIN을 요구하고(SecurityConfig), 메뉴·세부 검사는 user_role을 본다. 앱 안에서 역할을 주려면 최고 관리자 계정이 필요한데 처음 계정은 DB 지정뿐이다(UserRoleStore 주석).
- 설계 결정이 필요한 열린 문제(고치지 않음): 유형 선택 버튼에 체크 표시 글자 없음(DESIGN.md 4장 선택 컨트롤 규칙 대비). 공용 `.policy-row`(CommunityCreateModal 등)도 같은 모양이라 한 화면만 바꾸면 어긋난다.
- 시험 자료 정리: 시험 계정 2개와 문의 약 30건·옛 문의 3건은 격리 개발 DB 볼륨에 남아 있다(컨테이너 stop만 했고 `down`·`-v` 안 씀). 필요하면 다음 사람이 같은 DB에서 `@example.test` 주소 계정을 지운다.
