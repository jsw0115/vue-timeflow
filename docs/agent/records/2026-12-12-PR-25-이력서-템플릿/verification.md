# 검증 기록

- 실행 일시/환경: 2026-12-12, macOS(Darwin 27.2), Node 26.13.1, JDK 17(Gradle Wrapper), 격리 Compose MySQL 8.4·Redis 7.4. 저장소 경로에 공백이 있다("000. project").
- 명령/버전/종료코드와 실제 결과:

| 명령 | 종료 코드 | 결과 | 상태 |
| --- | --- | --- | --- |
| `backend`: `./gradlew test --console=plain` | 0 | test-results XML 395개 테스트, 실패 0·오류 0·건너뜀 0 | PASS |
| `frontend`: `node --test --test-concurrency=1 tests/*.test.mjs` | 1 | 412개 중 411개 통과(최종 리뷰 수정 뒤). 실패 1개는 `i18n-dictionary.test.mjs`(경로 공백 `%20`, 기존 문제) | REVIEW |
| 공백 없는 사본에서 `node --test tests/i18n-dictionary.test.mjs` | 0 | 13/13 통과(이력서 문구 영어 사전 포함) | PASS |
| `frontend`: `npm run build:web` | 0 | 빌드 성공 | PASS |
| `frontend`: `node scripts/frontend-api-contract.mjs --check`(Task 3) | 0 | operation 335개·schema 223개 일치 | PASS |
| 격리 DB + `bootRun`(chat-local) API 흐름 | - | 시험 계정으로 이력서 저장(템플릿 entry, 경력 1·활동 1 선택, 자격증 1줄, 빈 이메일) 200 → 다시 읽기에서 같은 값·version 1. 버전 만들기 → 고른 경력 원본 제목 수정 200 → 버전의 경력 제목은 그대로. 빈 템플릿('') 저장은 400 | PASS |
| Vite SSR로 `ResumeTemplateEditor`·`ResumePreview` 그리기 | 0 | 라디오 3개·선택 표시, 체크박스 11개, 미선택 1건 안내, 기술 추천 표시, 빈 이름 줄·잘못된 링크 aria-invalid 2개, 미리보기 제목이 신입 템플릿 순서, 로그아웃 예시는 템플릿만 | PASS |
| 실제 브라우저 320·768·1280px 가로 넘침·키보드·PDF 순서(playwright-skill, Chromium) | 0 | 23개 점검 통과(07 RUN-300). 처음엔 Chrome·Playwright가 없어 NOT_RUN이었고, 프로젝트 의존성 대신 스킬 폴더에 설치해 진행. 확인 중 입력 라벨 배치(`.input-field`)와 320px 미리보기 표 끊김을 고침 | PASS |

- 최종 리뷰(새 리뷰어) Important 3건 수정: 버전 보기가 고른 순서 대신 미리보기와 같은 최근 순, 버전 비교가 같은 제목 기록을 원본 ID로 구분, 예전 이력서는 경력 목록을 불러오기 전 체크로 선택을 고정하지 않음. 각각 실패 시험 먼저 확인 후 통과.
- 보안: 입력 검증(SW 입력 데이터 검증·웹 파라미터 변조)은 서버 `FeatureInput.validateResume`이 허용값·길이·개수·키 목록·날짜·전화번호 문자·링크 스킴을 검사하고 `ResumeTemplateInputTest` 3개가 확인한다. 소유권은 버전 생성 때 다른 계정·지워진 ID를 무시하는 `DocumentVersionsTest.ignoresForeignAndDeletedIds`가 확인한다. XSS는 미리보기가 텍스트 보간만 쓰고 `v-html`이 없음을 `resume-template-view.test.mjs`가 확인한다. 내보내기는 기존 `sectionsToHtml`의 이스케이프를 그대로 쓴다. PASS(범위 한정).
- 웹 접근성: 템플릿 fieldset·legend·라디오, 선택됨 글자, 체크박스 라벨, 오류 칸 aria-invalid·aria-describedby, 미리보기 aria-label은 소스·SSR로 확인. 키보드 실제 조작(라디오 화살표·Space·Enter)과 라디오 포커스 링(2px solid)은 브라우저에서 확인(RUN-300). 200% 확대는 NOT_RUN.
- 오탐 제외: 없음.
- 남은 위험과 승인 필요: 200% 확대·화면낭독기 실사용은 확인하지 않았다. 시험 계정과 시험 기록은 격리 개발 DB에만 있다.
