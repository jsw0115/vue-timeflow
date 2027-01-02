# 업무일지 가져오기·병합과 일일 보고 양식 구현 계획

설계: [2026-12-29-worklog-import-design.md](../specs/2026-12-29-worklog-import-design.md). 브랜치 `feat/worklog-import`(origin/main `8fec90e9`). PR은 하나다. 아래 "설계 n절"은 그 문서의 절 번호다.

## Global Constraints

- 번호: RUN-460~464, IMP-170~174, Flyway 없음. 설계의 DEC-302~306은 그대로 쓴다(`docs/design/12-decisions-and-open-issues.md`에 이미 있다). DEC-470~474는 구현 중 새로 정해 기록할 결정에만 쓴다.
- 가져오기 한도: 파일 2 MiB, 글 100만 자·2만 줄, 800일. 넘으면 읽지 않는다.
- 일지 한도: 항목 50, 항목당 세부 50줄, 한 줄 500자, 제목·하위·프로젝트 이름 200자, `projectId` 필수, 공수 0 초과 1 이하·소수 둘째 자리, 하루 저장 128 KiB(UTF-8). 되돌리기 행은 128 KiB + 1 KiB.
- `GET /api/work/days`는 400일까지, 화면 요청 제한 시간 30초, nginx 본문 한도 11 MiB(`infra/deploy/nginx.conf`).
- 원문과 파일은 서버로 보내지 않는다. 본인 자료만 다루고 다른 사용자 ID를 받는 칸은 없다.
- 개인정보 처리방침(화면·서버 v2.6, v2.7 초안)은 고치지 않는다. 새 라이브러리·외부 연동 없음.
- `components/worklog/`의 파일에는 `<TbModal`, `.at(`, `structuredClone`, `randomUUID`, `findLast`, `.toSorted`, `.toReversed`, `Object.groupBy`, `showModal`, `inset:`, 인라인 style, 16진 색을 쓰지 않는다(`work-log-view.test.mjs:476-484`). 확인 창은 `tbConfirm`, ID는 `utils/uuid.mjs`. 새 파일 첫머리에 한국어 한 줄 설명.
- 새 `tr()` 문구는 설계 8-7의 영어를 `features/i18n/messages.mjs`에 함께 넣는다. 색·간격은 기존 토큰만 쓴다.
- 시험을 먼저 쓰고 실패를 확인한다. 실행하지 않은 검사는 NOT_RUN.

## 설계와 다른 점 (지금 코드에 맞춰 작게 조정)

1. `DailyReport.vue`는 `components/workreport/`에 둔다. `components/worklog/`는 `<TbModal`이 시험에서 금지다.
2. 가져오기의 떠나기 확인(`onBeforeRouteLeave`·`onBeforeRouteUpdate`·`beforeunload`)은 `WorkLogImport.vue` 안에 둔다. `WorkLogView`의 기존 leave 가드 모양은 시험이 고정하고 있다.
3. `TemplateDialog`는 `weekly` prop을 그대로 두고 `title`·`fields` prop(기본값은 지금 값)만 더한다. 일일 쪽은 같은 모양의 객체(`template`, `preview.text`, `phaseNote`, `resetTemplate`)를 넘긴다. `WeeklyPanel.vue`는 고치지 않는다.
4. 일일 기본 양식의 `project`·`sub`·`item`·`detail`은 `DEFAULT_TEMPLATE` 값을 그대로 쓰고 `body`만 새로 정한다(설계 8-5 코드 블록의 세부 줄 들여쓰기와 한 칸 다를 수 있다).
5. "다시 가져오면 같다"(설계 8-5)는 프로젝트가 있는 항목만 보장한다. 프로젝트를 아직 고르지 않은 저장 전 초안은 왕복을 보장하지 않는다(저장된 항목은 `projectId`가 필수다). 설계 6절 규칙은 그대로다.
6. 휴지통은 아직 코드에 없다. 되돌리기의 삭제는 지금 `deleteLog`를 쓰고 휴지통용 갈래는 만들지 않는다(설계 10절).
7. 입력 보관(병합된 input-safety): 가져오기 원문과 일일 양식 초안은 `useKeptDraft`에 등록하지 않는다. 원문은 보관 한도(20만 자)보다 크고 비밀번호 줄이 있을 수 있다. 계정이 바뀐 채 화면이 사라지면 `sessionNotice.lostDraft = true`로 알린다(`WorkReportTabs.vue:81`과 같은 방식).
8. 설계 11절이 `TemplateDialog` 영향 시험으로 든 `work-template-save-conflict`는 그 창을 쓰지 않는다. 영향받는 것은 `work-report-view`다.

## 과제

### 과제 1. 서버: 일괄 적용·되돌리기·일일 양식 (설계 9·10절)

파일: `feature/FeatureType.java`, `work/WorkLogService.java`, `work/WorkLogController.java`, `test/.../feature/FeatureTestConfig.java`, 새 `test/.../work/WorkImportHttpTest.java`.

동작:
- `FeatureType.WORK_IMPORT_UNDO("date importedVersion importedUpdatedAt before", "date importedVersion importedUpdatedAt")`, 기록 ID는 날짜.
- `POST /api/work/imports`, `GET /api/work/imports/last`, `POST /api/work/imports/last/undo`, `GET·PUT·DELETE /api/work/daily-template`(`WORK_TEMPLATE` 기록 `daily`, 기존 주간 메서드에 ID를 넘겨 함께 쓴다).
- `importLogs`와 `undo` 메서드에 직접 `READ_COMMITTED`를 붙인다(같은 클래스 호출에는 `saveLog`의 설정이 적용되지 않는다).
- 적용 순서: 본문 확인 → 날짜순으로 일지 모두 `lockIfPresent` → version 모두 검사 → 앞 되돌리기 행 삭제 → 날짜마다 `saveLog` → 되돌리기 행 생성. 검사를 지나기 전에는 쓰지 않는다.
- version 검사는 직접 한다: 일지가 있는데 version이 없거나 다름, 일지가 없는데 version이 있음 → 409. `saveDate`는 일지가 없으면 받은 version을 무시하고 만들기 때문이다.
- `IdempotencyKeys`를 주입해 `Idempotency-Key`를 처리한다. replay는 최근 요약을 돌려준다.
- 되돌리기: 자료가 없으면 404. 일지를 먼저 잠그고 되돌리기 행을 다시 읽는다(삭제와 잠금 순서를 맞춘다). version·`updatedAt`이 모두 같을 때만 복원하거나 지우고, 아니면 `kept`. 끝나면 되돌리기 행을 모두 지운다.
- `deleteLog`는 같은 날짜의 되돌리기 행을 `lockIfPresent(...).ifPresent(...)`로 지운다(없을 때 `store.delete`는 실패한다). `clearHistory`는 그대로다.
- 날짜가 다른 두 가져오기가 동시에 오면 되돌리기 행이 섞일 수 있다. 계정 잠금(`AccountLock`)을 가져오기와 되돌리기 첫 줄에서 잡아 차례로 처리한다.

시험 사례: 새 날·겹친 날 적용과 요약, 겹친 날 이력 남음 / 한 날의 version이 다르면 409이고 어느 날도 안 바뀜 / 일지 없는데 version → 409 / 날짜 중복·형식 오류·0개·801개·모르는 칸·일지 검증 실패 → 400(날짜 포함) / 같은 키 같은 본문 재요청은 다시 쓰지 않음, 다른 본문 409 / 되돌리기: 새 날 삭제, 겹친 날 복원, 고친 날 `kept`, 지우고 다시 쓴 날 `kept`, 두 번째는 404 / 새 가져오기가 앞 자료를 지움 / 일지 삭제 뒤 행 없음, 이력 비우기 뒤 행 유지 / 다른 계정 분리 / 일일·주간 양식 분리.

한 번 잰다: 겹친 800일 적용 시간(`keepHistory`가 저장마다 계정의 이력 ID를 모두 읽는다). H2 결과만으로 MySQL 성능을 주장하지 않는다. 30초를 넘기면 보고한다.

완료: `.\gradlew test --tests 'kr.timebar.diary.work.*' --tests '*ApplicationStartupTest'`(macOS는 `./gradlew`) 통과. `ApplicationStartupTest.everyRouteFitsTheUriTagLimit`는 새 경로 4개의 영향을 받는다.

### 과제 2. API 계약과 DB 문서 (설계 11절)

파일: `frontend/scripts/frontend-api-contract.mjs`와 그 생성물(`docs/api/frontend-backend-2026-10-10/`), `docs/api/current-api-inventory.md`(`scripts/api-inventory.mjs` 생성), `docs/database/current-database.md`(새 저장 종류).

완료: 생성 스크립트 실행 뒤 `node scripts/frontend-api-contract.mjs --check`와 `node --test tests/frontend-api-contract.test.mjs` 통과. 생성물은 손으로 고치지 않는다.

### 과제 3. 디코드·해석·공수·비밀번호 (설계 5절 DEC-302·306, 6절)

파일: 새 `features/work/importText.mjs`, 새 `tests/work-import.test.mjs`.

동작: 순수 함수. BOM(UTF-8·UTF-16) → UTF-8 fatal → `TextDecoder('euc-kr')`, NUL이면 거절. 6절 표의 규칙 순서, 연도 추정, 상태 접미사, 주간보고 구간, 날짜 역행, 공수, 날짜별 표시와 처음 상태, "넣지 않은 줄"(줄 번호). 비밀번호 줄은 `isSecretLine`으로 기본 제외(제목이면 항목 전체, 하위면 그 칸, 세부는 그 줄), 켜면 포함. 하루 몫은 읽은 구간마다 `summarize`를 한 번 불러 `days[].capacity`를 쓴다.

시험 사례: 6절 예시, 세 인코딩(EUC-KR 자료는 바이트 배열로 적는다), 바이너리, 각 한도, 표시 8종, 공수 규칙, 날짜 역행, 주간보고 구간, 접미사 떼기, 비밀번호 줄 제외와 포함.

완료: `node --test tests/work-import.test.mjs` 통과.

### 과제 4. 비교·합치기·요청 만들기 (설계 5절 DEC-303, 7·9절)

파일: 과제 3과 같다.

동작: `mergeDay(existing, incoming)`의 새 날·같음·늘어남·다름과 합치기·바꾸기·두기, 필드 차이 표, 사라지는 목록, 합친 결과의 한도 검사. 비밀번호 줄을 거른 뒤에 비교한다. 요청 만들기는 `{days:[{date, version?, log}]}`이며 `log`는 서버가 아는 칸만 담고, 공수로 세지 않는 프로젝트의 `shares`는 넣지 않는다. 기존 일지 조회 구간은 날짜가 있는 곳만 400일 이하로 나눈다. 본문이 11 MiB를 넘으면 보내기 전에 막는다.

시험 사례: 네 종류와 세 선택, 필드 차이별 결과, 같은 파일 재가져오기는 모두 '같음', "바꾸기"의 사라지는 목록에 기존 일지의 비밀번호 줄이 나옴, 128 KiB 초과, 400일 넘는 범위 나누기, 11 MiB 초과.

완료: 과제 3의 명령 통과.

### 과제 5. 가져오기 화면 (설계 8-1~8-4·8-6·8-7)

파일: 새 `components/worklog/WorkLogImport.vue`, `views/work/WorkLogView.vue`, `components/worklog/logEditor.mjs`, `features/work/workDaysClient.mjs`(가져오기 3개), `features/i18n/messages.mjs`.

동작:
- 머리의 `기록 가져오기`(ghost) → `/work/log?mode=import`. 새 경로·메뉴·아이콘 없음. 비로그인이면 기존 로그인 안내.
- 들어가기 전에 `log.mayLeave()`. 버리기로 했으면 `keptDraft.discard()`를 부르고 초안을 저장된 내용으로 되돌린다(같은 컴포넌트라 초안이 남는다). 되돌리는 함수는 `logEditor`에 `fill(base.value)`로 하나 더한다. `log.empty()`는 `base`까지 지워 쓰지 않는다. 보관된 `worklog` 초안이 있으면 `?mode=import`로 바로 와도 일지를 먼저 보여 준다.
- 설계 8-2·8-3의 배치, 8-4의 상태 전부, 겹침 선택은 날짜 `legend`의 라디오, `+`와 "새 줄" 읽기 이름, 접힌 목록(펼친 날만 그린다), 원문 줄로 가기, `role="status"` 요약.
- 확인 창 뒤 새 프로젝트를 먼저 만들고(`WorkLogView`의 `createProject`와 같은 값) 맞춤을 ID로 바꾼다. 다시 눌러도 또 만들지 않는다.
- 멱등 키는 확인 때 만든다. 시간 초과·연결 실패는 같은 키로 다시 보낸다. 409는 일지와 `imports/last`를 다시 읽고 바뀐 날의 선택을 비운 뒤 새 키를 쓴다. 시간 초과 뒤의 409는 첫 요청이 저장했을 수 있으므로, `imports/last`가 보내기 전과 다르면 "저장되지 않았다"고 말하지 않고 저장됐을 수 있다고 알린 뒤 다시 비교한다.
- 비동기 단계마다(프로젝트 생성 뒤 포함) 시작한 계정인지 본다. 계정이 바뀌면 원문과 미리보기를 지우고 `lostDraft`를 알린다.
- 가져오기·되돌리기 뒤 `log.load()`를 부른다. 초안이 고쳐지지 않은 상태면 새 내용과 version으로 채워진다(`logEditor.mjs`의 `load`).

시험 사례(`work-import.test.mjs` 또는 새 화면 시험, `work-log-view.test.mjs`의 mount 도우미 방식): 단추 전환, 맞추지 않은 프로젝트·고르지 않은 '다름'·0일의 `disabled-reason`, 409 뒤 선택 비움, 재시도 같은 키, 계정 바뀜에 지움, 원문 전체가 요청에 없음, 되돌리기와 `kept` 안내.

완료: `node --test tests/work-import.test.mjs tests/work-log-view.test.mjs tests/kept-fields.test.mjs tests/i18n-dictionary.test.mjs` 통과.

### 과제 6. 일일 보고와 양식 (설계 5절 DEC-305, 8-5)

파일: `features/work/weeklyReport.mjs`(`renderDaily`), `components/worklog/logEditor.mjs`(필요할 때만), 새 `components/workreport/DailyReport.vue`, `components/workreport/TemplateDialog.vue`, `components/workreport/workRecord.mjs`, `components/workreport/useWeekly.mjs`, `components/worklog/WorkLogDay.vue`, `features/work/workDaysClient.mjs`(일일 양식 3개), `features/i18n/messages.mjs`.

동작:
- `renderDaily`는 `collectTasks`·`fill`·`block`을 재사용하고 거르는 규칙을 새로 만들지 않는다. `{작업}`은 done·doing, `{예정}`은 planned(상태만 바꿔 `collectTasks`에 한 번 더 넣는다). `{날짜}`는 `YYYY.MM.DD`. `{이름}`은 주간보고와 같은 값, `{연차}`·`{공수}`는 편집기의 `log.day`(지금 초안의 그 날 계산: `kind`가 `leave`·`half`면 연차, `shares`가 공수). `{공수}`에는 프로젝트별 값만 넣는다. `미확인`·`비율 필요`는 글에 넣지 않고 창의 안내로 보인다(글에 넣으면 다시 가져올 때 프로젝트 이름으로 읽힌다). 뺀 비밀번호 줄 수를 알린다.
- 409를 다루는 양식 되돌리기는 `useWeekly.resetTemplate`에서 `workRecord.mjs`로 옮겨 주간·일일이 함께 쓴다.
- `일일 보고` 단추는 `이전 내용` 옆. 저장 전 내용으로도 만들고 그렇게 적는다. 항목이 없으면 비활성("적은 작업이 없어요"). 미리보기 창과 양식 창은 한 번에 하나만 연다. 닫으면 연 단추로 돌아간다.

시험 사례: 기본 양식 출력, 보고 제외·비밀번호 줄 없음, 예정 분리, 일일 보고 → 가져오기 왕복(하위 있음·없음 섞음, 나누기가 필요한 날 포함), 일일·주간 양식 저장 분리, 주간 양식 되돌리기 회귀.

완료: `node --test tests/work-import.test.mjs tests/work-report-view.test.mjs tests/work-log-view.test.mjs` 통과.

### 과제 7. 문서·전체 검증 (설계 11절 수용 기준)

파일: `docs/releases/backlog.md`(IMP-170~, 새 결정이 있으면 DEC-470~), `docs/design/12-decisions-and-open-issues.md`(DEC-302~306의 구현 상태, 새 결정), `docs/dev-docs/07-테스트-시나리오-및-결과서.md`(RUN-460~).

동작·완료:
- `./gradlew test --console=plain`, `npm run build:web`, `npm run build:pages`, `node frontend/scripts/api-inventory.mjs --check`, `node frontend/scripts/frontend-api-contract.mjs --check`(CI `.gitlab-ci.yml`과 같다), `node --test --test-concurrency=1 tests/*.test.mjs`, `python3 scripts/docs/verify_documentation.py`, `python3 -B scripts/verify_agent_kit.py`.
- 1280·390·320 화면: 가로 넘침 없음, 키보드만으로 가져오기와 되돌리기, 라이트·다크. 네트워크 기록에 원문·파일 없음. 설계 11절 수용 기준 1~9를 하나씩 확인해 PASS/FAIL/NOT_RUN으로 적는다.
- `security/templates/PR_SECURITY_CHECKLIST.md` 확인.

## 구현 덩어리

| 덩어리 | 과제 | 순서 |
|---|---|---|
| A 서버·계약 | 1, 2 | B와 동시에 할 수 있다 |
| B 해석·합치기 | 3, 4 | A와 동시에 할 수 있다 |
| C 가져오기 화면 | 5 | A·B 뒤 |
| D 일일 보고·마무리 | 6, 7 | C 뒤(`workDaysClient.mjs`·`messages.mjs`를 같이 고친다) |

A와 B는 파일이 겹치지 않는다. 같은 워크트리에서 동시에 하면 각자 자기 파일만 커밋한다.

## 고치는 파일 전체 목록

새 파일
- `frontend/src/features/work/importText.mjs`
- `frontend/src/components/worklog/WorkLogImport.vue`
- `frontend/src/components/workreport/DailyReport.vue`
- `frontend/tests/work-import.test.mjs`
- `backend/src/test/java/kr/timebar/diary/work/WorkImportHttpTest.java`

수정
- `backend/src/main/java/kr/timebar/diary/feature/FeatureType.java`
- `backend/src/main/java/kr/timebar/diary/work/WorkLogService.java`, `WorkLogController.java`
- `backend/src/test/java/kr/timebar/diary/feature/FeatureTestConfig.java`
- `frontend/src/views/work/WorkLogView.vue`
- `frontend/src/components/worklog/WorkLogDay.vue`, `logEditor.mjs`
- `frontend/src/components/workreport/TemplateDialog.vue`, `workRecord.mjs`, `useWeekly.mjs`
- `frontend/src/features/work/workDaysClient.mjs`, `weeklyReport.mjs`
- `frontend/src/features/i18n/messages.mjs`
- `frontend/scripts/frontend-api-contract.mjs`
- `frontend/tests/work-log-view.test.mjs`(단추·자식 컴포넌트), 필요하면 `work-report-view.test.mjs`
- `docs/api/`(생성물), `docs/database/current-database.md`, `docs/releases/backlog.md`, `docs/design/12-decisions-and-open-issues.md`, `docs/dev-docs/07-테스트-시나리오-및-결과서.md`

다른 묶음과 겹치기 쉬운 곳: `FeatureType.java`, `frontend-api-contract.mjs`와 `docs/api/` 생성물, `messages.mjs`, `current-database.md`, `backlog.md`, 07 결과서. 생성물 충돌은 손으로 합치지 않고 다시 생성한다.

## 사용자에게 물을 것

1. 로그인이 만료될 때 일일 양식을 고치던 글도 보관할까요? 주간 양식 초안은 지금 보관합니다. **추천: 일일 양식은 보관하지 않고 사라졌다는 알림만 보입니다.** 짧은 설정 글이라 다시 적기 쉽고, 보관하려면 업무일지 화면에 보관 이름과 다시 열기 경로를 하나 더 만들어야 합니다.
