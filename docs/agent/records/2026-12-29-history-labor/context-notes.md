# 결정·근거·인수인계 메모

## 현재 구현

- 서버: `FeatureType`에 `WORK_LABOR`(달마다 한 행), `WORK_HANDOVER`(문서마다 한 행)를 더했다. 검증은 `FeatureInput`, 저장·확정·해제는 `WorkLogService`, 100건 확인과 멱등 생성은 `RecordService.create`에 있다. 스키마 변경은 없다.
- 화면: 얇은 뷰(로그인 안내)와 계정마다 새로 만드는 패널로 나눴다. `components/routines/RoutineHistoryPanel.vue`, `components/workhistory/`(패널·인계 창·기간), `components/labor/LaborSheet.vue`.
- 계산: `features/work/labor.mjs`, `features/work/handover.mjs`, `features/records/routineHistory.mjs`. 누적 MD는 `/work` 공수 탭과 같은 `summarize()`다.
- 처리방침: v2.6 본문의 "업무 기록"에 공수 계산표와 인수인계 문서를 적었다. 새 판은 만들지 않았다(추천안 적용, 사용자 확인 전).

## 설계·계획과 다르게 맞춘 것

- 400일과 100건 한도 상수는 `FeatureInput`에 두고 `WorkLogService`가 같이 쓴다.
- 인계 문서 항목의 `projectId`와 `tasks`는 없어도 받는다.
- 확정 요청은 version을 먼저 보고 그다음 빈 항목을 본다.
- `handoverSections(doc, writtenOn)`은 작성일을 인자로 받는다. 저장한 문서의 작성일은 만든 때를 계정 시간대로 바꾼 날이다.
- 항목이 없는 달의 가운데 단추는 보조 단추다. 한 화면의 주 단추를 하나로 두려는 것이다.
- 공수 항목 삭제 확인의 설명은 '저장해야 계정에 반영돼요'다. 저장하기 전에는 초안만 바뀌기 때문이다.

## 검토 뒤에 고친 것

- 공수 확정을 보내는 동안에는 항목 목록과 '+ 공수 항목'을 막는다. 응답으로 화면을 다시 열기 때문이다. 늦게 끝난 삭제·추가·업무일지 불러오기는 반영하기 전에 확정됐는지 다시 본다. 업무일지를 불러오는 동안에는 확정을 끈다.
- 다른 곳에서 확정한 달은 고칠 칸이 남아 있으면 확정 해제를 막고 이유를 보인다.
- 공수 화면과 업무 히스토리는 프로젝트 목록을 읽지 못하면 알리고 다시 읽게 한다(`ListLoadState`).
- 인계 문서 저장이 404면 다음 저장은 새 `Idempotency-Key`를 쓴다.
- 확정 실패는 저장 실패와 다른 문구로 알린다.

## 고친 기존 시험

- `menu-model`: 숨김 6개에서 3개. 숨김 예시 경로를 `/work/labor`·`/work/history`에서 `/focus/together`로 바꿨다. `/routines/history`의 활성 목적지는 더보기에서 기록으로 바뀐다(숨김이 풀린 결과, `/diary/summary`와 같다).
- `browser-check-fixes`: `BUG-008 업무 히스토리의 고정 예시…`는 예시 표시를 검사하던 시험이라, 예시 문구와 고정 값이 없다는 시험으로 바꿨다. `IMP-016`에서 공수 계산을 뺐다(예시가 없어짐). 입력 이름 검사는 새 파일을 본다.
- `confirm-work`: 공수 항목이 `deleteScopeText('demo')`를 쓴다는 단언과 저장소가 없다는 단언을 지웠다(서버 저장이 생김). 대신 불러오기·확정 해제 확인 창을 표에 더했다(모두 16곳).
- `doc-export`·`save-blob`·`desktop-save`: 창에서 바로 내보내며 문서 수가 늘던 단언을, 저장한 문서 줄에서 내보내고 문서가 그대로 남는다는 단언으로 바꿨다.
- `tb-modal-batch2`·`tb-modal-batch3`·`terms-help`: 읽는 파일을 새 컴포넌트로 옮겼다. 인계 창의 `openCreate` 단언은 `pristine`을 처음 값으로 정한다는 단언으로 바꿨다.
- `back-button`: `/routines/history`를 바로 열었을 때 돌아갈 곳을 `/more`에서 `/tasks`(기록의 첫 화면)로 바꿨다. 위 목적지 변경과 같은 이유다.
- `selection-aria-pressed-filters`: 기간 고르기의 준비 값 이름을 `PERIODS`에서 `options`로 바꿨다. 시험이 찾는 모양에 맞춰 `PeriodPicker.vue`의 속성 순서도 바꿨다.
- `inline-style-budget`: 586에서 560으로 낮췄다.

## 다음 작업·미확인

- 실제 화면 확인(설계 9절 1~11, 5개 폭, 두 언어, 세 모드, 키보드, 200% 확대)은 NOT_RUN이다(backlog IMP-130).
- 처리방침을 v2.6 본문에 더한 것은 추천안이다. 사용자 확인이 필요하다.
- 배포 전 확인: 2027-01-01 전 배포이고 v2.6에 동의한 운영 계정이 없어야 한다. 아니면 처리방침 커밋을 빼고 새 판을 정한다.
- 배포는 백엔드 먼저, 그다음 웹·앱이다. 되돌릴 때는 웹을 먼저 되돌린다.
- `docs/design/figma/generate-figma-data.mjs`는 기준 커밋에서도 `THEMES`를 찾지 못해 멈춘다(backlog IMP-120). 생성물은 다시 만들지 않았다.
- `docs/handbook/*.docx`는 원문만 고치고 그대로 두었다.
- 프런트 설치는 `npm ci --before=2026-12-28T00:00:00Z`로 했다. 잠금 파일과 override가 어긋나 `npm ci`가 기준 브랜치에서도 멈춘다. `package.json`과 잠금 파일은 고치지 않았다.
- 재개할 때 첫 명령: 워크트리의 `frontend`에서 `node --test tests/work-history.test.mjs tests/work-labor.test.mjs tests/routine-history.test.mjs`.
- 사용자 변경과 자체 변경 구분: 이 워크트리에는 자체 변경만 있다.
