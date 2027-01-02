# 개인정보처리방침 v2.7 초안

작성일 2027-01-02. **시행 전 초안이며 화면에 싣지 않았다.** 지금 시행하는 판은 v2.6(2027-01-01)이다. 시행일은 서비스를 처음 공개하는 날이다(DEC-482). 아래 `<시행일>`은 공개하기 직전에 그 날짜로 바꾼다. 법률 검토는 받지 않았고, 3차 개발로 문구가 모두 모인 뒤 공개 전에 한 번 받는다.

## 배포 조건

아래 문구가 설명하는 기능(업무 기록의 공수 계산표·인수인계 문서, 버그 제보에 함께 보내는 정보와 첨부, 로그인 목록, 2단계 인증, 만료 때 입력 보관, 같이 하기, 비밀번호 재설정 코드와 임시 비밀번호)은 v2.7을 싣기 전에 배포하지 않는다. 코드는 예정 판과 날짜에 따른 자동 전환을 지원하지 않으므로, 시행일에 [아래 파일](#시행일에-고칠-곳)을 한 번에 고쳐 배포한다.

관리자 새 글 확인과 커뮤니티 이용 제한(경고·정지)이 들어간 `main`은 아래를 모두 마친 뒤에 배포한다.

- 이 문서의 해당 문장(1·3·4·5·10절)과 [약관 제8조 문구](#약관-제8조-문구)를 화면에 싣는다.
- 2027-01-02 현재 서비스를 공개하지 않아 가입한 회원이 없다. 그래서 약관 제8조는 30일 전 공지 없이 처음 공개하는 날부터 적용한다(DEC-482, 법률 검토 때 함께 확인한다). 공개한 뒤에 회원에게 불리하게 바꾸면 **시행 30일 전부터** 서비스 공지로 알린다(약관 제2조).

## 바꾸는 문장

v2.6의 절 번호를 그대로 쓴다. '바꿈'은 같은 항목의 문장을 갈아 끼우고, '더함'은 그 절에 새 줄을 넣는다. 화면의 본문은 한국어만 제공하며 영어는 확인용 번역이다.

### 1. 수집하는 개인정보 항목

바꿈(이용자가 직접 적거나 올릴 때)

> 이용자가 직접 적거나 올릴 때: 일정·할 일·루틴·일기와 기분·메모·머니로그·집중 기록, 업무 기록(공수 계산표, 인수인계 문서 포함. 인수인계 문서에 이용자가 적은 인수자 이름과 담당자·연락처 같은 다른 사람의 정보 포함), 채팅과 커뮤니티 글, 첨부파일

> What you write or upload: events, tasks, routines, diary and mood, memos, money logs, focus records, work records (including effort sheets and handover documents, and information about other people that you write there, such as the successor's name and contact persons), chat and community posts, and attachments

바꿈(문의하거나 신고할 때)

> 문의하거나 신고할 때: 문의 내용, 신고 사유, 신고한 글이나 채팅 메시지의 신고 시점 내용. 버그를 제보할 때는 화면에 보이는 값을 켜 둔 경우에만 직전 화면의 주소 형태(실제 번호 제외), 앱 버전, 기기 종류와 화면 크기, 브라우저 정보를 함께 받습니다. 직접 고른 스크린샷도 받습니다.

> When you contact us or report something: your message, the report reason, and the reported post or chat message as it was when you reported it. With a bug report, and only while the switch on the form is on, we also receive the previous screen's address pattern (without IDs), app version, device type and screen size, and browser details. We also receive the screenshots you choose to attach.

더함

> 로그인할 때: 브라우저나 앱의 종류, 운영체제 종류, 로그인한 시각, 마지막 이용 시각. 로그인 목록에는 접속 IP와 브라우저가 보내는 원래 문자열을 저장하지 않습니다.

> When you log in: the kind of browser or app, the kind of operating system, the login time, and the last time it was used. The login list does not store your IP address or the raw browser identification string.

더함

> 커뮤니티 이용을 제한할 때: 커뮤니티 이용 제한 기록(종류·사유·기간)

> When community use is restricted: a community restriction record (type, reason, and period)

더함

> 2단계 인증을 켤 때: 인증 앱의 비밀 값(암호화해 저장), 복구 코드(되돌릴 수 없는 값으로 바꿔 저장)

> When you turn on two-factor authentication: the authenticator app secret (stored encrypted) and recovery codes (stored as one-way values)

더함

> 2단계 인증을 켜거나 끌 때, 인증 앱을 바꾸거나 복구 코드를 다시 받을 때, 코드를 여러 번 틀려 막힐 때, 관리자가 2단계 인증을 초기화할 때: 그 일의 종류, 계정 번호(초기화는 처리한 관리자의 계정 번호 포함), 시각(운영 기록)

> When you turn two-factor authentication on or off, change the authenticator app, get new recovery codes, or are blocked after repeated wrong codes, and when an administrator resets your two-factor authentication: the kind of event, your account number (for a reset, also the account number of the administrator), and the time (operation records)

더함

> 비밀번호 재설정 코드와 임시 비밀번호는 되돌릴 수 없는 값으로 저장하고, 본인 확인 요청의 메일은 운영자가 받습니다.

> Password reset codes and temporary passwords are stored as one-way values, and the operator receives the email you send to verify your identity.

더함

> 비밀번호 재설정 코드를 받을 때, 재설정 코드나 임시 비밀번호로 새 비밀번호를 정할 때, 최고 관리자가 계정을 복구하려고 본인 확인 자료를 보거나 임시 비밀번호를 발급할 때: 그 일의 종류, 계정 번호(관리자가 한 일은 처리한 관리자의 계정 번호 포함), 새 비밀번호를 정한 방법, 발급하면서 기존 비밀번호를 폐기하거나 정지를 풀었는지, 시각(운영 기록). 코드와 비밀번호는 운영 기록에 적지 않습니다.

> When you get a password reset code, when you set a new password with a reset code or a temporary password, and when a super administrator views identity check information or issues a temporary password to recover your account: the kind of event, your account number (for actions by an administrator, also the account number of the administrator), how the new password was set, whether the existing password was discarded or a suspension was lifted when the temporary password was issued, and the time (operation records). Codes and passwords are not written in the operation records.

더함

> 같이 하기에 참여할 때: 참여한 채팅방, 화면에 보일 타이머 기록 번호, 그 방에 들어온 시각. 참여를 끝내거나 참여한 지 12시간이 지나면 지웁니다. 방별 참여자 목록의 계정 번호는 아무도 그 방의 목록을 읽지 않으면 최대 24시간 가까이 남을 수 있습니다.

> When you join Focus together: the chat room you joined, the ID of the timer record to show, and the time you became a member of that chat room. Deleted when you leave, or 12 hours after joining. Your account number in a room's participant list can remain for up to nearly 24 hours if no one reads that room's list.

### 2. 개인정보의 수집 및 이용 목적

바꿈

> 운영자는 수집한 정보를 회원 확인과 계정 관리, 로그인한 곳 확인, 기록 저장과 공유, 이용자 기록으로 알림 만들기, 문의 답변과 버그 확인, 신고 처리와 이용 제한, 재직 확인, 비밀번호 추측과 대량 가입 방지, 장애 확인에만 씁니다.

> We use the information only to identify members and manage accounts, show where you are logged in, store and share records, create notifications from your records, answer inquiries and check bugs, handle reports and restrictions, verify employment, prevent password guessing and mass sign-ups, and diagnose failures.

### 3. 개인정보의 보유 및 이용 기간

더함

> 로그인 목록은 그 로그인이 만료하고(마지막 이용에서 14일) 30일이 지나면 지웁니다. 로그아웃한 로그인도 같습니다.

> A login list entry is deleted 30 days after that login expires (14 days after it was last used). The same applies to logins you have logged out of.

더함

> 신고한 커뮤니티·선배 글의 신고 시점 제목과 본문은 신고 처리를 마치거나 글쓴이의 계정 자료를 지울 때 지웁니다. 그 전에는 글쓴이가 글을 고치거나 지워도 남으며 운영 관리자와 최고 관리자만 봅니다.

> The title and text of a reported community or mentor post, as they were when it was reported, are deleted when the report is closed or when the author's account data is deleted. Until then they remain even if the author edits or deletes the post, and only operations administrators and super administrators can see them.

더함

> 커뮤니티 이용 제한 기록은 계정 자료를 지울 때까지 보관합니다.

> Community restriction records are kept until your account data is deleted.

더함

> 2단계 인증 정보는 2단계 인증을 끄거나 초기화하거나 계정 자료를 지울 때 지웁니다. 설정을 끝내지 않은 인증 앱의 비밀 값은 다시 설정해 바꾸거나 계정 자료를 지울 때까지 남습니다.

> Two-factor authentication data is deleted when you turn it off, when it is reset, or when your account data is deleted. An authenticator secret from a setup you did not finish stays until you replace it by starting setup again or your account data is deleted.

더함

> 버그 제보의 스크린샷은 올린 뒤 180일이 지나면 볼 수 없고, 답변을 마치면 그 기한을 답변 뒤 90일로 앞당깁니다(180일을 넘기지 않습니다). 운영 관리자가 문의를 답변 완료가 아닌 상태로 되돌리면, 아직 기한이 남은 그림은 올린 때부터 180일로 돌아갑니다. 기간이 지난 그림은 늦어도 다음 날까지 지웁니다. 백업 사본에는 백업 보관 기간이 끝날 때까지 남습니다. 이용자는 내 문의에서 바로 지울 수 있습니다.

> Bug report screenshots can no longer be viewed 180 days after upload. Once the inquiry is answered, the limit moves up to 90 days after the answer (never beyond the 180 days). If an operations administrator moves the inquiry back from the answered state, images that have not yet expired return to 180 days from upload. Expired images are deleted by the next day at the latest. Copies in backups remain until the backup retention period ends. You can delete them at any time from My inquiries.

더함

> 비밀번호 재설정 코드와 임시 비밀번호는 쓰거나 비밀번호를 바꾸거나 관리자 역할이 바뀌거나 계정 자료를 지울 때 지웁니다. 임시 비밀번호는 발급한 지 24시간이 지나면 쓸 수 없습니다. 본인 확인을 위해 받은 메일은 복구를 마친 뒤 30일이 지나면 지웁니다.

> Password reset codes and temporary passwords are deleted when they are used, when your password changes, when an administrator role is added or removed, or when your account data is deleted. A temporary password can no longer be used 24 hours after it is issued. The email you send to verify your identity is deleted 30 days after the recovery is completed.

더함

> 2단계 인증과 계정 복구의 운영 기록(1절)과 관리자가 계정, 신고, 문의, 게시글, 선배 인증에 한 조치(첨부 열람 포함)의 기록(조치의 종류와 내용, 이용자와 관리자의 계정 번호, 시각)은 계정 자료를 지운 뒤에도 남습니다. 커뮤니티 이용 제한과 해제도 이 조치에 들어가며 사유는 남기지 않습니다.

> The two-factor authentication and account recovery operation records (section 1) and the records of actions administrators took on accounts, reports, inquiries, posts, and mentor verification, including viewing attachments (the kind and details of the action, the account numbers of the user and the administrator, and the time) remain after your account data is deleted. These actions include placing and lifting community restrictions; the reason is not kept.

### 4. 개인정보를 지우는 절차와 방법

바꿈(첫 항목의 마지막 문장)

> 이메일과 닉네임도 지우고 계정 번호와 지운 시각, 2단계 인증과 계정 복구의 운영 기록, 관리자가 한 조치의 기록(3절)만 남깁니다.

> We also delete your email and nickname, and keep only your account number, the time of deletion, the two-factor authentication and account recovery operation records, and the records of administrator actions (section 3).

### 5. 다른 사람에게 보이는 정보

더함

> 버그 제보의 스크린샷은 운영 관리자와 최고 관리자만 볼 수 있고, 열어 본 기록을 남깁니다.

> Bug report screenshots can be viewed only by operations administrators and super administrators, and each view is logged.

더함

> 비밀번호를 잃은 계정을 복구할 때, 본인 확인을 위해 최고 관리자가 그 계정의 마지막 로그인 시각과 로그인한 기기 목록(기기·브라우저 종류와 시각)을 봅니다.

> When we recover an account whose password was lost, a super administrator views that account's last login time and the list of logged-in devices (kind of device and browser, and times) to verify the owner's identity.

> 운영자는 운영 기준을 확인하려고 커뮤니티(비공개 포함)와 선배 게시글을 볼 수 있습니다.

> To check that the community rules are followed, operators can view posts in communities (including private ones) and mentor posts.

> 채팅방에서 '같이 하기'에 참여하면 그 방 구성원에게 닉네임, 집중·쉼 상태, 기록한 시간이 보입니다. 타이머 제목과 기록 내용, 화면과 영상은 보이지 않습니다. 어느 한쪽이라도 차단하면 서로 보이지 않습니다. 앱을 닫아도 타이머가 돌거나 멈춰 있는 동안과 끝낸 뒤 15분 동안 계속 보입니다. 그 뒤에는 숨겨지지만 참여는 남아 있습니다. 참여한 지 12시간 안에 집중 화면에서 타이머를 시작하거나, 다른 화면에서 시작한 타이머가 있는 채로 집중 화면을 열거나 돌아오면 다시 보입니다. 참여한 지 12시간이 지나거나 '참여 끝내기'를 누르면 사라집니다.

> When you join Focus together in a chat room, its members can see your nickname, whether you are focusing or resting, and recorded time. Your timer title, record contents, screen and video are not shown. People are hidden from each other if either of them has blocked the other. Even if you close the app, you stay visible while your timer runs or is paused and for 15 minutes after it ends. After that you are hidden but still joined. Within 12 hours of joining, you appear again if you start a timer on the Focus screen, or open or return to the Focus screen while a timer started elsewhere is active. You disappear 12 hours after joining or when you choose Leave.

### 6. 이용자의 기기에 저장하는 정보

v2.6에 tb_device 쿠키 안내가 이미 있다. 보관 기간과 속성을 더한다.

바꿈(쿠키)

> 쿠키(tb_device): 로그인 실패 횟수를 기기별로 세는 데만 씁니다. 로그인에 성공하거나 비밀번호를 바꾸거나 2단계 인증을 켜고 끄고 인증 앱을 바꿀 때 새로 저장하고 90일 동안 남으며, 로그인 요청에만 보내고 화면의 스크립트는 읽을 수 없습니다. 광고나 이용 분석에는 쓰지 않습니다. 브라우저 설정에서 쿠키를 막거나 지울 수 있고, 그래도 로그인할 수 있습니다. 다만 다른 사람이 내 이메일로 로그인에 여러 번 실패하면 내 로그인도 잠시 막힐 수 있습니다.

> Cookie (tb_device): used only to count failed logins per device. It is saved anew when you log in successfully, change your password, turn two-factor authentication on or off, or change the authenticator app, lasts 90 days, is sent only with login requests, and cannot be read by page scripts. It is not used for advertising or analytics. You can block or delete cookies in your browser settings and still log in. However, if someone else repeatedly fails to log in with your email, your own login may be blocked for a while.

바꿈(브라우저 저장소)

> 브라우저 저장소: 로그인 정보, 화면 설정, 아직 서버로 보내지 못한 기록, 로그아웃한 상태에서 쓴 기록, 로그인이 만료될 때 적던 내용과, 저장한 것을 고치던 중이면 비교하려고 함께 두는 고치기 전의 저장된 내용(같은 계정에만 최대 1시간. 웹은 그 탭에, 휴대폰·데스크톱 앱은 메모리에만 두며, 저장하거나 버리거나 로그아웃하거나 탭·앱을 닫으면 지움. 비밀번호·인증 코드·전화번호·이메일·파일 칸은 담지 않음)

> Browser storage: login information, display settings, records not yet sent to the server, records written while logged out, and what you were typing when your login expired, together with the previously saved content of the item you were editing, kept for comparison (kept for at most one hour and only for the same account, in that tab on the web and in memory only in the mobile and desktop apps; removed when you save or discard it, log out, or close the tab or app; password, verification code, phone number, email, and file fields are not kept)

### 7. 개인정보를 지키는 방법

바꿈

> 비밀번호는 원래 값을 알 수 없게 바꿔 저장하고, 인증 앱의 비밀 값은 암호화합니다.

> Passwords are stored as one-way values, and authenticator app secrets are encrypted.

### 10. 처리방침 변경과 개정 이력

개정 이력 맨 앞에 더함

> <시행일> v2.7 — 업무 기록의 공수 계산표와 인수인계 문서, 버그 제보에 함께 받는 정보와 스크린샷의 보관 기간, 로그인 목록, 2단계 인증과 그 운영 기록, 이용자 기록으로 알림을 만드는 목적, 로그인이 만료될 때 기기에 남는 입력, 로그인 쿠키의 보관 기간, 신고한 글의 신고 시점 내용과 보관 기간, 커뮤니티 이용 제한 기록과 보관 기간, 운영자의 커뮤니티(비공개 포함)·선배 게시글 확인, 계정 자료를 지운 뒤에도 남는 관리자 조치 기록, 같이 하기에서 다루는 정보와 보이는 범위, 비밀번호 재설정 코드와 임시 비밀번호의 저장, 계정 복구 때의 본인 확인과 그 운영 기록 추가

> <시행일> v2.7 — Added effort sheets and handover documents in work records, information and screenshots received with bug reports and their retention, the login list, two-factor authentication and its operation records, creating notifications from your records as a purpose, input kept on your device when a login expires, the retention period of the login cookie, reported posts as they were when reported and how long they are kept, community restriction records and their retention, operators viewing community (including private) and mentor posts, records of administrator actions that remain after account data is deleted, information handled and shown in Focus together, how password reset codes and temporary passwords are stored, and identity checks during account recovery and their operation records

## 약관 제8조 문구

개인정보처리방침이 아니라 [약관](terms.md) 변경이다. 제8조에 아래 항을 더한다. 제7조의 30일 가리기는 그대로 둔다.

> 커뮤니티 규칙을 어기면 운영자는 경고, 1일·7일·30일 이용 정지, 영구 정지를 할 수 있습니다. 이 제한은 계정 정지와 다르며 개인 기록 기능은 계속 쓸 수 있습니다.

> If you break the community rules, the operator can warn you, restrict your community use for 1, 7, or 30 days, or restrict it permanently. This restriction is different from account suspension, and you can keep using your personal records.

## 시행일에 고칠 곳

시행일을 정하고, [본문을 고치는 순서](terms.md#본문을-고치는-순서)대로 아래를 한 커밋에서 고친다.

| 파일 | 고칠 것 |
| --- | --- |
| `frontend/src/components/LegalDocument.vue` | 위 문장, `EDITIONS`의 `v2.7 · <시행일> 시행`, 개정 이력 |
| `backend/src/main/java/kr/timebar/diary/auth/LegalEdition.java` | `PRIVACY = "2.7"` |
| `frontend/src/features/i18n/dictionary.mjs` | `v2.7 · <시행일> 시행`의 영어 |
| `frontend/tests/withdrawal-view.test.mjs`, `frontend/tests/work-history.test.mjs` | v2.6을 단정하는 줄 |
| `docs/policy/README.md` | 화면에 실은 판 |
| `docs/policy/terms.md`, `LegalDocument.vue`의 약관 | 제8조 문구, 약관 판과 시행일(처음 공개하는 날) |

- 처음 공개하는 날 시행하므로 미리 알릴 회원이 없다. 공개한 뒤에 바꿀 때는 시행하기 전에 서비스 공지로 알린다(처리방침 10절).
- 이미 가입한 사람의 동의 판(`users.privacy_ver`)은 바뀌지 않는다. 다시 동의받는 화면은 없다.
- 이전 판을 다시 보는 화면은 없다. 개정 이력에 요약만 남는다.
