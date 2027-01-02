<script setup>
// 비밀번호 재설정: 미리 받아 둔 재설정 코드로 새 비밀번호를 정한다(DEC-346). 로그인은 하지 않고 로그인 화면으로 보낸다. 코드와 비밀번호는 이 화면의 변수에만 둔다.
import { tr } from '../../store/locale'
import { computed, nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import BrandMark from '../../components/brand/BrandMark.vue'
import OperatorContact from '../../components/OperatorContact.vue'
import { reveal } from '../../composables/reveal.js'
import TbBanner from '../../design-system/components/TbBanner.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbField from '../../design-system/components/TbField.vue'
import NewPasswordFields from '../../features/auth/NewPasswordFields.vue'
import { resetPassword } from '../../features/auth/session'
import { operator } from '../../features/legal/operator.mjs'

const NOT_MATCHED = '이메일 또는 재설정 코드가 맞지 않아요.'
const router = useRouter()
const email = ref('')
const resetCode = ref('')
const tried = ref(false)
const busy = ref(false)
const problems = ref([])
const emailEl = ref(null)
const codeEl = ref(null)
const fields = ref(null)
const problemEl = ref(null)
const errors = computed(() => ({
  email: !tried.value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()) ? '' : '이메일 형식을 확인해주세요.',
  code: !tried.value || resetCode.value.trim() ? '' : '재설정 코드를 입력해 주세요.',
}))
// 어느 쪽이 틀렸는지는 서버도 알려 주지 않는다. 두 칸을 함께 위의 안내에 잇는다
const notMatched = computed(() => problems.value.includes(NOT_MATCHED))
const describe = (own) => [own, notMatched.value && 'reset-problem'].filter(Boolean).join(' ') || undefined
watch(email, () => fields.value?.forget())

async function submit() {
  if (busy.value) return
  tried.value = true
  problems.value = []
  const own = errors.value.email || errors.value.code, body = fields.value.check(!own)
  if (own) { await nextTick(); (errors.value.email ? emailEl : codeEl).value?.focus(); return }
  if (!body) return
  busy.value = true
  try {
    await resetPassword({ email: email.value.trim(), resetCode: resetCode.value, ...body })
    await router.push({ path: '/auth/login', query: { reset: '1' } })
  } catch (error) {
    problems.value = fields.value.refuse(error)
    if (problems.value.length) void reveal(problemEl)
  } finally { busy.value = false }
}
</script>

<template>
  <div class="auth-page">
    <div class="password-reset">
      <div class="password-reset-brand"><BrandMark class="auth-mark" label="" />Timebar Diary</div>
      <h1 class="heading-title-md">{{ tr('비밀번호 재설정') }}</h1>
      <p>{{ tr('미리 받아 둔 재설정 코드로 새 비밀번호를 정해요.') }}</p>
      <form novalidate @submit.prevent="submit">
        <TbBanner v-if="problems.length" id="reset-problem" ref="problemEl" tone="danger"><span v-for="text in problems" :key="text" class="password-reset-problem">{{ tr(text) }}</span></TbBanner>
        <TbField v-slot="{ id, describedby, invalid }" :label="tr('이메일')" :error="tr(errors.email)">
          <input :id="id" ref="emailEl" v-model="email" type="email" autocomplete="email" inputmode="email" :readonly="busy" :aria-describedby="describe(describedby)" :aria-invalid="invalid || notMatched ? 'true' : undefined" />
        </TbField>
        <TbField v-slot="{ id, describedby, invalid }" :label="tr('재설정 코드')" :error="tr(errors.code)">
          <input :id="id" ref="codeEl" v-model="resetCode" class="num" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX-XXXX" :readonly="busy" :aria-describedby="describe(describedby)" :aria-invalid="invalid || notMatched ? 'true' : undefined" />
        </TbField>
        <NewPasswordFields ref="fields" :busy="busy" />
        <TbButton type="submit" variant="primary" block :loading="busy">{{ busy ? tr('바꾸는 중') : tr('비밀번호 바꾸기') }}</TbButton>
      </form>
      <section aria-labelledby="reset-no-code">
        <h2 id="reset-no-code">{{ tr('재설정 코드가 없나요?') }}</h2>
        <template v-if="operator.ready">
          <p>{{ tr('가입한 이메일 주소로 운영자에게 알려 주세요. 본인 확인 뒤 임시 비밀번호를 보내요.') }}</p>
          <OperatorContact />
        </template>
        <p v-else>{{ tr('운영자 연락처가 설정되지 않았어요. 서비스를 안내한 사람에게 문의해 주세요.') }}</p>
      </section>
      <RouterLink to="/auth/login" class="inline-link password-reset-back">{{ tr('← 로그인으로 돌아가기') }}</RouterLink>
    </div>
  </div>
</template>

<style scoped>
.password-reset { display: grid; align-content: start; gap: var(--sp-16); width: 100%; max-width: calc(var(--sp-40) * 9); min-width: 0; }
.password-reset :is(h1, h2, p) { margin: 0; }
.password-reset h2 { font-size: var(--t-title-3-size); line-height: var(--t-title-3-line); font-weight: var(--t-title-3-weight); }
.password-reset-brand { display: flex; align-items: center; gap: var(--sp-8); font-weight: var(--t-body-strong-weight); }
.password-reset form { display: grid; gap: var(--sp-16); min-width: 0; }
.password-reset form input { width: 100%; min-height: var(--control-h); margin: 0; padding: 0 var(--sp-16); border: 1px solid var(--c-line-strong); border-radius: var(--r-6); font-size: var(--t-body-size); }
.password-reset form input[aria-invalid='true'] { border-color: var(--c-danger); }
.password-reset-problem { display: block; }
.password-reset section { display: grid; gap: var(--sp-8); margin-top: var(--sp-16); }
.password-reset-back { justify-self: start; display: inline-flex; align-items: center; min-height: var(--hit-min); }
</style>
