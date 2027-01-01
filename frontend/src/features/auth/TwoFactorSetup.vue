<script setup>
// 인증 앱 등록의 2·3단계: QR이나 키로 앱에 등록하고 코드를 확인한 뒤, 복구 코드를 적는다. 관리자 로그인·앱 바꾸기와 일반 사용자의 보안 화면이 함께 쓴다. 키와 복구 코드는 저장소·주소에 넣지 않는다.
import { nextTick, onMounted, ref, watch } from 'vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbField from '../../design-system/components/TbField.vue'
import { tr } from '../../store/locale'
import TwoFactorQr from './TwoFactorQr.vue'
import { cleanCode, groupKey } from './twoFactor.mjs'

const props = defineProps({
  /** { key, otpauthUri }. 복구 코드만 보일 때는 없다. */
  setup: { type: Object, default: null },
  /** 비어 있으면 키를 넣는 단계, 있으면 복구 코드를 적는 단계다. */
  recoveryCodes: { type: Array, default: () => [] },
  busy: { type: Boolean, default: false },
  error: { type: String, default: '' },
  doneLabel: { type: String, required: true },
})
/** saved는 '복구 코드를 저장했어요'를 표시하거나 푼 것이다. */
const emit = defineEmits(['confirm', 'done', 'saved'])
const typed = ref('')
const problem = ref('')
const copied = ref('')
const saved = ref(false)
const title = ref(null)
const field = ref(null)

async function toField() {
  await nextTick()
  field.value?.focus()
  field.value?.select?.()
}
watch(() => props.error, (text) => { problem.value = text; if (text) toField() }, { immediate: true })
// 단계가 바뀌면 누른 단추가 사라진다. 새 단계의 제목부터 읽게 한다
const toTitle = () => title.value?.focus()
onMounted(toTitle)
watch(() => props.recoveryCodes.length, () => { copied.value = ''; toTitle() }, { flush: 'post' })
watch(saved, (value) => emit('saved', value))

async function copy(text) {
  try { await navigator.clipboard.writeText(text); copied.value = 'done' } catch { copied.value = 'failed' }
}
function confirm() {
  if (props.busy) return
  const code = cleanCode(typed.value)
  if (code) { emit('confirm', code); return }
  problem.value = '인증 앱 코드를 입력해 주세요.'
  toField()
}
</script>

<template>
  <form v-if="!recoveryCodes.length" class="two-factor-setup" novalidate @submit.prevent="confirm">
    <h3 ref="title" tabindex="-1" data-initial-focus>{{ tr('인증 앱에 계정을 등록해 주세요') }}</h3>
    <TwoFactorQr :uri="setup.otpauthUri" />
    <p class="two-factor-note">{{ tr('휴대폰에서 보고 있거나 QR 코드를 찍을 수 없으면 [인증 앱 열기]를 누르거나 이 키를 앱에 넣어 주세요.') }}</p>
    <p class="two-factor-key num" translate="no">{{ groupKey(setup.key) }}</p>
    <div class="two-factor-actions">
      <TbButton @click="copy(setup.key)">{{ tr('키 복사') }}</TbButton>
      <a class="tb-button" data-variant="secondary" data-size="md" :href="setup.otpauthUri">{{ tr('인증 앱 열기') }}</a>
      <p class="two-factor-note" role="status">{{ copied === 'done' ? tr('복사했어요') : copied === 'failed' ? tr('복사하지 못했어요. 글을 직접 골라 복사해 주세요.') : '' }}</p>
    </div>
    <slot name="note" />
    <div aria-live="polite">
      <TbField v-slot="{ id, describedby, invalid }" :label="tr('인증 앱에 보이는 6자리 코드')" :error="tr(problem)">
        <input :id="id" ref="field" v-model="typed" type="text" inputmode="numeric" autocomplete="one-time-code" spellcheck="false" :readonly="busy" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined" />
      </TbField>
    </div>
    <TbButton type="submit" variant="primary" :loading="busy">{{ busy ? tr('확인하는 중') : tr('인증 앱 등록하기') }}</TbButton>
  </form>
  <form v-else class="two-factor-setup" @submit.prevent="emit('done')">
    <h3 ref="title" tabindex="-1" data-initial-focus>{{ tr('복구 코드를 안전한 곳에 적어 두세요') }}</h3>
    <p class="two-factor-note">{{ tr('휴대폰을 잃어버렸을 때 한 번씩 쓸 수 있어요. 이 화면을 닫으면 다시 볼 수 없어요.') }}</p>
    <ul class="two-factor-codes num" translate="no"><li v-for="code in recoveryCodes" :key="code">{{ groupKey(code) }}</li></ul>
    <div class="two-factor-actions">
      <TbButton @click="copy(recoveryCodes.join('\n'))">{{ tr('복구 코드 복사') }}</TbButton>
      <p class="two-factor-note" role="status">{{ copied === 'done' ? tr('복사했어요') : copied === 'failed' ? tr('복사하지 못했어요. 글을 직접 골라 복사해 주세요.') : '' }}</p>
    </div>
    <label class="two-factor-saved"><input v-model="saved" type="checkbox" /><span>{{ tr('복구 코드를 저장했어요') }}</span></label>
    <TbButton type="submit" variant="primary" :loading="busy" :disabled="!saved" :disabled-reason="tr('복구 코드를 저장했다고 표시하면 누를 수 있어요.')">{{ doneLabel }}</TbButton>
  </form>
</template>

<style scoped>
.two-factor-setup { display: grid; gap: var(--sp-16); min-width: 0; }
.two-factor-setup > .tb-button { justify-self: start; }
.two-factor-setup h3 { margin: 0; font-size: var(--t-title-3-size); line-height: var(--t-title-3-line); font-weight: var(--t-title-3-weight); }
.two-factor-note { margin: 0; color: var(--c-muted); font-size: var(--t-label-size); line-height: var(--t-label-line); }
.two-factor-key, .two-factor-codes { margin: 0; padding: var(--sp-12) var(--sp-16); border: 1px solid var(--c-line-strong); border-radius: var(--r-10); background: var(--c-surface); font-size: var(--t-body-size); line-height: var(--t-body-line); overflow-wrap: anywhere; user-select: text; }
.two-factor-codes { display: grid; gap: var(--sp-8); list-style: none; }
.two-factor-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-8); }
.two-factor-setup input[type='text'] { width: 100%; min-height: var(--control-h); padding: 0 var(--sp-16); border: 1px solid; font-size: var(--t-body-size); font-variant-numeric: tabular-nums; }
.two-factor-saved { display: flex; flex-direction: row; align-items: center; gap: var(--sp-12); min-height: var(--hit-min); font-size: var(--t-body-size); }
.two-factor-saved input { flex: none; width: var(--sp-20); height: var(--sp-20); margin: 0; }
</style>
