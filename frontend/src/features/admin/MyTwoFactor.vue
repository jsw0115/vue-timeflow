<script setup>
// 관리자 셸의 [2단계 인증] 창: 인증 앱 바꾸기와 복구 코드 새로 받기. 복구 코드를 저장했다고 표시하기 전에는 닫히지 않는다(admin.js의 myTwoFactor).
import { computed, nextTick, ref, watch } from 'vue'
import TbBanner from '../../design-system/components/TbBanner.vue'
import { useRouter } from 'vue-router'
import TbButton from '../../design-system/components/TbButton.vue'
import TbField from '../../design-system/components/TbField.vue'
import TbModal from '../../design-system/components/TbModal.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { tr } from '../../store/locale'
import { adminRequest, adminVerify, changeApp, finishCodes, loadTwoFactor, loginRoute, myTwoFactor, renewRecoveryCodes, twoFactorStatus } from './admin.js'
import { adminErrorText } from './adminClient.mjs'
import TwoFactorSetup from '../auth/TwoFactorSetup.vue'
import { twoFactorErrorText } from '../auth/twoFactor.mjs'

/** start가 codes면 복구 코드 새로 받기부터 연다. */
const props = defineProps({ start: { type: String, default: 'menu' } })
// menu → app(현재 비밀번호) → key(새 앱의 코드), 또는 menu → codes(현재 비밀번호)
const view = ref(props.start)
const password = ref('')
const setup = ref(null)
const busy = ref(false)
const error = ref('')
const box = ref(null)
const unknown = computed(() => myTwoFactor.pending && !busy.value)
const router = useRouter()
const finish = () => finishCodes(() => router.replace(loginRoute(router.currentRoute.value.fullPath)))

watch([view, unknown, () => twoFactorStatus.state], async () => {
  await nextTick()
  // 누른 단추가 사라졌을 수 있다. 정해 둔 자리가 없는 상태(불러오는 중·실패)에서는 창의 본문이 받는다
  ;(box.value?.querySelector?.('[data-initial-focus]') ?? box.value)?.focus()
})
watch(() => adminVerify.done, (done) => { if (done) error.value = '' })
function show(next) {
  if (busy.value) return
  view.value = next
  password.value = error.value = ''
}
// ×·Esc·바깥 누르기·앱의 뒤로 가기가 모두 여기로 온다
function close() { if (!busy.value && !myTwoFactor.pending && !myTwoFactor.codes.length) myTwoFactor.open = false }

async function submitPassword() {
  if (busy.value) return
  error.value = password.value ? '' : '현재 비밀번호를 입력해주세요.'
  if (error.value) return
  busy.value = true
  try {
    if (view.value === 'app') {
      setup.value = await adminRequest('/api/admin/2fa/setup', { method: 'POST', body: JSON.stringify({ password: password.value }) })
      view.value = 'key'
    } else await renewRecoveryCodes(password.value)
    password.value = ''
  } catch (e) {
    // 답을 모르면 서버가 예전 복구 코드를 이미 지웠을 수 있다. 503은 서버가 하지 않은 것이다
    if (view.value === 'codes' && (!e.status || (e.status >= 500 && e.status !== 503))) error.value = '복구 코드를 새로 받았는지 확인하지 못했어요. 예전 코드는 이미 쓸 수 없을 수 있으니 [새로 받기]를 다시 눌러 주세요.'
    // 여기의 403은 권한이 아니라 비밀번호를 여러 번 틀린 것이다
    else error.value = e.status === 403 ? e.message : adminErrorText(e)
  } finally { busy.value = false }
}
async function confirmApp(code) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  await changeApp(code, (status, message) => {
    error.value = twoFactorErrorText({ status, message })
    // 시작한 등록이 서버에 없다. 비밀번호부터 다시 한다
    if (status === 409) view.value = 'app'
  })
  busy.value = false
}
</script>

<template>
  <TbModal size="md" :title="tr('2단계 인증')" @close="close">
    <div ref="box" class="my-two-factor" tabindex="-1">
      <TwoFactorSetup v-if="myTwoFactor.codes.length" :recovery-codes="myTwoFactor.codes" :done-label="tr('관리자 화면으로')" @done="finish" />
      <template v-else-if="unknown">
        <TbBanner tone="warning" tabindex="-1" data-initial-focus>{{ tr('앱을 바꿨는지 확인하지 못했어요. 새 앱이 이미 등록됐을 수 있으니 새 앱의 코드로 다시 로그인한 뒤 복구 코드를 새로 받아 두세요. 로그인되지 않으면 예전 앱의 코드를 써 주세요.') }}</TbBanner>
        <TbButton variant="primary" @click="finish">{{ tr('확인했어요') }}</TbButton>
      </template>
      <TwoFactorSetup v-else-if="view === 'key'" :setup="setup" :busy="busy" :error="error" :done-label="tr('관리자 화면으로')" @confirm="confirmApp" />
      <TbStateView v-else-if="twoFactorStatus.state === 'loading'" state="loading" :title="tr('관리자 확인 상태를 불러오는 중이에요')" />
      <TbStateView v-else-if="twoFactorStatus.state === 'error'" state="error" :title="tr('관리자 확인 상태를 불러오지 못했어요')" :action="{ label: tr('다시 시도'), onClick: loadTwoFactor }" />
      <p v-else-if="!twoFactorStatus.enabled">{{ tr('이 서버에서는 2단계 인증을 쓰지 않아요.') }}</p>
      <template v-else-if="view === 'menu'">
        <p>{{ tr('남은 복구 코드') }} <b class="num">{{ tr('{n}개', { n: twoFactorStatus.recoveryLeft }) }}</b></p>
        <div class="my-two-factor-actions">
          <TbButton data-initial-focus @click="show('app')">{{ tr('인증 앱 바꾸기') }}</TbButton>
          <TbButton @click="show('codes')">{{ tr('복구 코드 새로 받기') }}</TbButton>
        </div>
      </template>
      <form v-else novalidate @submit.prevent="submitPassword">
        <h3>{{ view === 'app' ? tr('새 인증 앱을 등록해 주세요') : tr('복구 코드 새로 받기') }}</h3>
        <div aria-live="polite">
          <TbField v-slot="{ id, describedby, invalid }" :label="tr('현재 비밀번호')" :help="view === 'codes' ? tr('새로 받으면 예전 복구 코드는 쓸 수 없어요.') : undefined" :error="tr(error)">
            <input :id="id" v-model="password" type="password" autocomplete="current-password" data-initial-focus :readonly="busy" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined" />
          </TbField>
        </div>
        <div class="my-two-factor-actions">
          <TbButton type="submit" variant="primary" :loading="busy">{{ busy ? tr('확인하는 중') : view === 'app' ? tr('계속') : tr('새로 받기') }}</TbButton>
          <TbButton :disabled="busy" @click="show('menu')">{{ tr('취소') }}</TbButton>
        </div>
      </form>
    </div>
  </TbModal>
</template>

<style scoped>
.my-two-factor, .my-two-factor form { display: grid; gap: var(--sp-16); min-width: 0; }
.my-two-factor > .tb-button { justify-self: start; }
.my-two-factor p, .my-two-factor h3 { margin: 0; }
.my-two-factor h3 { font-size: var(--t-title-3-size); line-height: var(--t-title-3-line); font-weight: var(--t-title-3-weight); }
.my-two-factor input { width: 100%; min-height: var(--control-h); padding: 0 var(--sp-16); border: 1px solid; font-size: var(--t-body-size); }
.my-two-factor-actions { display: flex; flex-wrap: wrap; gap: var(--sp-8); }
</style>
