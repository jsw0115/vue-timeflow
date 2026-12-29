# 결정·근거·인수인계 메모

- 계정 잠금은 `common/AccountLock` 하나를 쓴다. 기록 시작·종료·일시정지·재개·되돌리기·취소, 프로젝트 연결, 경력 근거(실제 기록), 챌린지 인증(기록 첨부)이 같은 메서드를 부른다.
- 되돌릴 수 있는 시간 60초는 `ActualRecordingService.REOPEN_SECONDS`다. 화면의 55초 한도는 과제 3이 만든다.
- 거절 문구는 계획 과제 5의 사전 문구와 글자까지 같다. 문구를 바꾸면 사전도 같이 바꾼다.
- 남은 작업: 과제 3~10. 앞 묶음(input-safety, history-labor, automation-bugreport)이 합쳐진 `origin/main` 위로 다시 올린 뒤 시작한다.
- 겹칠 파일: `FeatureTestConfig.java`, `frontend-api-contract.mjs`. `docs/api/` 생성 문서는 손으로 합치지 말고 다시 만든다.
- 재개할 때 첫 명령: `git fetch origin && git rebase origin/main`, 그다음 `cd backend && ./gradlew test --console=plain`.
