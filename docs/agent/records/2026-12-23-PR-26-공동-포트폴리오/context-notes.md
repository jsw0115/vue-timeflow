# 결정·근거·인수인계 메모

## 설계에 없어 구현 중에 정한 것
- 팀 결과물의 "내용 보기": 설계에는 읽는 방법이 없어 멤버는 내용을 못 보고 방장은 보지 않고 승인하게 됐다. 목록 행에 펼치기를 더했다.
- 저장이 막힌 이유: 390px에서 긴 편집 창의 안내가 화면 밖이라 저장 실패 뒤 안내를 화면 안으로 옮긴다.

## 리뷰 처리
- Critical 0, Important 3은 실패 시험을 확인하고 고쳤다(`9fd37aa`).
- Minor 중 누르는 높이·빠진 사전 1건·주석 띄어쓰기는 고치고, 나머지는 backlog IMP-056에 적었다.
- 리뷰어가 판단을 보류한 항목(승인 뒤 삭제해도 공개 유지, 옛 복사본·나간 사람 공개, 방장이 각자 고친 글은 보지 않음 등)은 설계와 DEC-119·DEC-120대로 둔다.
- 리뷰어가 찾은 기존 문제(비밀번호 없는 링크 공개의 토큰 원문 저장)는 이번 범위 밖이라 고치지 않고 IMP-055로 등록했다. 코드로만 확인했다.

## 인수인계
- 브랜치 `feat/pr-26-joint-portfolio`(기준 `aeb1272`). 푸시하지 않았다. 올릴 때 `git push -u origin feat/pr-26-joint-portfolio`(지금 upstream은 origin/main).
- 다시 확인: 컨테이너 `docker compose -f infra/chat/compose.yml up -d --wait`, 백엔드 `chat-local`, Vite 5173, `node mysql-overlap.mjs`, `node ui-seed.mjs > seed.json && node ui-flow.cjs "$(cat seed.json)"`(전역 `playwright-core`와 캐시의 Chromium 경로를 쓴다. 다른 PC에서는 두 경로를 고친다).
- 개발 DB에 시험 계정 `team-*`·`ui-*@example.test`가 남아 있다.
