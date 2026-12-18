# 작업 계획

- 요청(2026-12-18 사용자, 붙여 넣은 지시문): 1단계 조사 문서 4종을 참고해 웹과 iOS/Android 앱의 UI/UX를 새 제품을 만든다는 관점에서 전면 재설계한다. 정보구조, 디자인 시스템, 플랫폼별 설계(Web·iOS HIG·Android M3), 비주얼 방향을 정하고, 가능하면 Figma에 00~06 페이지를 만들며, `INFORMATION_ARCHITECTURE.md`, `DESIGN_SYSTEM.md`, `COMPONENT_SPECIFICATION.md`, `PLATFORM_DESIGN_GUIDE.md`, `REDESIGN_PLAN.md`를 작성한다. 페이지별로 기존 구조와 변경 후 구조를 비교한다. 설계 단계이며 구현은 별도 단계.
- 진행 방식(사용자 지시): "추천하는 대로 진행, 한번에 진행, 내가 선택해야 하는 것은 질문 형태로".
- 사용자 결정(2026-12-18, 질문 응답):
  - 제품 중심: 오늘 계획을 세우고 실제 기록을 남기기.
  - 정보구조: 오늘 중심, 나머지는 더보기(추천안).
  - 비주얼: 완전히 새 브랜드, 컨셉은 정밀한 계기판(흑연 무채색 + 버밀리언 신호색).
  - 테마: 라이트·다크·고대비 모드만 유지, 강조색 선택과 세피아는 제거.
  - 글꼴: Pretendard + 탭형 숫자(JetBrains Mono 제거).
  - 준비 중 화면: 메뉴에서 숨기고 URL은 유지.
  - 앱 표시 이름: Timebar Diary로 통일.
  - Figma: 새 파일을 만들어 진행. "Timebar Diary Redesign", https://www.figma.com/design/0hxZi5KhAQTsCOSTwW2FVF
- 프로젝트 규칙과의 충돌: CLAUDE.md·DESIGN.md의 Forest 기본값, 강조색 5종, JetBrains Mono 규칙과 맞지 않는다. 이번 단계는 채택 전 제안으로만 두고 DESIGN.md·CLAUDE.md·코드는 바꾸지 않는다. 채택하면 REDESIGN_PLAN 0단계에서 갱신한다.
- 범위/제외: `docs/ui-redesign/`에 설계 문서 5종, `docs/README.md` 링크 한 줄, Figma 파일, 이 작업 기록. 소스·API·DB·인증은 바꾸지 않는다. 커밋·푸시는 요청받지 않았다.
- 성공 기준: 문서 5종이 사용자 결정과 같은 값을 쓰고, 페이지별 기존·변경 비교와 플랫폼별 차이를 담으며, 문서 구조 검사를 통과한다. Figma에는 00~06 페이지가 실제로 만들어진다(권한 제한이 있으면 그 사실을 기록한다).
- 보안: 해당 없음(N/A). 접근성은 설계 요구로 다루고, 실기기 검증은 확인 불가(NOT_RUN)로 둔다.
