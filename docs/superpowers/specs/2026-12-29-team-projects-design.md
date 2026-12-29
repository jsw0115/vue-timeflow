# 팀 프로젝트·기여 기록 설계

## 1. 상태

- 작성일 2026-12-29. 상태: 작업자 설계, 사용자 검토 전. 기준 커밋 `7c2e353f`.
- 관련: REQ-F30·F31, FD-91·92, PR-28. 결정 DEC-401~406. Flyway **V40**(실제 번호는 구현 때의 다음 빈 번호).
- 의존: `2026-12-29-gap-followups-design.md`(프로필 사진), `-photo-trash-`(휴지통), `-settings-persistence-`(알림 받기). 앞 작업이 없으면 그 부분만 뺀다.

## 2. 의도·목표·제외

함께 일한 사람들이 누가 어떤 직무로 무엇을 맡았는지 적고, 각자의 기여를 근거와 함께 남기고 팀이 확인한다. 평가·순위 도구가 아니다.

| 차수 | 범위 |
|---|---|
| **1차** | 공유 그룹에 프로젝트 켜기, 직무 이름, 팀 작업, 기여 기록·팀 확인, 내 기여 기록·내려받기. 팀원은 지금의 이메일 초대와 **링크 모집**(신청·방장 승인, 8절). 공동 자료는 지금의 그룹 파일 공유와 팀 결과물 |
| 뒤 | 공개 모집 목록, 프로젝트 전용 파일 정리·채팅, 세부 권한, 방장 넘기기, 개인 WBS·실적 연결, 기여를 포트폴리오로 가져오기와 그 공개 승인 |

제외: 점수·비율·순위·멤버별 건수, AI 분석, 메일·푸시. GitHub 자동 수집은 외부 서비스라 **조건 필요**다(사용자가 PR·Issue 주소를 직접 붙이는 것은 링크 근거로 된다).

## 3. 지금 상태(코드 확인)

- 그룹·커뮤니티는 `feature_record`의 공간과 `feature_member` 멤버십이다(`BE/feature/FeatureType.java:68`, `db/workspace/V6__frontend_feature_records.sql`). `BE` = `backend/src/main/java/kr/timebar/diary`.
- 초대·내보내기·차단·탈퇴 정리·방장 승계가 있다(`BE/social/SocialService.java:55,98,122,131,257,267`). 그룹 방장은 그룹 삭제로만 나간다. 방장이 차단하면 상대는 그 그룹에서 빠진다.
- 초대 역할은 `viewer`/`editor`이고 팀 결과물은 둘을 구분하지 않는다(DEC-117).
- 그룹 파일 공유가 있다. `ACTIVE` 멤버가 올리고 받으며, 올린 사람만 지우고, 차단한 사이에는 보이지 않는다. 업무·경력 영역 파일은 공유할 수 없다(`BE/records/AttachmentController.java:26-75`, `frontend/src/views/share/SharedFilesView.vue`).
- 팀 결과물은 `owner_id`가 그룹 ID인 기록이고, 쓰기는 그룹 행을 먼저 잠근다(`BE/social/TeamResultService.java:88`).
- WBS는 계정별 개인 자료다(`BE/feature/FeatureType.java:24`, `BE/work/WorkService.java`). 그룹이 함께 쓰는 작업은 없다.
- 계정 내려받기는 `owner_id`가 본인인 기록을 담는다(`BE/operations/SettingsService.java:182`).
- 화면은 그룹 상세 `/share/groups/:id` 한 장에 있다(`frontend/src/views/share/GroupDetailView.vue`).

## 4. 검토한 방식

| 방식 | 장단점 | 판단 |
|---|---|---|
| A. 공유 그룹에 프로젝트를 켬 | 초대·차단·승계·팀 결과물을 그대로 씀. 기본 일정 공개 범위가 "공유 안 함"이라 일정을 내지 않아도 됨 | **선택** |
| B. 커뮤니티를 넓힘 | 신청·승인·정원이 있음. 그러나 `docs/design/09` 8절이 커뮤니티 회원과 프로젝트 멤버를 다른 멤버십으로 정함 | 버림 |
| C. 새 `PROJECT` 공간 | 모델이 깨끗함. 초대·차단·탈퇴·승계를 다시 만들어야 함 | 버림 |

기여 저장: 그룹별·작성자별로 읽고, 그룹이 사라져도 작성자에게 남아야 하므로 **전용 표(V40)**를 쓴다. 팀 작업과 프로젝트 정보는 그룹과 함께 없어지므로 기존 `feature_record`를 쓴다.

## 5. 결정

### 사용자 결정(앞서 정한 것)

DEC-07(점수보다 근거·팀 확인), DEC-46(탈퇴 자료는 유예 뒤 삭제), DEC-47(원천을 지워도 '지운 기록' 표시), DEC-48(나간 팀원의 기여는 남고 남은 팀원은 못 고치며 본인이 이름을 '전 멤버'로 가림). 2026-12-29 설계 범위(로드맵 포함), 프로필 사진 공개, 업무·경력 자료의 휴지통. **방장은 다른 사람의 기여 기록을 팀 화면에서 내릴 수 있고, 작성자의 '내 기여 기록'에는 남는다(2026-12-29). 링크로 팀원 모집을 1차에 넣는다(REQ-F30, 2026-12-29).**

### 작업자 판단(사용자 검토 전)

| 번호 | 결정 |
|---|---|
| DEC-401 | 팀 프로젝트 = 공유 그룹 + 프로젝트 정보. 방장이 그룹 상세에서 켠다. 그룹 하나에 하나이고 1차에는 끄기가 없으며 상태 `진행`/`끝남`만 바꾼다 |
| DEC-402 | 1차 팀원은 이메일 초대와 링크 모집(8절)으로 들인다. 모집은 링크 전용이고 공개 목록이 없으며, 신청은 멤버십 행을 만들지 않는다 |
| DEC-403 | 직무 이름은 표시일 뿐 권한이 아니다. 권한은 방장/멤버 둘이다. 팀 작업은 개인 WBS와 따로 둔 납작한 목록이다 |
| DEC-404 | 기여는 본인만 쓰고 다른 멤버가 '확인'한다. 방장은 내리기만 한다(5.5). 점수·순위·집계가 없다 |
| DEC-405 | 그룹 접근은 읽는 순간의 `ACTIVE` 멤버 행으로 판정한다. 기여는 나감·그룹 삭제에도 남고 계정 파기 때 지운다. 나간 본인도 팀에 남은 자기 기록은 고치거나 지우지 못한다(DEC-48은 '남은 팀원'과 '이름 가리기'까지만 정했다) |
| DEC-406 | 1차 기여는 공개 링크에 싣지 않는다. 내려받기는 자기 기록만이다 |

### 5.1 직무·작업(DEC-403)

- 상태 `끝남`은 표시만 한다. 작업·기여·확인은 계속할 수 있다(마무리 뒤 정리를 막지 않는다).
- 공동 자료: 프로젝트 화면에 '그룹 파일' 링크를 둔다. 새 저장은 없다. 나가면 남의 파일을 받지 못하고, 그룹을 지운 뒤에는 올린 사람에게만 남는다.

- 직무 이름: 30자, 자유 입력. 본인 것은 본인, 남의 것은 방장이 바꾼다. 비우면 표시하지 않는다.
- 팀 작업: 제목(100자), 메모(2000자), 담당 1명 또는 없음, 상태 `할 일`/`하는 중`/`끝남`, 마감일(선택). 그룹당 200개.
- 모든 멤버(`ACTIVE` 행)가 만들고 고친다(`viewer` 포함, DEC-117과 같음). 삭제는 만든 사람과 방장이다.
- 담당은 요청자와 서로 차단하지 않은 활성 멤버(5.3)만 고른다. 이 검사는 담당 값이 바뀔 때만 한다. 수정 요청에 `assigneeId` 칸이 없으면 유지하고 `null`이면 비운다. 화면은 담당을 바꿨을 때만 칸을 보낸다.
- 작업 응답에는 만든 사람 ID가 없고 삭제 가능 여부 `canDelete`만 있다. 담당은 상태값 `assignee`(`MEMBER`·`OTHER`·`NONE`)로 알리고 `assigneeId`는 `MEMBER`일 때만 싣는다. 서로 차단한 담당은 `OTHER`("다른 멤버"), 활성 멤버가 아닌 담당은 `NONE`("담당 없음")이다. 저장값은 고치지 않아 다시 활성 멤버가 되면 되살아난다.
- 개인 할 일·WBS·캘린더에 자동으로 복사하지 않는다.

### 5.2 기여와 근거(DEC-404)

- 칸: 활동 종류(기획·설계·개발·코드 리뷰·테스트·문서·운영), 제목(100자), 내가 한 일(2000자), 날짜, 근거.
- 근거 세 가지. 하나도 없어도 저장하고 "설명만"이라고 적는다. 부정적인 표시는 하지 않는다.

| 근거 | 저장 | 원본이 지워지면 |
|---|---|---|
| 팀 작업(10개) | ID와 저장 때의 제목 | 제목 + "지운 기록"(DEC-47) |
| 팀 결과물(10개) | ID와 저장 때의 제목 | 같음 |
| 링크(10개, http/https) | 입력한 주소. 서버가 열어 보지 않음 | 해당 없음 |

- 본인 기록과 팀 확인을 나눠 보인다. 확인은 작성자가 아닌 멤버(`ACTIVE` 행)가 누르고 자기 것만 취소한다.
- 확인 요청은 본 `version`을 보낸다. 다르면 409. 작성자가 고치면 확인이 모두 풀리고, 저장 전에 화면이 알린다.
- 확인하지 않은 기록을 "거절"이나 "미흡"으로 보이지 않는다. 반대 버튼은 없다.
- 목록은 날짜 최신 순이다. 멤버별 합계·정렬·비교를 화면과 API에 두지 않는다.
- 남의 기록은 방장도 고치거나 지우지 못한다. 팀 화면에서 내리는 것만 한다(5.5).
- 그룹당 작성자 한 명에 100개.

### 5.3 권한

접근 권한의 "멤버"는 멤버 행이 `ACTIVE`인 사람이다. 초대 중(`INVITED`)은 아래를 읽지 못한다.

팀에 보이는 **활성 멤버**는 행이 `ACTIVE`이고, 로그인할 수 있는 상태이며, 탈퇴 신청 중이 아닌 계정이다. 담당 선택, 이름 표시, 배정 알림은 이 기준이다. 탈퇴 유예 중인 본인의 이용은 지금과 같다.

| 행동 | 방장 | 멤버 | 나간·내보낸 사람 |
|---|---|---|---|
| 프로젝트 켜기·정보 수정 | 예 | 아니요 | 아니요 |
| 프로젝트·작업·직무·기여 보기 | 예 | 예 | 아니요 |
| 작업 만들기·고치기 | 예 | 예 | 아니요 |
| 작업 삭제 | 예 | 만든 것만 | 아니요 |
| 기여 쓰기·고치기·삭제 | 자기 것 | 자기 것 | 아니요 |
| 기여 확인 | 남의 것 | 남의 것 | 아니요 |
| 기여를 팀 화면에서 내리기 | 남의 것 | 아니요 | 아니요 |
| 내 기여 보기·내려받기 | 예 | 예 | **자기 것만** |
| 내 이름 가리기 | — | — | 예 |
| 모집 열기·끄기, 신청 승인·반려 | 예 | 아니요 | 아니요 |

멤버가 아닌 로그인 사용자는 링크로 모집 내용을 보고 신청·취소만 한다(8절).

### 5.4 나감·강퇴·차단·삭제·탈퇴(DEC-405)

| 상황 | 동작 |
|---|---|
| 나감·강퇴 | 그룹 경로는 바로 403. 기여와 받은 확인은 남는다. 본인은 '내 기여 기록'에서 자기 글, 저장 때의 그룹 이름·근거 제목, 확인 수(이름 없음)만 본다. 지금의 팀 자료는 읽지 않는다 |
| 이름 가리기 | 나간 뒤 그룹 단위로 켜고 끈다. 팀에는 "전 멤버"로 보이고 계정 ID·직무·사진을 응답에서 뺀다. 확인은 풀리지 않는다. 본문에 적은 이름은 가려지지 않는다고 알린다. 가리기를 켠 그룹에서 새로 쓰거나 휴지통에서 되살린 기록도 `masked=true`로 저장한다. 그룹에 남은 기록이 하나도 없으면 새 기록은 가리지 않은 상태로 시작하고, 되살린 기록은 지울 때의 값을 따른다 |
| 확인한 사람이 나감 | 확인 수에는 남고 이름은 "전 멤버" |
| 나간 뒤 자기 기록 | 팀에 남고 본인도 지우지 못한다(작업자 판단). 나가기·내보내기 확인 창에 적는다. 내려간 기록은 지울 수 있다(5.5) |
| 다시 초대·모집 승인 | 예전 기여를 다시 고치고 지울 수 있고 담당 작업이 되살아난다. 가리기는 멤버 행이 `ACTIVE`인 동안 적용하지 않으므로 이름이 다시 보인다(수락 전에 알린다). 다시 나가면 켜 둔 가리기가 적용된다. 모집 화면도 신청 전에 알린다 |
| 서로 차단(둘 다 멤버) | 상대의 기여는 서로 목록에서 빠지고 확인도 못 한다. 상대의 확인은 수에만 센다. 상대가 담당인 작업은 남기되 "다른 멤버"(이름·사진 없음)로 보인다. 배정 알림은 가지 않는다 |
| 방장이 차단 | 지금처럼 그룹에서 빠지고 나감 규칙을 따른다 |
| 탈퇴 유예 30일 | 팀에는 "전 멤버"(계정 ID·직무·사진 없음), 담당으로 고를 수 없음. 되돌리면 원래대로. 관리자가 삭제해 파기를 기다리는 계정도 같음 |
| 정지 계정 | 담당으로 고를 수 없고 담당은 `NONE`. 기여·확인의 이름은 그대로이고 사진은 없음(정지 사실을 팀에 따로 표시하지 않음). 해제하면 원래대로 |
| 계정 파기 | 그 사람의 기여와 거기 받은 확인, 그 사람이 누른 확인을 지운다. 작업의 담당·만든 사람 값을 비운다(DEC-46) |
| 방장 승계(탈퇴) | 지금 규칙 그대로. 프로젝트는 유지 |
| 그룹 삭제 | 프로젝트 정보·작업·직무를 지운다. 기여와 확인은 작성자의 '내 기여 기록'에 남고 "삭제된 그룹"으로 보인다. 이때는 작성자가 지울 수 있다 |

삭제 확인 창: "프로젝트 작업과 직무가 지워져요. 각자 쓴 기여 기록은 쓴 사람에게 남아요."

이 판정은 멤버 행이 사라지는 모든 경로(내보내기, 방장의 차단, 탈퇴 정리, 그룹 삭제)에 똑같이 적용된다.

### 5.5 팀 화면에서 내리기(DEC-404)

사용자 결정은 '방장이 내릴 수 있고 작성자에게 남는다'까지다. 아래 세부는 **작업자 판단(사용자 검토 전)**이다.

| 항목 | 규칙 |
|---|---|
| 팀 화면 | 작성자를 포함한 누구의 기여 목록에도 나오지 않는다. 확인·확인 취소는 404 |
| 다시 올리기 | 1차에는 방장도 작성자도 못 한다. 작성자는 새 기록을 쓸 수 있다. 내려간 기록도 100개 상한에 센다 |
| 알림 | 작성자에게 한 번 보낸다(분류 `공유`, `shareNotices`, 이동 '내 기여 기록'). 누가 내렸는지와 사유는 적지 않는다. 사유 칸은 없다 |
| 작성자 | '내 기여 기록'에 "팀에서 내려감"으로 보인다. 고치지 못하고, 나간 뒤에도 지울 수 있다 |
| 팀 확인 | 받은 확인은 지우지 않는다. 작성자에게 확인 수만 보인다 |
| 휴지통 | 내려간 기록을 지웠다가 되살려도 내려간 상태 그대로다. 멤버가 아니어도 되살릴 수 있다 |
| 차단 사이 | 차단 사이의 작성자 기록은 빠진다. 단 방장에게는 `{id, version, createdAt, blocked: true}`만 담아 보낸다. 화면에는 "차단한 사이의 기록"과 날짜, "내리기"만 보인다. 차단으로 내리기를 피할 수 없게 한다 |
| 방장이 바뀜·그룹 삭제 | 내려간 상태는 유지된다. 그룹을 지운 뒤에는 다른 기록과 같다 |

## 6. 화면

- 그룹 상세: 카드 "팀 프로젝트". 켜기 전 방장에게만 "팀 프로젝트로 쓰기" 버튼(확인 창: 1차에는 끌 수 없음). 켠 뒤에는 요약·기간·상태와 "열기". 멤버 행에 직무 이름을 더한다.
- `/share/groups/:id/project`: 머리(그룹 이름, 요약, 기간, 상태, '그룹 파일' 링크) + `TbTabs` `작업` / `기여` / `직무`.
- `/share/contributions` "내 기여 기록": 그룹별 묶음, 이름 가리기, "내려받기". 그룹 목록 `/share/groups`에서 링크로 간다(나간 뒤에도).

```text
[프로젝트 이름]  진행 · 09.01–12.20
( 작업 | 기여 | 직무 )                         [+ 기여 쓰기]
┌ 테스트 · 12.03   민지 (QA)
│ 결제 화면 회귀 시험 정리
│ 근거: 작업 "회귀 시험" · 링크 2
└ 팀 확인 2명: 준호, 전 멤버            [확인] [내리기]
```

"내리기"는 방장에게 남의 기록에만 보인다. `tbConfirm`으로 묻고, 390·320px에서는 "확인" 아래로 내려간다. 끝나면 목록에서 빠지고 `aria-live`로 "팀 화면에서 내렸어요."를 알린다.

| 상태 | 표시 |
|---|---|
| 로딩 | "프로젝트를 불러오는 중이에요." |
| 빈 작업 | "아직 작업이 없어요. 할 일을 하나 적어 나눠 보세요." |
| 빈 기여 | "아직 기여 기록이 없어요. 내가 한 일을 근거와 함께 남겨 보세요." |
| 오류 | 기존 `shareErrorText` + 다시 시도. 입력은 남긴다 |
| 권한 없음 | "이 그룹의 멤버만 볼 수 있어요." + 내 기여 기록 링크 |
| 비로그인 | 기존 `ShareSignIn`. 예시 자료를 만들지 않는다 |
| 409 | "그사이 내용이 바뀌었어요. 다시 읽고 확인해 주세요." |

- 키보드: 탭은 `TbTabs`(`role=tab`, 내용 패널 전환), 쓰기는 `TbModal`(초점 가두기·Esc·복귀), 삭제는 `tbConfirm`. 상태 변경은 `select`이고 끌어 옮기기는 없다. 확인 버튼 이름은 "{제목} 확인", 눌림은 `aria-pressed`.
- 390·320px: 표 없이 카드 한 열. 버튼은 본문 아래로 내려가고 터치 대상 44px, 긴 링크는 줄바꿈해 가로 스크롤이 없게 한다.
- 상태는 색만으로 나타내지 않는다. 신호색은 쓰지 않는다(`DESIGN.md`). 사람 옆에는 `PersonAvatar`를 쓴다.

문구(`dictionary.mjs`에 더한다).

| 한국어 | English |
|---|---|
| 팀 프로젝트 / 팀 프로젝트로 쓰기 | Team project / Use as a team project |
| 작업 / 기여 / 직무 | Tasks / Contributions / Roles |
| 할 일 / 하는 중 / 끝남 | To do / Doing / Done |
| 기획 / 설계 / 개발 / 코드 리뷰 / 테스트 / 문서 / 운영 | Planning / Design / Development / Code review / Testing / Docs / Operations |
| 확인 / 확인 취소 / 팀 확인 {n}명 | Confirm / Undo confirm / Confirmed by {n} |
| 설명만 / 지운 기록 | Description only / Deleted record |
| 전 멤버 / 다른 멤버 / 삭제된 그룹 | Former member / Another member / Deleted group |
| 고치면 받은 확인이 모두 풀려요. | Editing clears all confirmations. |
| 이름 가리기. 본문에 적은 이름은 가려지지 않아요. | Hide my name. Names typed in the text stay. |
| 프로젝트를 불러오는 중이에요. | Loading the project. |
| 아직 작업이 없어요. 할 일을 하나 적어 나눠 보세요. | No tasks yet. Add one and share the work. |
| 아직 기여 기록이 없어요. 내가 한 일을 근거와 함께 남겨 보세요. | No contributions yet. Record what you did, with evidence. |
| 이 그룹의 멤버만 볼 수 있어요. | Only members of this group can see this. |
| 그사이 내용이 바뀌었어요. 다시 읽고 확인해 주세요. | This changed in the meantime. Reload and check again. |
| 내 기여 기록 / 내려받기 / 그룹 파일 | My contributions / Download / Group files |
| 1차에는 팀 프로젝트를 끌 수 없어요. | You can't turn the team project off yet. |
| 내리기 / 팀에서 내려감 / 팀 화면에서 내렸어요. | Remove from team / Removed from team / Removed from the team view. |
| 이 기록을 팀 화면에서 내릴까요? 작성자의 내 기여 기록에는 남아요. 다시 올릴 수 없어요. | Remove this from the team view? The author keeps it in My contributions. You can't put it back. |
| 차단한 사이의 기록 | Record from a blocked member |
| ‘{project}’의 내 기여 ‘{title}’이(가) 팀 화면에서 내려갔어요. | Your contribution ‘{title}’ was removed from the ‘{project}’ team view. |
| 나가도 내가 쓴 기여 기록은 팀에 남고 지울 수 없어요. 내 기여 기록에서 이름을 가릴 수 있어요. | Your contributions stay with the team and can't be deleted after you leave. You can hide your name in My contributions. |
| 그 멤버가 쓴 기여 기록은 남아요. | Their contributions stay. |
| 프로젝트 작업과 직무가 지워져요. 각자 쓴 기여 기록은 쓴 사람에게 남아요. | Project tasks and roles will be deleted. Each person keeps their own contributions. |
| 다시 들어오면 가린 이름이 팀에 다시 보여요. | If you rejoin, the team will see your name again. |
| ‘{project}’의 작업 ‘{task}’을(를) 맡게 됐어요. | You were assigned ‘{task}’ in ‘{project}’. |

## 7. API

`G` = `/api/share/groups/{id}`. 모두 로그인 필요. 그룹 경로는 `ACTIVE` 멤버가 아니면 403, 프로젝트를 켜지 않았으면 404. 쓰기는 그룹 행을 잠근 뒤 권한·개수·차단을 확인한다.

| 메서드 | 경로 | 내용·오류 |
|---|---|---|
| GET·PUT | `G/project` | PUT은 방장. `{summary, startDate?, endDate?, status, version?}`, 처음이면 `version` 없이 만듦 |
| PUT | `G/members/{memberId}/project-role` | `{label}`. 본인 또는 방장 |
| GET·POST | `G/tasks` | 응답 칸은 5.1. 200개 초과 409 |
| PUT·DELETE | `G/tasks/{taskId}` | `version` 필수. `assigneeId` 규칙은 5.1. 삭제 권한 403 |
| GET·POST | `G/contributions?page&size` | 차단 사이의 작성자 기록은 빠진다. 단 방장에게는 `{id, version, createdAt, blocked: true}`만 담아 보낸다. 100개 초과 409 |
| PUT·DELETE | `G/contributions/{cid}` | 작성자만, `version` 필수. 내려간 기록은 409(삭제는 아래 경로) |
| PUT | `G/contributions/{cid}/confirmation` | `{version}`. 기여 행을 `FOR UPDATE`로 읽고 처리. 자기 것 400, 차단·없음 404, 버전 409. 이미 확인했으면 200 |
| DELETE | `G/contributions/{cid}/confirmation` | 자기 확인만. 없어도 204 |
| PUT | `G/contributions/{cid}/hidden` | 방장만(403). `{version}`. 자기 것 400, 버전 409, 이미 내려갔으면 200 |
| GET | `/api/share/contributions/mine` | 본인이 쓴 것 전부, 그룹과 무관. `hiddenAt` 포함 |
| PUT | `/api/share/contributions/mask` | `{groupId, masked}`. 그 그룹의 내 기록 전부. 멤버 행이 `ACTIVE`면 409 |
| DELETE | `/api/share/contributions/{cid}?version=` | 본인 것. 그룹이 삭제됐거나 내려간 기록만 |

- 남의 것·없는 것은 404. 서버가 정하는 값(작성자, 근거 제목, 그룹 이름, 만든 사람)은 요청에서 받지 않는다. 새로 더하는 근거 ID는 같은 그룹의 것만 받는다. 그 기록에 이미 저장된 근거 ID는 원본이 없어도 저장된 제목 그대로 받는다. 기여를 지우면 확인도 함께 지운다. `group_title`은 그룹 이름의 앞 200자까지 담는다.
- 제목·본문·메모·직무·요약은 `BlockedWords` 검사를 지난다. 커뮤니티 제재는 그룹에 적용하지 않는다(DEC-278).
- 알림: 남에게 작업을 배정하면 담당자에게 한 번(분류 `공유`, `shareNotices`, 이동 프로젝트 화면). 그 밖의 알림은 없다.
- 계약 검사(`frontend/scripts/frontend-api-contract.mjs`)와 `docs/api`를 함께 고친다.

## 8. 링크 모집(DEC-402, 1차)

1차에 넣는 것은 사용자 결정이다. 아래 값과 규칙은 **작업자 판단(사용자 검토 전)**이다. 새 표·열이 없어 V40에 더할 것은 없다.

### 8.1 링크와 저장(`feature_record`)

| 종류 | owner_id / record_id | 칸 |
|---|---|---|
| `TEAM_RECRUIT` | SYSTEM / 링크 값 | groupId, roles(직무 30자, 1~10줄), intro(1000자), capacity(2~50), expiresAt |
| `TEAM_APPLICATION` | 그룹 ID / 지원자 ID | role, message(500자), status `PENDING`·`REJECTED`·`CANCELLED`, appliedAt, decidedAt |

- 링크 값은 암호용 난수 128비트다. 그룹 ID나 시각에서 만들지 않는다. 주소는 `/share/recruit/{code}`.
- 발급: 프로젝트를 켠 그룹의 방장. 그룹당 하나다.
- 만료: 필수. 기본 14일, 최대 90일. 방장이 늘리거나 줄여도 링크 값은 같다. 만료되면 링크는 404이고 대기 신청은 계속 처리할 수 있다.
- 끄기: 모집 기록을 지우고 대기 신청을 반려한다. 다시 열면 새 값이라 옛 링크는 열리지 않는다.
- 방장이 바뀌면 링크는 유지되고 새 방장이 관리한다. 프로젝트 상태 `끝남`은 모집에 영향이 없다.
- 인원 상한 `capacity`는 `ACTIVE` 멤버 행 수(유예·정지 포함)에 대한 승인 제한이다. 이메일 초대는 지금과 같다.
- 신청은 **멤버 행을 만들지 않는다**. 신청 중·반려인 사람의 내 그룹 목록에 그룹이 나오지 않고, 직무 칸(`feature_member.message`)과 섞이지 않는다.

### 8.2 상태 전이와 계정 상태

| 상황 | 결과 |
|---|---|
| 신청 | `PENDING`. 이미 멤버이거나 초대받은 상태면 409(초대는 수락하면 된다) |
| 승인 | 그룹 행 잠금 뒤 상한·계정 상태·차단을 다시 확인. 멤버 `viewer`·`ACTIVE`를 만들고(일정 공개는 "공유 안 함") 직무를 옮긴 뒤 신청을 지움. 초과 409 |
| 반려·취소 | `REJECTED`·`CANCELLED`, 신청 글을 바로 지움. 같은 그룹에는 24시간 뒤 다시 신청(그 전 409) |
| 방장이 그 사람을 이메일로 초대 | 지금의 초대 그대로. 같은 트랜잭션에서 신청 삭제 |
| 차단(방장과 지원자, 어느 쪽이든) | 링크는 404, 신청 삭제 |
| 지원자가 탈퇴 유예 중 | 신청 409. 대기 신청은 방장 목록에서 빠지고 승인 409. 탈퇴를 취소하면 다시 보임 |
| 지원자가 정지 | 로그인할 수 없음. 대기 신청은 위와 같이 숨기고 해제하면 다시 보임 |
| 방장이 탈퇴 유예·정지 | 링크는 404 |
| 커뮤니티 이용 제한(`SanctionGate`, `2026-12-29-admin-moderation-design.md`에서 새로 만듦. 아직 코드에 없어, 그 작업이 먼저 끝나지 않으면 그 작업에서 모집 검사를 붙인다) | 모집 열기·고치기와 신청을 막음. 끄기·취소는 가능 |

`G/applications`는 지금 방장과 차단 관계인 신청을 빼고, 승인은 404.

### 8.3 보관·삭제·횟수

- 승인한 신청은 바로 지운다. 반려·취소 행은 `decidedAt`에서 30일, 대기 행은 링크 만료(끄면 바로 반려)에서 30일 뒤 일일 작업이 지운다.
- 그룹 삭제: `TEAM_APPLICATION`을 함께 지우고 `TEAM_RECRUIT`는 `groupId`로 찾아 지운다. 일일 작업은 없어진 그룹의 두 종류도 지운다.
- 계정 파기: 그 사람의 신청을 지운다(`owner_id`가 그룹이라 따로 지움). 본인 신청은 계정 내려받기에 담는다. 직접 백업·휴지통에는 넣지 않는다.
- 횟수: 계정당 24시간에 신청 5개 그룹(취소·반려 포함, 계정 행을 잠근 뒤 그룹 행을 잠그고 셈), 그룹당 대기 50건(409), 링크 보기·신청은 계정당 분당 30회. 넘으면 429 `RATE_LIMITED`(`BE/social/PeopleFinder.java`의 방식).
- 신청·승인 트랜잭션은 `AccountPurge`처럼 READ_COMMITTED로 돌린다. 5개 그룹·대기 50건·정원의 동시 요청을 시험한다.

### 8.4 API

| 메서드 | 경로 | 내용·오류 |
|---|---|---|
| GET·PUT·DELETE | `G/recruit` | 방장(403). PUT `{roles, intro, capacity, expiresAt, version?}`가 링크 값을 돌려줌. DELETE는 끄기 |
| GET | `/api/share/recruits/{code}` | 로그인 필요. 프로젝트 이름, 방장 계정 ID·닉네임·사진(신고 API `POST /users/{userId}/report`에 씀), 소개, 직무, 만료, 정원 참 여부, 내 상태, 가린 내 기록 유무. 만료·꺼짐·없음·차단은 404 |
| POST | `/api/share/recruits/{code}/application` | `{role, message}`. role은 모집 직무 중 하나. 400, 409, 429 |
| DELETE | `/api/share/recruits/{code}/application` | 내 대기 신청 취소. 없으면 404 |
| GET | `G/applications` | 방장. 대기 신청: 닉네임, 사진, 직무, 글, 시각(이메일 없음) |
| PUT | `G/applications/{userId}` | 방장. `{approved}`. 대기가 아니면 404, 상한·계정 상태 409 |

- 멤버·일정·작업·결과물·파일·기여는 지원자 응답에 없다. 소개·직무·신청 글은 `BlockedWords`를 지난다. 모집 화면에 지금의 이용자 신고(방장 대상)를 둔다.
- 알림(분류 `공유`, `shareNotices`): 새 신청은 방장에게, 승인·반려(끄기 포함)는 지원자에게 한 번.

### 8.5 화면

- 방장: 프로젝트 화면의 "모집" 카드. 직무·소개·상한·만료를 적어 "링크 만들기", "링크 복사", "모집 끄기"(`tbConfirm`), 대기 목록의 "승인"·"반려".
- 지원자: `/share/recruit/:code`. 비로그인은 "로그인하기"가 `/auth/login?redirect=`로 이 주소를 넘긴다(새로 가입하면 링크를 다시 연다). 직무 선택, 신청 글(글자 수 표시), "신청하기"·"신청 취소". 이미 멤버면 프로젝트 링크만 보인다.
- 390·320px은 한 열, 터치 대상 44px, 긴 링크 줄바꿈. 키보드만으로 모두 조작하고 결과는 `aria-live`로 알린다.

| 상태 | 한국어 | English |
|---|---|---|
| 방장 카드 | 모집 / 링크 만들기 / 링크 복사 / 모집 끄기 / 승인 / 반려 | Recruiting / Create link / Copy link / Stop recruiting / Approve / Decline |
| 발급 안내 | 링크를 아는 로그인 사용자는 누구나 신청할 수 있어요. | Anyone signed in with this link can apply. |
| 끄기 확인 | 링크가 바로 닫히고 대기 중인 신청은 반려돼요. | The link closes now and pending applications are declined. |
| 신청 전 | 방장에게 닉네임, 프로필 사진, 직무, 신청 글이 보여요. | The owner sees your nickname, photo, role and message. |
| 버튼 | 신청하기 / 신청 취소 | Apply / Cancel application |
| 로딩 | 모집 내용을 불러오는 중이에요. | Loading the opening. |
| 404 | 모집이 닫혔거나 볼 수 없어요. | This opening is closed or unavailable. |
| 대기 | 신청했어요. 방장의 승인을 기다려요. | Applied. Waiting for the owner. |
| 반려·취소 | 하루 뒤 다시 신청할 수 있어요. | You can apply again in a day. |
| 정원 | 정원이 찼어요. | The team is full. |
| 429 | 요청이 많습니다. 잠시 후 다시 시도해주세요. | Too many requests. Try again shortly. |
| 빈 목록(방장) | 기다리는 신청이 없어요. | No pending applications. |
| 오류 | 불러오지 못했어요. 다시 시도해 주세요. | Couldn't load. Try again. |

### 8.6 시험

전이 표의 줄마다. 지원자 응답에 팀 자료 없음, 신청 중 그룹 경로 403·목록 미포함, 만료·끈 링크 404, 새 값이 옛 값과 다름, 동시 승인의 상한, 24시간 5개·그룹 대기 50·분당 제한, 다시 신청 24시간, 반려 뒤 글 없음, 30일 정리, 그룹 삭제·계정 파기 뒤 0행, 로그인 뒤 같은 주소로 복귀.

## 9. 저장(DEC-405·406)

`feature_record`(`owner_id` = 그룹 ID)

| 종류 | record_id | 칸 |
|---|---|---|
| `TEAM_PROJECT` | 그룹 ID | summary, startDate, endDate, status |
| `TEAM_TASK` | ULID | title, note, assigneeId, status, dueDate, createdBy |

직무 이름은 그룹 멤버 행의 `feature_member.message`에 둔다. 이 칸은 직무 전용이다. 그룹 참여(초대 수락)는 요청의 `message`를 받아도 빈 값으로 저장하고, V40이 기존 `GROUP` 행의 `message`를 비운다. 멤버에서 빠지면 함께 없어진다. 바꿀 때 `updated_at`은 건드리지 않는다(방장 승계 순서에 쓰인다).

`db/workspace/V40__team_contribution.sql`

```sql
CREATE TABLE team_contribution (
    id VARCHAR(26) NOT NULL PRIMARY KEY,
    group_id VARCHAR(100) NOT NULL,        -- 그룹이 지워져도 남는다
    group_title VARCHAR(200) NOT NULL,     -- 마지막 저장 때의 이름
    author_id VARCHAR(36) NOT NULL,
    kind VARCHAR(12) NOT NULL,
    title VARCHAR(100) NOT NULL,
    body VARCHAR(2000) NOT NULL DEFAULT '',
    work_date VARCHAR(10) NOT NULL,
    evidence TEXT NOT NULL,                -- tasks·results [{id,title}], links [url]
    masked BOOLEAN NOT NULL DEFAULT FALSE,
    hidden_at VARCHAR(40),                 -- 방장이 팀 화면에서 내린 시각
    version BIGINT NOT NULL DEFAULT 1,
    created_at VARCHAR(40) NOT NULL,
    updated_at VARCHAR(40) NOT NULL
);
CREATE INDEX ix_team_contribution_group ON team_contribution(group_id, work_date);
CREATE INDEX ix_team_contribution_author ON team_contribution(author_id, work_date);
CREATE TABLE team_contribution_confirm (
    contribution_id VARCHAR(26) NOT NULL,
    user_id VARCHAR(36) NOT NULL,
    confirmed_at VARCHAR(40) NOT NULL,
    PRIMARY KEY (contribution_id, user_id)
);
CREATE INDEX ix_team_confirm_user ON team_contribution_confirm(user_id);
UPDATE feature_member SET message='' WHERE space_type='GROUP';
```

- 계정 파기: `AccountPurge`가 받은 확인 → 기여 → 누른 확인을 지우고 작업의 `assigneeId`·`createdBy`를 비운다.
  - 관련 그룹(지금 멤버인 그룹, 나간 그룹 중 기여·담당·만든 작업이 남은 그룹)의 행을 ID 순서로 **먼저 잠근 뒤** 작업을 비운다.
  - 지울 기여 행과 그 사람이 확인한 기여 행은 `FOR UPDATE`로 잠근다. 확인 요청도 같은 잠금을 써서 파기와 겹치지 않는다.
- 일일 정리: `AccountPurge`의 하루 한 번 작업이 다음을 지운다. 되돌린 배포 동안 생긴 것도 여기서 정리된다.
  - `purged_utc`가 있는 계정의 기여·확인 행, 작업의 그 계정 `assigneeId`·`createdBy` 값
  - 없어진 그룹의 `TEAM_PROJECT`·`TEAM_TASK`·`TEAM_RECRUIT`·`TEAM_APPLICATION`, 8.3의 기간이 지난 신청
- 그룹 삭제: `removeSpace`의 함께 지우는 종류에 `TEAM_PROJECT`, `TEAM_TASK`, `TEAM_APPLICATION`을 더한다(`TEAM_RECRUIT`는 8.3). 기여 표는 건드리지 않는다.
- 계정 내려받기: `export`에 `team_contribution`(내 것, 확인 수, 내린 시각)을 명시적으로 더한다. 작업·프로젝트 정보는 그룹 자료라 담지 않는다(팀 결과물과 같음).
- 직접 백업: 담지 않는다. 종류 목록 방식이라(`BE/operations/BackupService.java:24`) 그대로 두면 된다.
- '내 기여 기록'의 내려받기는 화면이 `mine` 응답을 JSON 파일로 저장한다. 팀 전체 내려받기는 없다(남의 자료).
- 휴지통: 내가 지운 기여는 휴지통에 30일(`TEAM_CONTRIBUTION`, `space_id` = 그룹 ID). 복원은 지금 멤버이거나, 그룹이 삭제됐거나, 내려간 기록일 때만, 아니면 409. 내린 시각은 함께 보관하고 되살린다. 확인은 되살리지 않는다. 팀 작업은 휴지통에 넣지 않는다. 휴지통 구현 전에는 삭제 창에 "되돌릴 수 없어요"라고 적는다.
- 공개: 공개 링크·포트폴리오에 싣지 않는다. 팀 결과물의 공개 승인(DEC-87·113~120)은 그대로다.

## 10. 고칠 파일·시험·수용 기준·배포

| 영역 | 파일 |
|---|---|
| 서버 | 새 `BE/social/TeamProjectService.java`·`TeamContributionService.java`·`TeamRecruitService.java`, 새 `BE/contract/TeamProjectController.java`, `FeatureType.java`·`FeatureInput.java`, `SocialService.java`, `AccountPurge.java`, `SettingsService.java`, V40 |
| 화면 | 새 `views/share/TeamProjectView.vue`·`MyContributionsView.vue`·`RecruitView.vue`, `GroupDetailView.vue`, `ShareGroupsView.vue`, `router/index.js`, `features/share/shareClient.mjs`, `locale/dictionary.mjs`, `LegalDocument.vue` |
| 문서 | `docs/api`, `docs/database/current-database.md`, `frontend-api-contract.mjs`, 시험 스키마 목록(`FeatureTestConfig`, `WithdrawalHttpTest`) |

- 개인정보 문구에 더할 것: 직무·작업·기여는 그룹 멤버에게 보이고, 방장이 팀 화면에서 내릴 수 있으며, 나간 뒤에도 기여는 남고 이름을 가릴 수 있으며, 계정을 지우면 함께 지운다. 모집에 신청하면 방장에게 닉네임·사진·직무·신청 글이 보이고, 신청 기록은 8.3의 기간 뒤 지운다.
- PR: (1) 프로젝트·직무·작업 (2) V40 기여·확인·내 기여·정리 경로 (3) 링크 모집(1차).

서버 시험: 가린 사람이 다시 들어오면 이름 표시, 그룹 삭제 뒤 휴지통 기여 유지, 권한 표의 칸마다(초대 중·나간 사람 403 포함), 남의 기여 수정·삭제 거절, 자기 확인 400, 낡은 version 409, 수정 뒤 확인 0, 다른 그룹 근거 ID 400, 근거 원본 삭제 뒤 제목 유지, 서로 차단 때 목록·확인·담당 표시, 가리기 뒤 응답에 계정 ID 없음, 그룹 삭제 뒤 `mine`에 남음, 계정 파기 뒤 두 표 0행·담당 비움, 내려받기 포함, 개수 상한, 상한 동시 요청, `assigneeId` 없음·`null`·변경 없음 각각, 작업 응답에 차단·비활성 담당과 만든 사람 ID 없음, 원본 없는 저장 근거를 둔 채 수정, 가린 그룹의 새 기록·복원 기록, 유예·정지 계정의 담당 선택 거절과 표시, 참여 뒤 `message` 빈 값, 일일 정리(파기 계정·없어진 그룹), 확인과 파기 동시 실행, 내리기(방장 아닌 사람 403·자기 것 400·낡은 version 409·두 번 200), 내려간 기록이 팀 목록에 없고 `mine`·계정 내려받기에 있음, 내려간 기록의 확인 404·수정 409, 나간 작성자의 삭제, 삭제 뒤 복원해도 내려간 상태, 알림 한 번, 작성자가 방장을 차단해도 내리기 가능하고 내용·이름이 응답에 없음.
화면 시험: 단위 시험(문구·상태), 1280·390·320px 실제 브라우저, 키보드만으로 쓰기·확인.

수용 기준
1. 방장이 프로젝트를 켜면 멤버가 직무를 적고 작업을 나눠 맡는다.
2. 근거를 붙인 기여를 다른 멤버가 확인하고, 내용을 고치면 확인이 풀린다.
3. 어느 화면·응답에도 점수·순위·멤버별 건수가 없다.
4. 내보낸 사람은 팀 자료를 보지 못하고 자기 기여만 보며 이름을 가릴 수 있다.
5. 그룹을 지워도 각자의 기여는 남고, 계정을 파기하면 남지 않는다.
6. 방장이 남의 기록을 내리면 팀 화면에서 빠지고, 작성자는 알림을 받고 '내 기여 기록'에서 계속 본다.
7. 링크를 받은 로그인 사용자가 신청하고, 방장이 승인하면 멤버가 된다. 승인 전에는 팀 자료를 보지 못한다.
8. 끄거나 만료된 링크로는 신청할 수 없고, 상한을 넘겨 승인할 수 없다.

배포: 서버(V40) 먼저, 화면 다음. 되돌릴 때 표는 남긴다. 되돌린 동안의 그룹 삭제·계정 파기로 남은 것은 다시 배포한 V40 서버의 일일 정리가 지운다.

### 앞 설계에서 고칠 문장

- `2026-12-29-settings-persistence-design.md` 알림 표의 `shareNotices` 대상에 "팀 작업 배정"을 더한다.
- `2026-12-29-photo-trash-design.md` 업무·경력 표에 `TEAM_CONTRIBUTION` 행(9절 규칙)을 더한다. 그 문서의 "그 그룹의 팀 결과물 휴지통 항목(`space_id`)도 지운다"는 `TEAM_RESULT`만 지운다고 고친다. 기여 항목은 남긴다.
- `2026-12-29-gap-followups-design.md` 7.3 '그룹·일정' 행의 화면에 팀 프로젝트·내 기여 기록을 더한다.
- `2026-12-29-admin-moderation-design.md` 6-4: "그룹은 막지 않는다"에 "모집 글·신청은 막는다"를 더한다.

## 11. 남은 확인

- 이름을 가린 기록은 계정 ID가 없어 이용자 신고 대상으로 고를 수 없다(방장이 내릴 수는 있다). 기여 단위 신고는 뒤에 검토한다.
- V40의 MySQL 8.4 적용, 실제 브라우저 화면: 확인 안 함.
