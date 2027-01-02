<script setup>
// 신고 처리의 "제재" 탭. 적용 중이거나 지난 커뮤니티 제재를 보고, 새로 만들거나 사유를 적어 해제한다. 권한과 규칙은 서버가 확인한다.
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { bodyLocale, tr } from '../../store/locale'
import { adminRequest, adminVerify } from '../../features/admin/admin.js'
import { adminErrorText } from '../../features/admin/adminClient.mjs'
import { createSanctionClient, isActiveSanction, sanctionName } from '../../features/admin/sanctionClient.mjs'
import { formatDate } from '../../features/i18n/locale.mjs'
import { listFocus } from '../../composables/useOverlayFocus.js'
import AdminSanctionDialog from './AdminSanctionDialog.vue'
import TbBadge from '../../design-system/components/TbBadge.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbField from '../../design-system/components/TbField.vue'
import TbModal from '../../design-system/components/TbModal.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'

const client = createSanctionClient({ request: adminRequest })
const filter = ref('active')
const page = ref(0)
const data = ref({ items: [], total: 0, size: 20 })
const status = ref('loading')
const error = ref('')
const notice = ref('')
const turning = ref(false)
const heading = ref(null)
const pages = computed(() => Math.max(1, Math.ceil(data.value.total / data.value.size)))

let latest = 0
async function load(at = page.value) {
  const ticket = ++latest
  if (status.value !== 'ready') status.value = 'loading'
  try {
    const found = await client.list(filter.value, at)
    if (ticket !== latest) return
    // 마지막 쪽을 다 해제했으면 앞쪽을 읽는다
    if (!found.items.length && at > 0) return await load(at - 1)
    data.value = found
    page.value = at
    status.value = 'ready'
  } catch (failed) {
    if (ticket !== latest) return
    error.value = adminErrorText(failed)
    if (status.value !== 'ready') status.value = 'error'
  }
}
const clear = () => { error.value = notice.value = '' }
const refresh = () => { clear(); return load() }
onMounted(load)
watch(filter, () => { clear(); status.value = 'loading'; load(0) })
async function turn(step) {
  if (turning.value) return
  clear()
  turning.value = true
  const from = page.value
  await load(from + step)
  turning.value = false
  await nextTick()
  if (page.value !== from) heading.value?.focus()
}

const who = (row) => row.nickname || tr('계정 {id}', { id: row.userId.slice(0, 8) })
const date = (value) => formatDate(value, bodyLocale.value, { dateStyle: 'medium' })
const ended = (row) => row.liftedAt ? tr('{date} 해제: {reason}', { date: date(row.liftedAt), reason: row.liftReason }) : row.kind === 'WARN' ? '' : tr('기간이 끝났어요')

const adding = ref(false)
async function added() {
  adding.value = false
  clear()
  await load(0)
  if (!error.value) notice.value = tr('제재했어요. 대상에게 알림이 가요.')
}

const lifting = ref(null) // { row, reason, tried, busy, error }
let liftFocus = async () => {}
function openLift(row) {
  liftFocus = listFocus('.sanction-lift', '.sanction-heading')
  lifting.value = { row, reason: '', tried: false, busy: false, error: '' }
}
// 코드를 다시 확인했으면 428 안내를 지우고, 읽지 못했던 목록은 다시 읽는다
watch(() => adminVerify.done, (done) => {
  if (!done) return
  error.value = ''
  if (lifting.value) lifting.value.error = ''
  if (status.value === 'error') load()
})
const closeLift = () => { if (!lifting.value?.busy) lifting.value = null }
async function lift() {
  const draft = lifting.value
  if (!draft || draft.busy) return
  draft.tried = true
  draft.error = ''
  if (!draft.reason.trim()) return
  draft.busy = true
  clear()
  try {
    await client.lift(draft.row.id, draft.reason.trim())
    notice.value = tr('제재를 해제했어요. 대상에게 알림이 가요.')
  } catch (failed) {
    draft.busy = false
    // 이미 끝났거나 없어진 제재면 창을 닫고 목록을 다시 읽는다
    if (failed.status !== 404 && failed.status !== 409) { draft.error = failed.status === 403 ? '관리자 계정은 최고 관리자만 제재할 수 있어요.' : adminErrorText(failed); return }
    error.value = adminErrorText(failed)
  }
  lifting.value = null
  await load()
  await nextTick()
  await liftFocus()
}
</script>

<template>
  <h3 ref="heading" class="sanction-heading" tabindex="-1">{{ tr('커뮤니티 제재') }}</h3>
  <div class="sanction-tools">
    <div class="filter" role="group" :aria-label="tr('제재 거르기')">
      <button type="button" :class="{ selected: filter === 'active' }" :aria-pressed="filter === 'active'" @click="filter = 'active'">{{ tr('적용 중') }}</button>
      <button type="button" :class="{ selected: filter === 'all' }" :aria-pressed="filter === 'all'" @click="filter = 'all'">{{ tr('전체') }}</button>
    </div>
    <div class="sanction-tools-end">
      <TbButton @click="refresh">{{ tr('새로 불러오기') }}</TbButton>
      <TbButton variant="primary" @click="adding = true">{{ tr('제재하기') }}</TbButton>
    </div>
  </div>
  <p v-if="notice" class="sanction-note" role="status">{{ notice }}</p>
  <p v-if="error && status === 'ready'" class="sanction-error" role="alert">{{ tr(error) }}</p>

  <TbStateView v-if="status === 'loading'" state="loading" :title="tr('제재를 불러오는 중이에요')" />
  <TbStateView v-else-if="status === 'error'" state="error" :title="tr(error)" :action="{ label: tr('다시 시도'), onClick: refresh }" />
  <TbStateView v-else-if="!data.items.length" state="empty" :title="tr(filter === 'active' ? '적용 중인 제재가 없어요' : '제재한 적이 없어요')" />
  <template v-else>
    <div class="card list">
      <div class="list-head sanction-row" aria-hidden="true"><span>{{ tr('계정') }}</span><span>{{ tr('종류') }}</span><span>{{ tr('끝나는 때') }}</span><span>{{ tr('제재 사유') }}</span><span>{{ tr('처리') }}</span></div>
      <ul class="sanction-list">
        <li v-for="row in data.items" :key="row.id" class="row sanction-row">
          <strong>{{ who(row) }}</strong>
          <span><TbBadge variant="status" :tone="isActiveSanction(row) ? 'danger' : 'neutral'" :label="sanctionName(row, tr)" /></span>
          <span class="figure">{{ row.endsAt ? date(row.endsAt) : row.kind === 'BAN' ? tr('해제할 때까지') : '-' }}</span>
          <span>{{ row.reason }}<small class="sanction-when">{{ tr('{date}에 제재', { date: date(row.startsAt) }) }}</small></span>
          <span>
            <TbButton v-if="isActiveSanction(row)" class="sanction-lift" :aria-label="tr('{name}님의 제재 해제', { name: who(row) })" @click="openLift(row)">{{ tr('제재 해제') }}</TbButton>
            <template v-else>{{ ended(row) }}</template>
          </span>
        </li>
      </ul>
    </div>
    <div v-if="pages > 1" class="sanction-pages">
      <TbButton :disabled="page === 0 || turning" @click="turn(-1)">{{ tr('이전 쪽') }}</TbButton>
      <span role="status">{{ page + 1 }} / {{ pages }}</span>
      <TbButton :disabled="page + 1 >= pages || turning" @click="turn(1)">{{ tr('다음 쪽') }}</TbButton>
    </div>
  </template>

  <AdminSanctionDialog v-if="adding" @close="adding = false" @done="added" />
  <TbModal v-if="lifting" size="sm" :title="tr('{name}님의 제재를 해제할까요?', { name: who(lifting.row) })" :locked="lifting.busy" :dirty="!lifting.busy && Boolean(lifting.reason.trim())" @close="closeLift">
    <form novalidate @submit.prevent="lift">
      <TbField v-slot="{ id, describedby, invalid }" :label="tr('해제 사유')" :help="tr('대상이 내 자료를 내려받으면 함께 보여요. 신고자를 적지 마세요.')" :error="lifting.tried && !lifting.reason.trim() ? tr('해제 사유를 써 주세요.') : ''" required>
        <input :id="id" v-model="lifting.reason" type="text" maxlength="200" data-initial-focus :aria-describedby="describedby" :aria-invalid="invalid ? 'true' : undefined" />
      </TbField>
    </form>
    <p v-if="lifting.error" class="sanction-error" role="alert">{{ tr(lifting.error) }}</p>
    <template #footer>
      <TbButton :disabled="lifting.busy" @click="closeLift">{{ tr('취소') }}</TbButton>
      <TbButton variant="primary" :loading="lifting.busy" @click="lift">{{ tr('제재 해제') }}</TbButton>
    </template>
  </TbModal>
</template>

<style scoped>
.sanction-row { grid-template-columns: minmax(0, 1fr) minmax(0, .9fr) minmax(0, 1fr) minmax(0, 1.8fr) minmax(0, 1.2fr); }
.sanction-list { list-style: none; margin: 0; padding: 0; }
.sanction-list .row { padding-block: var(--sp-12); overflow-wrap: anywhere; }
.sanction-when { display: block; }
.sanction-tools { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--sp-8); margin-bottom: var(--sp-8); }
.sanction-tools-end { display: flex; flex-wrap: wrap; gap: var(--sp-8); }
.sanction-note { color: var(--c-muted); }
.sanction-error { color: var(--c-danger); }
.sanction-pages { display: flex; gap: var(--sp-12); align-items: center; justify-content: center; margin-top: var(--sp-12); }
</style>
