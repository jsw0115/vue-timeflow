# 업무 외 글 표시와 기간별 보고 양식 설계

작성일 2026-12-29. 상태: 설계, 사용자 검토 전, 구현 안 함. 기준 커밋 8ee9cd46.
결정 번호: DEC-326~DEC-328. Flyway: 쓰지 않는다(새 표도 새 `FeatureType`도 없다).
앞 설계: `2026-12-23-work-log-report-design.md`(구현됨), `2026-12-29-worklog-import-design.md`(가져오기와 일일 보고 양식 DEC-305, 미구현). 뒤 설계를 먼저 만들고 이 설계를 얹는다. 주간 양식 부분(DEC-328)과 점검 탭·주간 미리보기(DEC-326)는 뒤 설계 없이도 만들 수 있다.

## 1. 의도·목표

의도: 업무 기록에 섞인 업무 밖의 글을 보고 전에 알아차리고, 보고 양식이 바뀌어도 날짜에 맞는 양식이 저절로 쓰이게 한다. 둘 다 AI 없이 한다.

목표
- 사용자가 고치는 낱말 목록에 걸린 줄을 점검 탭, 가져오기 미리보기, 주간·일일 보고 미리보기에 알린다
- 일일·주간 양식에 '이 날짜부터'를 두고 보고 날짜로 고른다
- 이미 저장한 양식은 그대로 '처음부터' 양식이 된다

## 2. 제외 범위와 하지 말 것

제외: 자동 삭제·자동 제외, 낱말 추천·기본 목록, 정규식, 프로젝트 이름 검사, 양식 이름·종료 날짜, 시작 날짜 고치기.

하지 말 것: 걸린 줄을 보고 글이나 가져오기 선택에서 바꾸지 않는다. 복사되는 글에 표시 문구를 넣지 않는다. 기존 `weekly` 행을 옮기거나 다시 쓰지 않는다.

## 3. 지금 상태

- 주간 양식은 `WORK_TEMPLATE`의 행 `weekly` 하나다(`WorkLogService.java:29,135-143`). 칸은 `body project sub item detail`(`FeatureType.java:31`), API는 `/api/work/report-template`(`WorkLogController.java:41-47`)이다.
- 화면은 `useWeekly.mjs:46`의 `workRecord` 하나가 '적용 중인 양식'(`state.record`, `:122`)과 '고치는 양식'(`state.draft`, `:123`)을 겸한다. 단계 일지를 읽을지도 이 둘로 정한다(`:81`).
- `workRecord`의 `open(record, key = state.key)`는 key를 유지하고(`workRecord.mjs:18`), `read(state.key)`로 409 뒤 최신을 읽는다.
- 분류 기록은 `GET·PUT /api/work/classify/{kind}`(`WorkLogController.java:52-54`), 종류별 칸은 `WorkLogService.java:33`, `categories`만 1 MiB이고 나머지는 128 KiB다(`:162`).
- 점검 탭은 `CheckPanel.vue:13-24`의 `checks` 목록이다. 비밀번호로 보이는 글은 점검에도 보이지 않는다.
- 보고에서 뺀 항목은 `item.excluded`다(`workSummary.mjs:16`).
- `feature_record.record_id`는 `VARCHAR(100)`이다(`V6__frontend_feature_records.sql:5`).

## 4. 검토한 방식

낱말 목록 저장

| 방식 | 판단 |
|---|---|
| **A. `WORK_CLASSIFY`에 kind `offtopic` 추가** | 고른다. 경로·클라이언트·충돌 처리를 다시 쓴다 |
| B. 새 `FeatureType`과 새 경로 | 같은 일에 코드가 더 든다 |
| C. 브라우저 저장 | 기기마다 다르고 업무 내용은 계정에만 두는 원칙과 어긋난다 |

기간별 양식 저장

| 방식 | 판단 |
|---|---|
| **A. 시작 날짜마다 행 하나(`weekly@YYYY-MM-DD`)** | 고른다. 기존 행을 건드리지 않고, 옛 화면·옛 서버는 `weekly`만 읽고 써서 추가분이 지워지지 않는다 |
| B. `weekly` 행에 배열 칸 추가 | 옛 화면의 저장(다섯 칸만 보냄)이 배열을 지우고, 옛 서버는 모르는 칸을 거절한다 |

## 5. 결정

### 사용자 결정 (2026-12-29)
- 사용자가 고칠 수 있는 낱말 목록에 걸린 줄은 표시만 한다. 저절로 지우거나 빼지 않는다.
- 양식에 '이 날짜부터'를 적으면 보고 날짜에 맞는 양식이 저절로 적용된다. 일일·주간 모두.
- 기존에 저장한 양식 하나는 손실 없이 첫 양식이 된다.

### 작업자 판단 (사용자 검토 전)

**DEC-326 업무 외 글 표시**
- 대상 줄은 항목의 제목, 하위 구분, 세부 줄이다. 기준은 화면의 줄이 아니라 원래 글자라 네 곳의 결과가 같다.
- 비교: NFC, 앞뒤·연속 공백 정리, 대소문자 무시 뒤 **부분 문자열**. 조사가 붙는 한국어에는 낱말 경계를 쓰지 않는다.
- `isSecretLine`에 걸린 줄은 검사 결과에 넣지 않는다. 제목이 걸리면 하위 구분·세부 줄까지 항목 전체를 검사·목록·`allowed`에서 뺀다(`collectTasks`가 항목을 통째로 빼는 것과 같다). 하위 구분이나 세부 줄만 걸리면 그 줄만 뺀다. 보고에서 뺀 항목(`excluded`)도 넣지 않는다.
- 처음 목록은 비어 있다. 사용자가 고르지 않은 낱말로 오탐이 생기지 않는다.
- 어디서도 저장·가져오기·복사 단추를 막지 않고 기본 선택을 바꾸지 않는다. 빼려면 기존 '보고 제외'나 글 고치기를 쓴다.

| 곳 | 검사하는 줄 | 보이는 모양 |
|---|---|---|
| 업무 리포트 '점검' | 고른 기간의 일지(상태 무관) | 구역 '업무 외 낱말에 걸린 줄', 날짜 링크와 줄 |
| 가져오기 미리보기(3 날짜 확인) | 가져올 쪽 항목(넣지 않는 줄은 제외) | 날짜 줄에 '업무 외 {n}', 펼치면 줄 |
| 주간 보고 미리보기 | 그 주 작업과 차주 계획 가운데 지금 글에 남아 있는 줄 | 글 상자 밖, `ReportNotes` 아래 목록 |
| 일일 보고 창(DEC-305) | 그 날 항목 가운데 지금 글에 남아 있는 줄 | 글 미리보기 아래 목록 |

**DEC-327 낱말 목록과 오탐**
- `WORK_CLASSIFY` 기록 `offtopic` = `{ words, allowed }`. `words` 100개까지, 각 2~50자. `allowed` 500줄까지, 각 500자. 한 글자 낱말은 오탐이 많아 받지 않는다.
- 오탐이면 줄 옆 `업무 글이에요`를 누른다. 정리한 줄 글자를 `allowed`에 넣고 바로 저장한다. `allowed`와 **줄 전체가 같은** 줄은 어디서도 표시하지 않는다. 낱말은 그대로라 다른 줄은 계속 걸린다. `allowed`의 줄은 그 글이 있던 업무일지를 지워도 남으며 `낱말 고치기`에서 지운다.
- 저장이 409면 최신 기록에 그 줄을 다시 넣어 한 번 더 저장한다. 그래도 실패하면 표시를 남기고 "저장하지 못했어요."를 알린다. 500줄이 차면 단추를 비활성으로 하고 까닭을 적는다.
- `낱말 고치기` 창은 글 상자 두 개(낱말, 업무 글로 본 줄)이며 한 줄에 하나다. 되돌리려면 둘째 상자에서 그 줄을 지운다. 저장은 `RecordSave`를 쓴다. 빈 줄과 중복은 저장할 때 뺀다.

**DEC-328 기간별 양식**
- 행: 기존 `weekly`·`daily`가 '처음부터', 추가분이 `weekly@YYYY-MM-DD`·`daily@YYYY-MM-DD`. 종류마다 날짜 양식 20개까지.
- 날짜 양식 지우기는 기존 `resetTemplate`을 쓰지 않는다. 확인 뒤 `version`과 함께 지우고, 409면 목록을 다시 읽어 같은 날짜의 행을 보고 다시 묻는다(행이 없으면 이미 지운 것). 지운 뒤에는 목록을 새로 읽고 지금 적용되는 양식을 그 key로 연다. 편집 기록의 read·write는 key(시작 날짜, ''는 처음부터)를 쓴다.
- 적용: 시작 날짜가 보고 날짜 이하인 것 가운데 가장 늦은 것. 없으면 '처음부터' 행, 그것도 없으면 기본 양식.
- 보고 날짜: 일일은 일지 날짜. 주간은 글의 `{날짜}`에 찍히는 금요일(`weekStart + 4`)이다. 그래서 수요일부터인 양식은 그 주에 적용된다.
- 지난 보고를 다시 만들면 지금의 양식과 날짜 규칙을 쓴다(보고 글은 저장하지 않는다).
- 시작 날짜는 고치지 않는다. 바꾸려면 새로 만들고 지운다.
- 새 양식은 그 날짜에 지금 적용되는 양식을 복사해 시작한다.
- 날짜 양식은 '지우기'만 있다. '기본 양식으로 되돌리기'는 '처음부터' 양식에만 있고 날짜 양식은 남는다.

## 6. 화면

넓은 화면
```
점검
  업무 외 낱말에 걸린 줄 2건                         [낱말 고치기]
  03.04 (목)  장바구니 정리            [업무 글이에요]
  03.05 (금)  운동 모임 장소 알아보기   [업무 글이에요]

주간보고 양식                                                  [x]
  적용 시작 [2027-03-02부터 ▼]     새 시작 날짜 [____] [새 양식]
  (전체 글 · 프로젝트 줄 · 하위 구분 줄 · 작업 줄 · 세부 줄)
  미리보기
  [양식 저장]
                                  [이 날짜의 양식 지우기] [닫기]
```
390·320px
```
업무 외 낱말에 걸린 줄 2건
[낱말 고치기]
03.04 (목)
장바구니 정리
[업무 글이에요]

적용 시작
[처음부터 ▼]
새 시작 날짜
[____]
[새 양식]
```
목록은 세로로 쌓고 긴 줄은 `overflow-wrap: anywhere`. `낱말 고치기`는 `TbModal md`, 양식 창은 지금의 `TbModal lg`다. 색만으로 알리지 않고 '업무 외' 글자를 쓴다. 신호색은 쓰지 않는다.

상태

| 상태 | 표시 |
|---|---|
| 낱말 없음 | 점검·가져오기: "낱말을 넣으면 걸린 줄을 알려 드려요." + `낱말 고치기`(0건으로 적지 않는다). 주간·일일: 아무것도 안 보임 |
| 걸린 줄 없음 | 점검·가져오기 "걸린 줄이 없어요." 주간·일일은 안 보임 |
| 낱말 읽는 중 / 실패 | "낱말 목록을 불러오는 중이에요." / "낱말 목록을 불러오지 못해 검사하지 않았어요." + 다시 시도. 가져오기·복사는 그대로 된다 |
| 양식 읽는 중 / 실패 | 지금의 `TbStateView` 로딩·오류. 목록을 못 읽으면 글을 만들지 않는다(틀린 양식으로 만들지 않기 위해서다). 일일 창도 같고 `복사` 비활성 |
| 보던 날에 적용 안 되는 양식 편집 | 미리보기 위에 "보고 있는 기간에는 {양식} 양식이 적용돼요." |
| 비로그인 | 업무 화면의 로그인 안내 그대로 |
| 잠김 | 해당 없음. 저장 중에는 창이 잠긴다(`locked`) |
| 비활성 | 낱말 길이·개수 초과, 날짜 빈 값, 이미 있는 날짜, 20개 참. 까닭을 `disabled-reason`에 |

키보드·포커스
- `업무 글이에요`의 접근 이름에 줄 글자를 넣는다. 누르면 줄이 사라지므로 다음 줄의 단추, 없으면 구역 제목으로 포커스를 옮기고 `role="status"`로 알린다.
- 적용 시작은 `TbSelect`, 새 날짜는 라벨 있는 날짜 입력. 저장하지 않은 채 다른 양식을 고르면 "작성 중인 내용을 버릴까요?"를 묻는다.
- 지우기 확인: "{날짜}부터는 {앞 양식} 양식을 써요. 업무일지는 그대로예요."

문구

| 한국어 | English |
|---|---|
| 업무 외 낱말에 걸린 줄 | Lines matching off-work words |
| 업무 외 {n} | Off-work {n} |
| 낱말 고치기 | Edit words |
| 업무 글이에요 | This is work |
| 업무 글로 본 줄 | Lines kept as work |
| 한 줄에 하나씩 적어 주세요. | One per line. |
| 낱말은 2~50자, 100개까지예요. | Up to 100 words, 2 to 50 characters each. |
| 낱말을 넣으면 걸린 줄을 알려 드려요. | Add words to see matching lines. |
| 걸린 줄이 없어요. | No matching lines. |
| 낱말 목록을 불러오지 못해 검사하지 않았어요. | Not checked: the word list could not be loaded. |
| 적용 시작 / 처음부터 / {날짜}부터 | Applies from / The beginning / From {date} |
| 새 시작 날짜 / 새 양식 | New start date / New template |
| 이 날짜의 양식 지우기 | Delete this template |
| 아직 저장하지 않은 새 양식이에요. | This new template is not saved yet. |
| 양식은 날짜 20개까지예요. | Up to 20 dated templates. |

## 7. API

모두 로그인 필요, 본인 자료만. 응답은 `ApiResponse`.

| 경로 | 내용 |
|---|---|
| `GET /api/work/report-template` | 지금과 같다('처음부터' 행, 없으면 null) |
| `GET /api/work/report-template/periods` (새) | 날짜 양식 배열, 시작 날짜 오름차순. `id`가 `weekly@날짜` |
| `PUT /api/work/report-template/periods/{from}` (새) | `from`은 `YYYY-MM-DD`. 본문은 지금의 다섯 칸과 `version`(처음 만들 때는 없음) |
| `DELETE /api/work/report-template/periods/{from}?version=…` (새) | 204. `version` 필수 |
| `…/daily-template/periods`, `…/daily-template/periods/{from}` | DEC-305 경로에 같은 규칙 |
| `GET·PUT /api/work/classify/offtopic` | `{words:[…], allowed:[…]}`, 두 칸 모두 필수. `version` 규칙은 기존과 같다 |

- 기존 `report-template`에 `?from=`을 붙이지 않는다. 옛 서버는 모르는 쿼리를 무시해 '처음부터' 양식을 덮거나 지울 수 있다. 새 경로는 옛 서버에 없어 실패만 한다.
- 400: `version` 없는 날짜 양식 삭제, 날짜 형식, 21번째 날짜 양식, 낱말·줄의 형식과 한도, 한쪽 칸 누락. 409: 이미 있는 행을 `version` 없이 저장(같은 날짜를 두 창에서 만든 경우 포함), `version` 불일치.
- 개수 한도 확인은 잠그지 않는다. 동시 생성으로 20개를 넘어도 해가 없다.
- 중복 요청: 저장은 `version`으로 막힌다. 별도 멱등 키는 두지 않는다.

## 8. 저장

| 종류 | 기록 ID | 칸 | 크기 한도 |
|---|---|---|---|
| `WORK_TEMPLATE` | `weekly`, `daily`, `weekly@날짜`, `daily@날짜` | 지금의 다섯 칸. 날짜는 ID에만 | 행마다 128 KiB(지금과 같음) |
| `WORK_CLASSIFY` | `offtopic` | `words`, `allowed` | 1 MiB(`categories`와 같음. 500줄×500자×3바이트가 128 KiB를 넘는다) |

- Flyway 없음. 이관 작업 없음.
- 보관: 사용자가 지우거나 계정을 지울 때까지. 계정 삭제는 `feature_record` 삭제에 포함(`AccountPurge.java:50`).
- 내려받기: 두 종류의 모든 행이 담긴다(`SettingsService.java:185-187`, 고치지 않는다). 직접 백업: 지금 범위를 그대로 둔다(사용자 결정).
- 개인정보 문구(`LegalDocument.vue:136`): '업무 기록'에 들어가므로 고치지 않는다.

## 9. 고칠 파일·시험·수용 기준

프런트엔드
- 새: `features/work/offTopic.mjs`(정리·검사 순수 함수), `components/workreport/OffTopic.vue`(목록, `업무 글이에요`, 낱말 창. 낱말 기록은 `workRecord`)
- `features/work/weeklyReport.mjs`: `pickTemplate(base, periods, date)`. iOS 14 때문에 `findLast`는 쓰지 않는다
- `components/workreport/useWeekly.mjs`: 읽어 둔 `{base, periods}`와 편집용 `workRecord`를 나눈다. `report`는 `pickTemplate(…, monday+4)`. 단계 일지는 적용 양식이나 편집 초안에 `{단계}`·`{단계공수}`가 있으면 읽는다. 편집 기록의 read·write는 key(시작 날짜, ''는 처음부터)를 쓴다. `resetTemplate`은 '처음부터' 양식에만 쓰고 날짜 양식 지우기는 따로 만든다(DEC-328). 저장·삭제 뒤 목록 갱신. 목록 읽기 실패는 화면 오류
- `TemplateDialog.vue`: 적용 시작 선택, 새 양식(`RecordSave`의 `fresh`), 지우기
- `CheckPanel.vue`, `WeeklyPanel.vue`, `WorkReportTabs.vue`(`unsaved()`에 낱말 기록), DEC-305의 `WorkLogImport.vue`·`DailyReport.vue`
- `features/work/workDaysClient.mjs`(periods 목록·저장·삭제), i18n 문구, `scripts/frontend-api-contract.mjs`

백엔드
- `feature/FeatureType.java`: `WORK_CLASSIFY` 칸에 `words allowed`
- `feature/FeatureInput.java`: `ARRAYS`(`:16`)에 두 이름, `validateClassify`(`:313`)에 문자열·길이·개수 검사
- `work/WorkLogService.java`: `CLASSIFY`에 `offtopic`, 크기 한도 조건, 날짜 양식 저장·삭제 메서드, 목록(`store.ids`에서 `weekly@` 접두)
- `work/WorkLogController.java`: periods 목록·저장·삭제 경로(기존 `report-template` 경로는 그대로)

문서: `docs/api/`, `docs/database/current-database.md`(행 ID 규칙과 `offtopic`).

깨질 수 있는 기존 시험: `work-report-view`(양식 저장·되돌리기, 요청 목록), `work-days-client`(클라이언트 요청), `work-template-save-conflict`, `WorkLogHttpTest`·`WorkLogRulesTest`, API 계약 검사.

새 시험
- `frontend/tests/work-report-extras.test.mjs`: 부분 일치·대소문자·공백, `allowed`, 비밀번호 줄·보고 제외 빠짐, 제목이 비밀번호로 보이면 세부 줄까지 빠짐, `pickTemplate`(전날·당일, 날짜 없음, 금요일 기준)
- `WorkLogHttpTest` 추가: 날짜 양식 만들기·목록·409·삭제, `weekly` 불변, `version` 없는 삭제 400, 다른 계정 분리, 21번째 400, `offtopic` 저장과 한도

수용 기준
1. `weekly` 한 건만 있는 계정은 모든 주의 글이 전과 같고, 양식 창에서 '처음부터'로 보인다.
2. 2027-03-02 양식을 만들면 그 주부터 새 양식, 앞 주는 '처음부터' 양식으로 글이 나온다. 일일은 03-01과 03-02가 다르다.
3. 날짜 양식을 지우면 앞 양식이 적용되고 다른 양식은 그대로다.
4. 낱말 '장바구니'를 넣으면 '장바구니 정리' 줄이 네 곳에 걸리고, 글·선택·저장 값은 바뀌지 않는다.
5. `업무 글이에요`를 누르면 네 곳에서 그 줄만 사라지고 새로 고쳐도 유지된다.
6. 복사한 보고 글에 표시 문구가 없다.
7. 비밀번호로 보이는 줄의 글자는 업무 외 목록과 `allowed`에 나오지 않는다. 제목이 그렇게 보이는 항목은 낱말에 걸리는 세부 줄이 있어도 목록에 없다.
8. 390·320px에서 가로 넘침이 없고 키보드만으로 낱말 고치기와 새 양식 만들기를 마친다.

배포: 서버 먼저, 그다음 화면. 되돌리기: 화면 먼저. 서버를 옛 판으로 내리면 날짜 양식과 `offtopic` 행은 남지만 읽히지 않고, '처음부터' 양식은 그대로 쓰인다.

## 10. 남은 확인

- 지원 대상 기기에서 날짜 입력의 동작은 확인 안 함.
- DEC-305가 `TemplateDialog`를 props 방식으로 바꾸므로, 구현 순서에 따라 양식 창의 props 이름을 그때 맞춘다.
- 옛 화면의 '기본 양식으로 되돌리기'는 '처음부터' 행만 지운다. 날짜 양식은 남는다.
