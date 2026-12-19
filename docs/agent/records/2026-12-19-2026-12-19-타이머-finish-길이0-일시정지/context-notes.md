# 맥락 메모

- 원인: `finish`의 검사가 `end.isBefore(lastBoundary)`라서 같은 값이 통과한다. 일시정지 중이면 lastBoundary가 열린 일시정지의 from이다. `resume`은 같은 밀리초를 `laterThan`으로 피하지만 `finish`는 시각을 클라이언트가 정해 보내므로 같은 방어를 둘 수 없다.
- B안을 고른 이유: 길이 0 일시정지는 기록 시간에 영향이 없으므로 버리는 것이 기록된 시각을 가장 덜 바꾼다(A안 +1ms는 목표 도달 시각이 1ms 어긋난다, C안은 사용자 오류가 남는다).
- 오류 시 데이터 손상은 없었다: 실패한 finish는 저장 전에 던지므로 기록은 PAUSED·같은 version이었고 잠시 뒤 다시 끝내면 성공했다.
- 명세 문장은 `frontend/scripts/frontend-api-contract.mjs` 150줄에서 생성되어 specification.md·openapi.json·operations.json에 같이 들어간다. 생성기 문자열을 고치고 재생성했다.
- 아직 모르는 것: 실제 사용에서 이 400이 얼마나 자주 났는지, 화면이 같은 본문을 자동 재시도하는지(확인 불가).
