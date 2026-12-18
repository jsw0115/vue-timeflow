# 결정·근거·인수인계 메모

- 사용자 결정(2026-12-18 질문 응답): D1 오늘 계획·실제 기록 중심, D2 오늘 중심+더보기, D3 완전히 새 브랜드(정밀한 계기판), D4 모드만 유지·강조색 제거, D5 Pretendard+탭형 숫자, D6 준비 중 화면 메뉴 숨김, D7 앱 이름 Timebar Diary, D8 Figma 새 파일, D9 플래너 기본 월간, D10 시연 화면 3개·결제·연동 구역 숨김, D11 Critical 결함 선수정, D12 Capacitor 플러그인 4개 승인(설치 전 라이선스 재확인), D13 iOS 14 유지(대체 구현), D14 휴대폰 세로 고정, D15 관리자 개편은 나중, D16 갓생 점수 통계 식.
- 사용자 진행 지시: "알아서 추천하는 대로 진행, 한번에 진행, 선택할 것은 질문 형태로". Figma 한도 뒤 "HTML 시안으로 대체", 이어서 "json으로 만들어서 내가 figma에 직접 적용할 수 있도록".
- 프로젝트 규칙과의 충돌: 새 브랜드는 CLAUDE.md·DESIGN.md·AGENTS.md의 Forest·강조색·JetBrains Mono 규칙과 맞지 않는다. 채택 전 제안으로 두고 계약 문서는 바꾸지 않았다(REDESIGN_PLAN 0단계에 바꿀 위치 정리).
- Claude 판단(사용자 확인 전): 머니로그 더보기, /more 경로, 채팅 2~3단계 허용, Pretendard 자체 호스팅, 화면별 번들 분할, 카테고리 색 근접 매핑, 앱 아이콘 개편 포함. 열린 결정: 시각 회귀·E2E 도구(의존성 승인).
- Figma: "Timebar Diary Redesign"(https://www.figma.com/design/0hxZi5KhAQTsCOSTwW2FVF). MCP 호출 약 10회에서 Starter 한도로 중단. 남은 결함: 버튼 라벨이 모두 "저장", 아이콘 표시 꺼짐. 로컬 플러그인 실행 시 새 파일 또는 이 파일의 기존 결과를 지우고 실행하길 권장.
- 자체 변경: docs/ui-redesign/의 설계 문서 5종·mockups/·figma/, docs/README.md 링크 줄, 이 작업 기록. `.omd/preferences.md`에 OMD 훅이 시안 색을 "팔레트 밖 색" pending 항목으로 자동 추가했다(새 브랜드라 의도된 차이, 정리는 /omd-learn).
- 사용자 변경: graphify-out/, screenshots/ — 손대지 않음.
- 다음 작업: (1) 사용자가 Figma 데스크톱에서 docs/ui-redesign/figma/plugin/manifest.json을 가져와 실행 (2) 설계 채택 여부 결정 → 채택 시 REDESIGN_PLAN "Critical 선수정"부터.
