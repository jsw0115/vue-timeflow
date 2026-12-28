# 보안·접근성 검토표(관리자 앱 분리)

양식: [PR 보안 체크리스트](../../../../security/templates/PR_SECURITY_CHECKLIST.md). 범위는 `fix/imp-109..feat/admin-app`의 변경이다. N/A는 "이 변경이 해당 대상을 건드리지 않음"이며 앱 전체의 판정이 아니다.

| 항목 | 상태 | 근거 |
| --- | --- | --- |
| 변경 목적·관련 파일·실제 코드 확인 | PASS | 설계, 작업별 검토, 07 RUN-408 |
| 외부 입력·권한·인증/인가·소유권, SQL·XSS·CSRF·파일·SSRF | REVIEW | 아래 표. `compose.https.yml`(Caddy) 구성은 NOT_RUN, IMP-121 |
| SW 49 항목 ID와 근거 | PASS | 아래 '소프트웨어 보안약점 49'에 49개를 모두 적음(작성 여부의 판정) |
| 웹 28·OWASP Top 10:2025 | PASS | 아래 두 표에 검토를 적음(작성 여부의 판정) |
| KWCAG 2.2와 키보드 시험 | FAIL | 6.1.2 기존 문제 1건. 아래 표 |
| JSP 태그 오탐 판정 | N/A | JSP 소스 없음 |
| 의존성·비밀값·오류 메시지·로그 | PASS | 의존성 추가 0(`package.json`은 스크립트 2줄). 추가한 줄의 비밀번호·키·`console.log` 검색 0건. 서버 오류·로그 코드 변경 0 |
| 실행한 시험과 미실행 이유 | PASS | [검증 기록](verification.md). 데스크톱·실제 서버·Safari 등은 환경이 없거나 하지 않아 NOT_RUN |
| 미해결 고위험·승인 필요·롤백 | REVIEW | 확인한 고위험 결함은 없음. 실제 서버 확인과 배포는 승인 뒤. 롤백은 병합 커밋을 되돌리고 웹 이미지를 이전 것으로 다시 배포(DB 변경 없음) |

## 소프트웨어 보안약점 49

| ID | 상태 | 근거 |
| --- | --- | --- |
| SC-04 크로스사이트 스크립트 | PASS | 옮긴 관리자 화면·관리자 진입점에 `v-html`·`innerHTML` 0건 |
| SC-07 신뢰되지 않는 주소로 자동 연결 | PASS | 로그인 뒤 이동은 `/`로 시작하는 앱 안 경로만 받는다(`LoginView.vue`, 이 조건은 바꾸지 않음). 데스크톱은 앱 화면을 새 창으로 열지 않는다(`desktop-app.test.mjs`) |
| SC-15 보안 결정에 쓰는 입력값 | REVIEW | `compose.https.yml`(Caddy) 구성은 NOT_RUN, IMP-121 |
| SC-18 인증 없는 중요 기능 | PASS | 서버 API 소스 변경 0. 81번의 관리자 API는 로그인 전 401(07 RUN-411) |
| SC-19 부적절한 인가 | PASS | 일반 계정은 403과 권한 없음 안내(07 RUN-410·RUN-411), 백엔드 시험 936개 |
| SC-20 중요 자원의 권한 설정 | PASS | 81번은 `127.0.0.1`에만 게시(07 RUN-411, `nginx-config.test.mjs`) |
| SC-22 암호화되지 않은 중요정보 | NOT_RUN | 원격 관리자 통신은 SSH 터널이다. 실제 서버에서 확인하지 않음 |
| SC-23 하드코드된 중요정보 | PASS | 터널 대상은 환경변수로만 받는다(`admin-tunnel.test.mjs`). 주소 기본값 없음 |
| SC-30 주석의 시스템 주요정보 | PASS | 추가한 줄에 실제 주소·계정·비밀값 없음 |
| SC-33 반복 인증 시도 제한 | REVIEW | `compose.https.yml`(Caddy) 구성은 NOT_RUN, IMP-121 |
| SC-44 잘못된 세션의 정보 노출 | PASS | 세션을 끝낸 뒤에도 복구 코드 창은 남고, 저장을 체크하고 '관리자 화면으로'를 누르면 로그인 화면(07 RUN-411). 로그아웃 뒤 뒤로 가기에 관리자 화면 없음 |
| SC-45 남은 디버그 코드 | PASS | 추가한 줄의 `console.log`·`debugger` 0건 |
| SC-01, SC-02, SC-03, SC-05, SC-06 | N/A | SQL·코드·경로·명령·업로드 처리를 바꾸지 않음(터널 스크립트는 환경변수를 운영자 본인의 `ssh` 인자로만 씀) |
| SC-08, SC-09, SC-10, SC-11, SC-12, SC-13, SC-14 | N/A | XML·LDAP·CSRF 방식(Bearer 토큰 그대로)·서버 요청·응답 헤더 값·정수 계산 변경 없음 |
| SC-16, SC-17 | N/A | 메모리 버퍼·포맷 문자열 해당 없음 |
| SC-21, SC-24, SC-25, SC-26, SC-27, SC-28, SC-29 | N/A | 암호화·키·난수·비밀번호 규칙·서명·인증서·쿠키 변경 없음 |
| SC-31, SC-32 | N/A | 해시·코드 내려받기 변경 없음 |
| SC-34, SC-35, SC-36, SC-37, SC-38 | N/A | 동시성·반복·서버 오류 처리 변경 없음 |
| SC-39, SC-40, SC-41, SC-42, SC-43 | N/A | 서버 코드의 객체·자원·역직렬화 변경 없음 |
| SC-46, SC-47, SC-48, SC-49 | N/A | 배열 노출·DNS 판정·새 API 사용 없음 |

## 웹 취약점 28

| 코드 | 상태 | 근거 |
| --- | --- | --- |
| AE 관리자 페이지 노출 | PASS | 사용자 빌드에 관리자 화면 0, 80번 `/api/admin` 404(주소 변형 포함), 81번은 `127.0.0.1`(07 RUN-408·RUN-411) |
| IN 불충분한 인가 | PASS | SC-19와 같음 |
| IA 불충분한 인증 | PASS | 로그인과 2단계 인증 흐름 그대로(07 RUN-411). 복구 코드 로그인은 NOT_RUN |
| SC 불충분한 세션 만료 | PASS | 로그아웃하면 로그인 화면. 세션을 폐기하면 관리자 API가 401이고 세션이 비워진다(07 RUN-410·RUN-411) |
| SF 세션 고정 | N/A | 토큰 발급 방식 변경 없음 |
| IL 정보 누출 | PASS | 관리자 빌드는 `.env.production`을 읽지 않고, 사용자 빌드에 `/api/admin` 문자열 0 |
| DI 디렉터리 인덱싱 | PASS | Nginx 설정에 `autoindex` 없음(기본 끔) |
| XS 크로스 사이트 스크립팅 | PASS | SC-04와 같음 |
| BF 약한 문자열 강도, PR 취약한 비밀번호 복구 | N/A | 규칙 변경 없음. 관리자 로그인 화면에서는 가입·찾기 링크를 뺌 |
| CF 사이트 간 요청 위조 | N/A | 인증 전달 방식 변경 없음 |
| AU 자동화 공격 | REVIEW | `compose.https.yml`(Caddy) 구성은 NOT_RUN, IMP-121 |
| SN 데이터 평문 전송 | NOT_RUN | 실제 서버의 터널 접속 확인 전 |
| BO, FS, LI, OC, SI, SS, XI | N/A | 해당 입력 처리 변경 없음 |
| CS, FU, FD, PT | N/A | 콘텐츠·업로드·내려받기·경로 처리 변경 없음 |
| SE, CC, PV, PL | N/A | 세션 식별자·쿠키·업무 절차·위치 정보 변경 없음 |

## OWASP Top 10:2025

| 코드 | 상태 | 근거 |
| --- | --- | --- |
| A01 Broken Access Control | PASS | 서버 권한 검사 변경 없음, SC-19·AE |
| A02 Security Misconfiguration | REVIEW | 81번 게시와 허용 출처는 `127.0.0.1`·`localhost`만 확인(07 RUN-411, `nginx-config.test.mjs`). `compose.https.yml`(Caddy) 구성은 NOT_RUN, IMP-121 |
| A03 Software Supply Chain | N/A | 의존성 추가 없음 |
| A04 Cryptographic Failures | N/A | 암호 처리 변경 없음. 원격 구간의 SSH는 SN |
| A05 Injection | PASS | SC-04 |
| A06 Insecure Design | PASS | 바깥에 관리자 주소를 열지 않는 구조(설계의 방법 비교) |
| A07 Authentication Failures | REVIEW | 로그인 흐름 확인(07 RUN-411). `compose.https.yml`(Caddy) 구성은 NOT_RUN, IMP-121 |
| A08 Software or Data Integrity | N/A | 서명·업데이트·역직렬화 변경 없음 |
| A09 Logging and Alerting | N/A | 기록 코드 변경 없음. 81번 접근 로그 형식은 80번과 같음(`nginx-config.test.mjs`) |
| A10 Exceptional Conditions | N/A | 서버 예외 처리 변경 없음 |

## KWCAG 2.2 (33개)

| 번호 | 상태 | 근거 |
| --- | --- | --- |
| 6.1.1 키보드 사용 보장 | PASS | 관리자 셸 1280에서 실제 Tab: 본문 바로가기, 로그아웃, 메뉴, 상단 단추 순서(07 RUN-410) |
| 6.1.2 초점 이동과 표시 | FAIL | 1280의 초점 표시는 확인. 320px 서랍 메뉴에서 초점이 뒤 화면으로 감(기존, IMP-119) |
| 6.4.1 반복 영역 건너뛰기 | PASS | '본문 바로가기' |
| 6.4.2 제목 제공 | PASS | 관리자 앱이 화면마다 문서 제목을 바꾼다(`AdminApp.vue`) |
| 7.1.1 기본 언어 표시 | PASS | `admin.html`의 `lang="ko"` |
| 7.3.2 레이블 제공 | REVIEW | "폼 칸에 라벨 없음" 브라우저 안내 5건(IMP-119) |
| 5.3.2, 5.4.3, 5.4.4, 7.3.3, 8.1.1, 8.2.1 | NOT_RUN | 선형 구조, 명도 대비, 콘텐츠 구분, 접근 가능한 인증, 마크업 검사, 종합 준수는 이번에 검사하지 않음 |
| 5.1.1, 5.3.1, 5.3.3, 5.4.1, 6.1.3, 7.3.1 | NOT_RUN | 옮긴 화면의 대체 글·표·안내·색·조작 크기·오류 정정은 새로 검사하지 않음(화면 내용은 바꾸지 않음) |
| 5.2.1, 5.4.2, 6.1.4, 6.2.1, 6.2.2, 6.3.1, 6.4.3, 6.4.4, 6.5.1, 6.5.2, 6.5.3, 6.5.4, 7.2.1, 7.2.2, 7.3.4 | N/A | 영상·자동 재생·단축키·시간 제한·움직임·새 링크·쪽 번호·포인터 동작·도움말·반복 입력을 이 변경이 더하거나 바꾸지 않음 |
