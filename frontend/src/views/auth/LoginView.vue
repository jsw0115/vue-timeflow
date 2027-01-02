<script setup>
import { tr } from '../../store/locale'
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BrandMark from '../../components/brand/BrandMark.vue'
import { checkTwoFactor, keepsLogin, login, onDesktop, resetTemporaryPassword, session, sessionNotice, startTwoFactor } from '../../features/auth/session'
import { everywhere } from '../../features/auth/logoutEverywhere.js'
import { discardKept, endedKey, kept, keptPath } from '../../features/auth/keptDrafts.mjs'
import { SHELL } from '../../features/i18n/messages.mjs'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import NewPasswordFields from '../../features/auth/NewPasswordFields.vue'
import TwoFactorCode from '../../features/auth/TwoFactorCode.vue'
import TwoFactorSetup from '../../features/auth/TwoFactorSetup.vue'
import OperatorContact from '../../components/OperatorContact.vue'
import { LOW_RECOVERY, START_OVER, twoFactorErrorText } from '../../features/auth/twoFactor.mjs'
import TbBanner from '../../design-system/components/TbBanner.vue'
import TbButton from '../../design-system/components/TbButton.vue'

const router = useRouter()
const route = useRoute()
// 가입 직후 자동 로그인에 실패해 넘어온 경우 이메일을 채워 두고 가입 완료를 알린다
const email = ref(typeof route.query.email === 'string' ? route.query.email : '')
const password = ref('')
const busy = ref(false)
const notice = ref('')
const joined = route.query.joined === '1'
// 비밀번호를 새로 정하고 돌아왔다. 다시 로그인하면 지운다
const changed = ref(route.query.reset === '1' ? '비밀번호를 바꿨어요. 새 비밀번호로 로그인해 주세요.' : '')
const attempted = ref(false)
const socialNotice = ref('')

// 보관한 글이 있으면 만료 안내를 그 문구로 바꾼다. 글의 제목과 계정은 로그인한 뒤에만 보인다
const keeps = computed(() => !route.meta.adminSite && !session.userId && kept.entries.length > 0)
const endText = computed(() => everywhere.failure || (route.meta.adminSite ? '로그인이 끝났어요. 다시 로그인해 주세요.' : SHELL[endedKey()].ko))
async function deleteKept() {
  const userId = kept.userId
  if (!(await tbConfirm({ tone: 'destructive', title: tr('작성 중인 내용을 버릴까요?'), description: tr('지금까지 입력한 내용은 저장되지 않아요.'), confirmLabel: tr('지우기') }))) return
  discardKept(userId)
  // 누른 단추가 사라지므로 다음에 쓸 칸으로 옮긴다
  await nextTick()
  document.getElementById('login-email')?.focus()
}

const error = computed(() => {
  // 원문 그대로 둔다. 아래 aria-invalid가 '이메일'·'비밀번호'로 시작하는지로 어느 칸인지 고른다(화면에는 tr로 옮겨 보인다)
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) return '이메일 형식을 확인해주세요.'
  if (password.value.length < 8) return '비밀번호는 8자 이상이에요.'
  return ''
})
async function signIn() {
  attempted.value = true
  if (error.value || busy.value) return
  busy.value = true; notice.value = changed.value = ''
  try {
    const next = await login(email.value.trim(), password.value)
    if (!next) { await arrive(); return }
    challenge = next.challenge
    // 돌아왔을 때 비어 있게 한다. 비운 칸을 틀렸다고 하지도 않는다
    password.value = ''; attempted.value = false
    go(next.twoFactor)
  } catch (err) { notice.value = err.message }
  finally { busy.value = false }
}
function arrive() {
  // 로그인 뒤 기본 도착 화면은 오늘(홈)이다. 다른 화면에서 로그인하러 왔으면 그 화면으로 돌아간다(같은 사이트 경로만)
  // 돌아갈 곳이 없으면 적던 화면으로 간다. 둘 다 앱 안 주소만 쓴다
  const target = [route.query.redirect, route.meta.adminSite ? '' : keptPath()].find((path) => typeof path === 'string' && /^\/(?!\/)/.test(path)) ?? '/'
  return router.push(target)
}

// ── 관리자의 2단계 인증. 확인표·키·복구 코드는 이 화면의 변수에만 있고, 마치기 전에는 로그인되지 않는다 ──
// password → code → notes(알릴 것이 있을 때), 또는 password → setup → key(등록 2·3단계). 임시 비밀번호면 password → newPassword → password
const step = ref('password')
let challenge = ''
let finish = null
const setup = ref(null)
const recoveryCodes = ref([])
const warnings = ref(null)
const problem = ref('')
const stepNote = ref('')
const panel = ref(null)
watch(step, async () => {
  await nextTick()
  panel.value?.querySelector?.('[data-initial-focus], #login-password')?.focus()
})
function go(next, note = '') { step.value = next; stepNote.value = note; problem.value = '' }
async function run(task) {
  if (busy.value) return
  busy.value = true; problem.value = ''
  try { await task() } catch (err) { recover(err) } finally { busy.value = false }
}
/** 확인표와 키를 버리고 비밀번호부터 다시 한다. */
function restart(message = '') { challenge = ''; setup.value = null; refusals.value = []; notice.value = message; go('password') }
function recover(err) {
  if (err.status === 401) restart(err.message)
  else if (err.status !== 409) problem.value = twoFactorErrorText(err, step.value === 'setup' ? '등록을 시작하지 못했어요. 연결을 확인하고 다시 시도해 주세요.' : undefined)
  // 코드 단계의 409는 그사이 초기화돼 등록 전이 된 것이다
  else if (step.value === 'code' || err.message === START_OVER) go('setup', err.message)
  // 등록은 됐는데 답을 받지 못하고 다시 누른 것이다. 복구 코드는 다시 볼 수 없다
  else go('code', step.value === 'key' ? '인증 앱은 등록됐어요. 앱의 새 코드로 로그인한 뒤, 관리자 화면에서 복구 코드를 새로 받아 두세요.' : err.message)
}
const begin = () => run(async () => { setup.value = await startTwoFactor(challenge); go('key') })
const confirmApp = (code) => run(async () => {
  const answer = await checkTwoFactor('confirm', { challenge, code })
  finish = answer.finish
  recoveryCodes.value = answer.recoveryCodes
})
const finishSetup = () => run(async () => { await finish(); await arrive() })
const checkCode = (body) => run(async () => {
  const answer = await checkTwoFactor('verify', { challenge, ...body })
  await answer.finish()
  if (!(answer.failedBefore > 0 || answer.recoveryLeft <= LOW_RECOVERY)) { await arrive(); return }
  warnings.value = { failed: answer.failedBefore, left: answer.recoveryLeft }
  go('notes')
})
// 임시 비밀번호로 들어왔다. 확인표로 새 비밀번호를 정하고 비밀번호부터 다시 로그인한다(DEC-344)
const fields = ref(null)
const refusals = ref([])
async function setNewPassword() {
  if (busy.value) return
  refusals.value = []
  const body = fields.value.check()
  if (!body) return
  busy.value = true
  try {
    await resetTemporaryPassword({ challenge, ...body })
    restart()
    changed.value = '새 비밀번호로 로그인해 주세요. 재설정 코드는 새로 받아 주세요.'
  } catch (error) {
    const texts = fields.value.refuse(error)
    if (error.status === 401) restart(texts[texts.length - 1])
    else refusals.value = texts
  } finally { busy.value = false }
}
function social(provider) {
  // 소셜 로그인은 아직 연결되지 않았다. 오류가 아니라 안내로 보인다
  socialNotice.value = tr('{provider} 로그인은 아직 연결되지 않았어요. 이메일로 로그인해 주세요.', { provider })
}
</script>

<template>
  <div class="auth-split">
    <div class="auth-side">
      <div class="auth-brand"><BrandMark class="auth-mark" label="" />Timebar Diary</div>
      <div style="max-width: 400px">
        <p class="auth-eyebrow">{{ tr('계획과 실제 기록') }}</p>
        <h1>{{ tr('계획한 하루와') }}<br />{{ tr('실제로 산 하루,') }}<br />{{ tr('같은 타임라인 위에서.') }}</h1>
        <p>{{ tr('타임바 다이어리는 당신의 계획과 실행 사이의 간격을 시각화해 더 나은 내일을 계획하도록 돕습니다.') }}</p>
      </div>
      <p style="opacity: 0.6">© 2026 Timebar Diary</p>
    </div>
    <div ref="panel" class="auth-form">
      <div v-if="step !== 'password'" class="login-steps">
        <!-- 포커스는 다음 칸으로 가므로 단계가 바뀐 까닭은 따로 읽게 한다 -->
        <div class="login-step-head" aria-live="polite">
          <h2>{{ step === 'newPassword' ? tr('새 비밀번호를 정해 주세요.') : tr('2단계 인증') }}</h2>
          <TbBanner v-if="stepNote" tone="info">{{ tr(stepNote) }}</TbBanner>
        </div>
        <TwoFactorCode v-if="step === 'code'" :busy="busy" :error="problem" @submit="checkCode" />
        <template v-else-if="step === 'setup'">
          <h3 tabindex="-1" data-initial-focus>{{ tr('관리자 계정은 인증 앱을 등록해야 로그인할 수 있어요') }}</h3>
          <p>{{ tr('인증 앱을 준비한 뒤 계속해 주세요.') }}</p>
          <p v-if="problem" class="input-field-help" data-state="error" role="alert">{{ tr(problem) }}</p>
          <TbButton variant="primary" :loading="busy" @click="begin">{{ tr('계속') }}</TbButton>
        </template>
        <TwoFactorSetup v-else-if="step === 'key'" :setup="setup" :recovery-codes="recoveryCodes" :busy="busy" :error="problem" :done-label="tr('로그인 마치기')" @confirm="confirmApp" @done="finishSetup" />
        <form v-else-if="step === 'newPassword'" class="login-new-password" novalidate @submit.prevent="setNewPassword">
          <!-- 비밀번호 관리자가 어느 계정의 비밀번호인지 알게 한다(AccountProfile과 같다) -->
          <input type="text" autocomplete="username" :value="email.trim()" readonly hidden />
          <TbBanner v-if="refusals.length" tone="danger"><span v-for="text in refusals" :key="text" class="login-refusal">{{ tr(text) }}</span></TbBanner>
          <NewPasswordFields ref="fields" :busy="busy" data-initial-focus />
          <TbButton type="submit" variant="primary" :loading="busy">{{ busy ? tr('바꾸는 중') : tr('비밀번호 바꾸기') }}</TbButton>
        </form>
        <template v-else>
          <div class="login-warnings" tabindex="-1" data-initial-focus>
            <TbBanner v-if="warnings.failed > 0" tone="warning">{{ tr('지난 확인 뒤 틀린 코드가 {n}번 있었어요. 직접 한 일이 아니면 비밀번호를 바꿔 주세요.', { n: warnings.failed }) }}</TbBanner>
            <TbBanner v-if="warnings.left <= LOW_RECOVERY" tone="warning">{{ tr('복구 코드가 {n}개 남았어요. 새로 받아 두세요.', { n: warnings.left }) }}</TbBanner>
          </div>
          <TbButton variant="primary" @click="arrive">{{ tr('계속') }}</TbButton>
        </template>
        <TbButton v-if="step !== 'notes' && !recoveryCodes.length" variant="ghost" :disabled="busy" @click="restart()">{{ tr('비밀번호 다시 입력') }}</TbButton>
        <details v-if="step === 'code'" class="login-lost">
          <summary>{{ tr('인증 앱과 복구 코드를 모두 잃었어요') }}</summary>
          <p>{{ tr('가입한 이메일 주소로 운영자에게 알려 주세요. 본인 확인 뒤 초기화해요.') }}</p>
          <OperatorContact />
        </details>
      </div>
      <div v-else class="auth-form-inner">
        <h2>{{ tr('로그인') }}</h2>
        <p v-if="sessionNotice.lostBoard && !session.userId" class="input-field-help" role="status">{{ tr('로그인이 끝나서, 저장을 확인하지 못한 프로젝트 캔버스 변경이 사라졌어요. 다시 로그인하면 마지막으로 저장된 보드를 볼 수 있어요.') }}</p>
        <p v-if="sessionNotice.lostDraft && !session.userId" class="input-field-help" role="status">{{ tr('로그인이 끝나서, 저장하지 않은 업무 내용이 사라졌어요. 다시 로그인하면 마지막으로 저장한 내용을 볼 수 있어요.') }}</p>
        <p v-if="sessionNotice.changeUnknown && !session.userId" class="input-field-help" role="status">{{ tr(SHELL.changeUnknown.ko) }}</p>
        <template v-if="!route.meta.adminSite && !session.userId">
          <p v-if="kept.notices.missed" class="input-field-help" role="status">{{ tr('로그인이 끝나서, 적던 내용 중 보관하지 못한 것이 있어요.') }}</p>
          <p v-if="kept.notices.expired" class="input-field-help" role="status">{{ tr('보관 시간이 지나 적던 내용을 지웠어요.') }}</p>
        </template>
        <p v-if="sessionNotice.ended || keeps" class="input-field-help" role="status">{{ tr(endText) }}</p>
        <TbButton v-if="keeps" @click="deleteKept">{{ tr('보관한 내용 지우기') }}</TbButton>
        <p v-if="joined" class="input-field-help login-joined" data-state="success" role="status">{{ tr('가입을 마쳤어요. 가입한 이메일과 비밀번호로 로그인해 주세요.') }}</p>
        <p v-if="changed" class="input-field-help login-joined" data-state="success" role="status">{{ tr(changed) }}</p>
        <form novalidate @submit.prevent="signIn">
          <label for="login-email">{{ tr('이메일') }}</label>
          <input id="login-email" v-model="email" type="email" autocomplete="email" inputmode="email" :aria-invalid="attempted && !!error && error.startsWith('이메일')" />
          <div class="login-password-head">
            <label for="login-password">{{ tr('비밀번호') }}</label>
            <router-link v-if="!route.meta.adminSite" to="/auth/reset-password" class="inline-link login-reset">{{ tr('비밀번호를 잊으셨나요?') }}</router-link>
          </div>
          <input id="login-password" v-model="password" type="password" autocomplete="current-password" aria-describedby="login-help" :aria-invalid="attempted && !!error && error.startsWith('비밀번호')" />
          <p id="login-help" class="input-field-help" :data-state="attempted && error ? 'error' : undefined">{{ attempted && error ? tr(error) : keepsLogin ? tr('앱을 닫아도 로그인 상태를 유지해요. 함께 쓰는 기기라면 쓴 뒤 로그아웃해 주세요.') : onDesktop ? tr('앱을 닫으면 다시 로그인해야 해요.') : tr('이 탭을 사용하는 동안 로그인 상태를 유지해요.') }}</p>
          <p v-if="notice" class="input-field-help" data-state="error" role="alert">{{ tr(notice) }}</p>
          <button type="submit" class="primary" :disabled="busy" :aria-busy="busy ? 'true' : undefined">{{ busy ? tr('로그인하는 중…') : tr('로그인') }}</button>
        </form>
        <!-- 관리자 앱에는 사용자용 진입점을 두지 않는다 -->
        <template v-if="!route.meta.adminSite">
          <div style="display: flex; align-items: center; gap: 10px; margin: 20px 0"><span style="flex: 1; height: 1px; background: var(--color-hairline)"></span><small>{{ tr('또는') }}</small><span style="flex: 1; height: 1px; background: var(--color-hairline)"></span></div>
          <div style="display: flex; gap: 9px">
            <button class="auth-social" @click="social('Google')">Google</button>
            <button class="auth-social" @click="social('Kakao')">Kakao</button>
          </div>
          <p v-if="socialNotice" class="input-field-help login-social-note" role="status">{{ socialNotice }}</p>
          <p style="text-align: center; margin-top: 20px">
            {{ tr('아직 계정이 없으신가요?') }} <router-link to="/auth/signup" style="color: var(--color-accent); font-weight: 600">{{ tr('회원가입') }}</router-link>
          </p>
          <p style="text-align: center; margin-top: 8px"><router-link to="/" class="inline-link">{{ tr('로그인하지 않고 둘러보기') }}</router-link></p>
        </template>
      </div>
    </div>
  </div>
</template>

<style scoped>
form { display: grid; }
.login-joined { margin: var(--space-md) 0 0; }
.login-password-head { display: flex; justify-content: space-between; align-items: baseline; gap: var(--space-md); margin-top: var(--space-xl); }
.login-password-head label { margin: 0; }
.login-reset { font-size: var(--type-caption-size); }
form .input-field-help { margin: var(--space-sm) 0 0; }
.login-social-note { margin: var(--space-md) 0 0; text-align: center; }
.login-steps { display: grid; gap: var(--sp-16); width: 100%; max-width: calc(var(--sp-40) * 9); }
.login-steps > .tb-button { justify-self: start; }
.login-steps :is(h2, h3, p) { margin: 0; }
.login-steps h3 { font-size: var(--t-title-3-size); line-height: var(--t-title-3-line); font-weight: var(--t-title-3-weight); }
.login-step-head { display: grid; gap: var(--sp-16); }
.login-new-password { gap: var(--sp-16); }
.login-new-password > .tb-button { justify-self: start; }
.login-refusal { display: block; }
.login-warnings { display: grid; gap: var(--sp-8); }
.login-lost summary { min-height: var(--hit-min); align-content: center; cursor: pointer; }
.login-steps .login-lost p { margin: 0 0 var(--sp-12); }
</style>
