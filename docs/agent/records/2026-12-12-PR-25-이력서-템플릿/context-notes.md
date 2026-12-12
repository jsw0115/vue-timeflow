# 결정·근거·인수인계 메모

- 현재 확인된 구현/설정: 서버 RESUME 필드 확장·검사(c18ad4f), 버전 고정(74f70d4), API 계약(ec70698), 조립 모듈 `features/career/resumeTemplate.mjs`(1874797), 저장소·버전 보기(6d0ad67), 이력서 탭 화면(29a3959).
- 선택한 대안/이유: 템플릿 정의를 프런트 코드에 둠(설계 A안, DB 변경 없음). 템플릿 고르기는 `PersonaPicker`와 같은 fieldset+라디오(계획의 role="radiogroup" 대신 네이티브 라디오). 서버가 빈 템플릿('')을 400으로 거부해 `resumeSaveBody`가 늘 유효한 템플릿과 세 선택 배열을 보낸다.
- 오탐/예외와 근거·승인 상태: `tests/i18n-dictionary.test.mjs`는 저장소 경로에 공백("000. project")이 있으면 `URL.pathname`의 `%20` 때문에 실패한다(이번 변경 전부터의 문제). 공백 없는 사본에서 13/13 통과.
- 다음 작업·미확인: 실제 브라우저(320·768·1280px 가로 넘침, 키보드 흐름, PDF 순서) 확인. 이 기기에 Chrome·Playwright가 없어 하지 못했다.
- 마지막 실행 명령·종료 코드·증거 경로: verification.md
- 완료한 체크리스트 항목과 남은 작업: checklist.md
- 중단 원인과 재개 시 첫 명령: 브라우저 확인 재개 시 `docker compose -f infra/chat/compose.yml up -d --wait` → `backend`에서 `./gradlew bootRun --args="--spring.profiles.active=chat-local"` → `frontend`에서 `npm run dev` → `/work/career` 이력서 탭.
- 사용자 변경과 자체 변경 구분: 추적되지 않은 `screenshots/`는 사용자 것이며 손대지 않았다.
