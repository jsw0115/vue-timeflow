# 결정·근거·인수인계 메모

- 현재 확인된 구현/설정: 문의 유형·버그 제보 양식·FAQ는 소스에 없다(`SettingsSupportView.vue`에 유형 선택·FAQ 없음, '버그 제보'는 `store/adminOps.js`의 관리자 답변 템플릿뿐). 관리자 2단계 인증은 켜면 503(`SettingsService.java`). IMP-026 구현 커밋 없음. DESIGN.md의 ezConference 검색 0건.
- 선택한 대안/이유: PR-19는 처음에 '완료'로 바꾸려 했으나, 09 9절 완료 기준(UT 모두 PASS + Excel 대장 갱신)을 다시 보니 UT-241 화면 쪽이 NOT_RUN이라 '진행'으로 두고 남은 일을 적었다. 새 PR 번호는 만들지 않고 원본 ID(backlog IMP·DEC·설계 17 단계)를 그대로 썼다. IMP-001·002·003은 근거만 적고 체크하지 않았다(닫기는 사용자 확인).
- 오탐/예외와 근거·승인 상태: 없음.
- 다음 작업·미확인: 사용자가 IMP-001·002·003 닫기, IMP-010 목표일 재설정, PR-19 Excel 대장 갱신을 정한다. 개발은 dev-docs 10 7-2절에서 고른다.
- 마지막 실행 명령·종료 코드·증거 경로: verification.md.
- 완료한 체크리스트 항목과 남은 작업: checklist.md 모두 완료.
- 중단 원인과 재개 시 첫 명령: 중단 없음. 재확인은 `python3 scripts/docs/verify_documentation.py`.
- 사용자 변경과 자체 변경 구분: 시작 시 작업 트리에 미커밋 변경이 없었다. 이번 변경은 모두 자체 변경이다.
- 후속(2026-12-05): 사용자 지시 "IMP-001·002·003 닫아줘"에 따라 backlog 세 항목을 체크하고, 낡은 설명이 남아 있던 `docs/product/screen-design.md`(IMP-002)·`docs/standards/coding-standards.md`(IMP-003) 문단을 현재 상태로 고쳤다. `docs/output/Timebar-Diary-근거집.md`는 2026-11-16 분석 원문 보존 문서라 그대로 두었다.
