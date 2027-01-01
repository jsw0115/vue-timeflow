<script setup>
// 내 계정이 로그인된 곳을 보이고 하나씩 끊는다(DEC-273). 지금 로그인은 아래의 로그아웃(SignOutSection)으로 끝낸다. 계정이 바뀌면 부모가 :key로 새로 만든다.
import { nextTick, ref } from 'vue'
import { session } from '../../features/auth/session.js'
import { endLoginSession, loadLoginSessions, loginSessions, sessionName } from '../../features/account/loginSessions.mjs'
import { formatDate } from '../../features/i18n/locale.mjs'
import { relativeTime, relativeTimeIn } from '../../features/notifications/notificationClient.mjs'
import { dayBoundary } from '../../features/records/dayBoundary.mjs'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import TbBadge from '../../design-system/components/TbBadge.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { bodyLocale, tr } from '../../store/locale'

const note = ref('')
const failures = ref({})
const titleEl = ref(null)
const buttons = {}
void loadLoginSessions()

const nameOf = (row) => sessionName(row, tr)
/** 계정 시간대의 날짜. 올해가 아니면 해도 쓴다. */
function dateOf(at) {
  const timeZone = dayBoundary.state.timeZone || undefined, year = (value) => formatDate(value, 'en', { year: 'numeric', timeZone })
  return formatDate(at, bodyLocale.value, { year: year(at) === year(new Date()) ? undefined : 'numeric', month: 'long', day: 'numeric', timeZone })
}
// 이틀이 지나면 상대 시각도 브라우저 시간대의 날짜가 되므로, 로그인한 날과 같은 시간대로 쓴다
const seenText = (at) => (Date.now() - Date.parse(at) >= 2 * 86400000 ? dateOf(at) : bodyLocale.value === 'ko' ? relativeTime(at) : relativeTimeIn(at, bodyLocale.value))
const timesOf = ({ signedInAt, lastSeenAt }) => [signedInAt ? tr('로그인 {date}', { date: dateOf(signedInAt) }) : tr('로그인 시각을 확인할 수 없어요'), lastSeenAt && tr('마지막 이용 {time}', { time: seenText(lastSeenAt) })].filter(Boolean).join(' · ')

async function end(row) {
  const owner = session.userId, name = nameOf(row)
  const agreed = await tbConfirm({ tone: 'destructive', title: tr('이 로그인을 끊을까요?'), description: tr('다시 쓰려면 그곳에서 로그인해야 해요.'), confirmLabel: tr('로그아웃') })
  // 확인 창이 떠 있는 사이 계정이 바뀌었으면 보내지 않는다
  if (!agreed || session.userId !== owner) return
  note.value = ''
  delete failures.value[row.id]
  const after = loginSessions.rows.slice(loginSessions.rows.findIndex(({ id }) => id === row.id) + 1).map(({ id }) => id)
  const result = await endLoginSession(row.id)
  if (!result) return
  if (result.message) { failures.value[row.id] = result.message; return }
  note.value = result === 'ended' ? tr('{name} 로그인을 끊었어요.', { name }) : tr('이미 끝난 로그인이라 목록을 다시 불러왔어요.')
  await nextTick()
  // 누른 단추가 사라졌다. 기다리는 사이 다른 곳으로 옮겨 갔으면 포커스를 빼앗지 않는다
  if (document.activeElement === document.body) (buttons[after.find((id) => buttons[id])]?.$el ?? titleEl.value)?.focus()
}
</script>

<template>
  <section v-if="session.userId" class="login-sessions" aria-labelledby="login-sessions-title">
    <div id="login-sessions-title" ref="titleEl" class="section-label" tabindex="-1">{{ tr('로그인 목록') }}</div>
    <TbStateView v-if="loginSessions.status === 'error'" state="error" :title="tr('로그인 목록을 불러오지 못했어요')" :action="{ label: tr('다시 시도'), onClick: loadLoginSessions }" />
    <TbStateView v-else-if="loginSessions.status !== 'ready'" state="loading" :title="tr('로그인 목록을 불러오는 중이에요')" />
    <ul v-else>
      <li v-for="row in loginSessions.rows" :key="row.id">
        <div class="login-session-text">
          <div class="login-session-name"><b>{{ nameOf(row) }}</b><TbBadge v-if="row.current" variant="status" tone="success" :label="tr('지금 로그인')" /></div>
          <p>{{ timesOf(row) }}</p>
          <p v-if="failures[row.id]" class="input-field-help" data-state="error" role="alert">{{ tr(failures[row.id]) }}</p>
        </div>
        <TbButton v-if="!row.current" :ref="(el) => { buttons[row.id] = el }" :loading="loginSessions.ending.includes(row.id)" :aria-label="tr('{name} 로그아웃', { name: nameOf(row) })" @click="end(row)">{{ tr('로그아웃') }}</TbButton>
      </li>
    </ul>
    <p class="login-sessions-note" role="status">{{ note }}</p>
  </section>
</template>

<style scoped>
.login-sessions { margin-bottom: var(--sp-24); }
.login-sessions ul { margin: 0; padding: 0; list-style: none; }
.login-sessions li { display: flex; align-items: center; gap: var(--sp-8) var(--sp-16); padding: var(--sp-12) 0; border-bottom: 1px solid var(--c-line); }
.login-session-text { display: grid; flex: 1; gap: var(--sp-4); min-width: 0; overflow-wrap: anywhere; }
.login-session-name { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-4) var(--sp-8); }
.login-sessions p { margin: 0; color: var(--c-muted); font-size: var(--t-label-size); line-height: var(--t-label-line); }
.login-sessions p.input-field-help { color: var(--c-danger); }
.login-sessions-note:not(:empty) { margin-top: var(--sp-8); }
@media (max-width: 599.98px) { .login-sessions li { flex-direction: column; align-items: flex-start; } .login-session-text { flex: none; width: 100%; } }
</style>
