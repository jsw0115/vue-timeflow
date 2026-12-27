# 요구사항 추적표

작성일 2026-12-27. 수정일 2026-12-27. 요구마다 어떤 기능·API·테스트 케이스로 이어지는지 한 줄로 찾는 표다.

원문은 [요구사항](requirements.md), [기능개발 목록서](../dev-docs/03-기능개발-목록서.md), [테스트 계획](../quality/test-plan.md)이다. 여기서 새 ID를 만들지 않는다. 내용이 다르면 원문을 따른다.

## 목차

- [읽는 법](#읽는-법)
- [기능 요구](#기능-요구)
- [품질·운영 요구](#품질운영-요구)
- [연결이 끊긴 곳](#연결이-끊긴-곳)

## 읽는 법

- 괄호 안은 기능개발 목록서의 상태다. "검증"은 구현을 마치고 확인이 남은 것, "보류"는 외부 제공자나 결정을 기다리는 것이다.
- 요구 문서의 "현재 상태" 칸은 2026-11-17 기준이라 그 뒤에 끝난 서버 연결을 담지 못한다. 지금 상태는 이 표의 FD 상태로 본다.
- 테스트 케이스가 있다는 말은 통과했다는 뜻이 아니다. 실행 결과는 [테스트 결과서](../quality/test-report-2026-12-27.md)를 본다.

## 기능 요구

| 요구 | 내용 | 기능과 상태 | 대표 API | 테스트 |
| --- | --- | --- | --- | --- |
| REQ-F01 | 이메일·비밀번호로 가입·로그인·갱신 | FD-01(완료), FD-02(완료) | `/api/auth`, `/api/user/sessions` | TC-01, TC-02 |
| REQ-F02 | 사용자 자료 소유권과 ADMIN 구분 | 없음 | 없음 | TC-03, TC-04 |
| REQ-F03 | 일정 생성·반복·수정·삭제 | FD-20(일부), FD-21(완료) | `/api/events`, `/api/schedules` | TC-05, TC-06 |
| REQ-F04 | 할 일·담당자·체크리스트 | FD-22(완료), FD-23(완료) | `/api/tasks`, `/api/tasks/{taskId}/checklist-items` | TC-07, TC-08 |
| REQ-F05 | 루틴·일별 수행·실제 기록 | FD-13(완료), FD-16(진행), FD-24(대기), FD-25(완료), FD-32(완료) | `/api/planner/recordings`, `/api/focus`, `/api/routines` 외 1개 | TC-09 |
| REQ-F06 | 메모·다이어리·D-Day·머니로그 | FD-26(완료), FD-27(완료), FD-28(완료), FD-29(완료) | `/api/diaries`, `/api/memos`, `/api/ddays` 외 1개 | TC-10 |
| REQ-F07 | 계획과 실제 기록 비교·검색 | FD-10(완료), FD-11(완료), FD-12(완료), FD-14(완료), FD-15(진행), FD-106(완료), FD-30(완료), FD-31(완료), FD-40(완료), FD-41(완료) | `/api/planner/items`, `/api/planner/preferences`, `/api/planner/templates` 외 12개 | TC-11 |
| REQ-F08 | 업무·WBS·위키 | FD-50(진행), FD-101(완료), FD-51(완료), FD-52(완료), FD-107(완료) | `/api/work/records`, `/api/reports`, `/api/work/days` 외 4개 | TC-12, TC-13 |
| REQ-F09 | 경력·이력서·포트폴리오 | FD-53(완료), FD-54(완료), FD-104(완료) | `/api/work`, `/api/work/portfolio-links`, `/api/public/portfolios/{token}` 외 3개 | TC-14, TC-15 |
| REQ-F10 | 친구·차단·공유 그룹 | FD-60(완료), FD-61(완료), FD-62(완료) | `/api/share/friends`, `/api/share/people`, `/api/contacts` 외 4개 | TC-16 |
| REQ-F11 | 커뮤니티·가입·글·챌린지 | FD-63(완료) | `/api/communities` | TC-17 |
| REQ-F12 | 채팅 저장·읽음·재전송 | FD-64(완료) | `/api/chat` | TC-18, TC-19 |
| REQ-F13 | 실시간·멘션·태그·검색 | FD-65(검증) | `/api/chat` | TC-20, TC-21 |
| REQ-F14 | 파일 첨부·만료·공유 | FD-66(완료), FD-73(검증) | `/api/attachments` | TC-22, TC-23 |
| REQ-F15 | 설정·세션·보안 | FD-02(완료), FD-03(진행), FD-04(대기), FD-05(보류), FD-102(완료), FD-70(진행), FD-71(진행), FD-72(완료) | `/api/auth`, `/api/user/sessions`, `/api/user/profile` 외 6개 | TC-24 |
| REQ-F16 | 공지·문의·신고·관리 | FD-74(완료), FD-75(완료), FD-76(일부), FD-105(검증) | `/api/notices`, `/api/admin/notices`, `/api/support` 외 4개 | TC-25 |
| REQ-F17 | 개인 검색·데이터 내보내기 | FD-42(완료), FD-43(완료), FD-44(진행), FD-45(대기) | `/api/search`, `/api/user/data/backup`, `/api/user/data/export` | TC-26 |
| REQ-F18 | 연동 가능 상태를 사실대로 표시 | FD-80(완료), FD-83(보류), FD-84(보류) | `/api/sync`, `/api/memos/stt` | TC-27 |
| REQ-F19 | 목표별 자료 선택·동의·철회 | FD-81(보류) | 없음 | TC-28 |
| REQ-F20 | 직무·연구 변화와 개인 근거 분석 | 없음 | 없음 | TC-29, TC-30 |
| REQ-F21 | AI 문서 수정안·행동 승인 | FD-81(보류) | 없음 | TC-31 |
| REQ-F22 | 유료 이용권·원장·결제 | FD-82(보류) | `/api/billing` | TC-32, TC-33 |
| REQ-F23 | 자동 재분석·사용량 안내 | 없음 | 없음 | TC-34 |

## 품질·운영 요구

| 요구 | 내용 | 근거 문서·도구 | 테스트 |
| --- | --- | --- | --- |
| REQ-N01 | 재현 가능한 개발 환경 | [환경 준비](../development/environments.md), `infra/chat/compose.yml` | TC-35 |
| REQ-N02 | 데이터 보존·마이그레이션 | [DB 환경](../database/environment.md), [복원 리허설](../deployment/rehearsal-2026-12-27.md) | TC-36 |
| REQ-N03 | 민감정보 보호 | [위협 모델](../architecture/threat-model.md), [개인정보 항목표](../policy/personal-data-inventory.md) | TC-37 |
| REQ-N04 | 접근성과 반응형 | [접근성 점검 결과서](../quality/accessibility-check-2026-12-27.md) | TC-38 |
| REQ-N05 | 오류·충돌 처리 | [API 오류 규칙](../api/error-codes.md), FD-12 | TC-39 |
| REQ-N06 | 지속 작업과 비용 상한 | 설계만 있음 | TC-40 |
| REQ-N07 | 성능·관찰 | [성능 기준선](../quality/performance-test-2026-12-27.md), [운영 매뉴얼](../operations/runbook.md) | TC-41 |
| REQ-N08 | 배포·복구 | [배포 계획](../deployment/release-plan.md), [배포 리허설](../deployment/rehearsal-2026-12-27.md) | TC-42 |
| REQ-N09 | 테스트·문서·코드 품질 | [테스트 결과서](../quality/test-report-2026-12-27.md) | TC-43 |
| REQ-N10 | 버전·변경 추적 | [릴리스 원장](../releases/README.md), [작업 원장](../releases/backlog.md) | TC-44 |

## 연결이 끊긴 곳

| 항목 | 상태 | 할 일 |
| --- | --- | --- |
| REQ-F02(소유권과 관리자 구분) | 모든 API에 걸친 규칙이라 전용 FD가 없다 | FD를 새로 만들지 않고 TC-03·TC-04로 확인한다 |
| REQ-F20, REQ-F23 | 설계 단계라 FD가 없다 | 개발을 시작할 때 FD를 만든다 |
| REQ-F24, F27, F29, F37 | [설계 02](../design/02-requirements-addendum.md)의 후보로 개발했지만 기준 요구 문서에는 아직 없다 | 요구 문서에 등록하거나 기존 요구에 합친다 |
| FD-103(선배 인증) | 요구 번호가 "등록 전"이다 | 요구 문서에 등록한다 |
