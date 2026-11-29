# 검증 기록

- 실행 일시/환경: 2026-11-29(UTC), 컨테이너 Linux, Node 22, JDK 17, MySQL 8.4·Redis 7.4(격리 compose), Chromium(Playwright)
- 명령/종료코드:
  - `cd backend && ./gradlew test --console=plain` → 0, 388개 통과(실패 0, SettingsStartTest 2개 포함)
  - `cd frontend && node --test --test-concurrency=1 tests/*.test.mjs` → 0, 408개 통과(persona-start 6개 포함)
  - `cd frontend && npm run build:web` → 0
  - `cd frontend && node scripts/frontend-api-contract.mjs --check` → 0, 335개 일치
  - `python3 scripts/docs/verify_documentation.py` → 0, `python3 -B scripts/verify_agent_kit.py` → 0(PASS)
- 실제 테스트 결과: PASS.
  - `vite preview`(로그아웃) 320·390·768·1280px: 유형 없을 때 홈 안내 보임·모든 메뉴 버튼 없음, 온보딩에서 재직 중 성장 → 내 메뉴 8개·위젯 3개·/career 이동, 홈에서 모든 메뉴 `aria-expanded` false → 누르면 true, 준비 중 7개·연결 전 2개 글자, 환경 설정 되돌리기, 내 메뉴 화면. 4개 너비 모두 가로 넘침 0.
  - 키보드: Tab으로 '모든 메뉴'에 닿고 Enter로 펼침·Space로 접힘, 포커스 테두리 보임. 내 메뉴 밖(/stats/daily)이면 펼친 채 잠김.
  - 실제 백엔드(chat-local + `vite` 개발 서버): 기기 A 온보딩 → 계정 start(version 1)·dashboard·career 저장. 다른 값이 있던 기기 B(390px)에 계정 값이 보임. B에서 모든 메뉴 항상 펼치기 → 계정 반영, A 새로 고침 뒤 반영. 계정 값 없는 새 계정은 이 브라우저 값을 올림. persona `admin`·메뉴 11개는 400. 홈 배치 저장을 500으로 가로채면 적용 전 구성으로 돌리고 오류 표시, 계정 유형도 null로 되돌림. 계정 설정 GET을 막으면 '이 브라우저에만 저장' 안내.
  - 확인 중 고친 것: 사이드바 '내 메뉴 · 유형' 제목이 한 글자씩 줄바꿈(전역 `nav span` 너비 18px), 묶음을 감싸며 첫 묶음 제목 위 간격이 사라짐, 유형 적용 저장 실패 때 되돌리지 않음, 계정 설정을 못 불러온 상태에서 '계정에 저장했어요'라고 알림.
- 보안: 입력 검증(서버가 `start`의 키·유형·메뉴 경로 형식·개수, `dashboard`의 위젯 개수·id·size·visible을 검사하고 어기면 400). 화면도 계정 값을 정리해서 쓴다(모르는 유형은 null, 경로 형식이 아닌 값 버림). 소유권은 기존 설정 API(로그인 계정 구역)를 그대로 쓴다. 저장 값은 화면 구성뿐이고 개인정보를 더하지 않았다.
- 웹 접근성: '모든 메뉴' 버튼 `aria-expanded`·`aria-controls`, 유형 카드는 fieldset legend + 라디오 + '선택됨' 글자, 상태는 글자로 표시, 저장 결과는 `role="status"`, 동작 줄이기 설정 때 화살표 회전 애니메이션 없음. 화면 낭독기 실제 낭독: NOT_RUN.
- 오탐 제외: 없음
- 남은 위험과 승인 필요: 직접 편집(내 메뉴·위젯)의 자동 저장이 실패하면 화면 값은 이 브라우저에 남는다(설계 18 9절 2번). main·master 반영과 운영 배포는 하지 않았다.
