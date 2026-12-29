# 사진·휴지통 상세 설계

- 작성일: 2026-12-29
- 상태: 설계, 사용자 검토 전, 구현 안 함
- 기준 커밋: 8ee9cd46
- 결정 번호: DEC-295~DEC-301
- Flyway: V28 (`db/workspace/V28__trash_and_photo.sql`). V24~V27보다 먼저 배포하게 되면 적용 순서에 맞춰 번호를 다시 매긴다.
- 앞 설계와의 의존
  - `2026-12-29-automation-bugreport-design.md`의 DEC-264 이미지 검사·재인코딩 방식을 함께 쓴다. 검사 코드를 `common/SafeImage`로 꺼내 두 곳이 쓴다. 이 설계를 먼저 구현하면 `SafeImage`를 여기서 만든다.
  - `2026-12-29-people-connect-design.md`(DEC-285·287): 친구의 프로필 사진은 그 설계의 연결된 사람 응답과 프로필 창 위에 얹는다. 그 설계를 먼저 구현한다. 순서가 바뀌면 본인 화면까지만 만들고 남은 부분은 그 설계 뒤에 붙인다.
  - history-labor 설계의 인수인계 삭제는 휴지통 대상이다(DEC-329). 그 기능을 만든 뒤 붙이고 삭제 창은 5.2 문구를 쓴다. 2FA 설계와는 `AccountPurge`의 `OWNED`에 각자 줄을 더한다.

경로 줄임: `FE/` = `frontend/src/`, `J/` = `backend/src/main/java/kr/timebar/diary/`.

## 1. 의도·목표·제외 범위·하지 말 것

목표
1. 프로필 사진을 올리고 바꾸고 지운다.
2. 다이어리에 붙인 사진을 계정에 저장해 다른 기기에서도 보인다.
3. 지운 기록을 휴지통에 30일 두고 복원하거나 완전히 지운다(FD-45, REQ-F17).

제외 범위
- (DEC-375로 바뀜: 일정·플래너 템플릿과 연락처는 휴지통 대상이다.) 휴지통: 캔버스(문서 하나를 저장해 삭제 경로가 없음), 일정·플래너 템플릿, 연락처, 집중 기록, 회고, 알림, 채팅, 커뮤니티, 첨부 파일(`feature_file`), 이력 비우기·연결 빼기, 로그인하지 않은 상태·시연 자료. 지금처럼 바로 지운다.
- 사진: 동영상, 사진 편집(자르기 화면·필터), 다이어리 공유, 직접 백업에 사진 담기.
- 프로필 사진을 커뮤니티·채팅·멘션 후보·일정 참석자 칩에 그리는 일(후속 과제). 남에게 보이는 곳은 프로필 창 하나다.

하지 말 것
- 사진을 `feature_file`, `portfolio_attachment`, DIARY 본문(payload)에 넣지 않는다.
- 복원이 지금 있는 기록을 덮어쓰지 않는다.
- 로컬·시연 저장에서 휴지통이나 사진 저장이 되는 것처럼 보이지 않는다.

## 2. 지금 상태

| 항목 | 상태 | 근거 |
|---|---|---|
| 휴지통 화면 | 고정 예시 5건과 시연 표시 | `FE/views/trash/TrashView.vue:7-12,33`, `FE/router/settingsSections.js:55` |
| 일정 삭제 | 행을 바로 지우고 연결도 지움 | `J/records/RecordLinks.java:76-79` |
| 루틴·다이어리·메모·D-Day·가계부 삭제 | `RecordService.delete`가 행을 바로 지움 | `J/records/RecordService.java:58-63`, `J/records/RecordsController.java:30,44,58,72`, `J/records/ScheduleController.java:39` |
| 할 일 삭제 | `d_at` 표시 후 연결 삭제. 매일 04:40에 행 삭제 | `J/task/TaskService.java:79-86`, `J/operations/AccountPurge.java:61-66,84-88` |
| 삭제 확인 문구 | 서버 저장이면 "되돌릴 수 없어요" | `FE/features/records/deleteNotice.mjs:5-8` |
| 화면이 스스로 하는 삭제 | 일정 나누기 실패 때 방금 만든 일정을 되돌려 지움 | `FE/features/records/scheduleStore.mjs:69,154` |
| 다이어리 삭제 버튼 | `FE/views/diary/`에 없음 | 검색 결과 |
| 다이어리 사진 | 브라우저 미리보기만, 저장 안 함 | `FE/views/diary/DiaryEntryView.vue:175-188,199,211` |
| 프로필 사진 | 닉네임 첫 글자 + 비활성 "사진 변경" | `FE/components/account/AccountProfile.vue:125-127` |
| 내려받기 | `feature_record`의 종류를 모두 담음 | `J/operations/SettingsService.java:182-189` |
| 직접 백업 | 정한 종류만 담고 제외 목록을 파일에 적음 | `J/operations/BackupService.java:24-29,136` |
| 처리방침 | 지운 기록은 늦어도 다음 날까지 지운다고 적음 | `FE/components/LegalDocument.vue:146` |

## 3. 검토한 방식

휴지통

| 방식 | 내용 | 판단 |
|---|---|---|
| A. 따로 둔 `trash_item` 표 | 지울 때 본문을 옮겨 담고 원래 행은 지운다 | **선택**. 검색·알림·내려받기·백업 조회를 하나도 고치지 않는다 |
| B. `feature_record`에 삭제 시각 칸 | 행을 남기고 표시 | 기록을 읽는 모든 조회에 조건이 붙는다 |
| C. 새 `FeatureType` | 휴지통도 기록 한 종류 | 내려받기가 모든 종류를 돌아 지운 자료가 섞인다 |

사진 저장

| 방식 | 내용 | 판단 |
|---|---|---|
| A. 기존 첨부(`/api/attachments`) | 그대로 사용 | 직접 백업 대상이고 보관 일수·그룹 공유가 붙는다. 백업 범위가 넓어진다 |
| B. `portfolio_attachment` | 항목 ID 칸을 빌려 씀 | 포트폴리오 공개 여부와 섞인다 |
| C. 사진 전용 표 `user_photo` | 소유 조건은 B처럼, 검사는 DEC-264처럼 | **선택**. 보관·삭제 규칙을 사진에 맞춘다 |

## 4. 결정

### 사용자 결정
- 직접 백업의 범위는 지금대로 둔다. 사진과 휴지통은 백업에 담지 않는다.
- 휴지통에 업무·경력 자료도 넣는다(2026-12-29, 앞의 "7종만"을 바꿈). 종류별 처리와 복원 규칙은 작업자 판단이다.

### 작업자 판단(사용자 검토 전)

**DEC-295 휴지통 저장 방식**
- `trash_item` 표에 담는다. 할 일만 예외로 지금의 `task.d_at`을 그대로 쓰고 `trash_item`에는 목록용 행만 둔다(본문 없음). 하위 항목·담당자는 그대로 남아 있다.
- 옮기는 곳은 사용자가 부른 삭제 경로다: `RecordService.delete`(대상 종류만), `RecordLinks.deleteSchedule`, `TaskService.delete`와 DEC-329의 업무·경력 삭제 서비스. 같은 트랜잭션에서 옮기고 지운다. 내부 정리가 쓰는 `FeatureStore.delete`는 건드리지 않는다.
- (DEC-338~343으로 바뀜: 일정 나누기가 한 요청이 되면 되돌려 지우는 삭제가 없어 `trash=false` 인자를 만들지 않는다. 이 설계의 다른 `trash=false` 항목도 같다. 이미 구현했다면 서버 인자는 남기고 새 화면은 보내지 않는다. 옛 화면의 되돌린 일정이 보일 수 있다는 배포 안내는 그대로이고 새 화면에는 해당 없다.) 화면이 스스로 되돌려 지우는 삭제(`scheduleStore.mjs:69,154`)는 `trash=false`를 붙여 휴지통에 넣지 않는다.

**DEC-296 대상**
- 개인 기록 7종(일정, 할 일, 루틴, 다이어리, 메모, D-Day, 가계부)과 업무·경력 자료(DEC-329 표). 다시 만들기 어려운 것들이다.
- 반복 일정의 "이 날만"·"이후" 변경은 수정이라 휴지통에 가지 않는다. 일정 삭제는 반복 전체가 한 항목이다.
- 다이어리 상세에 "삭제" 버튼을 새로 둔다.

**DEC-297 보관·완전 삭제·복원**
- 지운 시각부터 30일. 지난 항목은 목록에 없고 복원 요청은 404다. 실제 행은 다음 04:40 정리에서 지운다.
- 완전 삭제(하나씩)와 비우기를 제공한다. 되돌릴 수 없다.
- 복원은 지울 때 저장해 둔 본문을 그대로 넣고 입력 검사를 다시 돌리지 않는다. 검사 규칙이 바뀌어도 복원이 막히지 않아야 한다.
- 사람 연결 설계의 일정 초대(`event_invite`)와 맞춘다. 일정을 복원하면 같은 트랜잭션에서 `source_deleted_at`을 비우고 PENDING·ACCEPTED에게 알림을 한 번 보낸다. 완전 삭제·비우기·만료 때는 그 초대 행도 지운다(`invited_at`이 24시간 안인 행은 CANCELLED로 남겨 뒤의 정리에서 지운다).
- 복원은 같은 ID와 만든 시각으로 되살리고, 버전은 지울 때 값 + 1이다. 오래 열어 둔 화면의 저장이 충돌로 처리된다.
- 같은 종류·ID의 기록이 이미 있으면 409로 거절한다. 생기는 것은 ID가 정해진 다이어리(날짜), 업무일지(날짜), 보고 양식(4종 ID)이다. 직접 백업 복원은 새 ID를 주므로(`J/operations/BackupService.java:90`) 충돌하지 않는다. 백업에서 되살린 기록을 휴지통에서도 복원하면 같은 내용이 둘이 되며, 그대로 받아들인다.
- 일정·할 일·실제 기록 사이의 연결은 복원하지 않는다. 확인 창과 휴지통에 그렇게 적는다. 경력 증빙 연결은 지울 때 남기므로(`J/records/RecordLinks.java:61-72`) 복원하면 같은 ID로 다시 이어진다.
- 휴지통에 있는 동안 완료 이력은 함께 보관하고, 완전 삭제·만료 때 지운다.
- 알림은 따로 처리하지 않는다. `RecordService.delete`의 삭제 표지는 알림 종류에만 있다(`J/records/RecordService.java:60-62`). 복원한 기록은 ID가 같아 이미 만든 알림은 다시 생기지 않고, 지운 알림도 다시 만들지 않는다. 아직 만든 적 없고 생성 대상 시각이면 지금 규칙대로 만든다(`J/records/DueReminders.java`의 `create`).

**DEC-329 업무·경력의 대상과 복원**

아래는 지금의 삭제 경로를 모두 조사한 것이다(`J/work/WorkController.java`, `WorkLogController.java`, `J/career/CareerController.java`, `DocumentVersionController.java`, `J/contract/TeamResultController.java`). 전부 바로 지우며 `DELETE` 경로는 그대로 쓴다.

| 자료(kind) | 삭제 때 지금 동작, 딸린 자료·연결 | 휴지통과 복원 |
|---|---|---|
| 업무 기록 `WORK_RECORD` | 한 건 삭제. `projectId`로 프로젝트를 가리킴 | 그대로 되살림. 프로젝트가 없어도 값은 둔다 |
| 업무일지 `WORK_LOG`(ID=날짜) | 일지와 그 날의 '이전 내용'(`WORK_LOG_HISTORY`)을 함께 삭제 | 둘을 한 항목에 담아 함께 되살림. 그 날 새 일지가 있으면 409 |
| 보고 양식 `WORK_TEMPLATE`(ID `weekly`·`daily`·`weekly@날짜`·`daily@날짜`) | `DELETE /report-template`, `/daily-template`과 각 `/periods/{from}`(worklog-import·work-report-extras 설계) | 네 종류 ID 모두 넣는다. 같은 ID의 양식을 다시 저장했으면 409. 날짜 양식은 종류마다 20개가 찼으면 409 |
| 위키 `WIKI` | 하위 문서는 위 단계로 옮김 | 수정 이력은 문서와 함께 보관한다. 복원하면 이어지고 완전 삭제 때 함께 지운다. 상위가 없으면 최상위. 옮긴 하위 문서는 되돌리지 않음 |
| 프로젝트 `WBS` | 하위 작업까지 삭제. 실적 연결(`record_link`)과 업무일지·기록의 `projectId`는 남음 | 하위 묶음 전체가 한 항목. 맨 위 작업의 상위가 없으면 최상위. 남은 연결이 다시 이어짐 |
| 경력 `CAREER` | '이전 내용' 이력(`CAREER_HISTORY`, `deleted`)을 남기고 삭제. 활동·포트폴리오의 `experienceId`는 남음 | 넣는다. 이력은 지금 규칙 그대로(완전 삭제가 이력을 지우지 않음) |
| 활동 `CAREER_ACTIVITY` | 근거 연결(`record_link`)을 지움. 원본은 남음 | 연결 행을 항목에 담아 되살림. `experienceId`의 경력이 없고 휴지통에도 없으면 뺀다 |
| 지원 기록 `JOB_APPLICATION` | 제출 문서 연결을 지움. 문서 버전은 남음 | 연결 행에 버전의 만든 시각을 함께 담는다. 같은 ID와 만든 시각의 버전이 있을 때만 잇는다. 그 버전이 휴지통에 있으면 409(버전을 먼저 복원) |
| 문서 버전 `DOC_VERSION` | 제출본으로 연결돼 있으면 409. 번호는 남은 것의 최댓값+1 | 넣는다. 번호를 셀 때 휴지통 버전도 센다(ID 겹침 방지). 종류당 100개가 찼으면 409. 첨삭에 보낸 버전을 옮기면 그 공유는 끝나고 복원해도 돌아오지 않는다(DEC-387~393으로 더함) |
| 포트폴리오 `PORTFOLIO` | 첨부 파일까지 삭제 | DEC-330·331. `experienceId`는 활동과 같은 규칙. `activityIds`는 살아 있지도 휴지통에 있지도 않은 것만 뺀다. 같은 팀 결과물을 다시 가져왔으면 409 |
| 묶음 `PORTFOLIO_BUNDLE` | 묶음만 삭제, 항목은 남음 | 없어진 항목은 다음 저장 때 지금 규칙대로 빠짐. 20개가 찼으면 409 |
| 팀 결과물 `TEAM_RESULT` | 그룹 소유. 그룹장이 삭제. 승인 기록과 각자 가져간 사본은 남음 | 지운 그룹장의 휴지통에 넣고 그룹 ID를 함께 담는다. 그룹이 없거나 그룹장이 아니면 409. 20개가 찼으면 409. 승인은 지금처럼 남아 있음 |
| 인수인계 `WORK_HANDOVER`(history-labor 설계) | 그 설계의 `DELETE /{id}` | 넣는다. 100건이 찼으면 409. 그 기능을 만든 뒤 붙인다 |
| 팀 기여 `TEAM_CONTRIBUTION`(팀 프로젝트 설계) | 그 설계 9절 | 그 설계 9절의 삭제·복원 규칙을 따른다(DEC-401~406으로 더함) |

첨부 파일 연결(DEC-363~368로 더함): 업무·경력을 포함한 완전 삭제·비우기·만료 때 `TASK`·`EVENT`에 붙은 `feature_file`의 `record_id`를 비운다. `WORK_LOG`는 삭제해 휴지통으로 옮길 때 비우고, 업무일지를 복원해도 첨부는 다시 잇지 않는다. 대상 삭제 창에는 "첨부한 파일은 '공유 첨부'에 남아요"를 더한다.

대상이 아닌 삭제: 이력 비우기(`/logs/{date}/history`, `/career/history/{careerId}`)는 '이전 내용'을 없애려는 동작이다. 근거·실적·제출 연결 빼기와 팀 승인 취소는 연결만 바꾼다. 첨부 한 개 삭제는 사진 한 장 삭제와 같이 바로 지운다. 이력서·자기소개서는 삭제 경로가 없다. 공개 링크 닫기는 남은 확인에 적었다.

- 공통: 같은 종류·ID가 이미 있으면 409로 거절하고 덮지 않는다. 버전+1은 맨 위 기록에만 준다. 묶음에 담은 딸린 행(이력·하위 작업·연결)은 지울 때의 ID·버전·만든 시각 그대로 되살린다. 복원에는 기록 크기 한도를 적용하지 않는다. 연결 대상이 없는 값은 위 표에서 뺀다고 한 것만 빼고 그대로 둔다.
- 그룹 삭제(그룹장 탈퇴 포함, `J/social/SocialService.java:98-109`의 `removeSpace`)로 없어지는 팀 결과물은 휴지통에 넣지 않는다. 같은 트랜잭션에서 그 그룹의 팀 결과물 휴지통 항목(`space_id`) 가운데 `TEAM_RESULT`만 지운다. 팀 기여(`TEAM_CONTRIBUTION`, 팀 프로젝트 설계 9절 규칙) 항목은 남긴다(DEC-401~406으로 바뀜).
- 휴지통에 있는 동안 포트폴리오·묶음을 저장하면 없는 경력·활동·항목을 가리키는 값이 지금 규칙대로 빠진다. 나중에 복원해도 다시 넣지 않는다(`J/work/WorkService.java`의 `evidence`).

**DEC-330 복원해도 다시 공개하지 않음**
- 공개 링크는 살아 있는 항목만 보인다(`J/work/PortfolioLinkController.java`의 `liveItems`). 그대로 두면 복원한 항목이 다시 보인다.
- 포트폴리오를 복원하는 트랜잭션에서 본인의 모든 링크 `itemIds`에서 그 ID를 빼고, 비게 된 링크는 닫는다. 첨부의 공개 표시(`shared`)도 끈다. 화면은 "다시 공개하려면 링크와 첨부 공개를 새로 켜 주세요"를 알린다.

**DEC-331 휴지통의 포트폴리오 첨부**
- 첨부 행은 `portfolio_attachment`에 두고 `trash_id`를 적는다(V28). 그 행은 목록·내려받기·공개 링크·공개 설정 변경·한 개 삭제에서 404이고, 계정 합계 50 MiB에는 센다.
- 복원하면 표시를 지우고, 완전 삭제·만료 때 행을 지운다.

**DEC-298 사진 저장**
- 프로필·다이어리 사진을 `user_photo` 한 표에 둔다. DIARY 본문에는 사진 정보를 넣지 않는다.
- 다이어리를 휴지통에 보내면 그 사진에 휴지통 항목 ID를 적는다. 그 사진은 조회되지 않고, 같은 ID의 새 다이어리에도 붙지 않는다. 복원하면 표시를 지우고, 완전 삭제·만료 때 함께 지운다.
- 사진 하나만 지우면 휴지통을 거치지 않고 바로 지운다.

- 사진 읽기와 휴지통 목록·복원·완전 삭제·비우기, 장수·용량 세기는 모두 `owner_id`를 조건에 넣는다. 친구가 읽는 프로필 사진은 친구 판정을 통과한 `{userId}`가 `owner_id`다.

**DEC-299 사진 한도·가공**
- 화면이 먼저 줄인다: `createImageBitmap`(방향 반영) → canvas → JPEG, 긴 변 2048px 이하. 브라우저가 여는 형식이면 올릴 수 있다.
- 서버는 DEC-264와 같이 내용으로 PNG·JPEG를 판별하고, 디코드 전에 한 변 10000px·2000만 화소를 확인하고, 3 MiB 이하만 받아 다시 인코딩해 저장한다(메타데이터 제거, JPEG, 투명은 흰 배경). 원래 파일 이름은 저장하지 않는다.
- 다이어리 사진은 긴 변 2048px 이하로, 프로필 사진은 가운데를 잘라 256×256으로 저장한다.
- 다이어리 한 편에 5장, 계정의 다이어리 사진 합계 100 MiB(휴지통 것 포함). 프로필 사진은 1장이고 올리면 바뀐다.
- 같은 다이어리에 다시 인코딩 결과의 SHA-256이 같은 사진이 있으면 새로 넣지 않고 그 사진을 돌려준다(재시도 중복 방지). 이 확인과 5장 제한은 `trash_id`가 있는 행을 빼고 센다.

**DEC-300 공개 범위**
- 다이어리 사진은 본인만 본다.
- (DEC-372로 바뀜: 누가 보는지와 사진 경로는 빈칸 후속 설계 7.1·7.2를 따른다. 닉네임이 보이는 곳 모두가 기준이다. 아래 `friend: true` 조건과 `/api/share/people/{userId}/photo` 경로도 그 문서가 우선한다.) 프로필 사진은 본인과 **수락까지 끝난 친구**가 본다. 어느 쪽이든 차단했거나 대상이 탈퇴·정지 상태면 404다. 주소록에 계정을 연결하기만 한 사이에는 보이지 않는다(상대의 수락이 없어서다).
- 판정은 DEC-285의 `ConnectedPeople`을 쓰고 `friend: true`인 사람만 통과시킨다.

**DEC-301 내려받기·백업·개인정보**
- 데이터 내려받기(JSON)에는 사진과 휴지통을 넣지 않는다. 휴지통은 복원하면 들어가고, 사진은 화면에서 하나씩 내려받는다.
- 직접 백업의 제외 목록에 "다이어리·프로필 사진, 휴지통"을 더한다. 이전 두 목록을 가진 백업 파일도 계속 복원을 받는다.

## 5. 화면

공통: `TbButton`, `TbStateView`, `tbConfirm`, 기존 토큰만. 새 색·radius·간격 없음. 누름 영역 44px(Android 48px). 결과 안내는 목록 위 `role="status"` 한 줄.

### 5.1 휴지통 `/settings/trash`

넓은 화면
```
휴지통                                        [비우기]
지운 지 30일이 지나면 완전히 지워져요. 일정·할 일·실제 기록의 연결은 복원되지 않아요.
[전체 8][일정 2][할 일 3][루틴 0][다이어리 1][메모 2][D-Day 0][가계부 0][업무 0][경력 0]
───────────────────────────────────────────────
분기 점검 회의        일정 · 12/28 삭제 · 29일 남음   [복원][완전 삭제]
12월 28일 기록        다이어리 · 사진 2장 · 29일 남음  [복원][완전 삭제]
                              [더 보기]
```

390px·320px
```
휴지통              [비우기]
30일이 지나면 완전히 지워져요.
[전체][일정][할 일] →  (칩 줄은 가로 스크롤, 320px에서도 같음)
분기 점검 회의
일정 · 29일 남음
[ 복원 ] [ 완전 삭제 ]
```
320px에서 두 버튼이 한 줄에 안 들어가면 세로로 쌓는다. 제목은 두 줄까지.

| 상태 | 표시 |
|---|---|
| 로딩 | `TbStateView` loading(400ms 지연), 목록 자리 |
| 비어 있음 | "휴지통에 항목이 없어요." / 종류 필터면 "휴지통에 {type} 항목이 없어요." |
| 오류 | 불러오지 못함 + "다시 시도" |
| 비로그인 | "로그인하면 지운 기록이 휴지통에 남아요." + 로그인 링크. 예시 항목은 없앤다 |
| 잠김(복원·삭제 중) | 그 행의 두 버튼 비활성, 누른 버튼에 `aria-busy` |
| 비활성 | 항목이 0이면 "비우기" 비활성 |
| 비우기 확인 | 필터와 상관없이 전부 지운다. "휴지통의 {n}개를 모두 완전히 지울까요? 되돌릴 수 없어요." {n}은 전체 수. 경력이 들어 있으면 "경력 변경 이력은 남고, '변경 이력 지우기'로 없앨 수 있어요."를 더한다 |
| 409 | 행 아래에 서버가 보낸 사유 문구(아래 문구 표의 409 줄). 항목은 남는다 |
| 404 | 목록을 다시 읽고 "이미 지워졌거나 복원된 항목이에요." |

키보드·포커스: 필터는 `aria-pressed` 버튼. 행 버튼 이름에 제목을 넣는다("{title} 복원"). 복원·삭제 뒤 포커스는 같은 자리의 다음 행, 없으면 앞 행, 목록이 비면 제목. 확인 창을 닫으면 누른 버튼으로 돌아간다.

업무·경력은 필터를 둘로 묶는다. "업무"는 `WORK_*`·`WIKI`·`WBS`, "경력"은 나머지다. 각 행에는 자료 이름(업무일지, 문서 버전 등)을 적는다. 업무·경력 삭제 창도 5.2의 서버 저장 문구를 쓴다. 경력 삭제 창은 "변경 이력에도 직전 내용이 남아요"를, 경력 이력 지우기 창은 "휴지통에 있는 사본은 남아요"를 더한다.

### 5.2 삭제 확인 문구

대상 종류(개인 7종, 업무·경력)의 삭제 창과 실패한 삭제를 다시 하는 창(`failedSaves.mjs:87`)은 저장 방식이 서버일 때만 `trashScopeText`를 쓴다. `reportFailedDelete`를 부르는 네 곳(D-Day·할 일·메모·일정)은 모두 대상 종류라 종류를 따로 넘기지 않는다. 대상이 아닌 종류가 쓰게 되면 그때 문구를 인자로 받는다. 그 밖의 종류와 로컬·시연은 `deleteScopeText` 그대로다. 루틴의 "연속 기록도 함께 사라져요"와 할 일의 "하위 항목도 함께 사라져요"는 서버 저장이면 빼고 "복원하면 함께 돌아와요"로 바꾼다.

### 5.3 다이어리 사진

```
넓은 화면                                    390/320px
본문 …                                       본문 …
[사진] [사진] [ + 사진 추가 ]   2/5           [사진][사진]
[저장하기]              [삭제]                [+ 사진 추가] 2/5
                                              [저장하기] [삭제]
```
- 썸네일은 버튼이다. 누르면 `TbModal`에서 크게 보고 "내려받기"(`features/attachments/saveBlob.mjs`)를 쓴다. 각 썸네일에 "사진 제거".
- 320px: 썸네일 2열.
- 새 다이어리: 고른 사진을 "저장 전"으로 들고 있다가 저장이 성공하면 순서대로 올린다. 기존 다이어리도 같다(고르면 저장 전, "저장하기"로 올림). 저장 전 사진이 있으면 저장 안 한 변경으로 치고 떠날 때 묻는다.
- 다른 다이어리로 바꾸면 저장 전 사진을 비운다. 새 다이어리가 저장돼 ID를 받는 것은 바꾼 것으로 치지 않는다.
- 올리기와 "다시 시도"는 저장 때 잡은 다이어리 ID로 보낸다. 지금 화면의 ID를 다시 읽지 않고, 다른 다이어리로 옮긴 뒤 온 응답은 화면에 넣지 않는다.
- 일부 실패: 글은 저장됨으로 알리고, 실패한 사진만 "올리지 못했어요 · 다시 시도 / 빼기"로 남긴다.
- 저장된 사진 제거: `tbConfirm` "이 사진은 바로 지워지고 되돌릴 수 없어요."
- 비로그인·로컬·시연: "사진 추가" 비활성 + "로그인하면 사진을 저장할 수 있어요." 지금의 미리보기 전용 동작은 없앤다.
- 로딩은 썸네일 자리 상자, 읽기 실패는 상자 안 "다시 시도". 5장이면 추가 비활성. 업로드 중에는 저장·추가·제거 비활성.
- 그림은 인증 요청으로 받아 object URL로 보인다(CSP의 `img-src blob:`는 이미 허용, `infra/deploy/nginx.conf:96`). 화면을 떠나거나 계정이 바뀌면 URL을 해제하고 저장 전 사진을 비운다. 대체 글: "{date} 다이어리 사진 {n}".

### 5.4 프로필 사진

```
(사진 또는 첫 글자)  [사진 변경] [사진 지우기]
친구의 프로필 창에 보여요.
```
320px에서는 버튼이 사진 아래로 내려간다. 고르면 바로 올린다(닉네임 저장과 별개). 올리는 중 두 버튼 비활성과 "올리는 중". 실패하면 앞 사진을 그대로 두고 까닭을 `role="alert"`로 보인다. 사진이 없으면 "사진 지우기"를 감추고 첫 글자를 보인다. 비로그인 시연 화면은 지금대로 둔다(DEC-175).

프로필 창(`ProfileModal.vue`)은 응답에 `photoId`가 있으면 첫 글자 아바타 자리에 같은 크기의 사진을 보인다. 읽는 중·실패·404면 첫 글자다. 대체 글은 "{name} 프로필 사진".
- 사진은 계정 ID로만 읽는다. 이름이나 연락처 ID로 읽지 않는다.
- 응답이 왔을 때 창의 계정 ID가 요청 때와 다르면 버린다.
- 창을 닫거나, 보는 사람이 바뀌거나, 로그인 계정이 바뀌면 object URL을 해제한다.

### 5.5 문구

| 한국어 | English |
|---|---|
| 휴지통으로 옮겨요. 30일 안에 되돌릴 수 있어요. 일정·할 일·실제 기록의 연결은 되돌아오지 않아요. | Moves to Trash. You can restore it within 30 days. Links between events, tasks and actual records are not restored. |
| 지운 지 30일이 지나면 완전히 지워져요. 일정·할 일·실제 기록의 연결은 복원되지 않아요. | Items are permanently deleted after 30 days. Links between events, tasks and actual records are not restored. |
| 복원 / 완전 삭제 / 비우기 | Restore / Delete forever / Empty |
| 완전히 지울까요? 되돌릴 수 없어요. | Delete forever? This cannot be undone. |
| {n}일 남음 | {n} days left |
| 같은 날짜의 다이어리가 이미 있어 복원하지 않았어요. 지금 다이어리를 지운 뒤 다시 복원해 주세요. (409 다이어리) | Not restored because a diary for this date exists. Delete it, then restore again. |
| 같은 날짜의 업무일지가 있어 복원하지 않았어요. 지금 일지를 지운 뒤 다시 복원해 주세요. (409 업무일지) | Not restored because a work log for this date exists. Delete it, then restore again. |
| 같은 양식이 이미 있어 복원하지 않았어요. 지금 양식을 지운 뒤 다시 복원해 주세요. (409 양식) | Not restored because this template exists. Delete it, then restore again. |
| 개수 한도가 차서 복원하지 않았어요. 같은 종류를 하나 지운 뒤 다시 복원해 주세요. (409 한도) | Not restored because the limit is reached. Delete one of the same kind, then restore again. |
| 그룹이 없거나 그룹장이 아니어서 복원할 수 없어요. (409 팀 결과물) | Cannot restore: the group is gone or you are not its owner. |
| 같은 팀 결과물을 이미 가져와서 복원하지 않았어요. 가져온 항목을 지운 뒤 다시 복원해 주세요. (409 포트폴리오) | Not restored because this team result was already imported. Delete that item, then restore again. |
| 제출한 문서 버전이 휴지통에 있어요. 버전을 먼저 복원해 주세요. (409 지원 기록) | The submitted document version is in Trash. Restore the version first. |
| 경력 변경 이력은 남고, '변경 이력 지우기'로 없앨 수 있어요. | Career change history is kept. Use "Delete change history" to remove it. |
| 이미 지워졌거나 복원된 항목이에요. | This item was already deleted or restored. |
| 로그인하면 지운 기록이 휴지통에 남아요. | Sign in to keep deleted records in Trash. |
| 사진 추가 / 사진 제거 / 사진 변경 / 사진 지우기 | Add photo / Remove photo / Change photo / Delete photo |
| 이 사진은 바로 지워지고 되돌릴 수 없어요. | This photo is deleted right away and cannot be restored. |
| 로그인하면 사진을 저장할 수 있어요. | Sign in to save photos. |
| 올리지 못했어요. | Upload failed. |
| 올리는 중 | Uploading |
| 저장 전 | Not saved yet |
| 다시 시도 / 빼기 | Retry / Remove |
| 복원하면 함께 돌아와요. | Restoring brings them back. |
| 휴지통의 {n}개를 모두 완전히 지울까요? 되돌릴 수 없어요. | Permanently delete all {n} items in Trash? This cannot be undone. |
| {name} 프로필 사진 | {name}'s profile photo |
| 이 사진 형식은 열 수 없어요. JPEG나 PNG로 바꿔 주세요. | This image format can't be opened. Convert it to JPEG or PNG. |
| 사진은 다이어리 한 편에 5장, 합계 100 MiB까지예요. | Up to 5 photos per entry, 100 MiB in total. |
| 친구의 프로필 창에 보여요. | Shown in your friends' profile view. |

## 6. API

모두 로그인 필요. 남의 것·없는 것은 404. 응답은 기존 `ApiResponse` 봉투.

### 휴지통

| 요청 | 응답 | 비고 |
|---|---|---|
| `GET /api/trash?kind=&page=0&size=50` | `items[{id, kind, title, date, photoCount, deletedAt, expiresAt}]`, `total`, `counts{kind: n}` | 최신 삭제 순. `size` 최대 100. 만료분 제외 |
| `POST /api/trash/{id}/restore` | `{kind, recordId}` | 404 없음·만료·처리됨, 409 같은 ID 있음·개수 한도·그룹 권한·팀 결과물 중복·휴지통의 제출 버전. 사유는 `message`(항목은 남음) |
| `DELETE /api/trash/{id}` | 204 | 404 |
| `DELETE /api/trash` | 204 | 전부 완전 삭제 |

- `kind`: `SCHEDULE TASK ROUTINE_RECORD DIARY MEMO DDAY MONEY`와 DEC-329 표의 kind. 그 밖은 400. 화면의 "업무"·"경력" 필터는 `group=work|career`로 보낸다.
- 복원·완전 삭제는 `trash_item` 행을 잠그고 처리한다. 동시에 온 두 번째 요청은 404.
- 할 일 복원은 `d_at`을 비우고 할 일 버전을 1 올린다.
- 기존 삭제 API(`DELETE …?version=`)의 응답은 같다. `DELETE /api/schedules/{id}`만 `trash=false`를 더 받는다(기본 true). 본인 일정에만 적용되고 화면은 스스로 되돌려 지울 때만 붙인다. 초대 행 처리는 `2026-12-29-people-connect-design.md` 288-d를 따른다. 버전 충돌은 지금처럼 409이고 휴지통에 아무것도 넣지 않는다.

### 사진

| 요청 | 본문·응답 | 오류 |
|---|---|---|
| `GET /api/diaries/{id}/photos` | `[{id, width, height, sizeBytes, createdAt}]` 올린 순 | 404 다이어리 |
| `POST /api/diaries/{id}/photos` | multipart `file` → 사진 정보 | 400 형식·크기·5장·100 MiB, 404 |
| `GET /api/diaries/{id}/photos/{photoId}` | `image/jpeg` | 404 |
| `DELETE /api/diaries/{id}/photos/{photoId}` | 204 | 404 |
| `PUT /api/user/photo` | multipart `file` → `{photoId}` | 400 |
| `DELETE /api/user/photo` | 204(없어도 204) | |
| `GET /api/user/photo` | `image/jpeg` | 404(사진 없음) |
| `GET /api/share/people/{userId}/photo` | `image/jpeg` | 404(사진 없음·친구 아님·차단·닫힌 계정) |

- `GET /api/user/profile` 응답에 `photoId`(없으면 null)를 더한다. `GET /api/share/people/connected`의 항목에도 `photoId`를 더하되 `friend: true`이고 사진이 있을 때만 값이 있다.
- 그림 응답: `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`.
- 같은 다이어리에 저장 결과(SHA-256)가 같은 사진을 다시 올리면 새로 만들지 않고 있는 것을 돌려준다(응답을 못 받은 뒤 다시 시도).
- 업로드는 사용자 행과 다이어리 행을 잠그고 장수·합계를 확인한다. 동시에 올려도 한도를 넘지 않고, 같은 때의 다이어리 삭제와 섞이지 않는다.
- 사진은 다이어리 버전을 바꾸지 않는다. 글 저장 충돌과 서로 영향이 없다.
- 요청 크기 한도는 지금 값(10 MB/11 MB)을 그대로 쓴다.

## 7. 저장

```sql
CREATE TABLE IF NOT EXISTS trash_item (
    id VARCHAR(26) NOT NULL PRIMARY KEY,
    owner_id VARCHAR(36) NOT NULL,
    kind VARCHAR(40) NOT NULL,
    record_id VARCHAR(100) NOT NULL,
    title VARCHAR(200) NOT NULL,
    record_date VARCHAR(10) NULL,
    space_id VARCHAR(100) NULL,     -- 팀 결과물의 그룹
    payload LONGTEXT NULL,          -- TASK는 NULL
    version BIGINT NOT NULL,
    created_at VARCHAR(40) NOT NULL,
    deleted_at VARCHAR(40) NOT NULL,
    INDEX ix_trash_owner (owner_id, deleted_at),
    INDEX ix_trash_deleted (deleted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_photo (
    id VARCHAR(26) NOT NULL PRIMARY KEY,
    owner_id VARCHAR(36) NOT NULL,
    diary_id VARCHAR(100) NULL,     -- NULL이면 프로필 사진
    trash_id VARCHAR(26) NULL,      -- 다이어리가 휴지통에 있는 동안만
    width INT NOT NULL,
    height INT NOT NULL,
    size_bytes INT NOT NULL,
    sha256 CHAR(64) NOT NULL,
    content MEDIUMBLOB NOT NULL,
    created_at VARCHAR(40) NOT NULL,
    INDEX ix_photo_owner_diary (owner_id, diary_id),
    INDEX ix_photo_trash (trash_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
```

목록의 `title`·`record_date`는 옮길 때 아래에서 뽑는다. 제목은 200자까지 자른다. 비어 있으면 화면이 종류 이름을 보인다.

| kind | title | record_date |
|---|---|---|
| `SCHEDULE`, `ROUTINE_RECORD` | payload `title` | payload `startDate` |
| `DIARY`, `MEMO`, `DDAY`, `MONEY` | payload `title` | payload `date`(메모는 없을 수 있어 NULL) |
| `TASK` | `task.title` | `task.due`(없으면 NULL) |

(payload 필드는 `J/feature/FeatureType.java`, 할 일은 `J/task/TaskEntity.java:34,54`)

업무·경력의 `title`은 payload `title`(지원 기록은 `company`와 `title`, 문서 버전은 `label` 또는 문서 이름과 번호, 업무일지·양식은 빈 값), `record_date`는 업무일지의 날짜, 업무 기록의 `startDate`, 그 밖은 NULL이다. `payload`에는 본문과 딸린 것(이력, 하위 작업, 연결 행)을 함께 담는다. 팀 결과물의 그룹 ID는 `space_id`, `owner_id`는 지운 그룹장이다. 날짜 보고 양식의 `record_date`는 시작 날짜다.

- V28은 `portfolio_attachment`에 `trash_id VARCHAR(26) NULL`을 더한다.
- 정리 작업은 살아 있는 문서도 휴지통 항목도 없는 위키 수정 이력(`ID@버전`)을 지운다. `trash_item`이 없는 `trash_id` 첨부도 지운다.
- 업무일지 가져오기의 되돌리기가 지우는 일지는 휴지통에 넣지 않는다. 이용자가 지운 일지를 복원해도 그 날의 되돌리기 자료(`WORK_IMPORT_UNDO`)는 살아나지 않는다.

- `record_id`가 같은 휴지통 항목이 둘 이상일 수 있다(날짜 ID 다이어리를 두 번 지움). 그래서 기본 키는 따로 둔다.
- 되살릴 때는 `FeatureStore`에 ID·버전·만든 시각을 지정해 넣는 `restore` 메서드를 더한다. 지금 `create`는 버전 1로 넣는다(`J/feature/FeatureStore.java:40`).

보관·정리(`AccountPurge.scheduled`, 매일 04:40)
1. 만료 시계는 `trash_item.deleted_at` 하나다. 만료된 항목의 사진, 루틴 완료 이력, `trash_item` 행을 먼저 지운다.
2. `d_at`이 있고 `trash_item` 행이 없는 할 일을 하위 항목·담당자와 함께 지운다(`AccountPurge.TRASH`의 할 일 조건 변경). V28 전에 지운 할 일은 지금처럼 다음 정리에서 없어지고, 만료·완전 삭제 대상도 여기에 든다. `d_at`의 시각은 비교하지 않는다. 할 일이 이미 없는 `TASK` 항목은 지운다. 옛 `routine` 표 정리는 바꾸지 않는다.
3. 이미 파기한 계정(`users.purged_utc IS NOT NULL`, `J/auth/UserEntity.java:102`)에 남은 `trash_item`·`user_photo` 행을 지운다(되돌리기 뒤 다시 올린 경우 대비). `status='DELETED'`로 고르지 않는다. 관리자 삭제는 유예 동안 되돌릴 수 있다.
4. `trash_id`가 NULL인 다이어리 사진 중 같은 소유자·ID의 `DIARY` 기록이 없는 것을 지운다(되돌린 동안 옛 서버가 일기를 지운 경우).
5. 같은 소유자의 `ROUTINE_RECORD`에도 휴지통 `ROUTINE_RECORD` 항목에도 없는 루틴의 완료 이력(기록 ID `루틴ID@날짜`)을 지운다. 정리 대상은 삭제 시점과 상관없이 주인 없는 이력 전부다.

계정 삭제: `AccountPurge`의 `OWNED`에 `trash_item`, `user_photo`를 더한다. 탈퇴 유예 30일 동안은 그대로 남는다.

내려받기·백업: DEC-301. `BackupService`는 `EXCLUDED`에 한 항목을 더하고, 검사에서 지금 목록도 받아들이게 상수를 하나 더 남긴다(`BackupService.java:136`). 백업 복원은 새 ID를 주므로 휴지통 항목과 겹치지 않는다. 새 서버가 만든 백업 파일은 제외 목록이 달라 옛 서버가 거절한다.

개인정보 문구(`LegalDocument.vue`, 문구는 사용자 승인 필요)
- 수집 항목: "프로필 사진·다이어리 사진(이용자가 올린 경우)"을 더한다. 공개 범위에는 "프로필 사진은 친구 관계인 이용자의 프로필 창에 보입니다."를 더한다.
- v2.6 개정 이력(`LegalDocument.vue:185`)의 "프로필 사진 삭제"를 문구에서 뺀다(새 판이면 새 이력 줄에 추가를 적는다).
- 146줄 문장을 바꾼다: "이용자가 지운 일정·할 일·루틴·다이어리·메모·D-Day·가계부와 업무·경력 자료는 휴지통에 30일 보관한 뒤 늦어도 다음 날까지 지웁니다. 휴지통에서 바로 완전히 지울 수 있습니다. 직접 지운 사진과 그 밖의 기록은 늦어도 다음 날까지 지웁니다. 지운 경력의…"(뒤 문장 유지).
- 판: 배포일이 v2.6 시행일(2027-01-01) 전이고 v2.6 동의를 받은 운영 계정이 없으면 v2.6 본문에 넣는다. 그 밖에는 새 판·시행일을 사용자가 정하고 `LegalEdition`, 사전, 판 문자열 시험을 함께 고친다. 판은 한 번만 올린다.

## 8. 고칠 파일, 시험, 수용 기준, 배포

### 고칠 파일

| 영역 | 파일 |
|---|---|
| DB | `db/workspace/V28__trash_and_photo.sql`(새), `docs/database/current-database.md` |
| 휴지통 서버 | `J/records/TrashService.java`·`TrashController.java`(새), `RecordService.java`, `RecordLinks.java`, `ScheduleController.java`, `J/task/TaskService.java`, `J/feature/FeatureStore.java` |
| 업무·경력 서버 | `J/work/WorkService.java`, `WorkLogService.java`, `PortfolioAttachmentService.java`, `PortfolioLinkController.java`, `J/career/CareerService.java`, `DocumentVersions.java`, `J/social/TeamResultService.java`, `SocialService.java` |
| 업무·경력 화면 | 삭제 창: `views/work/`(`CareerDocsView`, `WbsView`, `WorkWikiView`), `views/career/`, `components/WorkRecords.vue`, `components/share/TeamResults.vue`, `components/worklog/logEditor.mjs`, `features/career/portfolioBundles.mjs`, 보고 양식 되돌리기 창, `components/CareerHistoryPanel.vue` |
| 사진 서버 | `J/records/PhotoService.java`·`PhotoController.java`(새), `J/common/SafeImage.java`, `J/operations/SettingsService.java`(profile의 `photoId`), `J/social/ConnectedPeople.java`(people-connect가 만든 것에 `photoId`) |
| 정리·백업 | `J/operations/AccountPurge.java`, `BackupService.java` |
| 휴지통 화면 | `FE/views/trash/TrashView.vue`, `FE/features/records/trashClient.mjs`(새), `deleteNotice.mjs`, `failedSaves.mjs`, `recordClient.mjs`·`syncedCollection.mjs`·`scheduleStore.mjs`(`trash=false`), 개인 7종의 삭제 확인 창(`EventListView`, `TaskDetailView`, `RoutineListView`, `MemoInboxView`, `DdayManageView`, `DdayDetailView`, `MoneyLogView`) |
| 사진 화면 | `FE/features/records/photoClient.mjs`(새: 줄이기·올리기·받기), `views/diary/DiaryEntryView.vue`(사진, 삭제 버튼), `components/account/AccountProfile.vue`, `components/ProfileModal.vue` |
| 공통 | `FE/features/i18n/dictionary.mjs`, `components/LegalDocument.vue`, `frontend/scripts/frontend-api-contract.mjs`, `docs/api/`, `docs/policy/personal-data-inventory.md`(96줄), 사용자 매뉴얼·기능 목록의 시연 표기 |

`personas.mjs`는 새 화면 주소가 없어 고치지 않는다. 관리자 앱에는 더하는 것이 없다.

### 깨질 수 있는 기존 시험
- `frontend/tests/account-profile.test.mjs:188` — "사진 변경" 비활성을 확인한다.
- `frontend/tests/selection-aria-pressed-filters.test.mjs:41` — 휴지통 필터 종류가 4개다.
- `confirm-personal`, `failed-saves`, `conflict-save-delete`, `tb-overlays` 등 삭제 창의 설명·본문 모양을 보는 시험.
- `backend/src/test/java/kr/timebar/diary/account/WithdrawalHttpTest.java:258-264` — `d_at`만 채운 할 일이 정리에서 지워지는지 본다. 정리 2로 그대로 통과해야 한다.
- `confirm-work` 등 업무·경력 삭제 창과 업무일지 삭제 창("되돌릴 수 없어요")을 보는 시험, `PortfolioAttachmentPublicTest`·`FeatureHttpTest`의 삭제 뒤 상태.
- `i18n-dictionary.test.mjs`(새 문구), API 계약 검사, `backup.test.mjs`와 서버 백업 시험(제외 목록).

### 새 시험
- 서버: 7종 삭제 → 목록 → 복원 왕복(ID·버전·내용), 날짜 다이어리 409, 404·만료, 남의 항목 404, `trash=false`, 내부 삭제는 휴지통에 안 감, 정리 작업(29일 남김·31일 지움), 탈퇴 파기 뒤 두 표가 빔, 관리자 삭제 → 정리 → 되돌리기 뒤에도 휴지통·사진 유지, 일기 없는 사진과 주인 없는 루틴 완료 이력만 정리됨(휴지통 루틴의 이력은 남음).
- 서버 사진: 위장 형식·초과 크기·초과 화소·6번째 장·합계 초과 400, 저장 결과에 EXIF 없음, 다이어리 휴지통·복원·완전 삭제를 따라감, 같은 날짜의 새 다이어리에 옛 사진이 안 보임, 다른 계정의 다이어리 사진 404, 같은 사진 재전송은 한 장, 휴지통 사진은 5장에 안 셈, 이전 제외 목록 백업 복원.
- 업무·경력: 종류마다 삭제 → 복원 왕복, 업무일지 이력 동반, WBS 하위 묶음(하위 버전·만든 시각 유지, 맨 위만 +1), 크기 한도를 넘는 기록 복원, 보고 양식 4종 ID, 409 사유별(같은 날 일지·개수 한도·그룹 권한·휴지통의 제출 버전), ID를 다시 쓴 새 버전에는 연결 안 됨, 휴지통 활동의 `activityIds` 유지, 휴지통 버전이 있을 때 새 버전 번호, 복원한 포트폴리오가 기존 공개 링크에 안 보이고 첨부 공개가 꺼짐, 휴지통 첨부는 목록·내려받기·공개·공개 설정·삭제에서 404이고 합계에 셈, 그룹 삭제 뒤 팀 결과물 휴지통 항목 없음, 가져오기 되돌리기는 휴지통에 안 감.
- 화면: 휴지통 상태·포커스, 서버 저장일 때만 새 삭제 문구, 사진 일부 실패 뒤 다시 시도(저장 때의 다이어리 ID), 다이어리·계정 전환 때 저장 전 사진 비움, 프로필 창의 늦은 응답 버림과 URL 해제.

### 수용 기준
1. 로그인해 일정·할 일·루틴·다이어리·메모·D-Day·가계부와 업무·경력 자료를 지우면 휴지통에 남은 날과 함께 보인다.
2. 복원하면 원래 화면에 같은 내용으로 나타나고, 루틴의 완료 이력과 할 일의 하위 항목도 보인다.
3. 지운 지 30일이 지난 항목은 보이지 않고 복원할 수 없다.
4. 완전 삭제·비우기 뒤에는 어느 화면·API에서도 그 기록과 사진을 받을 수 없다.
5. 다이어리에 올린 사진이 다른 브라우저에서 같은 계정으로 보인다. 다른 계정은 404다.
6. 위치 정보가 든 사진을 올려도 내려받은 파일에 메타데이터가 없다.
7. 프로필 사진을 올리면 설정 화면과 친구가 연 프로필 창에 보이고, 지우면 첫 글자로 돌아온다. 친구가 아니거나 차단한 사이면 404다.
8. 로그인하지 않으면 휴지통 예시와 사진 저장이 나타나지 않는다.
9. 320px에서 휴지통·다이어리·프로필에 가로 넘침이 없다(필터 칩 줄 제외).
10. 경력을 완전 삭제하거나 비워도 그 경력의 변경 이력은 남고, '변경 이력 지우기'로 없앤다. 비우기 확인 창이 그렇게 알린다.

### 배포·되돌리기
- 배포: 서버(V28) 먼저, 그다음 웹·앱. 그 사이 옛 화면의 삭제도 휴지통에 들어가지만 문구는 "되돌릴 수 없어요"로 남고, 일정 나누기를 되돌린 일정이 휴지통에 보일 수 있다.
- 되돌리기
  1. DB를 백업한다.
  2. 옛 서버를 올리기 전에 `app.withdrawal.purge-cron`을 `-`(환경변수 `APP_WITHDRAWAL_PURGE_CRON=-`)로 두어 정리 작업을 끈다(`J/operations/AccountPurge.java:84`). 켜 두면 옛 서버가 휴지통의 할 일을 다음 04:40에 지운다. 배포 설정이 이 값을 서버까지 전달하는지 확인한다.
  3. 끈 동안에는 탈퇴 계정 파기도 멈추므로 파기 기한 안에 새 서버를 다시 올리고 값을 되돌린다.
  - 표는 남긴다. 옛 서버는 새 표의 보관 기간·계정 삭제를 처리하지 않고, 새 서버가 만든 백업 파일을 거절한다. 다시 올리면 7절 정리 3~5가 남은 것을 지운다.

## 9. 남은 확인

- 공개 링크 닫기는 휴지통에 넣지 않았다. 닫은 링크를 되살리면 다시 공개되기 때문이다. 작업자 판단(사용자 검토 전): 지금처럼 바로 닫는다. 다른 안은 설정만 휴지통에 두고 닫힌 상태로 복원하는 것이다.
- `eclipse-temurin:17-jre-alpine`의 `ImageIO` JPEG 읽기·쓰기와 2000만 화소 메모리(DEC-264 설계와 같은 확인).
- Android·iOS 웹뷰와 Electron의 파일 선택, `createImageBitmap` 방향 반영, iOS HEIC 처리.
- 100 MiB 한도에서 DB 백업 크기와 `scripts/deploy/backup.sh` 시간.
- v2.6 동의를 받은 운영 계정이 있는지, 새 문구의 사용자 승인.
