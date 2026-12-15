// 고객지원 FAQ 목록(DEC-32). 답은 소스·문서에서 확인한 사실만 쓰고, 아직 안 되는 일은 "아직"이라고 적는다. source는 화면에 안 그리고 근거 확인용이다.
export const FAQ = [
  {
    id: 'storage',
    question: '내 기록은 어디에 저장되나요?',
    answer: '1:1 문의는 로그인한 계정에 서버로 저장돼요. 하지만 많은 화면은 아직 이 브라우저에만 남는 시연 저장이라, 기기를 바꾸거나 브라우저 데이터를 지우면 보이지 않을 수 있어요.',
    source: 'README.md 현재 상태(다수 화면은 로컬 시연 저장), PROJECT_CONTEXT.md 적용 경계, frontend/src/store/localCollection.js(timeflow.demo.v1.* 브라우저 저장), SettingsSupportView.vue(/api/support/tickets)',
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
    answer: '아직 직접 삭제할 수 없어요. 프로필 화면의 계정 삭제는 시연용이라 요청을 보내지 않아요. 탈퇴한 뒤 자료를 어떻게 처리하는지는 아직 안내할 수 있는 내용이 없어요. 궁금한 점은 1:1 문의로 남겨 주세요.',
    source: 'frontend/src/views/settings/SettingsProfileView.vue(시연 화면, 삭제 요청 안 보냄), AuthController.java(/api/auth는 signup·login·logout·refresh·me뿐), docs/design/12-decisions-and-open-issues.md DEC-46·DEC-60(결정만, 구현 전)',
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
    answer: '비밀번호와 결제 카드 번호는 적지 마세요. 문의 내용은 운영 관리자만 볼 수 있어요. 버그 제보에 화면 주소나 기기 정보는 자동으로 보내지지 않으니, 필요하면 직접 적어 주세요.',
    source: 'SettingsSupportView.vue form-note(비밀번호·카드 번호, 운영 관리자만), tickets.mjs 버그 제보 안내(자동 첨부 없음)',
  },
]
