# 기여 안내

작성일 2026-12-27. 수정일 2026-12-27. 처음 참여하는 사람이 변경을 올리기까지의 순서다. 자세한 규칙은 연결한 문서가 원문이다.

## 1. 준비

1. [환경 준비](docs/development/environments.md)에 따라 Node 22.12 이상, JDK 17, Docker를 설치한다.
2. [로컬 실행 가이드](docs/handbook/source/01-로컬-실행-가이드.md)로 DB, 서버, 웹을 차례로 켠다.
3. [프로젝트 맥락](PROJECT_CONTEXT.md)과 바꿀 영역의 안내를 읽는다. 화면을 바꾸면 [DESIGN.md](DESIGN.md)를 끝까지 읽는다.

## 2. 할 일 고르기

- [개발 우선순위](docs/dev-docs/01-개발-우선순위.md)나 [작업 원장](docs/releases/backlog.md)에서 고른다. 원장에 없는 버그는 먼저 등록한다.
- 보안 취약점은 공개 이슈에 쓰지 않는다. [보안 정책](SECURITY.md)을 따른다.

## 3. 브랜치와 커밋

- 브랜치는 `feat/<주제>`, `fix/<주제>`, `docs/<주제>`, `chore/<주제>`로 만든다. `main`에 바로 올리지 않는다.
- 커밋 제목은 `<type>(<scope>): <한국어 요약>`이다. type은 feat, fix, docs, refactor, test, build, ci, chore를 쓴다.
- 한 문장으로 설명할 수 있는 크기로 나눈다. 다른 사람의 변경을 섞지 않는다.

원문은 [코딩 표준](docs/standards/coding-standards.md#브랜치와-커밋)이다.

## 4. 확인하기

바꾼 범위에 맞는 것만 실행하고, 실행하지 않은 것은 PR에 적는다.

| 바꾼 것 | 실행할 것 |
| --- | --- |
| 서버 | `cd backend && ./gradlew test` |
| 화면 | `cd frontend && npm run build:web`을 먼저 실행한 뒤 `node --test --test-concurrency=1 tests/*.test.mjs` |
| API | `node frontend/scripts/api-inventory.mjs --check`, `node frontend/scripts/frontend-api-contract.mjs --check` |
| DB | `python scripts/docs/build_current_database.py --check` |
| 화면 경로 | `python scripts/docs/build_screen_catalog.py --check` |
| 의존성 | `python scripts/docs/build_third_party_notices.py --check`, `npm audit` |
| 문서 | `python scripts/docs/verify_documentation.py` |

`device-preview.test.mjs`는 빌드 결과(`frontend/dist`)를 읽으므로 먼저 빌드해야 통과한다. PowerShell 명령과 자세한 범위는 [TEST_GUIDE.md](TEST_GUIDE.md)에 있다.

## 5. PR 올리기

- PR 양식의 칸을 채운다. 실행하지 않은 검사를 통과했다고 쓰지 않는다.
- 입력, 인증, 권한, 파일, DB를 바꿨으면 [보안 점검 목록](security/templates/PR_SECURITY_CHECKLIST.md)을 확인한다.
- 새 라이브러리는 라이선스를 확인한 뒤 넣는다.
- 동작이 바뀌면 [변경 때 갱신할 곳](docs/project/document-register.md#변경-때-갱신할-곳)을 보고 문서를 함께 고친다.

## 하지 말 것

- 이미 적용한 마이그레이션 파일을 고치지 않는다.
- 비밀번호, 토큰, `.env`, 실제 사용자 자료를 커밋하지 않는다. **이 저장소는 공개 저장소다.**
- 시연 화면이나 503 경계를 완성한 기능으로 소개하지 않는다.
