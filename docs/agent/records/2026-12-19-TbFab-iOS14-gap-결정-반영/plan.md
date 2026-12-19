# 계획

- 작업: 사용자가 정한 두 결정을 문서에 반영한다. 코드·설정은 바꾸지 않는다.
  - TbFab(Android 오늘 화면 Extended FAB): 채택 안 함
  - iOS 14.0~14.4의 flex gap: C안(대체하지 않고 유지, 문서에만 명시)
- 범위: DESIGN.md(D13, 컴포넌트 목록, 8장, iOS 14 fallbacks, Known gaps, 변경 이력), COMPONENT_SPECIFICATION.md, PLATFORM_DESIGN_GUIDE.md, 같은 사실을 담은 INFORMATION_ARCHITECTURE.md 1줄과 backlog IMP-042 2곳.
- 범위 밖: pbxproj·Podfile·CSS(C안이라 변경 없음), Figma 시안 파일(`docs/ui-redesign/figma/*`, "채택 전" 시안).
- 수락 기준: (1) 남은 TbFab·FAB 언급이 모두 "채택 안 함" 문장 (2) 컴포넌트 수가 41개로 일치 (3) iOS 14 gap 유지의 근거·재검토 조건이 DESIGN.md에 있음 (4) verify_documentation.py·verify.sh 통과.
