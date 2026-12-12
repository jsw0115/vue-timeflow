# 작업 체크리스트

- [x] 실제 소스·변경 상태 확인
- [x] 구현 계획·영향 분석 ([구현 계획](../../../superpowers/plans/2026-12-12-imp026-pr11-touch-selection.md))
- [x] 최소 변경 구현 (커밋 `fa2d9b4`·`098117a`·`b3a49c9`·`29c098d`·`18c9ae9`·`69a7f8f`)
- [x] 관련 SW 49·웹 28·OWASP 체크 — N/A: 입력·인증·권한·소유권·업로드·DB 쿼리 변경 없음(CSS·템플릿 마크업·테스트만)
- [x] UI라면 KWCAG 2.2 부분 확인(전체 점검 아님, verification.md는 REVIEW) — 터치 대상 44px, 색 외 신호(안쪽 테두리·aria-pressed·손잡이 위치), accent 글자/accent-soft 대비(라이트 6.51:1·다크 4.69:1, 5 프리셋×4 표면 최소 4.63:1), 캔버스 이동 버튼 키보드 포커스 표시까지 확인. 화면 낭독기·실기기는 NOT_RUN(verification.md)
- [x] 테스트/실제 증빙 기록 (verification.md, 07 RUN-302)
- [x] 기존 사용자 변경 보존 확인, 자체 검증 변경만 의미 단위 커밋 또는 환경 제한 기록 — 기능 브랜치 `feat/imp026-pr11-touch-selection`에만 커밋. `screenshots/`는 건드리지 않았다. `main` 병합·푸시는 하지 않았다
- [x] 중단·재개를 위한 마지막 결과와 다음 작업 기록 (verification.md 마지막 줄)
