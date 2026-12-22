# 결정·근거·인수인계 메모

## 결정

- `users` 행을 바꾸는 곳은 모두 `UserRowLock.findByIdForUpdate`(잠그고 `refresh`)로 읽는다. `@Version`은 컬럼 추가가 필요해, `@DynamicUpdate`는 옛 비밀번호로 확인을 마친 로그인이 성공하는 것을 막지 못해 쓰지 않았다.
- 잠금 순서: 로그인 제한 행(EMAIL) → `users` → `refresh_token`·비밀번호 제한 행. `refresh_token.rev_utc`가 외래 키 인덱스에 있어 토큰을 바꾸면 InnoDB가 `users` 행에도 잠금을 건다. 그래서 토큰을 바꾸는 모든 요청이 계정을 먼저 잠근다.
- 관리자 조치는 `require()`의 일반 조회보다 먼저 대상 행을 잠근다(REPEATABLE READ의 읽기 시점).
- 비밀번호 제한 행: 성공만 해도 행이 남게 바꿨다. 로그인과 같은 방식이고, 그 유일 키는 로그인이 이미 요구한다. READ_COMMITTED로 낮추면 규칙을 지킬 수 있지만 binlog 형식 조건이 새로 붙는다.
- 가입 화면의 이메일 노출은 지금은 유지한다(DEC-112, 사용자 선택). IMP-053 (3)에 재검토 시점을 적었다.

## 인수인계

- 남은 것: IMP-051 (4)(5)(6), IMP-053, IMP-054(불안정한 프런트 시험).
- 배포 전 확인: 대상 DB `login_throttle`의 유일 키와 `key_type` 제약(IMP-051 (5)).
- 재현: 격리 DB와 백엔드(8080)를 띄우고 이 폴더에서 `node mysql-overlap.mjs`(시나리오 이름을 뒤에 붙여 일부만 실행).
- 사용자 변경: 원본 폴더 `vue-timeflow`는 고치지 않았다.
