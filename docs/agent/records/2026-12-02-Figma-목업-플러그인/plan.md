# 작업 계획

- 요청: 웹·모바일 화면을 Figma 목업으로 만드는 방법을 안내하고, Figma에 적용할 JSON·JS 파일을 만든다.
- 현재 확인한 사실: 저장소에 Figma용 파일이 없었다. 토큰은 `frontend/src/design-system/tokens.css`, 표면·색상 분위기는 `store/theme.js`, 최종 색 계산은 `utils/colorTheme.mjs`, 아이콘은 `components/icons/iconPaths.mjs`, 메뉴는 `router/index.js`·`router/settingsSections.js`에 있다. 모바일(760px 이하)은 하단 탭이 아니라 햄버거 + 오프캔버스 사이드바다.
- 범위/제외: `docs/design/figma/`에 생성 스크립트, 토큰 JSON(생성), 화면 명세 JSON, Figma 개발 플러그인(manifest·code.js), 사용 안내를 둔다. 앱 소스·빌드·테스트·DESIGN.md는 바꾸지 않는다. Figma 파일 생성·외부 업로드는 하지 않는다.
- 성공 기준: 생성 스크립트와 `--check`가 통과한다. 모의 Figma 환경에서 플러그인이 오류 없이 페이지 5개를 만든다. 목업 문구가 소스에서 왔음을 대조한다. 문서 검증 스크립트가 통과한다.
- 보안 관련 ID/검증: 비밀값·개인정보를 쓰지 않는다. 플러그인 manifest는 네트워크 접근을 막는다(`allowedDomains: ["none"]`). 생성 스크립트의 `new Function`은 저장소의 `theme.js` 객체 리터럴만 평가한다(외부 입력 아님).
- 접근성 대상/검증: 목업은 앱 규칙(Plan 점선·Actual 실선+띠, 선택 상태 체크+테두리, 포커스 링 2px)을 옮긴다. 앱 자체의 접근성 변화는 없다 → N/A.
- 사용자 요청으로 이미 허용된 작업과 추가 확인이 필요한 작업: 파일 생성은 요청 범위다. 커밋·푸시는 요청받지 않아 하지 않는다. 실제 Figma 실행(외부 서비스에 파일 생성)은 사용자 확인 후 진행한다.
