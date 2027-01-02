<script setup>
import { bodyLocale, tr } from '../../store/locale'
import { computed, onMounted, ref, useId, watch } from 'vue'
import ListFilterBar from '../../components/ListFilterBar.vue'
import TbModal from '../../design-system/components/TbModal.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbField from '../../design-system/components/TbField.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import { listFocus } from '../../composables/useOverlayFocus.js'
import { reveal } from '../../composables/reveal.js'
import { session } from '../../features/auth/session.js'
import { adminAccess, adminClient, adminVerify, twoFactorStatus } from '../../features/admin/admin.js'
import TemporaryPassword from '../../features/admin/TemporaryPassword.vue'
import { ACCOUNT_ROLES, CLOSED_STATE, PASSWORD_REFUSALS, adminErrorLine, adminErrorText, hasAdminRole, toUserRow } from '../../features/admin/adminClient.mjs'

/**
 * 사용자 관리. 서버 계정 목록을 불러 정지·해제와 강제 로그아웃을 한다. 감사 로그는 서버가 남긴다(PR-10 5단계, UF-117).
 * 역할(S1): 계정마다 가진 역할을 보이고, 최고 관리자만 관리자 역할을 바꾼다. 바꿀 때 현재 비밀번호를 묻는다(DEC-191). 관리자 역할이 있는 계정의 상태는 최고 관리자만 바꾼다.
 * 2단계 인증 초기화와 관리자 계정의 정지 해제도 현재 비밀번호를 묻는다(DEC-194·195).
 * 관리자가 아닌 계정에는 최고 관리자가 임시 비밀번호를 발급한다(DEC-344). 발급한 값은 TemporaryPassword.vue 안에만 있고 이 화면은 받지 않는다.
 */
const users = ref([])
const total = ref(0)
const status = ref('loading')
const loadError = ref('')
async function load() {
  status.value = 'loading'
  loadError.value = ''
  try {
    const page = await adminClient.allUsers()
    users.value = (page?.items ?? []).map(toUserRow)
    total.value = page?.total ?? users.value.length
    status.value = 'ready'
  } catch (e) { loadError.value = adminErrorText(e); status.value = 'error' }
}
onMounted(load)

const query = ref('')
const filters = ref({ state: '전체' })
const FILTER_GROUPS = [
  {
    id: 'state',
    all: '전체',
    options: [
      { value: '전체', label: '전체' },
      { value: '활성', label: '활성' },
      { value: '정지', label: '정지' },
      { value: CLOSED_STATE, label: CLOSED_STATE },
      { value: '삭제됨', label: '삭제됨' },
    ],
  },
]
const visible = computed(() => {
  const k = query.value.trim().toLowerCase()
  return users.value.filter((u) => {
    if (filters.value.state !== '전체' && u.state !== filters.value.state) return false
    if (k && !u.name.toLowerCase().includes(k) && !u.email.toLowerCase().includes(k)) return false
    return true
  })
})
const counts = computed(() => ({
  total: users.value.length,
  active: users.value.filter((u) => u.state === '활성').length,
  blocked: users.value.filter((u) => u.state === '정지').length,
  closed: users.value.filter((u) => u.state === CLOSED_STATE).length,
  deleted: users.value.filter((u) => u.status === 'DELETED').length,
}))

function stateClass(s) {
  return s === '활성' ? 'ok' : s === '정지' ? 'danger' : ''
}
const busy = ref('')
const notice = ref('')
const actionError = ref('')
const errorLine = (message) => adminErrorLine(message, tr, bodyLocale.value)
// 목록이 낡아 비밀번호 없이 보냈을 때의 서버 답(AdminService.confirmPassword)
const PASSWORD_NEEDED = 'currentPassword를 입력해주세요.'
/** needsPassword를 주면 비밀번호가 필요하다는 답에 목록을 새로 읽고 그것을 부른다. */
async function act(key, task, done, needsPassword) {
  if (busy.value) return
  busy.value = key
  actionError.value = ''
  notice.value = ''
  try { await task(); notice.value = done; await load() } catch (e) {
    if (needsPassword && e.message === PASSWORD_NEEDED) { await load(); needsPassword() }
    else actionError.value = adminErrorText(e)
  } finally { busy.value = '' }
}
/** act()를 부르는 단추의 막힘. 누른 단추는 보내는 동안에도 disabled로 막지 않는다. 막으면 포커스가 풀려, 다시 확인하는 창을 닫아도 돌아오지 못한다 */
const sending = (key) => (busy.value === key ? { 'aria-disabled': 'true', 'aria-busy': 'true' } : { disabled: !!busy.value })
const isSuper = computed(() => (adminAccess.roles ?? []).includes('SUPER_ADMIN'))
/** 이 행의 정지·로그아웃을 내가 할 수 있는지. 관리자 역할이 있는 계정은 최고 관리자만 바꾼다. */
const canManage = (u) => isSuper.value || !hasAdminRole(u.roles)

// 역할 관리 창(최고 관리자만)
const editingRoles = ref(null)
const draftRoles = ref([])
const password = ref('')
const passwordError = ref('') // 비밀번호 칸 아래에 보일 것. 그 밖의 실패는 roleError
const roleError = ref('')
const passwordBox = ref(null) // 창 아래 끝에 걸치면 칸 아래 오류가 단추 줄에 가려, 비밀번호 오류가 나면 보이는 곳까지 옮긴다
const pristine = ref('')
const rolesKey = () => [...draftRoles.value].sort().join()
let rowFocus = async () => {}
function openRoles(u) {
  editingRoles.value = u
  draftRoles.value = u.roles.filter((id) => ACCOUNT_ROLES.find((role) => role.id === id)?.grantable)
  password.value = passwordError.value = roleError.value = ''
  pristine.value = rolesKey()
  rowFocus = listFocus('.user-roles-edit', '.list-filter .filter button.selected')
}
function closeRoles() {
  if (busy.value) return
  password.value = ''
  editingRoles.value = null
}
function toggleRole(id) {
  draftRoles.value = draftRoles.value.includes(id) ? draftRoles.value.filter((value) => value !== id) : [...draftRoles.value, id]
}
watch(() => adminVerify.done, (done) => { if (done) roleError.value = actionError.value = '' })
async function saveRoles() {
  const u = editingRoles.value
  if (!u || busy.value) return
  roleError.value = ''
  passwordError.value = password.value.trim() ? '' : '현재 비밀번호를 입력해주세요.' // 공백만 있으면 서버도 빈 값으로 본다. 보낼 때는 자르지 않는다
  if (passwordError.value) return reveal(passwordBox)
  busy.value = 'roles:' + u.id
  notice.value = ''
  try {
    await adminClient.setRoles(u, draftRoles.value, password.value)
    password.value = ''
    notice.value = tr('{name}님의 역할을 바꿨어요. 그 계정은 다시 로그인해야 해요.', { name: u.name })
    editingRoles.value = null
    await load()
  } catch (e) {
    if (PASSWORD_REFUSALS.includes(e.message)) { passwordError.value = e.message; void reveal(passwordBox) }
    else roleError.value = adminErrorText(e)
  } finally { busy.value = '' }
  await rowFocus() // 저장 중에는 연 버튼이 막혀 있어 창이 닫힐 때 돌아가지 못한다
}

// 비밀번호 확인 창: 2단계 인증 초기화와 관리자 계정의 정지 해제. 두 창은 함께 열리지 않아 비밀번호 칸의 상태를 역할 창과 나눠 쓴다
const asking = ref(null)
const noteId = useId() // 안내를 처음 포커스를 받는 비밀번호 칸의 설명으로 잇는다
let askFocus = async () => {}
function ask(action) {
  asking.value = action
  password.value = passwordError.value = roleError.value = ''
  askFocus = listFocus(action.opener ?? '.user-status', '.list-filter .filter button.selected') // 정지 해제한 행은 거르기에서 빠질 수 있다
}
function closeAsk() {
  if (busy.value) return
  password.value = ''
  asking.value = null
}
async function sendAsk() {
  const action = asking.value
  if (!action || busy.value) return
  roleError.value = ''
  passwordError.value = password.value.trim() ? '' : '현재 비밀번호를 입력해주세요.'
  if (passwordError.value) return reveal(passwordBox)
  busy.value = action.key
  notice.value = actionError.value = ''
  try {
    await action.send(password.value)
    password.value = ''
    asking.value = null
    notice.value = action.done
    await load()
  } catch (e) {
    if (PASSWORD_REFUSALS.includes(e.message)) { passwordError.value = e.message; void reveal(passwordBox) }
    else roleError.value = (e.status == null && action.offline) || adminErrorText(e)
  } finally { password.value = busy.value = '' }
  if (!asking.value) await askFocus(action.same)
}

async function toggleBlock(u) {
  if (busy.value) return
  const next = u.status === 'SUSPENDED' ? 'ACTIVE' : 'SUSPENDED'
  const label = tr(next === 'SUSPENDED' ? '정지' : '활성')
  const key = 'status:' + u.id
  const done = tr('{name}님을 {state} 상태로 바꿨어요.', { name: u.name, state: label })
  const askPassword = () => ask({
    key, done, sending: '바꾸는 중', send: (given) => adminClient.setStatus(u, next, given),
    title: tr('{name}님을 {state} 상태로 바꿀까요?', { name: u.name, state: label }),
    description: tr('그 계정은 모든 기기에서 다시 로그인해야 해요. 상태는 언제든 다시 바꿀 수 있어요.'),
    confirmLabel: tr('상태 바꾸기'),
  })
  if (next === 'ACTIVE' && hasAdminRole(u.roles)) return askPassword()
  if (!(await tbConfirm({
    tone: next === 'SUSPENDED' ? 'destructive' : 'default',
    title: tr('{name}님을 {state} 상태로 바꿀까요?', { name: u.name, state: label }),
    description: tr('그 계정은 모든 기기에서 다시 로그인해야 해요. 상태는 언제든 다시 바꿀 수 있어요.') + (next === 'SUSPENDED' ? ' ' + tr('선배 자격과 대기 신청은 사라지고 다시 활성으로 바꿔도 돌아오지 않아요.') : ''),
    confirmLabel: tr('상태 바꾸기'),
  }))) return
  act(key, () => adminClient.setStatus(u, next), done, () => { askPassword(); passwordError.value = '현재 비밀번호를 입력해주세요.' })
}
async function forceLogout(u) {
  if (busy.value) return
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('{name}님을 모든 기기에서 로그아웃할까요?', { name: u.name }),
    description: tr('그 계정은 모든 기기에서 다시 로그인해야 해요.'),
    confirmLabel: tr('로그아웃'),
  }))) return
  act('logout:' + u.id, () => adminClient.forceLogout(u), tr('{name}님을 모든 기기에서 로그아웃했어요.', { name: u.name }))
}
/** 관리자는 2단계 인증을 쓰는 서버에서, 일반 사용자는 스스로 켰을 때 초기화할 수 있다. */
const canResetTwoFactor = (u) => isSuper.value && (u.role === 'ADMIN' ? twoFactorStatus.enabled : u.twoFactor === true)
function resetTwoFactor(u) {
  if (busy.value) return
  const admin = u.role === 'ADMIN'
  ask({
    // 초기화하면 단추가 사라진다. 다른 사람의 초기화 단추가 아니라 같은 행으로 포커스를 돌린다
    opener: '.user-reset', same: `.user-status[data-user="${u.id}"]`,
    key: '2fa:' + u.id, variant: 'destructive', sending: '처리하는 중', send: (given) => adminClient.resetTwoFactor(u, given),
    title: tr('‘{name}’의 2단계 인증을 초기화할까요?', { name: u.name }),
    description: admin
      ? tr('등록한 인증 앱과 복구 코드가 지워지고 모든 기기에서 로그아웃돼요. 본인이 요청했는지 먼저 확인해 주세요. 비밀번호가 새었을 수 있으면 초기화하지 마세요. 먼저 등록한 사람이 계정을 갖게 돼요.')
      : tr('등록한 인증 앱과 복구 코드가 지워지고 모든 기기에서 로그아웃돼요. 가입한 이메일 주소에서 온 요청인지, 감사 로그에 이 계정의 2단계 인증 잠김이 있는지 먼저 확인해 주세요. 비밀번호가 새었을 수 있으면 초기화하지 말고 계정을 정지해 주세요.'),
    confirmLabel: tr('초기화'),
    done: admin ? tr('2단계 인증을 초기화했어요. 다음에 로그인할 때 다시 등록해요.') : tr('2단계 인증을 초기화했어요. 비밀번호만으로 로그인돼요. 비밀번호를 바꾸고 다시 켜도록 안내해 주세요.'),
    offline: '초기화하지 못했어요. 연결을 확인하고 다시 시도해 주세요.',
  })
}

// 임시 비밀번호 발급 창(최고 관리자만)
const issuing = ref(null)
let issueFocus = async () => {}
const canIssue = (u) => isSuper.value && u.role !== 'ADMIN' && !hasAdminRole(u.roles)
function openIssue(u) {
  if (busy.value) return
  notice.value = actionError.value = ''
  issuing.value = u
  issueFocus = listFocus('.user-temporary', '.list-filter .filter button.selected')
}
/** 창을 연 채 목록을 다시 불러온다. 그 계정이 목록에서 빠져도 창은 남는다. */
async function refreshIssuing() {
  await load()
  if (issuing.value) issuing.value = users.value.find((u) => u.id === issuing.value.id) ?? issuing.value
}
async function closeIssue() {
  const { id } = issuing.value
  issuing.value = null
  await issueFocus(`.user-status[data-user="${id}"]`)
}
</script>

<template>
  <div class="admin-page-head">
    <div><h2>{{ tr('사용자 관리') }}</h2><p>{{ tr('계정 상태를 확인하고 제재를 적용해요') }}</p></div>
    <span class="badge" :class="counts.blocked ? 'warn' : 'ok'">{{ tr('정지 {n}명', { n: counts.blocked }) }}</span>
  </div>

  <div class="metrics" style="--metric-cols: 5; margin-bottom: 16px">
    <article><span>{{ tr('전체 사용자') }}</span><b class="figure">{{ counts.total }}</b></article>
    <article><span>{{ tr('활성') }}</span><b class="figure">{{ counts.active }}</b></article>
    <article><span>{{ tr('정지') }}</span><b class="figure">{{ counts.blocked }}</b></article>
    <article><span>{{ tr('탈퇴로 닫힘') }}</span><b class="figure">{{ counts.closed }}</b></article>
    <article><span>{{ tr('삭제됨') }}</span><b class="figure">{{ counts.deleted }}</b></article>
  </div>

  <ListFilterBar
    v-model:query="query"
    v-model:filters="filters"
    :groups="FILTER_GROUPS"
    :placeholder="tr('이메일 또는 닉네임 검색')"
    :result-count="visible.length"
    :total-count="users.length"
  />
  <p v-if="notice" class="badge ok" style="display: inline-block; margin-bottom: 12px" role="status">{{ tr(notice) }}</p>
  <p v-if="actionError" class="input-field-help" data-state="error" role="alert">{{ errorLine(actionError) }}</p>
  <p v-if="status === 'loading' && !users.length" class="input-field-help" role="status">{{ tr('사용자를 불러오는 중이에요.') }}</p>
  <section v-else-if="status === 'error'" class="card">
    <div class="empty-state" role="status"><p>{{ tr(loadError) }}</p><button type="button" class="button-secondary" @click="load">{{ tr('다시 시도') }}</button></div>
  </section>

  <section v-else class="card list">
    <div class="list-head" style="grid-template-columns: 1.1fr 1.6fr 1.3fr .8fr 1fr 1.8fr">
      <span>{{ tr('사용자') }}</span><span>{{ tr('이메일') }}</span><span>{{ tr('역할') }}</span><span>{{ tr('상태') }}</span><span>{{ tr('가입일') }}</span><span>{{ tr('관리') }}</span>
    </div>
    <div class="row" style="grid-template-columns: 1.1fr 1.6fr 1.3fr .8fr 1fr 1.8fr" v-for="u in visible" :key="u.id">
      <label>{{ u.name }}</label>
      <span>{{ u.email }}</span>
      <span class="user-roles"><small v-for="label in u.roleLabels" :key="label" class="tag">{{ tr(label) }}</small><small v-if="!u.roleLabels.length" class="form-note" style="margin: 0">{{ tr('일반') }}</small><small v-if="u.role === 'ADMIN' && twoFactorStatus.enabled && u.twoFactor === false" class="tag">{{ tr('2단계 인증 등록 전') }}</small></span>
      <span class="badge" :class="stateClass(u.state)">{{ tr(u.state) }}</span>
      <span class="figure">{{ u.joined }}</span>
      <span v-if="u.status === 'DELETED' || u.state === CLOSED_STATE" class="form-note" style="margin: 0">{{ u.status === 'DELETED' ? tr('삭제된 계정') : tr('본인이 탈퇴해 닫힌 계정') }}</span>
      <span v-else style="display: flex; flex-wrap: wrap; gap: 6px; align-items: center">
        <button v-if="isSuper" class="review user-roles-edit" style="margin: 0" :disabled="!!busy" @click="openRoles(u)">{{ tr('역할 관리') }}</button>
        <template v-if="u.id !== session.userId && canManage(u)">
          <button class="review user-status" :data-user="u.id" style="margin: 0" v-bind="sending('status:' + u.id)" @click="toggleBlock(u)">{{ busy === 'status:' + u.id ? tr('바꾸는 중') : u.status === 'SUSPENDED' ? tr('정지 해제') : tr('정지') }}</button>
          <button class="review" style="margin: 0" v-bind="sending('logout:' + u.id)" @click="forceLogout(u)">{{ busy === 'logout:' + u.id ? tr('처리하는 중') : tr('강제 로그아웃') }}</button>
          <button v-if="canResetTwoFactor(u)" class="review user-reset" style="margin: 0" v-bind="sending('2fa:' + u.id)" @click="resetTwoFactor(u)">{{ busy === '2fa:' + u.id ? tr('처리하는 중') : tr('2단계 인증 초기화') }}</button>
          <button v-if="canIssue(u)" class="review user-temporary" :disabled="!!busy" @click="openIssue(u)">{{ u.status === 'SUSPENDED' ? tr('정지 해제하고 임시 비밀번호') : tr('임시 비밀번호') }}</button>
        </template>
        <small v-else-if="u.id === session.userId" class="form-note" style="margin: 0">{{ tr('내 계정') }}</small>
        <small v-else class="form-note" style="margin: 0">{{ tr('관리자 계정은 최고 관리자만 바꿀 수 있어요') }}</small>
      </span>
    </div>
    <p v-if="!visible.length" class="empty-state" role="status">{{ tr('조건에 맞는 사용자가 없어요. 검색어나 필터를 바꿔 보세요.') }}</p>
  </section>
  <p class="form-note" style="margin-top: 12px">{{ tr('상태 변경, 강제 로그아웃, 역할 변경은 서버 감사 로그에 남아요.') }}{{ total > users.length ? ' ' + tr('지금은 {n}명까지만 보여요.', { n: users.length }) : '' }}</p>

  <TbModal v-if="editingRoles" size="sm" :title="tr('{name}님의 역할', { name: editingRoles.name })" :dirty="!busy && rolesKey() !== pristine" @close="closeRoles">
    <p class="form-note" style="margin: 0 0 8px">{{ tr('모든 계정은 기본으로 사용자예요. 관리자 역할을 고르면 그 메뉴만 쓸 수 있고, 최고 관리자는 모든 메뉴를 써요. 저장하면 그 계정은 다시 로그인해야 해요.') }}</p>
    <fieldset class="role-options">
      <legend class="sr-only">{{ tr('역할') }}</legend>
      <label v-for="role in ACCOUNT_ROLES" :key="role.id" class="task" :class="{ disabled: !role.grantable }">
        <input type="checkbox" :checked="role.grantable ? draftRoles.includes(role.id) : editingRoles.roles.includes(role.id)" :disabled="!role.grantable || (role.id === 'SUPER_ADMIN' && editingRoles.id === session.userId)" @change="toggleRole(role.id)" />
        <span><b>{{ tr(role.label) }}</b><small>{{ tr(role.desc) }}</small></span>
      </label>
    </fieldset>
    <p v-if="editingRoles.id === session.userId" class="form-note">{{ tr('자신의 최고 관리자 역할은 뺄 수 없어요.') }}</p>
    <p v-if="roleError" class="input-field-help" data-state="error" role="alert">{{ errorLine(roleError) }}</p>
    <form class="role-password" novalidate @submit.prevent="saveRoles">
      <div ref="passwordBox" aria-live="polite">
        <TbField v-slot="{ id, describedby, invalid }" :label="tr('현재 비밀번호')" :help="tr('내 계정의 비밀번호를 입력해 주세요.')" :error="tr(passwordError)">
          <input :id="id" v-model="password" type="password" autocomplete="current-password" :readonly="!!busy" :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined" />
        </TbField>
      </div>
    </form>
    <template #footer>
      <TbButton variant="secondary" :disabled="!!busy" @click="closeRoles">{{ tr('취소') }}</TbButton>
      <TbButton variant="primary" :disabled="!!busy" :loading="busy === 'roles:' + editingRoles.id" @click="saveRoles">{{ busy === 'roles:' + editingRoles.id ? tr('저장하는 중') : tr('역할 저장') }}</TbButton>
    </template>
  </TbModal>

  <TbModal v-if="asking" size="sm" :title="asking.title" @close="closeAsk">
    <p :id="noteId" class="ask-note">{{ asking.description }}</p>
    <p v-if="roleError" class="input-field-help" data-state="error" role="alert">{{ errorLine(roleError) }}</p>
    <form class="role-password" novalidate @submit.prevent="sendAsk">
      <div ref="passwordBox" aria-live="polite">
        <TbField v-slot="{ id, describedby, invalid }" :label="tr('현재 비밀번호')" :help="tr('내 계정의 비밀번호를 입력해 주세요.')" :error="tr(passwordError)">
          <input :id="id" v-model="password" type="password" autocomplete="current-password" data-initial-focus :readonly="!!busy" :aria-describedby="`${noteId} ${describedby}`" :aria-invalid="invalid ? 'true' : undefined" />
        </TbField>
      </div>
    </form>
    <template #footer>
      <TbButton variant="secondary" :disabled="!!busy" @click="closeAsk">{{ tr('취소') }}</TbButton>
      <TbButton :variant="asking.variant ?? 'primary'" :disabled="!!busy" :loading="busy === asking.key" @click="sendAsk">{{ busy === asking.key ? tr(asking.sending) : asking.confirmLabel }}</TbButton>
    </template>
  </TbModal>

  <TemporaryPassword v-if="issuing" :user="issuing" :refresh="refreshIssuing" @close="closeIssue" />
</template>

<style scoped>
.user-temporary { margin: 0; }
.user-roles { display: flex; flex-wrap: wrap; gap: var(--space-xxs); }
.role-options { display: grid; margin: 0; padding: 0; border: 0; min-width: 0; }
.role-password { margin-top: var(--sp-16); }
.ask-note { margin: 0; font-size: var(--t-body-size); line-height: var(--t-body-line); }
.role-password input { width: 100%; }
.role-options .task span { display: grid; gap: var(--space-xxs); }
.role-options .task small { color: var(--color-muted); font-size: var(--type-caption-size); }
.role-options .task.disabled { color: var(--color-muted); }
</style>
