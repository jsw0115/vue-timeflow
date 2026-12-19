# 체크리스트

- [x] 재현(임시 테스트로 end==from → 400, 상태 불변, from+1ms 정상 확인, 임시 테스트 삭제)
- [x] 재현 테스트를 TimerRecordingTest에 먼저 작성 → RED(14개 중 1개 실패, ApiException 183줄)
- [x] ActualRecordingService.finish 수정 → GREEN
- [x] 명세 한 줄 반영(스크립트 수정 후 생성기로 재생성, `--check` 통과)
- [x] 전체 gradlew test, verify.sh
- [ ] 푸시·PR(사용자 지시 전)
