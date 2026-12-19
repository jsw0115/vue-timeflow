# 계획

- 문제: 일시정지 중인 기록을 `endedAt == 마지막 일시정지 from`으로 끝내면 `closeLast`가 길이 0 구간을 만들고 `RecordingTime.seconds()`가 "일시정지 구간은 기록 안에서 시간 순서로 겹치지 않아야 합니다"(400)를 던진다. 화면은 `max(lastBoundary, now+serverOffset)`을 보내므로 일시정지 직후 바로 끝내면 같은 값이 나올 수 있다(`recordingClient.mjs:61`).
- 승인된 수정(B안): 서버가 `end == 일시정지 from`이면 길이 0 구간을 버리고 정상 종료한다. 서버 응답 동작이 400 → 200으로 바뀌는 변경이다(응답 모양은 같음).
- 수락 기준: (1) end == from일 때 정상 종료, elapsedSeconds는 그 구간을 뺀 값 (2) 앞선 일시정지는 남고 열린 일시정지만 버려짐, 하나뿐이면 pauses가 빈 목록 (3) 같은 requestId 재전송은 같은 결과·같은 version (4) from − 1ms는 계속 거부 (5) 명세 한 줄 반영.
- 범위: `ActualRecordingService.finish`(+`dropLast`), `TimerRecordingTest`, 계약 설명 한 줄(`frontend-api-contract.mjs` → 생성 산출물 3개).
