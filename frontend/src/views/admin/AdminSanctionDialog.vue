<script setup>
// 제재 창. 대상(없으면 계정을 찾아 고른다)에게 경고·기간 정지·영구 정지를 준다. 적용 중인 제재가 있으면 보여 주고 더 센 것과 경고만 고르게 한다.
import { computed, nextTick, onMounted, ref, useId, watch } from 'vue'
import { bodyLocale, tr } from '../../store/locale'
import { adminClient, adminRequest, adminVerify } from '../../features/admin/admin.js'
import { adminErrorText } from '../../features/admin/adminClient.mjs'
import { createSanctionClient, sanctionName, strongerDays } from '../../features/admin/sanctionClient.mjs'
import { formatDate } from '../../features/i18n/locale.mjs'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import TbButton from '../../design-system/components/TbButton.vue'
import TbField from '../../design-system/components/TbField.vue'
import TbModal from '../../design-system/components/TbModal.vue'
import TbSegmented from '../../design-system/components/TbSegmented.vue'

const props = defineProps({
  // { userId, name }. 비우면 계정 찾기부터 한다
  target: { type: Object, default: null },
})
const emit = defineEmits(['close', 'done'])
const client = createSanctionClient({ request: adminRequest })
const group = useId()

const target = ref(props.target)
const heading = ref(null)
const query = ref('')
const accounts = ref(null)
const current = ref(null)
const state = ref('loading')
const kind = ref('WARN')
const days = ref(7)
const reason = ref('')
const tried = ref(false)
const busy = ref(false)
const error = ref('')

const nameOf = (user) => user.nickname || user.email || tr('계정 {id}', { id: user.id.slice(0, 8) })
const matches = computed(() => {
  const word = query.value.trim().toLowerCase()
  if (!word) return []
  return (accounts.value ?? []).filter((user) => `${user.nickname ?? ''}\n${user.email ?? ''}`.toLowerCase().includes(word)).slice(0, 10)
})
const choices = computed(() => strongerDays(current.value))
const kinds = computed(() => [
  { id: 'WARN', label: tr('경고') },
  { id: 'SUSPEND', label: tr('기간 정지'), disabled: !choices.value.length },
  { id: 'BAN', label: tr('영구 정지'), disabled: current.value?.kind === 'BAN' },
])

async function loadAccounts() {
  error.value = ''
  try { accounts.value = (await adminClient.allUsers()).items } catch (failed) { error.value = adminErrorText(failed) }
}
async function loadCurrent() {
  state.value = 'loading'
  try {
    current.value = await client.current(target.value.userId)
    if (kinds.value.find((each) => each.id === kind.value).disabled) kind.value = 'WARN'
    if (!choices.value.includes(days.value)) days.value = choices.value[0]
    state.value = 'ready'
  } catch (failed) { error.value = adminErrorText(failed); state.value = 'error' }
}
const retry = () => { error.value = ''; return target.value ? loadCurrent() : loadAccounts() }
onMounted(retry)
async function choose(user) {
  target.value = { userId: user.id, name: nameOf(user) }
  retry()
  // 누른 단추가 사라진다. 고른 대상으로 옮긴다
  await nextTick()
  heading.value?.focus()
}
// 코드를 다시 확인했으면 428 안내를 지우고, 읽지 못했던 것은 다시 읽는다
const unread = computed(() => (target.value ? state.value === 'error' : !accounts.value))
watch(() => adminVerify.done, (done) => { if (done) unread.value ? retry() : error.value = '' })

const close = () => { if (!busy.value) emit('close') }
async function submit() {
  if (busy.value || state.value !== 'ready') return
  tried.value = true
  error.value = ''
  if (!reason.value.trim()) return
  if (kind.value === 'BAN' && !(await tbConfirm({
    tone: 'destructive',
    title: tr('{name}님을 영구 정지할까요?', { name: target.value.name }),
    description: tr('해제할 때까지 커뮤니티에 글과 댓글을 쓸 수 없어요.'),
    confirmLabel: tr('영구 정지'),
  }))) return
  if (busy.value) return
  busy.value = true
  try {
    await client.create({
      userId: target.value.userId, kind: kind.value, reason: reason.value.trim(),
      ...(kind.value === 'SUSPEND' ? { days: days.value } : {}),
      ...(kind.value !== 'WARN' && current.value ? { replaceId: current.value.id } : {}),
    })
    emit('done')
  } catch (failed) {
    error.value = failed.status === 403 ? '관리자 계정은 최고 관리자만 제재할 수 있어요.' : adminErrorText(failed)
    // 쓰던 사유는 두고 지금 제재를 다시 읽는다
    if (failed.status === 409) { error.value = '그사이 제재가 바뀌었어요. 지금 제재를 확인하고 다시 눌러 주세요.'; await loadCurrent() }
  } finally { busy.value = false }
}
</script>

<template>
  <TbModal size="sm" :title="tr('커뮤니티 제재')" :locked="busy" :dirty="!busy && Boolean(reason.trim())" @close="close">
    <template v-if="!target">
      <TbField v-slot="{ id, describedby }" :label="tr('계정 찾기')" :help="tr('이름이나 이메일로 찾아 대상을 골라요.')">
        <input :id="id" v-model="query" type="search" autocomplete="off" data-initial-focus :aria-describedby="describedby" />
      </TbField>
      <p v-if="!accounts && !error" class="sanction-note" role="status">{{ tr('사용자를 불러오는 중이에요.') }}</p>
      <p v-else-if="accounts && query.trim() && !matches.length" class="sanction-note" role="status">{{ tr('맞는 계정이 없어요.') }}</p>
      <ul v-if="matches.length" class="sanction-accounts" :aria-label="tr('찾은 계정')">
        <li v-for="user in matches" :key="user.id"><button type="button" class="sanction-account" @click="choose(user)"><strong>{{ nameOf(user) }}</strong><span>{{ user.email }}</span></button></li>
      </ul>
    </template>
    <form v-else class="sanction-form" novalidate @submit.prevent="submit">
      <p ref="heading" class="sanction-target" tabindex="-1">{{ tr('대상: {name}', { name: target.name }) }}</p>
      <p v-if="state === 'loading'" class="sanction-note" role="status">{{ tr('지금 제재를 확인하는 중이에요.') }}</p>
      <p v-else-if="current" class="sanction-current">
        <strong>{{ tr('지금 제재: {name}', { name: sanctionName(current, tr) }) }}</strong>
        <span v-if="current.endsAt">{{ tr('{date}에 끝나요', { date: formatDate(current.endsAt, bodyLocale, { dateStyle: 'medium', timeStyle: 'short' }) }) }}</span>
        <span>{{ tr('이유: {reason}', { reason: current.reason }) }}</span>
        <span v-if="current.kind === 'BAN' || kind !== 'WARN'">{{ tr(current.kind === 'BAN' ? '영구 정지 중에는 경고만 할 수 있어요' : '바꾸면 지금 제재는 끝나요') }}</span>
      </p>
      <fieldset class="sanction-kinds" :disabled="state !== 'ready'">
        <legend>{{ tr('제재 종류') }}</legend>
        <label v-for="each in kinds" :key="each.id" class="check-field"><input v-model="kind" type="radio" :name="group" :value="each.id" :disabled="each.disabled" />{{ each.label }}</label>
        <TbSegmented v-if="kind === 'SUSPEND'" v-model="days" :label="tr('정지 기간')" :options="choices.map((n) => ({ value: n, label: tr('{n}일', { n }) }))" />
      </fieldset>
      <TbField v-slot="{ id, describedby, invalid }" :label="tr('제재 사유')" :help="tr('사유는 대상에게 그대로 보여요. 글 제목이나 신고자를 적지 마세요.') + ' ' + reason.length + '/200'" :error="tried && !reason.trim() ? tr('제재 사유를 써 주세요.') : ''" required>
        <textarea :id="id" v-model="reason" rows="3" maxlength="200" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined"></textarea>
      </TbField>
    </form>
    <div v-if="error" class="sanction-error" role="alert"><p>{{ tr(error) }}</p><TbButton v-if="unread" @click="retry">{{ tr('다시 시도') }}</TbButton></div>
    <template #footer>
      <TbButton :disabled="busy" @click="close">{{ tr('취소') }}</TbButton>
      <TbButton v-if="target" variant="primary" :loading="busy" :disabled="state !== 'ready'" @click="submit">{{ tr('제재하기') }}</TbButton>
    </template>
  </TbModal>
</template>

<style scoped>
.sanction-form { display: grid; gap: var(--sp-16); }
.sanction-form > * { margin: 0; }
.sanction-target { overflow-wrap: anywhere; font-weight: var(--t-body-strong-weight); }
.sanction-note { margin: var(--sp-8) 0 0; color: var(--c-muted); }
.sanction-current { display: grid; gap: var(--sp-4); padding: var(--sp-12); border: 1px solid var(--c-line-strong); border-radius: var(--r-10); overflow-wrap: anywhere; }
.sanction-kinds { display: grid; justify-items: start; min-width: 0; padding: 0; border: 0; }
.sanction-kinds legend { padding: 0; font-size: var(--t-label-size); font-weight: var(--t-body-strong-weight); }
.sanction-accounts { display: grid; margin: var(--sp-8) 0 0; padding: 0; list-style: none; }
.sanction-account { display: grid; width: 100%; gap: var(--sp-2); padding: var(--sp-8) 0; border: 0; border-bottom: 1px solid var(--c-line); background: transparent; color: var(--c-ink); text-align: left; overflow-wrap: anywhere; cursor: pointer; }
.sanction-account span { color: var(--c-muted); font-size: var(--t-label-size); }
.sanction-error { display: grid; gap: var(--sp-8); justify-items: start; margin-top: var(--sp-12); color: var(--c-danger); }
.sanction-error p { margin: 0; }
</style>
