# 관리자 보안 설계: 이상 접속 확인(IMP-114), 위험한 파일·링크 점검(IMP-115)

- 작성일: 2026-12-29
- 상태: 설계, 작업자 판단은 2026-12-29 사용자 확정, 구현 안 함
- 기준 커밋: 8ee9cd46
- 결정 번호: DEC-307 ~ DEC-312
- Flyway: V30 (`db/workspace/V30__security_records.sql`)
- 앞 설계와의 의존
  - [관리자 앱 분리](2026-12-26-admin-app-design.md): 관리자 화면은 `frontend/src/admin` 앱, 접속은 SSH 터널.
  - [모니터링 1차](2026-12-26-monitoring-design.md): `/admin/logs` 화면에 구역을 더한다. 요청 수·오류 수는 다시 만들지 않는다.
  - [2단계 인증·로그인 세션](2026-12-29-user-2fa-sessions-design.md)(V23): `login_session`은 본인이 보는 목록이며, 최고 관리자는 계정 복구의 본인 확인 때만 본다(사용자 결정 2026-12-29, DEC-344~349). 주소를 저장하지 않는다. 이 설계의 관리자 계정 로그인 시도 기록은 별도 표다. 그 결정은 바꾸지 않는다.
  - [버그 제보](2026-12-29-automation-bugreport-design.md), [사진·휴지통](2026-12-29-photo-trash-design.md): 스크린샷·프로필 사진·다이어리 사진의 내용 판별과 다시 인코딩은 그 설계가 정한다. 여기서 다루지 않는다.
  - [검토·제재](2026-12-29-admin-moderation-design.md): 새 글 확인·삭제·제재는 그 설계가 맡는다. Discord 발송기는 그 설계가 만드는 것을 다시 쓴다(없으면 이 묶음이 같은 모양으로 만든다).

## 1. 의도·목표·제외

의도: 혼자 운영하는 관리자가 "관리자 계정에 누가 로그인을 시도했나, 로그인 실패가 몰리나"를 알고, 다른 사람에게 퍼지는 파일과 링크 가운데 위험한 것을 서비스가 막거나 표시한다.

목표
1. `/admin/logs`에서 최근 7일·30일의 로그인 실패·잠금·거절된 요청 수, 지금 잠긴 계정, 관리자 계정에 대한 로그인 시도를 본다.
2. 관리자 계정 잠금과 처음 보는 기기의 관리자 로그인은 Discord로 안다.
3. 공유 첨부는 실행될 수 있는 계열을 받지 않는다. 그 밖의 파일은 형식을 확인했는지 알려 준다.
4. 눌러서 여는 링크는 위험한 모양이면 저장되지 않거나 링크가 되지 않고, 의심스러우면 이유가 보인다.

제외
- 바이러스 검사기(ClamAV 등), 외부 평판 조회 서비스, 파일 내용 열람.
- 접속 차단 목록, 관리자가 편집하는 도메인 차단 목록, 자동 계정 정지.
- 일반 사용자의 로그인 이력(주소·기기) 저장과 화면.
- SSH 접속 기록(서버 운영체제 로그). 운영 매뉴얼에 확인 명령만 적는다.
- 채팅·커뮤니티·공지의 일반 글 속 주소를 자동 링크로 만드는 일. 지금처럼 글자로 둔다.

하지 말 것
- 입력한 비밀번호·2단계 코드·토큰·User-Agent 원문·요청 본문·쿼리 문자열을 새 표에 넣지 않는다.
- 일반 사용자의 이메일·IP를 실패 건별로 쌓지 않는다.
- Discord 알림에 이메일·IP·계정 ID를 넣지 않는다.
- 기록 저장이 실패했다고 로그인이나 요청 결과를 바꾸지 않는다.
- 관리자 API 코드를 사용자 빌드에 넣지 않는다.

## 2. 지금 상태

경로 줄임: `J` = `backend/src/main/java/kr/timebar/diary`, `F` = `frontend/src`.

| 항목 | 상태 |
|---|---|
| 잠금 | 실패 5회에 15분(`J/auth/LoginThrottleEntity.java:24-25`), 로그인 처리(`J/auth/AuthService.java:139-182`), 2단계 코드 실패는 `ADMIN_2FA`(`J/auth/ThrottleKeyType.java`) |
| 기기 구분 | 서버가 서명한 기기 토큰 `tb_device`를 확인해 기기 ID를 얻는다(`J/auth/AuthService.java:124-136,192`) |
| 관리자 화면 | `/admin/logs`(`F/admin/menu.js`, `F/views/admin/AdminMonitoringView.vue`), `GET /api/admin/monitoring`(`J/contract/AdminController.java:37-38`), 감사 로그 `AdminService.audit`(`J/operations/AdminService.java:248`) |
| 공유 첨부 | `J/records/AttachmentController.java`. 크기 10 MiB·보관 기간·그룹 공유 규칙은 이 설계에서 바꾸지 않는다 |
| 다시 쓸 함수 | 파일 이름 정리 `cleanName`, 앞 바이트 판별(`J/work/PortfolioAttachmentService.java:125-152`) |
| 서버 링크 검사 | 한 곳 `FeatureInput.webUrl`(`J/feature/FeatureInput.java:251-257`). 근거 링크 `links`(`:232-241`)와 채용 공고 `postingUrl`(`:138`)이 쓴다 |
| 화면 링크 | `isWebUrl`(`F/features/career/careerModel.mjs:56`), 누를 수 있는 곳은 `F/views/career/CareerActivitiesView.vue:157`, `F/views/career/JobApplicationsView.vue:147`, `F/views/share/PublicPortfolioView.vue:87`, `F/components/share/TeamResults.vue:189` |
| 처리방침 | 자동 수집 항목에 접속 IP·시각·처리 결과·실패 횟수가 있고(`F/components/LegalDocument.vue:141`), 로그인 실패 기록 30일(`:147`) |

## 3. 검토한 방식

접속 기록

| 방식 | 장점 | 단점 |
|---|---|---|
| A. 접근 로그 파일을 읽어 보여 준다 | 새 표 없음 | API가 프록시 컨테이너의 파일을 읽어야 하고 용량 순환이라 1년 보관을 보장하지 못함 |
| B. **하루 단위 개수 표 + 관리자 로그인 시도 표** (선택) | 개인정보가 적고 작음. 재시작·API 2대에도 남음 | 누가 어떤 요청을 거절당했는지는 모름(필요하면 접근 로그를 본다) |
| C. 모든 인증 사건을 한 건씩 저장 | 추적이 쉬움 | 이메일·IP가 대량으로 쌓이고 공격 때 표가 급증 |

파일 검사

| 방식 | 비용·라이선스 | 판단 |
|---|---|---|
| A. **실행 계열 차단 + 아는 형식은 앞 바이트 확인** (선택) | 추가 비용·의존성 없음. 있는 판별 방식 재사용 | 알려진 악성코드는 못 잡음. 실행·스크립트·매크로 계열을 처음부터 안 받아 위험 대부분을 줄임 |
| B. ClamAV `clamd` 컨테이너 | 무료(GPL-2.0, 별도 프로세스로 호출). 공식 문서 기준 RAM 최소 3 GiB·권장 4 GiB, 서명 갱신 때 2.4 GiB 이상 일시 필요([Docker 안내](https://docs.clamav.net/manual/Installing/Docker.html)) | 서버 메모리 증설 비용과 서명 갱신 운영이 생김. 운영 서버가 아직 없어 보류 |
| C. 외부 검사 API | 유료·외부 전송 | 사용자 파일을 밖으로 보내므로 제외 |

B는 서버 RAM 8 GiB 이상이고 모르는 사람끼리 파일을 주고받게 될 때 다시 본다. 그때도 A는 그대로 두고 저장 전에 한 단계를 더한다.

## 4. 결정

### 사용자 결정
- 관리자 로그인 기록(관리자 계정에 대한 로그인 시도)은 **1년**(365일) 보관한다(2026-12-29). backlog IMP-114의 90일을 이 값으로 바꾼다.

범위(IMP-114의 세 가지 기록, IMP-115의 막기 또는 표시)는 backlog IMP-114·115의 문장을 따른다.

### 작업자 판단(2026-12-29 사용자 확정)

**DEC-307 저장 최소화.** 새로 저장하는 것은 둘뿐이다. (1) 날짜·종류별 개수(개인 식별 값 없음, 90일) (2) 관리자 계정에 대한 로그인 시도(1년, 사용자 결정). 지금 잠긴 계정은 이미 있는 잠금 표를 읽기만 한다.

**DEC-308 관리자 계정에 대한 로그인 시도.** 관리자 역할 계정의 성공, 비밀번호 실패, 코드 실패, 잠김 시작을 남긴다. 어느 앱으로 들어왔는지와 무관하게 남긴다.
- 성공은 로그인을 마치는 두 경로에서만 남긴다: 비밀번호 로그인 완료(`J/auth/AuthService.java:173-174`)와 로그인의 코드 단계 완료(`J/operations/AdminTwoFactorService.java`의 `signIn`). `startSession`을 부르는 다른 곳(비밀번호 변경, 설정에서 2단계 등록)은 남기지 않는다.
- 코드 실패는 로그인의 코드 단계와 로그인한 상태의 재확인 둘 다 남긴다.
- 주소: 기록하는 주소와 "내부" 표시는 연결해 온 주소 기준이고, 클라이언트가 요청에 담아 보낸 값에 좌우되지 않아야 한다. 관리자 입구와 일반 입구 모두 그렇고, 배포 구성까지 포함해 만족해야 한다(8절 시험).
- 사설·루프백 주소는 화면에 "서버 내부(터널 포함)"로 적는다. SSH 터널의 실제 출발지는 서버의 SSH 로그에서 본다.
- 기기: 판단의 근거는 서버가 서명한 기기 토큰이다. 기기 ID의 SHA-256 앞 16자(`device_ref`)를 저장한다. "처음 보는 기기"는 그 관리자의 이전 `SUCCESS` 행에 같은 `device_ref`가 없을 때다(보관 중인 1년 안). 기기 표시를 새로 주는 다른 경로(비밀번호 변경, 설정의 2단계 등록) 뒤 첫 로그인은 한 번 "처음 보는 기기"가 되는데 그대로 둔다.
- User-Agent로 고른 고정 이름(Windows/macOS/Linux/Android/iOS/기타 · Chrome/Edge/Firefox/Safari/기타)은 접속하는 쪽이 바꿀 수 있으므로 "참고" 표시를 붙이고 판단에 쓰지 않는다. 분류 함수는 2단계 인증 설계의 것을 다시 쓴다.

**DEC-309 화면과 알림.** 메뉴를 늘리지 않고 `/admin/logs` 아래 "접속 이상" 구역을 둔다. 권한은 그 화면과 같은 `ADMIN_SYSTEM`(최고 관리자 포함). 관리자 잠김 시작과 처음 보는 기기의 로그인 성공은 Discord로 알린다. 같은 종류는 10분에 한 번. 웹훅이 비어 있으면 보내지 않는다. 화면의 조치 버튼(잠금 해제·차단)은 만들지 않는다. 잠금은 15분 뒤 풀린다.

**DEC-310 공유 첨부 형식.** 실행될 수 있는 계열만 막는다. 나머지는 받고, 확인하지 못한 것은 경고를 붙인다. 확장자는 마지막 것 하나로 보고 대소문자를 가리지 않으며 끝의 점·공백은 떼고 본다. 요청의 Content-Type은 보지 않는다.

막는 계열(400)
- 실행·설치: exe dll msi com scr pif cpl lnk reg apk ipa app dmg pkg deb rpm jar iso img
- 스크립트: bat cmd ps1 sh command vbs vbe js mjs jse wsf wsh hta py rb pl php jsp
- HTML·SVG: html htm xhtml mht mhtml svg svgz
- 매크로 문서: docm dotm xlsm xltm xlam xlsb pptm potm ppam ppsm sldm
- 확장자와 무관하게 내용이 실행 파일 표식(MZ, ELF, Mach-O), `#!`, `<!doctype html`·`<html`·`<svg`·`<script`(대소문자·앞 공백 무시)인 파일

내용을 확인하는 형식(표식이 다르면 400)

| 확장자 | 내용 확인 |
|---|---|
| pdf / png / jpg·jpeg / webp / gif | 각 형식의 시작 표식 |
| heic / mp4 / m4a | 5~8번째 바이트 `ftyp` |
| mov | 5~8번째 바이트가 `ftyp`·`moov`·`mdat`·`free`·`skip`·`wide`·`pnot` 중 하나 |
| mp3 / wav | `ID3` 또는 MPEG 프레임 표식 / `RIFF`+`WAVE` |
| zip / hwpx / odt·ods·odp | ZIP 표식 `PK` |
| docx·xlsx·pptx | ZIP 표식, 또는 암호 걸린 문서의 OLE 복합 문서 표식 |
| hwp | OLE 복합 문서 표식 |
| txt / md / csv | NUL 바이트 없음(UTF-16 BOM으로 시작하면 허용) |

- 그 밖(옛 doc·xls·ppt, json, 7z, 확장자 없음 등)은 받고 "확인하지 않은 형식" 경고를 붙인다.
- 압축(zip 7z rar gz tar)은 안을 열지 않고 "압축 파일 · 안의 내용은 확인하지 않아요"를 붙인다.
- 저장돼 있는 파일은 지우지 않는다. 이름이 막는 계열이면 "위험할 수 있는 형식"을 붙이고 **올린 사람만** 확인 창을 거쳐 받는다. 다른 그룹 구성원의 내려받기는 403이다.
- 파일 이름은 `cleanName`으로 정리한다(제어·방향 전환 문자 치환, 1~200자). 확장자를 거꾸로 보이게 하는 속임을 막는다.
- 백업 복원도 첨부 이름에 같은 정리를 적용하되, 옛 백업을 형식 때문에 거절하지 않는다. 정리 뒤에도 이름 규칙에 어긋나면 200자로 자르거나 `file`로 바꿔 복원한다.

**DEC-311 검사기는 붙이지 않는다.** 3절의 B는 보류. 화면과 도움말에 "바이러스 검사를 했다"는 뜻의 문구를 쓰지 않는다.

**DEC-312 링크 기준.** 서버와 화면이 같은 표를 따른다. 판정 전에 호스트를 정규화(NFKC 뒤 IDN ASCII 변환, 소문자, 끝의 점 제거, IP의 10진·16진 표기 통일)한다. 서버·화면은 시험 벡터 파일 하나(`frontend/tests/fixtures/link-rules.json`)를 함께 읽는다. "남이 보는 글"은 팀 결과(`TEAM_RESULT`)와 포트폴리오(`PORTFOLIO`) 링크, "나만 보는 글"은 그 밖(이력서, 활동, 채용 공고 주소)이다.

| 조건 | 남이 보는 글 | 나만 보는 글 |
|---|---|---|
| http·https 아님, 호스트 없음 | 막음 | 막음 |
| 주소에 `사용자@` 부분이 있음 | 막음 | 막음 |
| 사설·루프백·링크로컬 IP, `localhost`, 점 없는 이름, `.local`·`.internal` | 막음 | 표시 |
| 공인 IP 숫자 | 표시 | 표시 |
| `http`(암호화 안 됨) | 표시 | 표시 |
| 정규화한 호스트에 `xn--`(한글 도메인 포함) | 표시 | 표시 |
| 짧은 주소 서비스(bit.ly, t.co, tinyurl.com, goo.gl, is.gd, me2.do, han.gl, url.kr) | 표시 | 표시 |
| 경로가 `.exe .msi .apk .dmg .pkg .bat .cmd .scr .js .vbs .ps1 .jar`로 끝남 | 표시 | 표시 |

- 막음: 새로 적어 넣은 링크의 저장은 400. 수정 저장에서 그 항목에 이미 저장된 링크와 글자가 같은 것은 새 조건을 적용하지 않고 통과시킨다(수정 경로가 저장된 링크를 검사에 넘긴다). 백업 복원에도 새 조건을 적용하지 않는다.
- 저장돼 있는 막음 주소는 링크가 아니라 글자로 보이고 "열 수 없는 주소" 표시. 공개 포트폴리오에서는 그 주소를 아예 보이지 않는다(서버 공개 응답에서도 뺀다).
- 표시: 저장·열기는 되고 링크 아래 이유 한 줄. 확인 창은 띄우지 않는다.
- 오류 문구에는 몇 번째 줄인지와 호스트만 넣는다. `사용자@` 부분, 경로, 쿼리는 넣지 않는다. 호스트를 읽지 못하면 줄 번호만 넣는다.

## 5. 화면

`Tb*` 컴포넌트와 관리자 화면의 기존 `.card.list`·`.badge`·`.filter`만 쓴다. 새 색·간격 없음. 상태는 색과 글자 이름표를 함께 쓴다.

넓은 화면 `/admin/logs` (기존 내용 아래)

```
접속 이상                                  [7일] [30일]
┌ 로그인 실패 41 ┐┌ 잠금 3 ┐┌ 거절된 요청 128 ┐┌ 막은 파일·링크 2 ┐
날짜         실패  잠금  401  403  429  파일  링크
12-29          12     1   30    2    0     1     0
...
지금 잠긴 곳 (2)
 [로그인] ab***@example.com · …7K2Q    14:32까지
 [2단계 코드] 계정 확인 안 됨           14:40까지
관리자 계정 로그인 시도 (1년 보관)
 12-29 14:02  ad***  [성공][처음 보는 기기]  서버 내부(터널 포함)  macOS·Chrome(참고)  기기 3f9a…
 12-29 13:58  ad***  [코드 실패]            203.0.113.7          Windows·Edge(참고)
                                                   [이전] 1/3 [다음]
```

390·320px: 숫자 카드는 2열(320px는 1열), 날짜 표는 날짜마다 카드 한 장(0인 종류는 생략), 로그인 시도는 `시각·계정 / 이름표 / 주소 / 기기` 네 줄. 버튼 44px 이상. 가로 스크롤 없음.

상태
- 로딩·오류(다시 시도)·빈 목록: `TbStateView`. 빈 문구는 아래 표. 이 구역이 실패해도 위의 모니터링 값은 그대로 보인다(호출 분리).
- 비로그인: 관리자 로그인으로. 역할 없음: 메뉴가 안 보이고 API는 403.
- 비활성: 첫 쪽·끝 쪽의 이전·다음.
- 키보드: 기간 버튼은 `aria-pressed`, 쪽 이동 뒤 포커스는 목록 제목. 표는 `<table>`과 `<th scope>`.

공유 파일 화면(`F/views/share/SharedFilesView.vue`)
```
[파일 선택]  10 MiB까지. 실행 파일·스크립트·HTML·매크로 문서는 올릴 수 없어요
 report.zip      [압축 파일 · 안의 내용은 확인하지 않아요]          [내려받기]
 old.doc         [확인하지 않은 형식]                              [내려받기]
 setup.exe       [위험할 수 있는 형식]   올린 사람이 아니면 버튼 비활성 + 이유 글
```
좁은 화면에서는 이름표가 파일 이름 아래 줄로 간다. 업로드 거절은 파일 칸 아래 `role="alert"`, 고른 값 유지. `accept`로 고를 수 있는 형식을 좁히지 않고 서버가 판정한다.

링크 표시: 링크 다음 줄에 작은 글자 `주소 확인 필요: <이유>`를 두고 `aria-describedby`로 링크와 잇는다. 네 화면이 같은 작은 컴포넌트 하나(`F/components/SafeLink.vue`)를 쓴다. 공개 포트폴리오는 비로그인도 같은 표시다.

문구

| 한국어 | 영어 |
|---|---|
| 접속 이상 | Unusual access |
| 로그인 실패 / 잠금 / 거절된 요청 / 막은 파일·링크 | Failed sign-ins / Lockouts / Rejected requests / Blocked files and links |
| 지금 잠긴 곳 | Locked right now |
| 지금 잠긴 곳이 없어요. | Nothing is locked right now. |
| 관리자 계정 로그인 시도 (1년 보관) | Sign-in attempts on admin accounts (kept 1 year) |
| 아직 기록이 없어요. | No records yet. |
| 성공 / 비밀번호 실패 / 코드 실패 / 잠김 | Success / Wrong password / Wrong code / Locked |
| 처음 보는 기기 | New device |
| 서버 내부(터널 포함) | Inside the server (incl. tunnel) |
| 참고 | Reported by the browser |
| 실행 파일·스크립트·HTML·매크로 문서는 올릴 수 없어요. | Programs, scripts, HTML and macro documents aren't allowed. |
| 파일 이름의 확장자와 내용의 형식이 달라요. | The file extension doesn't match its contents. |
| 압축 파일 · 안의 내용은 확인하지 않아요 | Archive · contents not checked |
| 위험할 수 있는 형식 | Potentially unsafe file type |
| 확인하지 않은 형식 | File type not checked |
| 계정 확인 안 됨 | Account unknown |
| 올린 사람만 받을 수 있어요. | Only the uploader can download this. |
| 이 파일은 기기에 해를 줄 수 있어요. 받을까요? | This file could harm your device. Download it? |
| 링크 {n}번째 줄({host})은 저장할 수 없어요. | The link on line {n} ({host}) can't be saved. |
| 열 수 없는 주소 | This address can't be opened |
| 주소 확인 필요: 암호화되지 않은 주소 / 비슷한 글자로 꾸몄을 수 있음 / 짧은 주소라 목적지를 알 수 없음 / 실행 파일을 받는 주소 / 내부망 주소 / 숫자로 된 주소 | Check this address: not encrypted / may imitate another site / short link hides the destination / downloads a program / internal network address / numeric address |

Discord 문구(한국어만): `[Timebar] 관리자 계정이 잠겼어요. 관리자 화면에서 확인하세요.` / `[Timebar] 처음 보는 기기에서 관리자 로그인이 있었어요.`

## 6. API

### 6.1 `GET /api/admin/security?days=7|30&page=0` (새 API)
- 권한: `ADMIN_SYSTEM` 또는 최고 관리자. 2단계 확인 규칙은 다른 관리자 API와 같다. 읽기 전용이라 동시 수정·중복 요청 문제 없음.
- `days`는 7(기본) 또는 30, `page` 0 이상(20건 고정). 그 밖은 400.

```json
{ "daily":  [{ "date": "2026-12-29", "loginFail": 12, "locked": 1, "rejected401": 30, "rejected403": 2,
               "rejected429": 0, "fileBlocked": 1, "linkBlocked": 0 }],
  "locks":  [{ "kind": "LOGIN", "account": "ab***@example.com", "idTail": "7K2Q", "until": "2026-12-29T14:32:00Z" }],
  "admin":  { "items": [{ "at": "...", "account": "ad***@example.com", "idTail": "1A2B", "result": "SUCCESS", "newDevice": true,
               "address": "203.0.113.7", "internal": false, "os": "macOS", "browser": "Chrome", "deviceRef": "3f9a0c1d2e4b5a6f" }],
              "page": 0, "totalPages": 3 } }
```
- `daily`는 빈 날도 0으로 채운다. 날짜 경계는 UTC를 저장하고 화면도 "UTC 기준"이라고 적는다.
- `locks`: `lock_utc`가 미래인 행 가운데 로그인(`EMAIL`·`DEVICE`)과 2단계 코드(`ADMIN_2FA`·`CODE_CHECK`) 잠금. 최대 50건. `account`(앞 두 글자만 남긴 이메일)와 `idTail`(계정 ID 끝 4자리)은 실제 있는 계정만 채우고, 아니면 둘 다 `null`이다.
  - `EMAIL`은 그 이메일의 계정, 코드 잠금은 키의 계정 ID로 찾는다.
  - `DEVICE`는 키의 `device_ref`를 계산해 `admin_login_record`에서 계정을 찾는다. 거기에 없는 기기(일반 계정 포함)는 `null`이다.

### 6.2 기존 API의 바뀌는 동작

| API | 새 요구 | 오류 |
|---|---|---|
| `POST /api/attachments` | DEC-310 차단 계열·내용 확인, 이름 정리. 크기·보관 기간 규칙은 그대로 | 400 `VALIDATION_FAILED` |
| `GET /api/attachments` | 각 행에 `flag`: `null`·`"ARCHIVE"`·`"UNVERIFIED"`·`"UNSAFE_TYPE"` | - |
| `GET /api/attachments/{id}/download` | `UNSAFE_TYPE`이고 올린 사람이 아니면 거절 | 403 |
| 링크를 받는 저장 API | DEC-312 "막음" 조건 거절(바뀌지 않은 저장 링크 제외) | 400 `VALIDATION_FAILED` |
| 공개 포트폴리오 조회 | 막음 주소를 `links`에서 뺀다 | - |

`flag`는 이름에서 계산하며 저장하지 않는다. 설치된 옛 앱은 모르는 필드를 무시한다.

### 6.3 기록 시점(서버 내부)

| 사건 | 개수 | 관리자 기록 |
|---|---|---|
| 비밀번호 틀림(로그인) | `LOGIN_FAIL` | 관리자 계정이면 `FAIL_PASSWORD` |
| 2단계 코드·복구 코드 틀림(로그인·재확인) | `LOGIN_FAIL` | `FAIL_CODE` |
| 그 실패로 잠금이 시작됨 | `LOGIN_LOCKED` | `LOCKED` |
| 로그인 완료(DEC-308의 두 경로만) | - | `SUCCESS` |
| 응답 401·403·429 | `REJECT_401`·`403`·`429` | - |
| 첨부 형식 거절, 차단 계열 파일 내려받기 거절 | `FILE_BLOCKED` | - |
| 링크 거절 | `LINK_BLOCKED` | - |

- 토큰 갱신은 로그인으로 세지 않는다. 잠겨 있는 동안의 추가 시도는 관리자 기록에 더 쌓지 않는다(표 급증 방지).
- 개수는 메모리에 모아 1분마다 DB에 더한다(요청마다 쓰지 않음). 재시작 직전 1분은 잃을 수 있다. API가 2대여도 더하기라 합쳐진다. 더하기는 `UPDATE ... SET cnt = cnt + ?`, 0건이면 `INSERT`, 중복 키면 다시 `UPDATE`.
- 401·403·429는 보안 필터보다 바깥의 서블릿 필터(`RequestIdFilter`처럼) 하나가 응답 상태를 보고 센다. `/actuator/**`는 뺀다. 401에는 만료 토큰의 정상 갱신도 섞이므로 화면 설명에 그렇게 적는다.
- 관리자 기록은 로그인 트랜잭션과 분리해 저장하고, 실패는 로그에만 남긴다. 실패 응답(예외)에도 기록이 남아야 한다.

## 7. 저장

```sql
-- 보안 확인용 개수(개인 식별 값 없음)와 관리자 계정에 대한 로그인 시도.
CREATE TABLE security_daily_count (
    day_utc DATE NOT NULL,
    kind VARCHAR(20) NOT NULL,
    cnt BIGINT NOT NULL,
    PRIMARY KEY (day_utc, kind)
);
CREATE TABLE admin_login_record (
    id CHAR(26) NOT NULL PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL,
    result VARCHAR(16) NOT NULL,
    address VARCHAR(45) NOT NULL,
    os VARCHAR(16) NOT NULL,
    browser VARCHAR(16) NOT NULL,
    device_ref CHAR(16),
    new_device BOOLEAN NOT NULL,
    created_at TIMESTAMP(3) NOT NULL
);
CREATE INDEX ix_admin_login_record_time ON admin_login_record (created_at);
CREATE INDEX ix_admin_login_record_device ON admin_login_record (device_ref);
```
- `user_id` 길이·콜레이션은 구현 때 `users.id`와 맞춘다. 외래 키는 두지 않는다(로그인 중 계정 행 잠금과 얽히지 않게).
- 보관: 개수 90일, `admin_login_record` 365일. 지금 있는 정리 예약 작업(`J/operations/AccountPurge.java`)에서 지운다.
- 계정 삭제(AccountPurge): 그 `user_id`의 `admin_login_record`를 지운다. 개수 표는 대상 없음.
- 관리자 역할을 뺀 계정의 옛 기록은 보관 기간이 끝날 때까지 남는다.
- 내려받기·직접 백업: 넣지 않는다(보안 기록. 직접 백업 범위는 지금대로라는 사용자 결정과도 맞다).
- 감사 로그: 이 화면의 조회는 남기지 않는다. 접속 주소는 가리지 않고 보이지만, 대상은 관리자 계정에 대한 로그인 시도이고 열 수 있는 사람은 운영자 본인 한 명이다.
- 개인정보 문구(`F/components/LegalDocument.vue` 3항): "관리자 계정에 대한 로그인 시도의 시각·접속 주소·기기 종류·결과는 1년 보관한 뒤 지웁니다. 보안 확인용 횟수 통계에는 개인을 알아볼 수 있는 값을 넣지 않습니다." 판: 배포일이 v2.6 시행일(2027-01-01) 전이고 v2.6 동의를 받은 운영 계정이 없으면 v2.6 본문에 넣고, 그 밖에는 새 판·시행일을 사용자가 정한다. 다른 묶음과 합쳐 한 번만 올린다.

## 8. 파일·시험·배포

고칠 파일
- 새로: `V30__security_records.sql`, `J/security/SecurityRecords.java`(개수·관리자 기록·조회·정리), `J/security/RejectCountFilter.java`, `J/records/SharedFileType.java`(형식 표), `F/features/links/linkRisk.mjs`, `F/components/SafeLink.vue`, `F/views/admin/AdminSecurityPanel.vue`, `F/features/admin/security.mjs`, `frontend/tests/fixtures/link-rules.json`.
- 고침: `J/auth/AuthService.java`, `J/operations/AdminTwoFactorService.java`, `J/contract/AdminController.java`, `J/operations/AccountPurge.java`, `J/records/AttachmentController.java`, `J/operations/BackupService.java`(복원 때 이름 정리), `J/feature/FeatureInput.java`와 수정 저장 호출부(`RecordService`·`CareerService`·`TeamResultService`), `J/work/PortfolioLinkController.java`, `infra/deploy/compose.yml`(API에 `ALERT_DISCORD_WEBHOOK_URL` 전달), `F/views/admin/AdminMonitoringView.vue`, `F/views/share/SharedFilesView.vue`, `F/features/attachments/attachmentClient.mjs`, 2절의 링크 화면 4곳, `F/components/LegalDocument.vue`, 영어 문구 사전, `docs/database/current-database.md`, `docs/api/`, `frontend/scripts/frontend-api-contract.mjs`, `docs/operations/runbook.md`(SSH 로그 확인).

깨질 기존 시험
- `backend/src/test/java/kr/timebar/diary/feature/FeatureHttpTest.java:155-159`의 `.bin` 업로드는 "확인하지 않은 형식"으로 받으므로 그대로여야 한다.
- `frontend/tests/attachment-client.test.mjs`와 모니터링 화면 시험은 영향이 있으면 고친다. 링크 시험의 예시 주소(`example.com`, `example.test`)는 막음 대상이 아니다.

새 시험
- 백엔드: 실패·잠금·성공의 개수와 관리자 기록(2단계 켬·끔, 로그인·재확인의 코드 실패), 비밀번호 변경·설정의 2단계 등록은 `SUCCESS`를 남기지 않음, 일반 계정 실패는 건별 행 없음, 실패 응답에도 기록 남음, 저장 실패에도 로그인 성공, 401·403·429 집계, 개수 91일·관리자 기록 366일 지난 행은 지워지고 364일 행은 남음, 계정 삭제 뒤 0행, `GET /api/admin/security`의 일반 사용자·`ADMIN_OPS` 403, 없는 이메일 잠금은 `account` null, 첨부 차단·허용+표시·확장자 위장·암호 docx·`moov`로 시작하는 mov·UTF-16 csv, 저장돼 있는 차단 계열을 다른 구성원이 받으면 403·올린 사람은 200, 막는 형식이 든 옛 백업 복원 성공, 링크 벡터, 바뀌지 않은 저장 링크 통과, 오류 문구에 `사용자@` 없음, MySQL 8.4에 V30 적용.
- 배포 구성: `infra/deploy` 구성으로 띄워 관리자 입구와 일반 입구에 접속 주소를 꾸민 요청을 보내도 기록 주소와 "내부" 표시가 연결해 온 주소 그대로인지 확인한다.
- 프런트: `linkRisk`가 같은 벡터를 통과, 패널의 빈·오류 상태, `user-build-no-admin.test.mjs` 통과(`AdminSecurityPanel`·`security.mjs`가 사용자 빌드에 없음).

수용 기준
1. 관리자 계정에 틀린 비밀번호를 5번 넣으면 `/admin/logs`에 실패 5건, 잠김 1건, "지금 잠긴 곳" 한 줄이 보이고 웹훅이 있으면 알림이 한 번 온다.
2. 일반 계정의 로그인 실패는 개수만 늘고 이메일·주소가 새로 저장되지 않는다.
3. 처음 쓰는 브라우저로 관리자 로그인하면 "처음 보는 기기"가 붙고, 같은 브라우저의 다음 로그인에는 안 붙는다.
4. SSH 터널 로그인은 주소 대신 "서버 내부(터널 포함)"로 보이고, 요청에 어떤 값을 담아 보내도 달라지지 않는다.
5. 366일 지난 로그인 시도는 정리 작업 뒤 없고 364일 된 것은 남는다.
6. `a.exe`, `a.pdf.exe`, 내용이 PNG가 아닌 `a.png`, `a.docm`은 올라가지 않는다. `a.zip`, `a.doc`, `a.json`은 올라가고 안내 이름표가 붙는다.
7. 저장돼 있는 `a.exe`는 다른 그룹 구성원이 받지 못한다.
8. `http://192.168.0.1/`은 팀 결과·포트폴리오에는 저장되지 않고, 이력서에는 "내부망 주소" 표시와 함께 저장된다. `http://example.com`은 저장되고 "암호화되지 않은 주소" 표시가 보인다.
9. 390px·320px에서 가로 스크롤 없이 위 정보가 모두 보인다.

배포·되돌리기
1. V30 적용 → 백엔드 → 사용자·관리자 프런트 순. 배포 구성(`infra/deploy`)도 함께 배포한다. 새 환경변수 없음(웹훅은 있는 `ALERT_DISCORD_WEBHOOK_URL`을 API에도 전달. 검토·제재 설계와 같은 배선).
2. 되돌리기: 앱만 이전 판으로. 새 표 두 개는 남겨도 영향이 없다. 적용한 마이그레이션 파일은 고치지 않는다.

## 9. 남은 확인

- 확인 안 함: 터널(`http://localhost`)로 연 관리자 앱에서 `tb_device` 쿠키가 저장·전송되는지. 안 되면 모든 터널 로그인이 "처음 보는 기기"가 되므로 먼저 확인한다.
- 확인 안 함: 실서버에서 DEC-308의 주소 요구가 만족되는지(8절 배포 구성 시험).
- 확인 안 함: 휴대폰·Windows에서 고른 HEIC·HWP·MP3·MOV 실물의 앞 바이트.
- 확인 안 함: 개인정보의 안전성 확보조치 기준의 고시 원문과 적용 대상. 보관 1년은 사용자 결정으로 정했다.
