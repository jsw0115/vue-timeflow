# 결정·근거·인수인계 메모

- 암호화와 복구 코드 생성은 빈이 아닌 `auth/TwoFactorSecrets`에 둔다. 키 검사가 생성자에 있어, 다음 작업의 서비스가 만들 때만 검사한다(`SecurityConfig`만 가져오는 시험은 키 없이 뜬다).
- 복구 코드의 해시와 입력 정리는 `AdminTwoFactorStore` 안에 둔다. 부르는 쪽이 원문을 저장할 길이 없다. 새 코드는 끊지 않은 16자이고 4자씩 끊는 표시는 화면이 한다.
- `register`는 확인 전 값이 있을 때만 바꾼다. 조건이 없으면 등록한 비밀 값이 NULL이 되어 비밀번호만으로 다시 등록할 수 있게 된다.
- `savePending`·`replaceRecoveryCodes`는 없는 행에 UPDATE·DELETE를 먼저 보내지 않는다(IMP-057과 같은 gap lock 교착). H2로는 재현되지 않는다.
- `Totp.match`는 두 칸의 코드가 같으면 뒤 칸을 돌려준다. `Totp.code`는 다음 작업의 HTTP 시험이 코드를 만들 수 있게 public이다.
- 다음 작업: 계획 Task 2(확인표·`a2`·428·스위치). Task 3에서 `AdminService`가 저장소를 쓰면 `LoginSessionHttpTest`·`WithdrawalHttpTest`의 스크립트 목록에 V17을 더한다.
- 범위 밖에서 본 것: `scripts/docs/build_current_database.py --check`는 이번 변경 전에도 실패한다(소스 해시 불일치). `PURPOSES`에 `user_role`·`portfolio_attachment`·V17 두 표가 없어 다시 캡처하면 `KeyError`가 날 것으로 보인다(실행하지 않음).
- 사용자 변경과 자체 변경 구분: 계획 문서 커밋은 다른 에이전트의 것이고, 이 작업은 경로를 지정해 자기 파일만 커밋한다.
