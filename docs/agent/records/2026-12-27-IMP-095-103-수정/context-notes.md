# 결정·근거·인수인계 메모

- 선택한 대안과 이유는 설계 12의 DEC-228~DEC-231에 적었다. 값은 제안이므로 사용자 확인이 필요하다.
- 가입 제한은 API 서버의 메모리에만 있다. 서버를 여러 대로 늘리면 함께 쓰는 저장소로 옮겨야 한다.
- 채팅 신고는 `FeatureType.MODERATION`에 메시지 사본으로 저장한다. 게시글은 `REMOVE`, 채팅은 `RESOLVE`만 받는다.
- 라이브러리 JAR 33개에는 라이선스 원문이 없다. `backend/licenses.txt`에 모았고 의존성을 바꾸면 생성기를 다시 실행한다.
- Android 대상 API 36은 Capacitor 8부터 공식 지원한다. 숫자만 올리지 않았다(IMP-106).
- 막혀서 확인하지 못한 것: Android 기기 실행, Xcode, macOS 키체인, 스크린리더.
- `scripts/docs/verify_handbook.py`는 이 작업 전부터 실패한다. API 수를 277개로 고정해 두었기 때문이다.
- 다음 작업: IMP-101·IMP-102의 결정, IMP-104~IMP-108.
- 재개할 때 첫 명령: `git log --oneline -12`와 `docs/releases/backlog.md`의 IMP-095~IMP-108 확인.
