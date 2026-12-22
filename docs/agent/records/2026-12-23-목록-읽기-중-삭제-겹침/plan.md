# 작업 계획

- 요청: 100건이 넘는 목록을 나눠 읽는 중 다른 기기의 삭제·추가가 겹치면 행이 빠지는 문제를 고친다(IMP-045 (4)). 커밋까지만 한다.
- 현재 확인한 사실: 목록 API(`FeatureStore.all`)는 `created_at DESC, record_id` 순서이고, `total`은 그 요청 때 거르기를 마친 전체 수다. `recordClient.mjs`의 `listPages()`가 `page=N&size=100`으로 이어 읽으며 페이지 사이의 변경을 확인하지 않았다.
- 범위: `frontend/src/features/records/recordClient.mjs`의 `listPages()`, `useRecordCollection.mjs`의 주석, `frontend/tests/record-client.test.mjs`.
- 제외: 서버 API, DB 스키마, 화면·문구, 커뮤니티와 관리자 화면의 별도 페이지 반복문, 푸시·PR·배포.
- 성공 기준: 읽는 중 삭제·추가가 겹쳐도 서버에 있는 행이 모두 보인다. 겹침이 없으면 요청 수가 그대로다. 매번 겹쳐도 정한 횟수에서 멈추고 목록이 비지 않는다. 계정이 바뀌면 앞 계정의 결과를 버린다.
- 보안: 인증·권한·조회 조건을 바꾸지 않는다. 계정 전환 때 결과가 섞이지 않는지만 확인한다.
- 접근성: 화면을 바꾸지 않는다. 넘침과 키보드는 회귀만 확인한다.
