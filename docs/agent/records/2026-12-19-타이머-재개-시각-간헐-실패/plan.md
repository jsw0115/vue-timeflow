# 작업 계획

- 요청: 백엔드 `TimerRecordingTest.serverInstantsAreMillisecondsSoTargetEndIsExact`의 간헐 실패 원인을 찾고(수정 전 보고·승인), 승인된 A안으로 고친다. main에서 새 브랜치, 재현 테스트 먼저(RED→GREEN), 푸시는 사용자가 말할 때만.
- 현재 확인한 사실: `ActualRecordingService.stamp()`가 시각을 밀리초로 잘라 찍는다. `pause`와 `resume`이 같은 밀리초에 끝나면 `from == to`인 구간이 저장되고, `RecordingTime.pauses()`가 `!to.isAfter(from)`으로 거부해 그 기록은 `finish`할 수 없다.
- 범위/제외: `ActualRecordingService.resume`과 테스트 1개. API 모양·OpenAPI·DB·프런트엔드 변경 없음. 시계 주입 구조 변경, `pauses()` 검증 완화(B안), 테스트만 보정(C안)은 하지 않는다.
- 성공 기준: 재개 시각이 일시정지 시각보다 항상 늦고 바로 끝낼 수 있다. 전체 백엔드 테스트가 반복 실행에서 통과한다.
- 보안 관련 ID/검증: 소유권·인증·입력 검증 변경 없음(`command()`의 잠금·version·상태 확인 그대로). N/A.
- 접근성 대상/검증: N/A(UI 변경 없음).
- 사용자 요청으로 이미 허용된 작업과 추가 확인이 필요한 작업: 허용 — 브랜치, 커밋, A안 구현. 추가 확인 필요 — 푸시, 병합, 배포.
