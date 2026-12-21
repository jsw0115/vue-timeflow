# 검증 기록

- 실행 일시/환경: 2026-12-22, macOS, 워크트리 `vue-timeflow-wt-modal`, 격리 개발 DB(chat-local).

| 명령 | 종료 코드 | 결과 | 상태 |
|---|---|---|---|
| `node --test tests/tb-modal-batch1.test.mjs`(구현 전) | 1 | 8개 중 8 실패 | PASS(RED 확인) |
| 기준선 전체 시험(변경 전, 빌드 전) | - | `device-preview` 1개 실패(`dist/` 없음) | REVIEW |
| `npm run build:web` | 0 | 성공 | PASS |
| `node --test --test-concurrency=1 tests/*.test.mjs` | 0 | 1042 통과, 실패 0, 건너뜀 0 | PASS |
| `python3 scripts/docs/verify_documentation.py` | 0 | errors 0 | PASS |
| `python3 -B scripts/verify_agent_kit.py` | 0 | 스킬 11종, 49/28/33 | PASS |
| 백엔드 시험 | - | 백엔드 변경 없음 | N/A |

## 브라우저(playwright-core + Chromium 1234 headless, 수정이 끝난 뒤 7곳 한 번에)

공통: 열림 `tb-modal-in 0.28s`, Tab·Shift+Tab 각 14회 가두기, Esc·×·바깥 누르기 뒤 연 버튼 복귀, 320(전체 화면)·768·1440 넘침 없음, 열림 450ms 뒤 모달 안 버튼 높이 44px 미만 0개, pageerror 0.

| 창 | 처음 포커스 | 닫기 3종·가두기 | 넘침·44px | 저장·취소 | 작성 중 닫기 |
|---|---|---|---|---|---|
| 채팅 활성 상태 | × | PASS | PASS | 닫기 PASS | N/A |
| 집중 방 만들기 | 입력 | PASS | PASS | 취소(이름 비움)·만들기 PASS | PASS |
| 머니로그 외부 연동 | × | PASS | PASS | 닫기 PASS | N/A |
| 비밀번호 변경 | 입력 | PASS | PASS | 취소·시연 저장 PASS, 빈 값 비활성 PASS | PASS |
| 공유 파일 일괄 기간 | × | PASS | PASS | 저장 중 닫기 3종 무시·프리셋 잠김, 요청 2건 모두 7일, 저장 뒤 복귀 PASS | N/A |
| 경력기술서 생성 문장 | × | PASS | PASS | 닫기 PASS | N/A |
| 주소록 그룹 초대(로그아웃) | × | PASS | PASS | 선택 유지·완료 PASS | N/A |

"작성 중 닫기" PASS: 묻기, 처음 포커스 취소, 취소하면 입력 유지, 바깥 누르기 뒤 취소해도 입력칸에 남음, 버리면 연 버튼 복귀, 다시 열면 빈칸.

- 앞선 점검에서 고친 것: 외부 연동 320px 파일 입력 넘침, 생성 문장 입력 안쪽 여백.

## 접근성(KWCAG 2.2 중 이번에 본 항목)

| 항목 | 상태 |
|---|---|
| 키보드 사용 보장, 초점 이동 순서(가두기·복귀) | PASS(위 7곳) |
| 조작 가능(대상 크기) 44px | PASS(모달 안 버튼만 측정, 체크박스는 행 전체 label) |
| 명도 대비, 다크·고대비 | NOT_RUN |
| 화면낭독기, 200% 확대 | NOT_RUN |

- NOT_RUN: 실기기(iOS·Android), safe-area·소프트 키보드, Android 뒤로 가기(호출처 없음).
- 보안: N/A(입력 처리·권한·API 변경 없음). 오탐 제외: 없음.
- 남은 위험: `Modal.vue` 55곳이 남아 두 창 모양이 섞인다. 브라우저 뒤로 가기는 묻지 않고 입력이 사라진다(이전과 같음).
