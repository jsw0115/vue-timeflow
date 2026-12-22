# 작업 계획

- 요청: 계정을 바꿀 때 앞 계정의 메뉴·유형·홈 배치가 새 계정에 저장되는 문제(IMP-042 (7)), IMP-046 (1)(2), 자동화 규칙 탭 오류를 고친다. 기능 브랜치에서 커밋까지만 한다.
- 현재 확인한 사실: PR #45가 병합되지 않아 `feat/planner-review-canvas-account`(`0581736`) 위에서 `fix/account-switch-and-unsaved`를 만들었다. 로그인 중에도 메뉴·유형·홈 배치를 브라우저에 써서 로그아웃 뒤에도 남았고, 저장값 없는 계정에 화면 값을 그대로 올렸다.
- 범위: `store/startLocal.js`(새 파일)·`personaStart.js`·`navFavorites.js`·`dashboard.js`·`careerGoal.js`·`canvas.js`, `features/auth/session.js`, 쓰는 화면, `RecordActionsController`의 이력서·자기소개서, API 문서, Electron 이탈 확인, 시험, 문서.
- 제외: IMP-046 (3)~(6), IMP-045 (4), DB 스키마, 의존성, 푸시·PR·배포.
- 성공 기준: 앞 계정의 값이 다음 계정의 서버·화면과 브라우저 저장소에 남지 않는다. 같은 계정으로 다시 로그인하면 계정 값이 보인다. version 없는 저장은 409다. 저장하지 못한 변경이 말없이 사라지지 않는다.
- 보안: 계정 값을 공용 브라우저와 다른 계정에 남기지 않는 변경이다. 정식 진단은 범위 밖이다.
- 접근성: 안내의 `role="status"`, 키보드와 포커스, 세 폭 넘침.
- 허용된 작업: 브랜치 작업과 커밋, 격리 개발 DB 확인. 푸시·PR은 허용되지 않았다.
