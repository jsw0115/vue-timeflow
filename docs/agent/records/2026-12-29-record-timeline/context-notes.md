# 결정·근거·인수인계 메모

- 계정 잠금은 `common/AccountLock` 하나를 쓴다. 기록 시작·종료·일시정지·재개·되돌리기·취소, 프로젝트 연결, 경력 근거(실제 기록), 챌린지 인증(기록 첨부)이 같은 메서드를 부른다.
- 되돌릴 수 있는 시간 60초는 `ActualRecordingService.REOPEN_SECONDS`다. 화면의 55초 한도는 과제 3이 만든다.
- 거절 문구는 계획 과제 5의 사전 문구와 글자까지 같다. 문구를 바꾸면 사전도 같이 바꾼다.
- 기록 중 블록의 끝은 `recordingOn`(`dayData.js`) 한 곳에서 정한다: 보관된 종료 시각, 일시정지 시각, 지금 순서다. 자리는 계정 시간대의 벽시계로 바꿔 그린다(계획의 `max(from, nowMs)`는 두 값의 단위가 달라 바꾼 뒤 비교한다).
- 자라는 움직임은 `data-grow`, 지금선 맥동은 `data-pulse`로 켠다. 클래스 문자열은 기존 시험이 보고 있어 그대로 둔다.
- 시트 손잡이의 누르는 자리를 보이는 막대보다 넓혔다. 보이는 크기 36x4는 그대로다.
- `design-tokens.test.mjs`: 컴포넌트가 쓰는 토큰 이름에 `--tabbar-h`, 실행 중 값 예외에 `--tb-sheet-drag`를 더했다.
- `DESIGN.md`와 `COMPONENT_SPECIFICATION.md`의 시트 끌기·토스트 문장은 과제 10에서 맞춘다.
- 되돌리기를 보낸 동안(`reopening`)에는 `run`·`load`가 `undoable`을 건드리지 않는다. `reopen`이 결과(`undoResult`)와 한 걸음에 바꾼다. 되돌리기의 실패 이유는 `error`에 넣지 않는다(플래너 일간·집중 화면이 `error`를 따로 읽어 같은 이유가 두 번 나온다).
- 네트워크가 끊겨 브라우저의 영문 오류만 있으면 "연결이 끊겨 기록을 되돌리지 못했어요."를 쓴다(설계 5.5절에 없던 문구).
- 일정 블록은 있는 일정 상세(`occurrenceLink`)를 연다. 권장안으로 정했고 사용자 확인은 받지 않았다. 다음 묶음이 시트로 바꿀 때는 `DayTimeline`의 `link` 값만 바꾼다.
- 차이 문장은 `statsClient.mjs`의 `gapText` 하나를 합계 위젯과 같이 쓴다.
- 차이 줄의 `aria-hidden`은 목록이 아니라 줄마다 단다. 읽어 줄 블록이 그려지지 않은 줄은 목록에서 읽힌다.
- 기록 API를 흉내 내는 시험 서버는 `frontend/tests/helpers/recording-server.mjs` 하나다.
- 남은 작업: 과제 9·10. PR 전에 앞 묶음이 합쳐진 `origin/main` 위로 다시 올린다.
- `docs/api/` 생성 문서는 손으로 합치지 말고 다시 만든다.
- 재개할 때 첫 명령: `git fetch origin && git log --oneline -5`, 그다음 과제 9의 시험부터 쓴다.
