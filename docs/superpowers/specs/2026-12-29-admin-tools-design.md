# 관리 도구 설계: 공개 포트폴리오 신고, 관리자 계정 관리, 금칙어와 커뮤니티 매니저

## 1. 상태

- 상태: 설계(구현 전). 작성일 2026-12-29. 기준 커밋 `7c2e353f`.
- 결정 번호: DEC-418 ~ DEC-423. Flyway: V43(`db/workspace/V43__admin_tools.sql`). 구현 때 번호가 차 있으면 다음 빈 번호를 쓴다.
- 앞 설계: [관리자 검토·제재](2026-12-29-admin-moderation-design.md)(DEC-275~284), [계정 복구](2026-12-29-account-recovery-design.md)(DEC-344~349). 둘 다 다시 설계하지 않고 그 위에 얹는다.
- 약어: `BE/` = `backend/src/main/java/kr/timebar/diary/`, `FE/` = `frontend/src/`.

## 2. 의도·목표·제외 범위

의도: 지금 연락처나 서버 작업으로만 되는 운영 일 세 가지를 관리자 화면에서 하게 한다.

목표:

1. 공개 포트폴리오를 본 사람이 로그인 없이 신고하고, 운영자가 항목을 잠시 가리거나 공개를 막고 다시 푼다.
2. 최고 관리자가 계정을 만들고, 닉네임을 바꾸고, 정지·삭제·되살리기를 화면에서 한다.
3. 운영자가 금칙어를 배포 없이 더하고 뺀다. 방장이 커뮤니티 매니저를 지정한다.

제외: 사용자 비밀번호 재설정(계정 복구 설계가 맡는다), 선배 프로필 신고, 관리자의 채팅 메시지 삭제, 신고 자동 처리와 신고 수에 따른 자동 가리기, 외부 자동 가입 방지(캡차), 메일 발송, 관리자 화면에서 다른 사람의 인증 앱 등록, 서비스 관리자의 매니저 지정, 금칙어 시험 입력창, 포트폴리오 글의 금칙어 검사.

## 3. 지금 상태(코드 확인)

- 공개 포트폴리오는 `/p/:token`(`FE/router/index.js:215`)이고 `GET /api/public/portfolios/{token}`을 비로그인으로 읽는다(`BE/security/SecurityConfig.java:37`). 링크와 항목을 읽고 거르는 곳은 `BE/work/PortfolioLinkController.java`의 `liveItems`(162행)와 `publishable`(169행)이다. 링크 만들기도 같은 조건을 쓴다.
- 신고는 `feature_record`의 `MODERATION`이고 `BE/operations/AdminService.java`의 `moderation()`(253행)·`moderate()`(269행)가 목록과 처리를 맡는다. 공개 화면에는 신고 단추가 없어 연락처로 받는다(`docs/policy/community-policy.md:50`).
- 관리자 사용자 API는 만들기·고치기·삭제·역할·강제 로그아웃이 있다(`BE/contract/AdminController.java:18-29`). 만들기·삭제·닉네임 변경은 화면이 없다(`docs/dev-docs/14-관리자-매뉴얼.md`의 '아직 없는 관리 기능').
- 만들기·삭제·닉네임 변경은 최고 관리자만 한다. 관리자 계정의 상태는 최고 관리자만 바꾸고, 자기 최고 관리자 역할과 활성 상태는 못 없애며, 활성 최고 관리자 한 명은 남는다(`AdminService.java:111-205`).
- `/api/admin/users/**`의 쓰기는 10분 안의 2단계 확인이 필요하다(`SecurityConfig.java:67-68`). 2단계 인증은 관리자가 다음 로그인에서 직접 등록한다(DEC-159).
- 삭제는 상태 `DELETED`와 삭제 시각이고 30일 뒤 자료를 지운다. 탈퇴 신청은 신청 시각으로 닫히는 때를 정한다(`BE/auth/UserEntity.java`).
- 가입은 약관·처리방침 동의와 만 14세 확인을 받고 동의한 판과 시각을 저장한다(`BE/auth/dto/SignupRequest.java`, `UserEntity.java`). 비밀번호를 바꾼 시각도 저장한다.
- 금칙어는 `resources/moderation/blocked-words.txt`와 환경 변수 `MODERATION_BLOCKED_WORDS`이고 서버가 뜰 때 읽는다(`BE/common/BlockedWords.java`). 쓰는 곳은 가입·설정의 닉네임, 그룹 채팅 이름과 메시지, 커뮤니티·그룹의 이름과 설명, 가입 신청 글, 챌린지, 글·댓글, 선배 프로필·콘텐츠다.
- 커뮤니티 회원 역할은 `owner`·`editor`·`viewer`다. 커뮤니티에서 `editor`의 권한은 `viewer`와 같고 승계 순서에만 쓴다. 가입 처리·초대·다른 회원 내보내기·남의 글 지우기는 방장만 한다(`BE/social/SocialService.java`). 방장이 탈퇴하면 `editor`, 그다음 오래된 회원 순으로 잇는다.
- 화면 목록에는 '매니저 권한 관리'와 관리자 '금칙어·매니저 관리'가 기획으로만 있다(`FE/data/screens.js:92`, `:121`).

## 4. 검토한 방식

| 항목 | 방식 | 판단 |
|---|---|---|
| 신고 자격 | A. 로그인한 사람만 | 권리를 침해당한 비회원이 신고할 수 없다 |
| | B. 비로그인 허용, 횟수 제한 | **선택** |
| | C. B에 외부 캡차 | 외부 서비스라 뺀다 |
| 신고 저장 | A. 기존 `MODERATION` 기록에 종류 추가 | **선택.** 목록·처리·감사를 함께 쓴다 |
| | B. 새 신고 표 | 목록과 처리를 두 벌 만든다 |
| 가리는 단위 | A. 링크 | 새 링크를 만들면 다시 보인다 |
| | B. 항목 | **선택.** 모든 링크에 함께 적용된다 |
| 가림 저장 | A. 항목 `payload` | 소유자가 항목을 고칠 때 섞인다 |
| | B. 새 표 | **선택** |
| 금칙어 | A. 기본 목록은 파일, 추가·허용은 DB | **선택.** 기본 목록이 버전 관리에 남는다 |
| | B. 전부 DB | 기본 목록 이전과 되돌리기가 든다 |
| 매니저 | A. 커뮤니티 안의 회원 역할 | **선택.** 표 변경 없음 |
| | B. 계정 전체 역할 | 모든 커뮤니티에 힘이 생긴다 |

## 5. 결정

### 사용자 결정(2026-12-29)

- 이번 설계 범위에 남은 묶음을 모두 넣는다. 세 항목의 세부 방식에 대한 사용자 결정은 없다.

### 작업자 판단(사용자 검토 전)

**DEC-418 공개 포트폴리오 신고**

- 로그인 없이 받는다. 로그인한 사람이 눌러도 계정과 연결하지 않는다. 신고자 정보와 접속 주소는 저장하지 않는다.
- 사유: 개인정보 노출, 저작권·권리 침해, 욕설·차별, 사칭·허위, 광고·사기, 기타. 설명은 200자까지이고 기타는 필수다. 사유에는 금칙어 검사를 하지 않는다.
- 남용 방지: 접속 주소별 10분 5회. `SignupLimiter` 방식을 쓰되 횟수는 가입 제한과 따로 센다(서버 메모리, API 서버 한 대 기준). 같은 주소의 신고는 10분 안에 링크마다 1건만 센다(그 뒤 것도 204로 답하고 더하지 않는다).
- 링크마다 대기 신고는 한 행이다. 건수, 사유별 건수, 최근 사유 5개를 남긴다. 건수로 자동 조치하지 않는다.
- 비밀번호 링크는 비밀번호를 확인해야 신고를 받는다(첨부 받기와 같은 확인·횟수 규칙).
- 처리 결과는 신고자에게 알리지 않는다. 답변이 필요하면 운영자 연락처로 보내도록 신고 창에 적는다.
- 기존 신고 목록(`커뮤니티` 탭)에 '공개 포트폴리오' 행으로 합친다. 권한은 `ADMIN_OPS`. DEC-276의 5분 Discord 알림에 새 포트폴리오 신고 건수를 한 줄 더한다.

**DEC-419 가리기·공개 차단·해제**

| 처리 | 뜻 | 신고 |
|---|---|---|
| 30일 가리기 | 고른 항목(첨부 포함)을 모든 공개 링크에서 뺀다. 30일이 지나면 다시 보인다 | 대기 유지. 같은 신고로 다시 가리면 409 |
| 공개 차단 | 고른 항목을 기한 없이 뺀다. 자료는 지우지 않고 소유자는 계속 보고 고친다 | 닫음 |
| 문제없음 | 이 신고로 가린 것을 푼다 | 닫음 |
| 가리기·차단 해제 | 이 신고로 건 가리기·차단을 푼다. 닫은 신고에서도 쓴다 | 그대로 |

- 처음에는 링크의 모든 항목이 골라져 있다. 가려진 항목은 새 링크에도 실을 수 없다(409).
- 같은 내용을 새 항목으로 다시 올린 것은 자동으로 가리지 않는다. 다시 신고를 받거나 계정 정지로 다룬다.
- 가리기·차단은 소유자에게 항목 제목과 함께 알리고 이의는 1:1 문의로 받는다.
- 되풀이되면 운영자가 사용자 관리에서 계정을 정지한다. 정지 계정의 공개 링크는 지금도 열리지 않는다. 커뮤니티 제재(DEC-278)는 여기에 쓰지 않는다.

**DEC-420 관리자 계정 화면**(`/admin/users`, DEC-283)

- 만들기(최고 관리자): 이메일, 닉네임, 첫 비밀번호, 내 현재 비밀번호. 일반 계정으로 만든다(DEC-51). 첫 비밀번호는 다른 경로로 전한다.
- 관리자가 만든 계정은 첫 로그인에서 약관·처리방침 동의와 만 14세 확인을 받는다. 받기 전에는 다른 기능을 쓸 수 없다.
- 순서는 임시 비밀번호로 새 비밀번호 저장 → 로그인 → 2단계 코드(등록한 계정) → 동의다. 동의 전에 되는 것은 `PUBLIC_PATHS`(재설정·2단계·갱신·로그아웃 포함), `GET /api/user/profile`, `POST /api/auth/consent`, 탈퇴 신청이며 그 밖의 로그인 API는 403 `CONSENT_REQUIRED`다. `consentRequired`는 2단계 완료 응답에도 담는다.
- 관리자가 만든 계정은 본인이 동의하고 비밀번호를 직접 바꾸기 전에 역할을 줄 수 없다(409). '기존 비밀번호 폐기'는 비밀번호 변경 시각(`users.pw_chg_utc`)을 갱신하지 않는다.
- 닉네임 바꾸기(최고 관리자): 1~80자. 닉네임만 바꾸면 상태를 바꾸지 않고 로그아웃시키지 않는다. 당사자에게 알린다. 삭제한 계정은 409.
- 삭제(최고 관리자): 내 현재 비밀번호를 받는다. 자료는 30일 뒤 지운다. 이미 삭제한 계정은 409.
- 삭제한 계정의 상태 변경은 최고 관리자만 하고 활성으로만 바꾼다(그 밖의 상태는 409).
- 되살리기: 자료를 지우기 전에만 한다. 되살린 계정은 일반 계정이며 관리자 역할은 다시 준다. 선배 자격은 돌아오지 않는다. 탈퇴 신청이 있는 계정은 창에 삭제 예정일을 알리고, 탈퇴로 닫힌 계정은 되살리지 않는다(409).
- 정지·정지 해제·강제 로그아웃·역할·2단계 초기화·임시 비밀번호는 기존 화면과 앞 설계를 그대로 쓴다.
- 만들 때와 닉네임 값이 바뀔 때만 금칙어 검사를 한다. 본인 설정의 닉네임도 같다.
- 감사: `USER_CREATE`(기존), `USER_UPDATE`에 `status`와 `nicknameChanged`. 비밀번호와 닉네임 값은 남기지 않는다.

**DEC-421 관리자 계정 보호와 2단계 인증**

- 지금의 규칙(3절)을 그대로 둔다. 화면은 할 수 없는 동작의 단추를 숨기거나 이유를 보인다.
- 2단계 인증은 본인이 다음 로그인에서 등록한다. 대신 등록하는 기능은 없다. 목록은 '2단계 인증 등록 전' 이름표(기존)와 '관리자' 거르기를 보인다.
- 2단계 인증이 켜진 서버에서, 활성이고 인증 앱을 등록한 최고 관리자가 2명 미만이면 위쪽에 경고를 보인다. 막지는 않는다(매뉴얼의 '두 명을 둔다').

**DEC-422 금칙어 관리**

- 기본 파일과 환경 변수 목록은 읽기만 한다. 화면에서는 DB 목록을 더하고 뺀다(고치기는 빼고 다시 더하기).
- 규칙 4가지: 어디에 있어도, 낱말 시작, 낱말 전체, 막지 않기(허용). 허용은 기본 목록이 잘못 막는 말을 푸는 데 쓴다.
- 입력은 글자만, 50자까지. '낱말 전체'만 1글자를 받고 나머지는 2글자 이상. DB 목록은 500개까지.
- 바꾼 서버에는 바로, 다른 서버에는 1분 안에 적용한다. 저장할 때만 검사하므로 이미 있는 글은 그대로다. 그 글을 다시 저장할 때는 새 규칙으로 검사한다.
- 권한 `ADMIN_OPS`. 감사 `BLOCKED_WORD_ADD`·`BLOCKED_WORD_DELETE`(낱말, 규칙).
- 화면은 `/admin/moderation`의 `금칙어` 탭.

**DEC-423 커뮤니티 매니저**

- 뜻: 한 커뮤니티 안에서 방장을 돕는 회원. 서비스 관리자 역할이 아니다.
- 지정·해제는 방장만 한다. 활성 회원 가운데 커뮤니티당 5명까지. 본인은 언제든 그만둘 수 있다. 지정·해제를 당사자에게 알린다.

| 할 수 있는 일 | 방장 | 매니저 |
|---|---|---|
| 가입 신청 보기·승인·거절 | 예 | 예 |
| 다른 회원의 글 지우기 | 예 | 방장·다른 매니저의 글은 제외 |
| 회원 내보내기 | 예 | 활성 상태의 일반 회원만 |
| 초대 보기·보내기·취소 | 예 | 아니오 |
| 커뮤니티 설정·삭제, 채팅방 설정, 매니저 지정 | 예 | 아니오 |

- 일반 회원은 `editor`와 `viewer`다. 기존 공통 권한 확인은 넓히지 않는다. 커뮤니티 전용 확인을 따로 두고 가입 신청 목록·처리, 회원 내보내기, 남의 글 지우기에만 쓴다.
- 방장이나 매니저가 남의 글을 지우면 작성자에게 알린다.
- 다른 매니저의 글을 지우지 못하는 것은 작업자 판단이다.

- 신고 내용은 매니저와 방장에게 보이지 않는다. 신고 처리는 서비스 운영자가 한다.
- 커뮤니티 이용 정지·영구 정지 중인 계정은 매니저 권한을 쓸 수 없다. 역할은 남고 제재가 끝나면 다시 쓴다.
- 방장이 탈퇴하면 매니저, `editor`, 오래된 회원 순으로 잇는다. 커뮤니티 이용 정지 중인 회원은 이 순서의 맨 뒤다. 내보내지거나 나가면 역할은 사라진다.
- 서비스 관리자의 '매니저 관리'는 만들지 않는다. 문제가 있는 매니저는 제재로 다룬다.

## 6. 화면

공통: 로딩·빈 목록·오류(다시 시도)는 `TbStateView`, 권한 없음은 지금의 관리자 안내. 창은 `TbModal`이며 Esc로 닫고 연 단추로 포커스를 돌린다. 실패하면 입력을 남기고 창 안에 오류를 보인다. 보내는 동안 단추는 `aria-disabled`·`aria-busy`. 390·320px에서 행은 한 열, 단추는 44px 이상. 상태는 글자로 보인다. 색·간격은 기존 토큰만 쓴다.

### 6-1. 공개 화면

```
공개 포트폴리오
(!) 신고 확인 또는 운영 기준에 따라 일부 항목을 볼 수 없어요.
[항목 카드 ...]
                                      [이 페이지 신고]

신고 창: 사유 (라디오 6개) / 설명 [______] 0/200
'신고자 정보는 저장하지 않고 결과를 알려 드리지 않아요.
 답변이 필요하면 {운영자 연락처}로 보내 주세요.'   [취소] [신고하기]
```

- [이 페이지 신고]는 내용이 보일 때만 둔다(닫힌 링크·비밀번호 입력 화면에는 없다). 비밀번호 링크는 열 때 넣은 값을 화면 변수에만 두고 함께 보낸다.
- 전부 가려지면 안내만 보인다. 보낸 뒤에는 '신고를 받았어요'를 `role="status"`로 알린다. 429는 '10분 뒤에 다시 해 주세요'.
- 운영자 연락처는 지금의 빌드 설정(DEC-233)을 쓰고 비어 있으면 그 문장을 뺀다.

### 6-2. 신고 목록의 포트폴리오 행

소유자 닉네임, 링크 범위와 상태(열림·닫힘·만료·비밀번호), 신고 건수, 사유별 건수와 최근 사유, 접수일. [내용 보기]를 펼치면 항목별 확인란, 공개 필드, 공개 첨부 [내려받기], 가림 상태가 보인다. 글자는 텍스트로만 그리고 링크는 자동으로 열지 않는다. 처리 단추는 [30일 가리기] [공개 차단] [문제없음], 가린 것이 있으면 [가리기·차단 해제]. 공개 차단은 `tbConfirm`. 신고 뒤에 링크가 닫혀도 신고한 때의 항목을 지금 내용으로 보인다. 지운 항목은 '지운 항목'.

### 6-3. 사용자 관리

- 머리에 [+ 계정 만들기]. 성공하면 '본인이 동의하고 비밀번호를 바꾼 뒤 역할을 줄 수 있어요'를 안내한다. 그 전의 계정은 역할 창의 저장을 막고 같은 이유를 보인다.
- 행에 [닉네임 바꾸기] [삭제]. 삭제한 계정 행은 [되살리기]만, 자료를 지운 계정은 단추 없이 '자료를 지운 계정', 탈퇴로 닫힌 계정도 단추 없이 둔다. 최고 관리자가 아니면 네 단추를 보이지 않는다. 내 계정 행에는 [삭제]가 없다.
- 삭제 창: '모든 기기에서 로그아웃되고 30일 뒤 자료를 지워요. 선배 자격은 돌아오지 않아요.' + 현재 비밀번호.
- 되살리기 창: '일반 계정으로 되살려요. 관리자 역할은 다시 줘야 해요.' 탈퇴 신청이 있으면 '{date}에 자료를 지워요.'를 더한다.
- 409는 서버 문구를 보이고 목록을 다시 읽는다. 결과를 알 수 없으면 목록을 먼저 다시 읽게 안내한다.

### 6-4. 금칙어 탭

추가(낱말, 규칙 선택, [더하기]), 추가한 낱말 목록([빼기], `tbConfirm`), 접힌 '기본 목록'(읽기 전용). 빈 목록은 '추가한 낱말이 없어요'. 중복 409, 형식 400은 칸 아래에 보인다.

### 6-5. 동의 화면(관리자가 만든 계정)

첫 로그인 뒤 약관·처리방침 동의와 만 14세 확인 3칸, 문서 보기 링크, [동의하고 시작] [로그아웃]. 셋을 모두 골라야 보낸다. 다른 주소로 가면 이 화면으로 돌린다. 문구는 가입 화면과 같다.

### 6-6. 커뮤니티 회원 화면

방장에게 회원 행의 [매니저 지정]·[매니저 해제], 모두에게 '매니저' 이름표, 매니저 본인에게 [그만두기]. 매니저는 가입 신청 화면, 일반 회원 [내보내기], 게시판의 글 [지우기]를 쓴다. 권한이 없어진 뒤의 403은 안내하고 목록을 다시 읽는다.

### 6-7. 문구

| 한국어 | 영어 |
|---|---|
| 이 페이지 신고 / 신고하기 | Report this page / Report |
| 신고를 받았어요 | Report received |
| 신고 확인 또는 운영 기준에 따라 일부 항목을 볼 수 없어요. | Some items are unavailable while under review or under our rules. |
| 30일 가리기 / 공개 차단 / 문제없음 / 가리기·차단 해제 | Hide for 30 days / Block from public / No issue / Lift hide or block |
| 계정 만들기 / 닉네임 바꾸기 / 삭제 / 되살리기 | Create account / Change nickname / Delete / Restore |
| 본인이 동의하고 비밀번호를 바꾼 뒤 역할을 줄 수 있어요. | Roles can be assigned after they consent and change the password. |
| 동의하고 시작 | Agree and start |
| 최고 관리자를 두 명 이상 두세요. | Keep at least two super admins. |
| 금칙어 / 더하기 / 빼기 | Blocked words / Add / Remove |
| 어디에 있어도 / 낱말 시작 / 낱말 전체 / 막지 않기 | Anywhere / Word start / Whole word / Allow |
| 매니저 / 매니저 지정 / 매니저 해제 / 그만두기 | Manager / Make manager / Remove manager / Step down |

알림·오류 문구는 서버의 한국어 문구를 쓴다.

## 7. API

| 요청 | 권한 | 본문·응답 | 오류 |
|---|---|---|---|
| `POST /api/public/portfolios/{token}/report` | 공개 | `category, detail?, password?` → 204 | 400, 401(비밀번호), 403(잠긴 링크), 404(열 수 없는 링크), 429 |
| `GET /api/public/portfolios/{token}`, `.../unlock` | 기존 | `withheld: boolean` 추가 | 기존 |
| `GET /api/admin/moderation` | `ADMIN_OPS` | 포트폴리오 행: `kind:'PORTFOLIO', targetOwnerId, targetOwnerName, scope, linkState, count, entries[], items[{id, 공개 필드, attachments, heldUntil, blocked}]` | 403 |
| `PUT /api/admin/moderation/{id}` | `ADMIN_OPS` | 기존 `{userId, version, action}` + 포트폴리오의 `HIDE`·`REMOVE`에 `itemIds` | 400, 403, 404, 409 |
| `DELETE /api/admin/moderation/{id}/hold` | `ADMIN_OPS` | 204 | 403, 404 |
| `GET /api/admin/moderation/{id}/portfolio-files/{fileId}` | `ADMIN_OPS` | 파일(`fileResponse`, `no-store`). 신고된 항목의 공개 첨부만 | 403, 404 |
| `POST /api/admin/users` | 최고 | 기존 | 400, 403, 409 |
| `POST /api/auth/consent` | 로그인 | `{agreeTerms, agreePrivacy, over14}` 모두 true → 204 | 400, 401 |
| 로그인·내 정보 응답 | 기존 | `consentRequired` 추가. 필요하면 다른 API는 403 `CONSENT_REQUIRED` | - |
| `PUT /api/admin/users/{id}/roles` | 최고 | 기존 | 기존 + 409(본인이 동의하고 비밀번호를 직접 바꾸기 전) |
| `PUT /api/admin/users/{id}` | 기존 | `{nickname?, status?, currentPassword?}`. `status:'DELETED'`는 `currentPassword` 필수 | 400, 403, 404, 409 |
| `DELETE /api/admin/users/{id}` | 없앤다 | 삭제는 위 `PUT` 하나로 한다 | - |
| `GET /api/admin/users` | 기존 | 행에 `purged, withdrawalClosesAt, roleGrantBlocked` 추가 | 403 |
| `GET /api/admin/blocked-words` | `ADMIN_OPS` | `{words:[{word, kind}], base:[{word, kind}]}`(base는 파일+환경 변수) | 403 |
| `POST /api/admin/blocked-words` | `ADMIN_OPS` | `{word, kind: CONTAINS·PREFIX·EXACT·ALLOW}` 201 | 400, 409(중복·500개) |
| `DELETE /api/admin/blocked-words?word&kind` | `ADMIN_OPS` | 204 | 404 |
| `PUT /api/communities/{id}/members/{userId}/role` | 방장. 본인의 `viewer`는 매니저 본인도 | `{role: manager·viewer}` 204 | 403, 404, 409(5명, 방장 대상, 비활성 회원) |

`/api/admin/**`는 기존 2단계 확인 규칙을 따른다. 관리자 호출 코드는 `FE/admin/`, `FE/features/admin/`, `FE/views/admin/`에만 둔다(`frontend/tests/user-build-no-admin.test.mjs`).

## 8. 저장

```sql
-- V43__admin_tools.sql
ALTER TABLE users ADD COLUMN admin_made BOOLEAN NOT NULL DEFAULT FALSE;
CREATE TABLE portfolio_hold (
    item_id    VARCHAR(100) NOT NULL,
    report_id  VARCHAR(100) NOT NULL,
    owner_id   VARCHAR(36)  NOT NULL,
    held_until VARCHAR(40)  NULL,     -- NULL이면 공개 차단
    created_by VARCHAR(36)  NOT NULL,
    created_at VARCHAR(40)  NOT NULL,
    PRIMARY KEY (item_id, report_id),
    INDEX ix_portfolio_hold_owner (owner_id)
);
CREATE TABLE blocked_word (
    word       VARCHAR(50) NOT NULL,
    kind       VARCHAR(10) NOT NULL,
    created_by VARCHAR(36) NOT NULL,
    created_at VARCHAR(40) NOT NULL,
    PRIMARY KEY (word, kind)
);
```

- 항목이 가려진 상태: `held_until`이 NULL이거나 미래인 행이 하나라도 있으면.
- 신고: `feature_record`(`owner_id = __system__`, `MODERATION`, 새 ID). `payload`는 `portfolioLinkId, targetOwnerId, itemIds, count, byCategory, entries[{category, detail, at}](최근 5개), reason`. 링크 토큰·비밀번호는 넣지 않는다. 같은 링크의 동시 신고는 링크 행을 잠가 한 행으로 모은다. 알림을 신고자에게 보내는 지금 코드는 이 행을 건너뛴다.
- 관리자가 만든 계정: `users.admin_made`. 동의는 `agreed_utc`가 비어 있으면 필요하고, 역할 주기는 비밀번호 변경 시각이 비어 있으면 막는다.
- 매니저: `feature_member.role = 'manager'`. 표 변경 없음.
- 계정 삭제(자료 지우기): 소유자의 `portfolio_hold`와 포트폴리오 신고 행을 지운다. `created_by`는 관리자 ID만 남는다. `blocked_word`는 남는다.
- 내려받기: 내 항목의 가림(항목 ID, 시작, 끝)을 넣는다. 신고 사유와 처리자는 넣지 않는다.
- 백업·복원: 두 표는 DB 덤프에 들어가고 개인 수동 백업·복원 대상이 아니다. 휴지통: 가림은 항목 ID에 붙어 있어 복원해도 유지된다.

## 9. 고칠 파일·시험·수용 기준·배포

### 파일

- 새로: `V43__admin_tools.sql`, `BE/work/PortfolioReports.java`(신고 접수·가림), `BE/operations/BlockedWordController.java`, `FE/features/admin/blockedWords.mjs`, `FE/views/admin/AdminBlockedWords.vue`.
- 포트폴리오: `PortfolioLinkController.java`, `SecurityConfig.java`(공개 경로), `auth/SignupLimiter.java`, `AdminService.java`(`moderation`·`moderate`), `ModerationController.java`, `AccountPurge.java`, `SettingsService.java`(내려받기), `FE/views/share/PublicPortfolioView.vue`, `FE/views/admin/AdminModerationView.vue`, `FE/features/admin/moderation.mjs`.
- 계정: `AdminService.java`, `AdminController.java`, `FE/views/admin/AdminUsersView.vue`, `FE/features/admin/adminClient.mjs`·`auditLog.mjs`, `operations/SettingsService.java`(닉네임 검사 조건).
- 동의: `auth/AuthController.java`(`/api/auth/consent`), `AuthService.java`, `UserEntity.java`, `dto/LoginResponse.java`·`MeResponse.java`, `security/JwtAuthenticationFilter.java`, `common/ErrorCode.java`, `config/CoreSchemaInspector.java`(새 칸), `FE/features/auth/views/ConsentView.vue`(새), `FE/router/index.js`, `FE/features/auth/session.js`.
- 금칙어·매니저: `common/BlockedWords.java`(DB 목록, 1분 갱신), `social/SocialService.java`, `social/CommunityController.java`, `FE/views/community/MemberManageView.vue`·`JoinApprovalsView.vue`·`CommunityBoardView.vue`·`CommunityFeedView.vue`.
- 공통: `FE/features/i18n/dictionary.mjs`, `frontend/scripts/frontend-api-contract.mjs`, `docs/api/`, `docs/database/current-database.md`, `FE/components/LegalDocument.vue`, `docs/policy/community-policy.md`, 관리자·사용자 매뉴얼.
- `frontend/tests/moderation.test.mjs:34`는 '금칙어 관리'가 없어야 한다고 확인한다. 탭을 만들 때 함께 고친다.

### 시험

- 백엔드: 신고(비로그인 204, 닫힌 링크 404, 비밀번호 링크, 6번째 429, 동시 신고 한 행, 같은 주소·같은 링크는 창 안 1건, 가입 제한과 횟수 분리), 가리기 뒤 모든 링크·첨부에서 제외, 새 링크 409, 30일 경과·해제 뒤 다시 보임, 재가리기 409, 자료 지우기 뒤 0행. 계정(삭제의 비밀번호 확인, 삭제 계정은 최고 관리자만 활성으로, 닉네임만 바꾸면 상태·로그인 유지, 삭제 계정의 닉네임 변경·재삭제 409, 되살리면 일반 계정, 탈퇴로 닫힌 계정 409, 값이 바뀔 때만 금칙어 400, 비밀번호 변경 전 역할 409, 동의 전 다른 API 403, 기존 보호 규칙 회귀). 금칙어(네 규칙, 검증, 중복, 권한, 갱신). 매니저(권한 표의 칸마다 허용·거절, 다른 기능의 방장 전용 확인은 그대로, 삭제 알림, 5명 제한, 제재 중 403, 정지 회원이 뒤인 승계 순서).
- 프런트: 공개 화면의 신고 상태, 사용자 관리의 권한별 단추, 사용자 번들에 관리자 호출이 없는지, 계약 검사, 390·320px과 키보드.

### 수용 기준

1. 로그아웃한 브라우저에서 신고한 항목을 관리자가 가리면 새로 고친 공개 화면에서 사라지고, 해제하면 돌아온다.
2. 최고 관리자가 서버 작업 없이 계정을 만든다. 본인이 동의하고 비밀번호를 바꾼 뒤 역할을 주면 다음 로그인에서 2단계 인증을 등록한다. 삭제한 계정은 일반 계정으로 되살아난다.
3. 화면에서 더한 낱말이 1분 안에 새 글 저장에 적용된다.
4. 매니저가 가입을 승인할 수 있고 커뮤니티 설정은 바꿀 수 없다.

### 배포와 되돌리기

세 묶음(신고, 계정 화면, 금칙어·매니저)으로 나눠 낼 수 있다. 예전 서버로 되돌리면 새 표는 남지만 **가린 항목이 다시 공개되고** DB 금칙어가 적용되지 않으며 매니저는 권한 없는 회원이 된다. 되돌리기 전에 가린 항목의 링크를 확인해 조치한다. 포트폴리오 신고 행은 예전 화면에서 사유만 보이므로 되돌리기 전에 처리한다.

## 10. 남은 확인

- V43은 기존 계정의 `admin_made`를 바꾸지 않는다. 동의 화면과 역할 조건은 V43 뒤에 만든 계정에 적용한다.
- 확인 안 함: 게시판·채팅방 설정의 방장 전용 단추 조건 전체. 구현 때 권한 표에 맞춘다.
- 신고 창과 가림 절차의 법률 문구(정보통신망법 제44조의2의 임시조치·통지)와 처리방침 판·시행일은 사용자 확인이 필요하다.
- 신고 기록의 보관 기간은 정해진 것이 없다(기존 신고와 같다).

### 앞 설계에서 고칠 문장

- 관리자 검토·제재 5-2: 탭 `커뮤니티 | 선배 | 제재`에 `금칙어`를 더하고, `커뮤니티` 탭에 공개 포트폴리오 신고를 함께 보인다.
- 같은 문서 DEC-280의 '계정마다 24시간 20건'은 로그인 신고에만 적용한다. 공개 포트폴리오 신고는 접속 주소 제한(DEC-418)을 쓴다.
- 같은 문서 DEC-278·6-4: 제재 중 막는 것에 매니저 권한을 더한다. 방장의 소유자 관리는 지금 결정대로 허용한다.
- `docs/policy/community-policy.md:50`: 공개 포트폴리오에 신고 단추가 생긴다.
