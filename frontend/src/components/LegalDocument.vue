<script setup>
// 약관·개인정보처리방침·라이선스 본문과 문서 고르기. 약관 화면(/legal)과 앱의 가입 화면 창이 함께 쓴다. 머리에 둘 것은 slot으로 받는다.
import { computed, ref, watch } from 'vue'
import TbStateView from '../design-system/components/TbStateView.vue'
import { bodyLocale, tr } from '../store/locale'

const props = defineProps({ doc: { type: String, default: '' } })
const PRIVACY = '개인정보처리방침'
const LICENSES = '오픈소스 라이선스'
const DOCS = [PRIVACY, '이용약관', LICENSES]
const tab = ref(PRIVACY)
// 판과 시행일은 본문이 있는 문서에만 있다. 본문을 바꾸면 함께 바꾼다
const edition = computed(() => (tab.value === PRIVACY ? tr('v2.5 · 2027.01.01 시행') : ''))
// 고른 문서로 시작하고, 열어 둔 채 바뀌어도 그 문서를 보인다
watch(() => props.doc, (doc) => { if (DOCS.includes(doc)) tab.value = doc }, { immediate: true })

// 라이선스 원문은 scripts/docs/build_third_party_notices.py가 만든 파일 하나다. 탭을 열 때 한 번만 받는다
const licenses = ref('')
const licensesFailed = ref(false)
async function loadLicenses() {
  licensesFailed.value = false
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}licenses.txt`)
    // 없는 파일에 첫 화면(HTML)을 주는 서버가 있어 형식도 본다
    if (!response.ok || /html/.test(response.headers.get('content-type') ?? '')) throw new Error('licenses')
    licenses.value = await response.text()
  } catch { licensesFailed.value = true }
}
watch(tab, (doc) => { if (doc === LICENSES && !licenses.value) loadLicenses() }, { immediate: true })
</script>

<template>
  <div class="legal-doc-head">
    <slot :tab="tab" :edition="edition" />
    <div class="filter">
      <button v-for="doc in DOCS" :key="doc" type="button" :class="{ selected: tab === doc }" :aria-pressed="tab === doc ? 'true' : 'false'" @click="tab = doc">{{ tr(doc) }}</button>
    </div>
    <!-- 머리를 주지 않은 창. 문서를 바꿀 때 누르던 단추가 움직이지 않게 아래에 둔다 -->
    <p v-if="edition && !$slots.default" class="form-note">{{ edition }}</p>
  </div>
  <div v-if="tab === LICENSES" class="legal-doc-body">
    <pre v-if="licenses" lang="en">{{ licenses }}</pre>
    <TbStateView v-else-if="licensesFailed" state="error" :title="tr('라이선스 원문을 불러오지 못했어요')" :action="{ label: tr('다시 시도'), onClick: loadLicenses }" />
    <TbStateView v-else state="loading" :title="tr('라이선스 원문을 불러오는 중이에요')" />
  </div>
  <!-- 이용약관은 운영 주체와 법률 검토가 정해지지 않아 내용을 만들지 않고 준비 중으로 안내한다(docs/policy/terms-draft.md) -->
  <div v-else-if="tab !== PRIVACY" class="legal-doc-body">
    <p class="empty-state" role="status">{{ tr('이 문서의 본문은 아직 준비 중이에요.') }}</p>
  </div>
  <div v-else class="legal-doc-body" lang="ko">
    <p v-if="bodyLocale !== 'ko'" class="sample-label" :lang="bodyLocale">{{ tr('약관 본문은 한국어로만 제공해요.') }}</p>
    <h3>1. 수집하는 개인정보 항목</h3>
    <p>타임바 다이어리(이하 "회사")는 다음 정보를 수집합니다.</p>
    <ul>
      <li>가입할 때: 이메일, 닉네임, 비밀번호(원문은 저장하지 않고 되돌릴 수 없는 값으로 바꿔 저장)</li>
      <li>이용자가 직접 적거나 올릴 때: 일정·할 일·루틴·일기와 기분·메모·머니로그·집중 기록, 업무 기록, 채팅과 커뮤니티 글, 첨부파일</li>
      <li>경력·지원 기능을 쓸 때: 경력, 이력서에 적은 이메일과 전화번호, 지원한 회사와 진행 상태</li>
      <li>주소록을 쓸 때: 이용자가 적은 다른 사람의 이름, 관계, 이메일</li>
      <li>선배 인증을 신청할 때: 회사, 직무, 경력 연차, 재직 증빙 파일</li>
      <li>문의하거나 신고할 때: 문의 내용, 신고 사유, 신고한 글이나 채팅 메시지</li>
      <li>자동으로 남는 정보: 접속 IP, 접속 시각, 요청한 주소와 처리 결과, 마지막 로그인 시각, 로그인 실패 횟수</li>
    </ul>
    <h3>2. 개인정보의 수집 및 이용 목적</h3>
    <p>회사는 수집한 개인정보를 다음의 목적을 위해 활용합니다: 회원 관리, 서비스 제공 및 개선, 신규 서비스 개발, 고객 문의 대응, 재직 확인, 비밀번호 추측과 대량 가입 방지, 장애 확인.</p>
    <h3>3. 개인정보의 보유 및 이용 기간</h3>
    <p>탈퇴를 신청하면 30일 동안 취소할 수 있습니다. 30일이 지나면 계정을 닫아 로그인할 수 없습니다. 저장된 자료를 파기하는 시점과 법령에 따라 보관하는 항목은 확인 중입니다.</p>
    <p>재직 증빙 파일은 승인·반려·신청 취소·탈퇴 신청·계정 정지 때 바로 지웁니다. 심사하지 않은 신청은 30일이 지나면 만료하고 증빙 파일을 지웁니다.</p>
    <p>첨부파일은 이용자가 정한 만료일이 지나면 내려받을 수 없습니다. 저장한 파일은 이용자가 지울 때까지 남습니다.</p>
    <h3>4. 다른 사람에게 보이는 정보</h3>
    <p>이용자가 그룹이나 커뮤니티에 공유한 내용은 그 구성원이 볼 수 있습니다. 포트폴리오 공개 링크를 만들면 링크를 아는 사람은 누구나 이용자가 고른 항목과 파일을 볼 수 있습니다. 링크는 이용자가 언제든지 끊을 수 있습니다.</p>
    <p>운영자는 이용자의 채팅방을 볼 수 없습니다. 이용자가 메시지를 신고하면 그 메시지의 내용과 보낸 사람만 봅니다.</p>
    <p>회사는 AI, 결제, 메일, 외부 캘린더 회사에 개인정보를 보내지 않습니다. 해당 기능을 아직 연결하지 않았습니다.</p>
    <h3>5. 이용자의 기기에 저장하는 정보</h3>
    <ul>
      <li>쿠키(tb_device): 로그인 실패 횟수를 기기별로 세는 데만 씁니다. 광고나 이용 분석에는 쓰지 않습니다.</li>
      <li>브라우저 저장소: 로그인 정보, 화면 설정, 아직 서버로 보내지 못한 기록, 로그아웃한 상태에서 쓴 기록</li>
      <li>휴대폰·데스크톱 앱의 보안 저장소: 로그인 정보</li>
    </ul>
    <h3>6. 이용자의 권리와 문의</h3>
    <p>이용자는 환경설정에서 자신의 정보를 확인하고 고치거나, 기록을 내보내거나, 탈퇴를 신청할 수 있습니다. 개인정보에 관한 요청은 환경설정의 도움말·문의에서 보낼 수 있습니다. 개인정보 보호책임자는 정하는 대로 이 문서에 적습니다.</p>
    <h3>7. 개정 이력</h3>
    <p>2027.01.01 v2.5 — 수집 항목을 실제로 저장하는 정보에 맞춤(프로필 사진 삭제, 이력서·주소록·재직 증빙·접속 정보 추가), 공개 범위와 기기 저장 정보 추가, 회원 탈퇴 절차(신청 뒤 30일 동안 취소 가능) 반영 · 2026.06.01 v2.3 — 커뮤니티 기능 관련 조항 추가 · 2026.01.15 v2.2 — 최초 시행</p>
  </div>
</template>

<style>
.legal-doc-body pre { margin: 0; font-family: inherit; font-size: var(--t-caption-size); line-height: var(--t-label-line); white-space: pre-wrap; overflow-wrap: anywhere; }
/* 창 안에서는 창이 여백을 준다 */
.tb-modal-body .legal-doc-head { padding: 0 0 var(--sp-16); }
.tb-modal-body .legal-doc-body { padding: var(--sp-16) 0 0; }
</style>
