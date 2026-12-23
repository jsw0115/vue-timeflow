# 결정·근거·인수인계 메모

## 결정(사용자, 2026-12-23)

DEC-161~164는 [plan.md](plan.md)와 [설계 12](../../../design/12-decisions-and-open-issues.md). 이미지 `nginx:1.28-alpine`·`caddy:2.10-alpine` 받기도 승인받았다(남아 있다).

## 구현하며 정한 것

- 갱신 토큰 묶음: `refresh_token.device_id`를 로그인 한 번의 묶음 ID로 쓴다. 로그아웃은 access 토큰 없이 받아 묶음 전체를 폐기한다.
- 교체된 토큰을 120초 안에 다시 받으면 처음 낸 후속 토큰을 그대로 돌려주고 행을 늘리지 않는다. 처음 구현(유예 안에 새 토큰 발급)은 커밋 때의 자동 보안 검토가 토큰 줄이 둘로 갈라질 수 있다고 짚어 바꿨다.
- 창끼리는 `BroadcastChannel('timeflow.auth.v1')`로 새 토큰과 로그아웃을 알린다.
- 닫힌 채팅 창 정리는 100ms 간격으로 3번 보낸다. 프록시 뒤에서는 세 번째 전송에서야 끊김이 잡혔다. 150ms 간격은 전체 정리가 300ms가 되어 기다리는 요청(400ms)의 여유가 줄고, 부하에서 기존 시험이 실패해 100ms로 바꿨다.
- `lateProxy` 시험은 시간이 아니라 빈 줄(이벤트 끝) 두 개를 세어 닫는다.
- 배포 Nginx 설정(`infra/deploy/nginx.conf`)의 관리자 API 정규식에 따옴표가 없어 `nginx -t`가 2026-10-04(`bb312b9`)부터 실패했다. 로컬 프록시 확인에서 찾아 고치고 `frontend/tests/nginx-config.test.mjs`를 넣었다.

## 확인 방법

- `mysql-wave5.mjs`: 실행 중인 서버와 MySQL 8.4에 겹침 시나리오를 반복(결과 `mysql-wave5-result.txt`).
- `proxy-check.mjs`: 채팅 창 한도와 닫은 뒤 다시 붙기. `proxy-check-result.txt`(고치기 전), `-three`(150ms 3번), `-after`(100ms 3번, 최종), `-inside`(컨테이너 망 안에서).
- `ui-flow-wave5.cjs`: Playwright. 첫 실행의 FAIL 2건은 스크립트 잘못(관리자 로그아웃 단추 위치, 루틴 POST의 `goal` 누락)이고 고친 두 묶음만 다시 돌렸다(`-rerun`).

## 남은 것

backlog IMP-068. 자세한 재현 방법은 공개 저장소라 적지 않는다.

## 이어하기 (세션이 끊기면 여기부터)

브랜치 `fix/next-wave-5`(기준 `cfd330e`). `git log --oneline cfd330e..`와 `git status`로 먼저 확인한다.

- 12-24 03시: 구현·리뷰·재리뷰와 마지막 검증 끝(verification.md). 문서 커밋 뒤 마무리만 남았다.
- 마무리: 구현 화면을 브라우저로 띄우고 남은 항목·다음 프롬프트를 보여 준 뒤 자동 이어하기 예약(`f477ac5c`)을 지운다.
