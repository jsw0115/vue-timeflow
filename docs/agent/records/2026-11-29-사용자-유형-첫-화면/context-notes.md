# 결정·근거·인수인계 메모

- 현재 확인된 구현/설정: 서버 `SettingsService`에 `start` 구역과 `start`·`dashboard` 값 검사. 화면은 `features/start/personas.mjs`(유형 데이터), `features/start/startAccount.mjs`(계정 읽기·합쳐 저장), `store/personaStart.js`(적용·되돌리기·자동 저장), `components/PersonaPicker.vue`, 온보딩·환경 설정·내 메뉴·위젯 설정·홈·`App.vue` 사이드바. 예전 `startPresets.mjs`·`store/startPreset.js`·`StartPresetPicker.vue`와 그 시험은 지웠다.
- 선택한 대안/이유: 내 메뉴는 새 목록을 만들지 않고 기존 즐겨찾기(navFavorites)를 이름만 바꿔 썼다(설계 18 4-1, 같은 개념 두 개를 피함). 한도 10은 유형 8개 + 사용자 2개. 홈 배치는 서버에 이미 있던 `dashboard` 구역을 썼다. 저장은 읽어서 합친 뒤 version과 보내 같은 구역의 다른 값을 지우지 않는다. 유형 적용 저장 실패는 적용 전으로 돌리고(설계 6절 4번), 직접 편집의 자동 저장 실패는 되돌리지 않고 알리기만 한다(사용자가 방금 한 편집을 지우지 않기 위해). 설계와 다른 점은 설계 18 9절에 적었다.
- 오탐/예외와 근거·승인 상태: 브라우저 콘솔의 `ERR_TUNNEL_CONNECTION_FAILED`는 외부 글꼴 CDN(cdn.jsdelivr.net, fonts.googleapis.com)을 컨테이너가 막아서 생긴다. 이번 변경과 무관하다.
- 다음 작업·미확인: 화면 낭독기 실제 낭독 확인(NOT_RUN). '계획 대비 실제' 위젯을 실제 기록으로 바꾸면 모든 유형 홈에 넣기(설계 18 7절). 실제 사용자 관찰로 유형별 메뉴가 맞는지 확인.
- 마지막 실행 명령·종료 코드·증거 경로: verification.md. 스크린샷은 세션 임시 폴더에만 있고 저장소에 넣지 않았다.
- 완료한 체크리스트 항목과 남은 작업: checklist.md 모두 완료. 남은 작업은 위 '다음 작업'.
- 중단 원인과 재개 시 첫 명령: 중단 없음. 재확인은 `cd frontend && node --test tests/persona-start.test.mjs`.
- 사용자 변경과 자체 변경 구분: 시작 시 작업 트리에 사용자 미커밋 변경이 없었다. 이번 변경은 모두 자체 변경이다.
