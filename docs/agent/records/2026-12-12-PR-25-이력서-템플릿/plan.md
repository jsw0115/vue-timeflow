# 작업 계획

- 요청: "PR-25 이력서 템플릿 설계 후에 개발까지 진행해줘" → "설계문서 커밋하고 구현 계획 우선 알려주고 개발 시작해줘"
- 현재 확인한 사실: 이력서는 계정당 하나(`/api/work/resume`, 일반 `feature_record`)이고 버전은 서버가 내용을 복사해 고정한다(`DocumentVersions`). 내보내기는 화면 코드(`CareerDocsView` buildDoc)가 만든다.
- 범위/제외: 설계 [2026-12-12-resume-template-design.md](../../../superpowers/specs/2026-12-12-resume-template-design.md), 계획 [2026-12-12-resume-template.md](../../../superpowers/plans/2026-12-12-resume-template.md). DB 스키마 변경 없음(템플릿 정의는 프런트 코드). 지원별 이력서 여러 개·디자인(서식) 템플릿은 제외.
- 성공 기준: 템플릿 3개(신입·경력·기술 중심) 순서·제목, 넣을 기록 고르기, 자격증·어학·수상·연락처, 넣지 않을 항목, 보유 기술 추천, 미리보기와 내보내기 같은 조립, 버전에 고른 기록 고정, 128KiB 넘으면 409.
- 보안 관련 ID/검증: 입력 검증(서버 `FeatureInput.validateResume`: 템플릿 허용값, 숨길 항목 허용 목록, 선택 ID 200개·100자, 줄 30개·키 허용 목록·날짜 형식, 전화번호 문자, 링크 http·https), 소유권(버전이 다른 계정 ID를 무시), 출력(미리보기에 v-html 없음).
- 접근성 대상/검증: 라디오 묶음(fieldset·legend), 선택됨 글자 표시, 체크박스 라벨, 오류 칸 aria-invalid·aria-describedby, 미리보기 영역 이름.
- 사용자 요청으로 이미 허용된 작업과 추가 확인이 필요한 작업: 커밋 허용(브랜치 `feat/pr-25-resume-template`). 푸시·병합·배포는 요청 없음.
