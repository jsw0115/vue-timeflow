# 검증 기록

- 실행 일시/환경: 2026-12-27, Linux 컨테이너(CPU 4개), Java 17, Node 22.24.0, MySQL 8.4, Redis 7.4
- 실제 결과: 07 RUN-390~RUN-398
- 보안: 서버 라이브러리 취약점 15건에서 1건(Trivy, `REVIEW`. 압축 토큰을 거절해 막음). 목록의 권한은 시험과 MySQL 응답 비교로 확인(`PASS`)
- 접근성: 자동 시험은 `PASS`, 스크린리더는 `NOT_RUN`
- 오탐 제외: 없음
- `NOT_RUN`: macOS·Windows 데스크톱, iOS 빌드, Android 에뮬레이터와 기기, 전문가 법률 검토, 동시 연결 부하, 실제 서버
