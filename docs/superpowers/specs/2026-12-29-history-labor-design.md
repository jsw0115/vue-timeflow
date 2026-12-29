# 루틴 히스토리·업무 히스토리·공수 계산의 계정 저장 설계

- 작성일: 2026-12-29
- 상태: 설계. 작업자 판단은 2026-12-29 사용자 확정. 구현 안 함.
- 기준 커밋: `8ee9cd46`
- 결정 번호: DEC-258(업무 히스토리), DEC-259(공수 계산), DEC-260(인계 문서), DEC-261(루틴 히스토리)

약어: `BE/` = `backend/src/main/java/kr/timebar/diary/`, `FE/` = `frontend/src/`

## 1. 의도·목표·제외 범위

녹화 전 범위(DEC-247, `docs/design/12-decisions-and-open-issues.md:1472`)에 든 시연 화면 세 개를 계정 기록으로 바꾸고 메뉴에 다시 올린다.

| 화면 | 목표 |
|---|---|
| `/routines/history` | 고른 루틴의 최근 1년 수행 기록을 서버 값으로 보인다 |
| `/work/history` | 업무일지의 프로젝트별 MD를 기간으로 누적하고, 인계 문서를 계정에 저장·삭제·내보낸다 |
| `/work/labor` | 월별 공수 계산표를 저장하고 확정(잠금)·해제한다. 실제 MD는 직접 적거나 내 업무일지에서 불러온다 |

제외: 새 표와 Flyway 마이그레이션, 전체 기간(400일 초과) 누적, 업무 유형 입력, 인계 문서 수정, 지난달 공수 항목 복사, 여러 사람이 함께 쓰는 공수표, 루틴 규칙 이력 저장, 백업·복원 대상 추가.

하지 말 것:

- 업무일지 MD를 WBS md나 실제 시간과 더하지 않는다(DEC-130, 같은 문서 `:860`).
- `/api/routines`와 `routine_log` 표(`BE/routine/RoutineController.java`) 위에 만들지 않는다. 화면이 쓰는 루틴은 `/api/routine-records`다.
- 업무 내용을 브라우저 저장소에 두지 않는다. 기간의 날짜 두 개만 예외다(기존 `/work`와 같다).
- 시연 값(고정 행, 고정 작성자 '지수', 고정 월, 고정 문서 목록)을 남기지 않는다.

## 2. 지금 상태

| 항목 | 사실 | 근거 |
|---|---|---|
| 숨김 | 세 화면은 `MENU_STATUS`의 `demo`다 | `FE/features/start/personas.mjs:28,31,32` |
| 라우트 | 세 경로가 있다 | `FE/router/index.js:150,160,178` |
| 루틴 히스토리 | 수치와 84칸이 모두 고정 값. 조작 없음 | `FE/views/routines/RoutineHistoryView.vue:4,8` |
| 루틴 이력 API | `GET /api/routine-records/{id}/history?from&to`가 `items`(회차인 날만), `done`, `total`, `skipped`, `rate`, `streak`, `best`를 준다. 기간 최대 367일 | `BE/records/ScheduleController.java:42`, `ScheduleService.java:65-84` |
| 업무 히스토리 | 유형·문서가 고정 배열, 작성자 '지수'와 월 `2026-08` 고정. 대상 기간은 글자로만 쓰인다 | `FE/views/work/WorkHistoryView.vue:15,21,52,77,168` |
| 업무일지 | `GET /api/work/days`(최대 400일). 프로젝트 = WBS 최상위 항목 | `BE/work/WorkLogService.java:26`, `FE/views/work/WorkLogView.vue:24` |
| 프로젝트별 MD | `summarize()`가 센다. 프로젝트가 하나인 날은 나눈 값 없이 자동으로 센다 | `FE/features/work/workSummary.mjs:76,126` |
| 공수 계산 | 행이 고정, 저장 없음, 월 '8월' 고정. 확정은 배지만 바꾼다. 표 비용은 실제 MD, 추가 창 비용은 산정 MD 기준이다 | `FE/views/work/LaborReportView.vue:19,32,91,98,178` |
| 저장소 | `feature_record`(계정·종류·ID·JSON·version). 기본 크기 한도 131072바이트 | `BE/feature/FeatureStore.java:32` |
| 금액 표시 | `WORK_RATE {enabled, rates[{projectId, rate}]}`, `GET /api/work/rates` | `BE/feature/FeatureType.java:32`, DEC-135(`:865`) |

## 3. 검토한 방식

| 방식 | 내용 | 판단 |
|---|---|---|
| A. 기존 저장소와 기존 계산 재사용 | 새 `FeatureType` 2개(`WORK_LABOR`, `WORK_HANDOVER`). 누적은 화면이 `/api/work/days` + `summarize()`. 루틴은 화면만 | **선택**. 새 표 없음. 계정 삭제·내려받기가 자동. `/work` 공수 탭과 같은 식이라 숫자가 어긋나지 않는다 |
| B. 서버 집계 API와 전용 표 | 누적 MD를 서버가 계산, 공수·인계 표 추가 | 계산식이 화면과 서버 두 곳이 된다. 400일 초과가 필요해지면 그때 바꾼다 |
| C. 저장 없이 계산만 | 누적만 실제 값, 공수·인계 문서는 내보내기만 | DEC-247의 '공수 계산 저장'을 못 채운다 |

## 4. 결정

### DEC-258 업무 히스토리

- 사용자 결정: 업무일지의 프로젝트별 MD로 누적한다.
- 작업자 판단:
  - 기간을 고른다. `최근 12개월`(기본, 오늘-364 ~ 오늘), `올해`, `직접 고르기`. 최대 400일. 합계는 '고른 기간 합계'로 쓰고 '전체'라고 쓰지 않는다.
  - '템플릿' 열은 근거 자료가 없어 뺀다. '비고' 자리는 주요 작업 제목이다. 화면은 많이 한 순 5개만 보이고, 인계 문서에는 전체 제목을 담는다.
  - 시간(h) 대신 MD만 보인다.
  - `usePeriod`는 쓰지 않는다. 저장 키 `timeflow.work.report.range`(`FE/components/workreport/usePeriod.mjs:11`)를 함께 쓰면 `/work`와 서로 덮는다. 히스토리는 `timeflow.work.history.range`에 `{userId, from, to}`만 둔다.

### DEC-259 공수 계산

- 사용자 결정: 실제 공수는 직접 입력하고, '내 업무일지 공수 불러오기' 단추를 둔다.
- 작업자 판단(2026-12-29 사용자 확정): 월별 문서 하나, 확정은 서버가 잠그고 해제할 수 있다, 금액·단가 표시는 DEC-135(`WORK_RATE.enabled`)를 따른다.
- 작업자 판단:
  - 불러오기는 **행마다** 둔다. 어느 행이 '나'인지 사용자가 고른다.
  - 불러오기는 값을 한 번 복사한다. 업무일지가 바뀌어도 따라가지 않는다. 결과도 저장을 눌러야 남는다.
  - 행의 프로젝트(WBS)는 선택 값이다. 없으면 불러오기를 끈다.
  - 비용은 어디서나 `실제 MD × 일단가` 하나다. 추가 창의 '산정 MD 기준 비용'은 없앤다.
  - MD는 소수 둘째 자리(업무일지와 같다). 입력 `step=0.01`. 편차 0.5 MD 미만 '일치'는 유지한다.
  - `1 MM = 20 MD`는 유지한다.

### DEC-260 인계 문서

- 작업자 판단(2026-12-29 사용자 확정): 전체 내용을 서버에 저장하고 삭제할 수 있다.
- 작업자 판단:
  - 저장 시점의 값(기간, 프로젝트 이름·MD·작업 제목, 작성자 별명)을 그대로 담는다. 뒤에 업무일지를 고쳐도 문서는 그대로다.
  - **저장과 내보내기를 나눈다.** 창에서는 '저장'만 하고, 저장한 문서 줄에서 PDF·Word를 내보낸다. 내보내기를 취소하거나 결과를 몰라도 내용은 남아 있고 다시 내보낼 수 있다.
  - 수정 기능은 없다. 고치려면 새로 만들고 옛 문서를 지운다. 복사해 만들기 단추도 두지 않는다.
  - 계정당 100건.
  - 작성자 '지수'는 세션 별명, 작성일은 계정의 오늘(`dayBoundary.today()`)을 쓴다. `toISOString()` 날짜는 쓰지 않는다(한국 09시 전에는 전날이 된다).
  - 비밀번호로 보이는 줄(DEC-134, `:864`): 저장 전에 몇 줄인지 알리고 계속할지 묻는다. 내보낸 문서에서는 뺀다. 뺀 줄 수를 화면에 보인다. 기준은 `isSecretLine`(`FE/features/work/secrets.mjs:51`)이다. 2026-12-29에 `API 문의 - 민준 (minjun@timebar.kr)`, 전화번호가 든 담당자 줄 등 시험 문장은 걸리지 않았다.

### DEC-261 루틴 히스토리

- 작업자 판단(2026-12-29 사용자 확정): 기존 API를 쓰고, 루틴을 골라 최근 1년을 보이며, 규칙을 바꾸면 다시 계산된다고 안내한다.
- 작업자 판단:
  - 서버 변경 없음. 고른 루틴 하나만 읽는다(오늘-364 ~ 오늘).
  - 달성률·최장 연속은 '최근 1년' 값이라고 적는다. 목록 화면의 '최근 4주 달성률'과 다른 값이다.
  - 연속의 단위 표기는 목록 화면과 같게 '일'을 쓴다.
  - 삭제한 루틴은 보이지 않는다. 쉬는 날·중지 기간은 지금 서버 계산 그대로다.

## 5. 화면

공통: `Tb*` 컴포넌트만 쓴다(`TbStateView`, `TbModal`, `TbButton`, `TbIconButton`, `TbField`, `TbBadge`, `tbConfirm`). 색·간격은 토큰만. 눌림 영역 `--hit-min`. 상태는 색과 글자(또는 무늬)를 함께 쓴다. 계정이 바뀌면 화면을 `:key="session.userId"`로 다시 만든다(`/work`와 같다).

### 5-1. 루틴 히스토리

```
넓은 화면
[루틴 ▼ 아침 스트레칭]                               [루틴 목록]
매일 07:00 · 최근 1년
| 달성률 86% | 현재 연속 12일 | 최장 연속(최근 1년) 28일 |
지금의 반복 규칙으로 계산해요. 규칙이나 시작일을 바꾸면 지난 기록도 다시 계산돼요.
+ 수행 이력 ------------------------- ■수행 □놓침 ·쉼 (빈칸: 회차 아님) +
| 월 [53주 x 7요일 칸]                                                  |
+-----------------------------------------------------------------------+
월별 요약:  월 | 회차 | 수행 | 놓침 | 쉼

390 / 320
[루틴 ▼ 아침 스트레칭      ]
[86%] [12일] [28일]
안내 문장
[칸 영역 - 가로 스크롤, 처음에 최근 쪽이 보임]
월별 요약 표(4열)
```

- 칸은 **날짜로** 놓는다. `items`는 회차인 날만 오므로 순서로 채우면 어긋난다. 열 = 월요일 시작 주, 행 = 요일. 회차가 아닌 날은 빈칸.
- 칸 12px, 간격 2px. 수행 = 채움, 놓침 = 테두리와 사선, 쉼 = 가운데 점, 아직(`pending`) = 점선 테두리. 칸은 누를 수 없다. 완료 바꾸기는 루틴 목록에서 한다.
- 칸 영역은 `role="img"`와 요약 `aria-label`("수행 n, 놓침 n, 쉼 n")을 두고, `tabindex="0"`으로 키보드 좌우 스크롤이 된다. 화면 읽기용 상세는 월별 요약 표(`<table>`)다. 페이지 자체는 320px에서 가로로 넘치지 않는다.
- 새 CSS는 이 화면에 둔다. 기존 `.heat-cells`(`FE/styles.css:289`)는 7열 고정이라 쓰지 않는다.

| 상태 | 표시 |
|---|---|
| 로그아웃 | `TbStateView state="login"`. 이 브라우저의 루틴에는 이력이 없다 |
| 루틴 목록 읽는 중·실패 | 기존 `ListLoadState`(`routineStore`) |
| 루틴 0개 | `empty`, '루틴 만들기' → `/routines` |
| 이력 읽는 중·실패 | `loading` / `error` + '다시 시도' |
| 404(다른 곳에서 삭제) | 목록을 다시 읽고 첫 루틴을 고른다 |
| `total` 0 | 달성률에 '기록 없음'. 서버의 `rate` 0을 0%로 보이지 않는다 |
| 중지한 루틴 | 고를 수 있고 이름 옆에 '중지' 배지 |

루틴을 바꿀 때 늦게 온 앞 응답은 버린다. 선택은 주소 `?id=`에 둔다.

### 5-2. 업무 히스토리

```
넓은 화면
업무 히스토리 (?)                                   [인수인계 문서 생성]
[최근 12개월][올해][직접 고르기]   2025-12-30 ~ 2026-12-29
| 고른 기간 합계 112.5 MD | 프로젝트 4 | 인수인계 문서 2건 |
나누지 않은 날 3일은 합계에 없어요. [업무 리포트에서 점검]
프로젝트        | 주요 작업                 | MD
타임바 리뉴얼   | 화면 개발, QA 대응        | 71
저장한 인수인계 문서
제목 · 인수자 · 기간 · 작성일        [PDF] [Word] [삭제]

390 / 320
제목 (?)
[인수인계 문서 생성]
[12개월][올해][직접]
지표 3개(320px는 1열)
프로젝트 카드: 이름 · MD / 주요 작업(두 줄까지)
문서 카드: 제목 / 인수자·기간 / [PDF][Word][삭제]
```

- MD = `summarize({...days, from, to, today}).projects[].md`. `shares`만 더하지 않는다(프로젝트가 하나인 날이 빠진다).
- 이름은 일지의 `projectName`, 없으면 WBS 제목, 둘 다 없으면 '이름 없는 프로젝트'. ID는 보이지 않는다.
- 작업 제목은 `summarize`가 이미 '보고에서 빼기'와 비밀번호로 보이는 줄을 뺀 것이다(`workSummary.mjs:23`).
- `needsSplit`·`unknown`이 있으면 위 안내와 `/work` 링크를 둔다.
- 도움말(`HelpPopover`)의 '누적 시간'·'템플릿' 용어를 '누적 MD' 설명으로 바꾼다.

인계 창(`TbModal`, `dirty` 확인 유지): 문서 제목*, 인수자*, 대상 기간(시작·끝, 기본은 화면의 기간), 포함할 프로젝트*(체크, 기간을 바꾸면 다시 계산하고 모두 선택), 진행중·미완료 업무, 관련 담당자·연락처, 주의사항, 미리보기. 발치 [취소][저장]. 담당자 칸 아래 도움말: "다른 사람의 연락처는 필요한 것만 적어 주세요."

| 상태 | 표시 |
|---|---|
| 로그아웃 | `login` |
| 읽는 중·실패 | 업무일지와 문서 목록을 따로 `loading`/`error` |
| 기간 오류 | `/work`와 같은 문구(시작·끝 필요, 순서, 400일) |
| 기록 0 | `empty`, '업무일지 쓰기' → `/work/log`. 생성 단추는 비활성 + 이유 |
| 저장 중 | 저장 단추 `loading`. 실패하면 창과 입력을 남기고 `role="alert"` |
| 100건 | 저장 실패 문구 '문서는 100건까지 저장해요. 지난 문서를 지워 주세요.' |
| 삭제 | `tbConfirm` + `deleteScopeText('server')`. 지운 뒤 포커스는 목록 제목 |

저장에는 `Idempotency-Key`(창을 열 때 만든 UUID, 내용이 바뀌면 새로)를 보낸다. 내보내기 결과 문구(`savedText`)와 워터마크는 그대로 쓴다. `logAccess`에는 제목 없이 '인수인계 문서 생성'(저장 성공), '인수인계 문서 내보내기'만 남긴다. 브라우저에 남는 접근 기록에는 서버에 저장한 문서의 내용을 넣지 않는다. 호출부만 바꾼다. 워터마크는 `타임바 다이어리 · {별명} · {오늘}`.

### 5-3. 공수 계산

```
넓은 화면
공수 계산  [<] 2026년 12월 [>]   (?)         [+ 공수 항목] [저장] [이번 달 확정하기]
| 산정 MD/MM | 실제 MD/MM | 편차 | 비용(켠 경우) |
프로젝트·역할 | 인원 | 기간(일) | 투입률 | 산정 MD | 실제 MD | 단가·비용 | 상태 | [불러오기][삭제]
프로젝트별 집계

잠긴 달
[확정됨 · 12월 29일 14:02]                                     [확정 해제]
입력은 읽기 전용, 추가·저장·불러오기·삭제 없음

390 / 320
[<] 2026년 12월 [>]
지표 2열(320px 1열)
행 카드: 제목·역할·상태 / 인원·기간·투입률(3칸) / 산정·실제 / 비용 / [불러오기][삭제]
하단: [+ 항목] [저장] [확정]
```

- 월 이동은 `TbIconButton` 두 개. 처음은 계정의 이번 달. 저장하지 않은 입력이 있으면 `tbConfirm` 뒤에 옮긴다. 화면을 떠날 때도 `onBeforeRouteLeave`로 묻는다.
- 저장·충돌은 `workRecord`(`FE/components/workreport/workRecord.mjs:10`)와 `RecordSave.vue`를 쓴다. 보내는 값은 `{items, version}`뿐이다.
- **409 구분**: 최신 문서를 다시 읽어 `confirmedAt`이 있으면 '다른 곳에서 이 달을 확정했어요'를 보이고 내 입력은 남긴 채 [확정 해제][최신 내용 보기]를 준다. 없으면 일반 충돌 비교(`ConflictCompare`)다. [확정 해제]를 누르면 해제 응답의 `items`를 내 기준(내가 고치기 시작한 `items`)과 견준다. 같을 때만 그 version으로 내 입력을 바로 저장하고, 다르면 `ConflictCompare`를 보여 고르게 한다.
- 확정은 저장한 문서에만 한다. 저장 안 한 변경이 있거나 행이 없으면 비활성 + 이유 문구. 해제는 `tbConfirm` 뒤.
- 추가 창: 제목*, 역할, 프로젝트(WBS 최상위, '없음' 포함. 고르면 빈 제목을 프로젝트 이름으로 채움), 인원, 기간, 투입률, 실제 MD, 일단가(켠 경우). 역할은 적은 그대로 보인다(`tr()`을 걸지 않는다).
- 입력이 비었거나 범위 밖이면 그 칸에 `aria-invalid`, 산정 MD는 '—', 저장 비활성. 산정 MD 합이 0이면 비율은 '—'.
- 추가 창이나 행에서 프로젝트를 고를 때 `rate`가 비어 있으면 `WORK_RATE.rates`의 그 `projectId` 단가를 한 번 채운다(금액을 켠 경우). 이후 행 값은 독립이다. 적은 0은 빈 값이 아니고, 프로젝트를 바꾸거나 프로젝트 단가가 바뀌어도 덮지 않는다. 행에도 프로젝트 선택을 둔다.
- 프로젝트별 집계는 `projectId`로, 없으면 제목으로 묶는다.
- 금액: `enabled`가 false면 단가 칸·비용 열·비용 지표를 숨기고 '금액 표시는 업무 리포트의 공수 탭에서 켜요'(→ `/work`)를 둔다. `/api/work/rates`를 못 읽어도 숨기고 안내한다. 숨겨도 저장한 `rate`는 그대로 다시 보낸다.

불러오기 규칙:

1. `GET /api/work/days?from={월 1일}&to={월 말일}` 뒤 `summarize()`에서 그 `projectId`의 `md`를 읽는다.
2. 값이 없거나 `md`가 0이면(`summarize`는 공수 없이 작업만 있는 프로젝트를 0으로 준다) '이 달 업무일지에 이 프로젝트 공수가 없어요'. 행은 바꾸지 않는다.
3. 행에 0보다 큰 값이 있고 다르면 `tbConfirm`('{old} MD를 {md} MD로 바꿀까요?').
4. 같은 프로젝트의 다른 행에 실제 MD가 있으면 확인 문구에 '내 업무일지 공수 전체라 겹쳐 셀 수 있어요'를 더한다(3번과 한 창).
5. 결과를 `role="status"`로 알리고, `needsSplit`·`unknown`이 있으면 '나누지 않았거나 비어 있는 날 n일은 빠졌어요'를 붙인다. 휴가 제외는 `summarize`가 DEC-137(`:881`)대로 한다.

| 상태 | 표시 |
|---|---|
| 로그아웃 | `login` |
| 읽는 중·실패 | `loading` / `error` + 다시 시도 |
| 빈 달 | `empty`, '+ 공수 항목' |
| 100행 | 추가 비활성 + '100개까지 적을 수 있어요' |

### 5-4. 문구(`FE/features/i18n/dictionary.mjs`에 영어 추가)

| 한국어 | English |
|---|---|
| 루틴 | Routine |
| 최장 연속(최근 1년) | Longest streak (past year) |
| 지금의 반복 규칙으로 계산해요. 규칙이나 시작일을 바꾸면 지난 기록도 다시 계산돼요. | Calculated with the current repeat rule. Changing the rule or start date recalculates past records. |
| 기록 없음 / 수행 / 놓침 / 쉼 / 아직 | No record / Done / Missed / Rest / Not yet |
| 최근 12개월 / 올해 / 직접 고르기 | Past 12 months / This year / Custom |
| 고른 기간 합계 | Total for this period |
| 나누지 않은 날 {n}일은 합계에 없어요. | {n} unsplit days are not in the total. |
| 주요 작업 / 이름 없는 프로젝트 | Main tasks / Untitled project |
| 저장한 인수인계 문서 | Saved handover documents |
| 다른 사람의 연락처는 필요한 것만 적어 주세요. | Add only the contact details others need. |
| 비밀번호로 보이는 줄이 {n}개 있어요. 저장하지만 내보낸 문서에서는 빠져요. | {n} lines look like passwords. They are saved but left out of exports. |
| 문서는 100건까지 저장해요. 지난 문서를 지워 주세요. | You can keep 100 documents. Delete an old one. |
| 내 업무일지 공수 불러오기 | Load my work log effort |
| 이 달 업무일지에 이 프로젝트 공수가 없어요. | No effort for this project in this month's work log. |
| 내 업무일지 공수 전체라 겹쳐 셀 수 있어요. | This is your full logged effort, so it may be counted twice. |
| 확정됨 / 확정 해제 | Confirmed / Unlock |
| 다른 곳에서 이 달을 확정했어요. | This month was confirmed elsewhere. |
| 저장한 뒤에 확정할 수 있어요. | Save before confirming. |
| 금액 표시는 업무 리포트의 공수 탭에서 켜요. | Turn on amounts in the effort tab of Work report. |

문장형 값은 `tr()`의 `{n}` 자리표시를 쓴다. 인계 문서 본문(제목 줄·표 머리글)은 지금처럼 한국어다.

## 6. API

모두 JWT, 본인 계정의 행만. 다른 계정의 ID는 404. 오류 형식은 기존 `{success:false,data:null,message}`.

### 6-1. 그대로 쓰는 것

`GET /api/routine-records`, `GET /api/routine-records/{id}/history`, `GET /api/work/days`, `GET /api/work/rates`.

### 6-2. 공수 (`/api/work/labor/{month}`, `month`=`YYYY-MM`)

| 요청 | 본문 | 응답 | 오류 |
|---|---|---|---|
| `GET` | | 문서 또는 `null` | 400 월 형식 |
| `PUT` | `items[]`, `version?` | 문서 | 400 형식·한도, 409 version 다름·첫 저장 경합·확정됨 |
| `POST /confirm` | `version` | 문서(`confirmedAt`) | 400 행 없음, 404 문서 없음, 409 |
| `POST /unlock` | `version` | 문서 | 404, 409 |

문서: `{id, date:"YYYY-MM-01", items, confirmedAt?, version, createdAt, updatedAt}`.

`items` 0~100개, 정해진 칸 외에는 400:

| 칸 | 형식 | 필수 |
|---|---|---|
| `id` | 문자열 ≤100(화면이 만든 UUID), 문서 안에서 유일 | 예 |
| `title` | 문자열 1~200 | 예 |
| `role` | 문자열 ≤100 | 아니오 |
| `projectId` | 문자열 ≤100 | 아니오 |
| `people` | 정수 1~100 | 예 |
| `days` | 정수 1~31 | 예 |
| `ratio` | 정수 1~100 | 예 |
| `rate` | 정수 0~100,000,000. 빈 값은 보내지 않고, 비용 계산에서는 0 | 아니오 |
| `actualMd` | 0~3100, 소수 둘째 자리까지 | 예 |

- 요청 본문은 `items`, `version`만 받는다. `date`·`confirmedAt`은 서버가 정한다.
- `PUT`은 `WorkLogService.saveLog`(`:65`)와 같은 순서다: 행 잠금 → 확정이면 409 → `RecordService.saveDate`(`:65`, record_id = `YYYY-MM-01`) → 없던 문서인데 version이 1이 아니면 409.
- `confirm`·`unlock`은 행을 잠그고 version을 검사해 `confirmedAt`을 넣거나 뺀다. 이미 원하는 상태면 version과 무관하게 지금 문서를 200으로 준다(응답을 잃고 다시 보낸 경우).
- 확정 여부는 저장된 행으로 판단한다. 요청 값은 쓰지 않는다.
- 삭제 API는 없다. 행을 비우고 저장한다.

### 6-3. 인계 문서 (`/api/work/handovers`)

| 요청 | 내용 | 응답 | 오류 |
|---|---|---|---|
| `GET ?page=0&size=20` | size 1~100, 최신 먼저 | `{items,page,size,total}` | 400 |
| `POST` + `Idempotency-Key` | 아래 칸 | 201 문서 | 400, 409 100건 초과·같은 키 다른 본문, 404 같은 키의 문서가 삭제됨 |
| `DELETE /{id}?version=` | | 204 | 404, 409 |

| 칸 | 형식 | 필수 |
|---|---|---|
| `title` | 1~200 | 예 |
| `receiver` | 1~100 | 예 |
| `author` | ≤100(세션 별명) | 아니오 |
| `from`, `to` | `YYYY-MM-DD`, `from ≤ to`, 400일 이내 | 예 |
| `items` | 1~100개 `{projectId ≤100, name 1~200, md 0~400, tasks ≤1000}`(`tasks`는 화면의 5개가 아니라 `summarize`의 전체 제목을 이어 붙여 화면이 1000자에서 자른다) | 예 |
| `pending`, `contacts`, `cautions` | 각 ≤5000 | 아니오 |

`from`·`to`는 `FeatureInput`의 날짜 이름(`BE/feature/FeatureInput.java:29`)이므로 인수자 칸 이름으로 `to`를 쓰지 않는다. 생성은 `RecordService.create(…, key)`를 쓰고, 100건 검사는 실제 생성 경로(`create` 3인자, `:34`)의 종류 분기에 둔다(멱등 재전송은 세지 않는다). `shortcut: 100건 검사는 잠금 없이 센다. 동시 요청으로 한두 건 넘을 수 있다.`

## 7. 저장·보관·개인정보

| 항목 | 내용 |
|---|---|
| 새 표·Flyway | 없음. 번호를 쓰지 않는다 |
| `FeatureType` | `WORK_LABOR("date items confirmedAt", "date items")`, `WORK_HANDOVER("title receiver author from to items pending contacts cautions", "title receiver from to items")` |
| `FeatureInput` | `pending contacts cautions`를 `LONG_TEXTS`(`:18`)에 더하고 case에서 5000자로 제한. `items`는 이미 `ARRAYS`(`:16`). 두 종류의 case에서 위 표를 검사(`elements`·`elementText`, `:346,354`) |
| 크기 | 인계 문서는 한도 안 최대 입력이 한글 기준 약 405KB라 기본 128KiB(`FeatureStore.java:32`)를 넘는다. 필드 한도는 두고 **인계 문서 저장만** `maxBytes` 1 MiB(1048576)를 쓴다(`FeatureStore.create` 5인자 `:36`). `RecordService.create`의 인계 종류 분기에서 새 ID와 함께 넘긴다. 공수 문서는 기본 한도 그대로다(행 100개 한글 최대 약 124KB, 여유가 작다) |
| 보관 | 이용자가 지우거나 계정을 지울 때까지 |
| 계정 삭제 | `AccountPurge`의 `feature_record` 삭제(`BE/operations/AccountPurge.java:50`)에 포함. **수정 없음** |
| 내려받기 | `SettingsService.export`(`:182`)가 모든 `FeatureType`을 담는다. **수정 없음**(`work_labor`, `work_handover` 키가 생긴다) |
| 백업·복원 | `BackupService.TYPES`(`:24`)에 더하지 않는다. 업무 자료는 지금도 대상이 아니다 |
| 검색·공유 | 두 종류는 전체 검색, 그룹·커뮤니티 공유 대상에 넣지 않는다 |
| 브라우저 저장 | 기간 날짜 두 개(`timeflow.work.history.range`)와 기존 접근 기록(`logAccess`, 인계 문서는 제목 없음) |

개인정보 문구(`FE/components/LegalDocument.vue:136`): "업무 기록" 뒤에 `(공수 계산표, 인수인계 문서 포함. 인수인계 문서에 이용자가 적은 인수자 이름과 담당자·연락처 같은 다른 사람의 정보 포함)`을 더한다. 판은 네 설계 공통 규칙을 따른다: 배포일이 v2.6 시행일(2027-01-01) 전이고 v2.6 동의를 받은 운영 계정이 없으면 v2.6 본문에 넣는다. 그 밖에는 새 판 번호와 시행일을 사용자가 정하고 `LegalDocument.vue:17`, `BE/auth/LegalEdition.java:6`, 사전, 판 문자열을 고정한 시험을 함께 고친다. 판은 한 번만 올린다.

## 8. 고칠 파일

| 파일 | 변경 |
|---|---|
| `FE/views/routines/RoutineHistoryView.vue` | 다시 작성 |
| `FE/views/work/WorkHistoryView.vue` | 다시 작성(고정 값 제거, 저장·내보내기 분리) |
| `FE/views/work/LaborReportView.vue` | 월 문서, 잠금, 불러오기, 금액 조건 |
| `FE/features/work/workDaysClient.mjs` | `labor`, `saveLabor`, `confirmLabor`, `unlockLabor`, 인계 목록·생성·삭제 |
| `FE/features/start/personas.mjs` | 세 경로를 `MENU_STATUS`에서 삭제(3개 남음) |
| `FE/features/i18n/dictionary.mjs` | 5-4 문구, 쓰지 않는 문구 삭제 |
| `FE/components/LegalDocument.vue` | 7절 문구 |
| `BE/feature/FeatureType.java`, `FeatureInput.java` | 7절 |
| `BE/records/RecordService.java` | 인계 100건 검사와 1 MiB 저장 분기 |
| `BE/work/WorkLogController.java`, `WorkLogService.java` | 6-2, 6-3 |
| `frontend/scripts/frontend-api-contract.mjs` | 요청·응답 매핑, `PUT labor` 요청 스키마는 `items`·`version`만, 항목 스키마, 설명. 다시 생성 후 `--check` |
| `docs/api/frontend-backend-2026-10-10/*` | 위 스크립트로 생성 |
| `docs/database/current-database.md`(`:197` 근처), `current-database-notes.json` | 새 종류 두 개 |
| `DESIGN.md:208,740`, `docs/dev-docs` 03·04·11·13 | 숨김 목록과 화면 설명. 13 매뉴얼에는 세 화면을 새로 적는다 |
| `docs/design/figma` | `generate-figma-data.mjs`로 다시 생성 |

바꾸지 않는 것: `AccountPurge`, `SettingsService`, `BackupService`, `ScheduleService`, 라우터, `FE/store/workPrivacy.js`.

### 깨질 기존 시험(`frontend/tests`)

| 시험 | 이유와 바꿀 것 |
|---|---|
| `menu-model.test.mjs:36` | 숨김 6개 → 3개. 숨김 예시로 쓴 `/work/labor`를 `/focus/together` 등 남은 경로로 |
| `browser-check-fixes.test.mjs:42,51` | 업무 히스토리 예시 문구 단언 삭제, 공수 칸 라벨 유지 확인 |
| `confirm-work.test.mjs:60,184` | 삭제 확인 문구가 `demo`에서 바뀜(저장 전 행 삭제) |
| `terms-help.test.mjs:33,51` | 공수 화면의 `TermHint`는 남기고 문구 단언 갱신 |
| `tb-modal-batch2.test.mjs:25,57,162` | 인계 창의 `draft`·`openCreate` 형태 |
| `tb-modal-batch3.test.mjs:17` | 공수 추가 창 칸 변경 |
| `doc-export`(`:149,184`), `save-blob`(`:329,367,381`), `desktop-save`(`:70`) | `download(kind)` 대신 저장한 문서의 내보내기 함수를 부른다. 취소·결과 모름 단언은 '문서가 남는다'로 |

공수 행 삭제의 확인 문구는 '저장해야 계정에 반영돼요'로 한다(`deleteScopeText`의 `demo`·`server` 어느 쪽도 아니다).

### 새 시험

- 백엔드 `WorkLaborHttpTest`: 저장·조회, 타 계정 분리, 칸별 한도, 모르는 칸 400, version 409, 최대 크기(100행, 글 칸 한글 한도) 저장 성공, 확정 뒤 `PUT` 409, 해제 뒤 저장, confirm 재전송 200, 행 없는 확정 400.
- 백엔드 `WorkHandoverHttpTest`: 생성·멱등 재전송·다른 본문 409, 101번째 409, 기간·길이 400, 타 계정 삭제 404, 내려받기에 포함, **최대 크기**(항목 100개·`name`·`tasks`·긴 글 3칸을 모두 한글 한도까지) 저장·조회 성공.
- 프런트 `work-history.test.mjs`: 단일 프로젝트 날이 합계에 든다, 고정 작성자·월이 없다, 비밀번호 줄이 내보내기에서 빠지고 수가 보인다, 저장 실패에 입력 유지, 접근 기록에 제목이 없다.
- 프런트 `work-labor.test.mjs`: 잠금 상태 조작 불가, 409 두 갈래(해제 뒤 `items`가 같으면 바로 저장, 다르면 비교), 단가 한 번 채우기, 불러오기 확인·값 없음·`md` 0, 금액 꺼짐에도 `rate` 보존, 산정 0의 '—'.
- 프런트 `routine-history.test.mjs`: 날짜 자리 배치, `total` 0 문구, 늦은 응답 버림, 로그아웃 상태.

## 9. 수용 기준과 배포

수용 기준:

1. 로그인한 계정의 루틴을 고르면 서버 이력의 달성률·연속과 같은 숫자가 보인다. 회차가 아닌 날은 빈칸이다.
2. 같은 기간을 고르면 업무 히스토리의 프로젝트별 MD가 `/work` 공수 탭과 같다.
3. 인계 문서를 저장한 뒤 다른 기기에서 보이고, 내보낼 수 있고, 지우면 두 기기에서 사라진다.
4. 저장 뒤 업무일지를 고쳐도 저장한 문서의 숫자는 그대로다.
5. 공수표를 저장하면 다시 열어도 남고, 달마다 따로다.
6. 확정한 달은 다른 기기에서도 저장이 거절되고, 해제하면 다시 저장된다.
7. 불러오기는 그 달 내 업무일지의 해당 프로젝트 MD를 행에 넣는다. 프로젝트 없는 행은 비활성이다.
8. 금액 표시를 끈 계정에는 단가·비용이 보이지 않고, 켜면 저장한 단가가 그대로 있다.
9. 세 화면이 메뉴·검색에 나오고 '준비 중' 안내와 예시 문구가 없다.
10. 1440·390·320px에서 페이지 가로 넘침이 없고 키보드로 모든 조작이 된다. 영어에서 한국어 화면 문구가 남지 않는다.
11. 내려받기 파일에 두 종류가 들어가고, 탈퇴 자료 삭제 뒤 행이 남지 않는다.

배포 순서: ① 백엔드(새 API, 마이그레이션 없음) → ② 웹·앱(화면과 `MENU_STATUS` 삭제를 한 번에). 화면이 먼저 나가면 저장이 404다.

되돌리기: 웹을 먼저 되돌려 화면을 다시 숨기고, 필요하면 백엔드를 되돌린다. 저장된 행은 남고 계정 삭제는 계정 단위라 함께 지워진다. 앞 판 서버의 내려받기에는 두 종류가 빠진다.

다른 설계와 함께 고치는 파일: `personas.mjs`(이 설계는 세 줄 삭제), `dictionary.mjs`(추가), `frontend-api-contract.mjs`·`docs/api`(추가 후 다시 생성), `LegalDocument.vue`(7절), `AccountPurge`(이 설계는 수정 없음). 이 설계를 먼저 병합하는 순서를 권한다.

## 10. 남은 확인(구현 때)

- `frontend-api-contract.mjs`가 새 `FeatureType`을 일반 입력 스키마로 만드는 방식(`:104,110`)에서 `confirmedAt`이 요청 스키마에 새지 않는지.
- `FeatureType` 이름으로 `valueOf`하는 경로가 모르는 종류의 행을 만나는지(되돌리기 때). 확인 안 함.
- `WORK_LOG`의 `projectId`와 WBS ID가 지워진 프로젝트에서도 이름이 남는지(일지의 `projectName`에 기댄다).
- 처리방침 2.6의 운영 배포 여부. 확인 안 함.
- `RecordSave.vue`를 공수 화면 배치에 그대로 쓸 수 있는지. 확인 안 함.
- 시험은 실행하지 않았다. 깨질 시험 목록은 코드 검색 결과다.
- 400일보다 긴 누적이 필요하다는 요청이 생기면 서버 집계 API를 따로 설계한다(지금은 만들지 않는다).
