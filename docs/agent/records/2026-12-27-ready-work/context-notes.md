# 결정·근거·인수인계 메모

## 이어하기
- 작업 폴더(합치는 곳): `.claude/worktrees/ready-work`, 브랜치 `feat/ready-work`. 원본 폴더는 읽기만 한다.
- 원본의 시작 상태: `git status --porcelain`·`git diff | shasum`을 scratchpad `orig-status.txt`·`orig-diff.sha`에 저장. diff 해시 `d51a215640c110b42c77d99f1549f80e510b098b`.
- 항목 폴더: `.claude/worktrees/P<n>`, 브랜치 `wt/P<n>`, 화면 의존은 `ready-work/frontend/node_modules` 링크.
- 동시 실행: 최대 4, 서버 코드(P2·P3·P7·P13)는 동시에 최대 2.
- 차수마다: diff 읽기 → 하나씩 병합 → 검토 에이전트 1 → 결함 반려 → 전체 시험·빌드 → 폴더 제거.
- 남은 순서: 1차 → 2차 → 3차 → 브라우저 확인 → 메뉴 공개 → 문서 → 커밋·푸시.

## 원장
- 기준선 시험: 진행 중.

## 사용자 변경과 자체 변경 구분
- 원본 폴더의 `.omd/preferences.md`, `AGENTS.md`, `MOBILE_DEVELOPMENT.md`, `frontend/package.json` 수정(stash 충돌 표시 포함)과 미추적 파일은 사용자의 것이다. 건드리지 않는다.
