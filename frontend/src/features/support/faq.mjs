// 고객지원 FAQ 목록(DEC-32). 답은 소스·문서에서 확인한 사실만 쓰고, 아직 안 되는 일은 "아직"이라고 적는다. source는 화면에 안 그리고 근거 확인용이다.
export const FAQ = [
  {
    id: 'storage',
    question: '내 기록은 어디에 저장되나요?',
    answer: '로그인하면 할 일, 일정, 루틴, 메모, 다이어리, D-Day, 머니로그, 업무 기록을 계정에 저장해 다른 기기에서도 볼 수 있어요. 로그인하지 않으면 이 브라우저에만 남아서 브라우저 데이터를 지우면 사라져요. 예시라고 적힌 화면의 내용은 계정에 저장하지 않아요.',
    source: 'frontend/src/features/records/featureStore.mjs(로그인하면 서버, 아니면 localCollection), frontend/src/store/{appState,writing,ddays,money,workRecords}.js, PROJECT_CONTEXT.md 적용 경계',
  },
  {
    id: 'integrations',
    question: 'AI·음성·외부 캘린더 연동은 쓸 수 있나요?',
    answer: '아직 쓸 수 없어요. AI, 음성, 외부 캘린더, 실제 결제는 연결된 서비스가 없어서, 실행하면 제공자 설정이 필요하다는 응답만 돌아와요. 설정 화면에 값이 있어도 실제로 연동된 것은 아니에요.',
    source: 'backend/.../integration/IntegrationController.java(unavailable → 503), docs/api/frontend-backend-2026-10-10/integrations.md(capabilities available:false, PROVIDER_REQUIRED), README.md',
  },
  {
    id: 'plan',
    question: '플랜을 바꿀 수 있나요?',
    answer: '아직 바꿀 수 없어요. 결제 서비스가 연결되지 않아 구독 신청·변경·해지를 쓸 수 없고, 이용권과 결제 내역도 아직 볼 수 없어요. 궁금한 점은 1:1 문의로 남겨 주세요.',
    source: 'frontend/src/views/settings/SettingsBillingView.vue(unavailable 문구), IntegrationController.java POST /billing/checkout·cancel → 503, settingsSections.js(구독 · 멤버십)',
  },
  {
    id: 'delete-account',
    question: '계정을 삭제하면 어떻게 되나요?',
    answer: '환경설정의 보안 · 계정에서 탈퇴를 신청할 수 있어요. 신청해도 바로 닫히지 않고, 닫히는 날 전까지 계정을 쓰면서 취소할 수 있어요. 다만 그동안 선배 메뉴는 일부가 제한돼요. 계정이 닫히면 로그인할 수 없고, 5일 안에 계정과 기록을 지워요. 지운 자료는 되살릴 수 없으니 필요한 자료는 먼저 내려받아 주세요. 궁금한 점은 1:1 문의로 남겨 주세요.',
    source: 'frontend/src/components/account/WithdrawalSection.vue, WithdrawalService.java(/api/user/withdrawal, 유예 30일, 자료는 지우지 않음), docs/superpowers/specs/2026-12-23-account-withdrawal-design.md 4·7절(자료 파기는 DEC-46·DEC-60 구현 전)',
  },
  {
    id: 'reply',
    question: '문의 답변은 어디서 보나요?',
    answer: '로그인한 계정으로 이 화면 아래 내 문의에서 처리 상태와 답변을 볼 수 있어요. 로그인하지 않으면 문의를 남기거나 답변을 볼 수 없어요.',
    source: 'SettingsSupportView.vue(내 문의 목록·답변 영역은 signedIn일 때만), frontend/src/features/support/tickets.mjs(상태 이름)',
  },
  {
    id: 'private-info',
    question: '1:1 문의에 쓰면 안 되는 내용이 있나요?',
    answer: '비밀번호와 결제 카드 번호는 적지 마세요. 문의 내용은 운영 관리자만 볼 수 있어요. 버그 제보에는 화면에 보이는 화면·기기 정보만 함께 보내며 끌 수 있고, 스크린샷은 직접 고른 것만 보내요.',
    source: 'SettingsSupportView.vue form-note(비밀번호·카드 번호, 운영 관리자만), SettingsSupportView.vue 함께 보내는 정보·스크린샷, tickets.mjs bugInfo',
  },
]
