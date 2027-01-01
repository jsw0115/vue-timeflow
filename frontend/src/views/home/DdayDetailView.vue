<script setup>
import AppIcon from '../../components/icons/AppIcon.vue'
import { bodyLocale, tr } from '../../store/locale'
import { formatDate } from '../../features/i18n/locale.mjs'
import { computed, onBeforeUnmount, onMounted, ref, watch, watchEffect } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import { findDday, togglePin, updateDday, removeDday, ddayStore, ddayNotice } from '../../store/ddays'
import { ddayText } from '../../features/records/dayBoundary.mjs'
import { createSaveState } from '../../features/records/saveState.mjs'
import { deleteScopeText } from '../../features/records/deleteNotice.mjs'
import { mayDiscard, opening, reportFailedDelete, reportFailedSave, takeFailedSave } from '../../features/records/failedSaves.mjs'
import { ownSignOut, session } from '../../features/auth/session.js'
import { reveal } from '../../composables/reveal.js'
import TagMentionInput from '../../components/TagMentionInput.vue'
import { saveResult } from '../../features/records/resend.mjs'
import { useKeptDraft } from '../../features/records/useKeptDraft.mjs'
import KeptNotice from '../../components/KeptNotice.vue'
import SaveStatus from '../../components/SaveStatus.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import ConflictCompare from '../../components/ConflictCompare.vue'
import CategorySelect from '../../components/CategorySelect.vue'
import { categoryText } from '../../store/categories'
import StorageNote from '../../components/StorageNote.vue'

const route = useRoute()
const router = useRouter()
const item = computed(() => findDday(route.params.id))

const ddayMode = ddayStore.mode
const draft = ref({ title: '', category: '개인', date: '', body: '' })
// 연 때의 D-Day. 저장은 이 version으로 보내 다른 곳의 변경을 모르고 덮어쓰지 않는다(UF-84). 목록을 다시 불러와도 입력을 지우지 않는다
const base = ref(null)
const saving = createSaveState({ fields: { title: ['title', '제목'], date: ['date', '날짜'] } })
const removing = createSaveState()
const conflict = ref(null)
const saveNote = ref(null), removeNote = ref(null)
let alive = true
onBeforeUnmount(() => { alive = false })
// 앞 D-Day 요청이 아직 진행 중이면 그 '저장하는 중'은 남겨 겹쳐 보내지 않게 하고, 끝나면 그 요청 쪽에서 지운다
const settle = (state) => { if (state.state.status !== 'saving') state.reset() }
let draftOwner = session.userId, signedOut = false, pressed = '', removed = false
// 삭제 요청과, 그 결과를 기다리며 붙잡아 둔 이동이 있는지. 붙잡은 이동이 있으면 지운 뒤 목록으로 보내 밀어내지 않는다
// shortcut: 붙잡은 이동을 같은 주소 누르기로 거두면 '찾을 수 없어요'가 남는다. 거기서 목록으로 갈 수 있어 따로 지켜보지 않는다
let removal = null, held = false
watchEffect(() => {
  if (!item.value || base.value?.id === item.value.id) return
  base.value = { ...item.value }
  draftOwner = session.userId
  removed = false
  draft.value = { title: item.value.title, category: item.value.category, date: '', body: item.value.body || '' }
  // 같은 화면에서 다른 D-Day로 옮기면 앞 D-Day의 비교 화면과 저장·삭제 문구를 남기지 않는다(다시 저장이 앞 D-Day를 덮지 않게)
  conflict.value = null
  settle(saving)
  settle(removing)
})

async function save() {
  if (!item.value || !draft.value.title.trim() || saving.state.status === 'saving') return
  conflict.value = null
  const opened = base.value, input = draft.value, owner = session.userId
  const send = () => updateDday(opened.id, { title: input.title.trim(), category: input.category, date: input.date, body: input.body }, opened)
  pressed = sentAs()
  const finish = keptDraft.begin()
  const result = await saving.run(send)
  finish(result.ok ? 'saved' : saveResult(result.error))
  // 그사이 다른 D-Day로 옮겼으면(돌아와 입력을 새로 채운 때도) 결과를 지금의 기준·입력에 넣지 않는다(다음 저장이 덮지 않게). 실패는 위쪽 알림이 맡는다
  if (!alive || base.value !== opened) {
    saving.reset()
    if (!result.ok) reportFailedSave({ key: 'dday:' + opened.id, name: opened.title, owner, error: result.error, input: { base: opened, draft: input }, store: ddayStore, retry: send, path: '/dday/' + encodeURIComponent(opened.id), open: () => router.push('/dday/' + opened.id) })
    return
  }
  if (result.ok) { base.value = { ...result.value }; return }
  if (result.error.kind === 'conflict') conflict.value = { latest: { ...result.error.latest } }
  else void reveal(saveNote)
}
const compareRows = computed(() => {
  if (!conflict.value) return []
  const latest = conflict.value.latest, mine = draft.value
  return [
    { label: '제목', mine: mine.title.trim(), latest: latest.title },
    { label: '날짜', mine: mine.date || base.value?.date || '', latest: latest.date },
    { label: '카테고리', mine: mine.category, latest: latest.category },
    { label: '내용', mine: mine.body, latest: latest.body ?? '' },
  ]
})
// 지금 입력을 저장하면 그 기록과 같아지는가. 비교 표의 날짜에는 연도가 없어 따로 본다
const typedIs = (record) => {
  const { title, category, body, date } = draft.value
  return title.trim() === record.title.trim() && category === record.category && body === (record.body ?? '') && (date || base.value.isoDate) === record.isoDate
}
/* 저장하지 않은 내용이 있으면 떠나기 전에 묻는다(IMP-076 (2)) */
// 이 창의 로그아웃 단추로 바뀐 것인지는 계정이 바뀌는 순간에만 알 수 있다
watch(() => session.userId, () => { signedOut = ownSignOut.active }, { flush: 'sync' })
// 다른 계정이 됐으면 앞 계정의 입력이라 묻지 않는다. 로그인이 만료됐으면 입력이 아직 이 화면에 남아 있어 묻는다
const unsaved = () => !!base.value && !removed && !signedOut && (session.userId ? session.userId === draftOwner && !!item.value : true) && !typedIs(base.value)
const sentAs = () => JSON.stringify([base.value?.id, draft.value])
/** 적던 것을 버릴지 묻는다. 버리면 보관한 것도 지운다. */
async function drop(failed) {
  if (!(await mayDiscard(failed))) return false
  keptDraft.discard()
  return true
}
// 누른 그대로 저장하는 중이면 묻지 않는다. 실패하면 위쪽 알림이 입력을 들고 있다(DEC-177)
const mayLeave = async () => {
  if (!unsaved()) return true
  // 삭제하는 중이면 결과를 보고 정한다. 지워졌으면 묻지 않고 가려던 곳으로 보내고, 실패했으면 까닭을 붙여 묻는다
  let failed = ''
  if (removing.state.status === 'saving') {
    held = true
    await removal
    if (!unsaved()) return true
    failed = removeMessage.value
  }
  return (saving.state.status === 'saving' && sentAs() === pressed) || drop(failed)
}
onBeforeRouteLeave(mayLeave)
// 같은 화면에서 다른 D-Day로 바뀐다
onBeforeRouteUpdate((to, from) => to.params.id === from.params.id || mayLeave())
const guardUnload = (event) => { if (unsaved()) { event.preventDefault(); event.returnValue = '' } }
onMounted(() => globalThis.window?.addEventListener('beforeunload', guardUnload))
onBeforeUnmount(() => globalThis.window?.removeEventListener('beforeunload', guardUnload))
// 로그인이 만료되면 적던 내용을 보관했다가 같은 계정으로 다시 로그인하면 채운다(DEC-341~343)
const keptDraft = useKeptDraft('dday', {
  id: () => String(route.params.id),
  path: () => '/dday/' + encodeURIComponent(route.params.id),
  label: () => draft.value.title.trim() || tr('제목 없음'),
  read: () => (base.value && !typedIs(base.value) ? { data: draft.value, base: base.value } : null),
  ready: () => ddayStore.state.loaded && (!item.value || base.value?.id === item.value.id),
  fill(entry) {
    const latest = item.value
    if (!latest) return 'gone'
    base.value = { ...latest, ...entry.base }
    draft.value = { ...entry.data }
    conflict.value = latest.version === entry.base.version ? null : { latest: { ...latest } }
    if (!typedIs(latest)) return true
    useLatest()
    return 'saved'
  },
  clear() {
    base.value = conflict.value = null
    draft.value = { title: '', category: '', date: '', body: '' }
  },
})
// 알림에서 열었으면 남겨 둔 입력으로 잇는다. 그사이 바뀌었으면 비교하고, 내 입력이 이미 들어 있으면 저장된 것이다
watch([opening, () => item.value?.id], async ([key, id]) => {
  if (!id || (key !== 'dday:' + id && key !== 'remove:dday:' + id) || (!typedIs(base.value) && !(await drop()))) return
  const kept = takeFailedSave(key), latest = item.value
  // 지우지 못했다는 알림에서 열면 최신 내용만 보인다. 지우려면 여기서 다시 확인한다
  if (key.startsWith('remove:')) {
    conflict.value = { latest: { ...latest } }
    return useLatest()
  }
  base.value = kept.base
  draft.value = kept.draft
  conflict.value = null
  if (latest.version === kept.base.version) return void saving.run(() => Promise.reject(kept.error)).then(() => reveal(saveNote))
  conflict.value = { latest: { ...latest } }
  if (typedIs(latest)) useLatest()
}, { immediate: true })
function keepMine() {
  base.value = { ...conflict.value.latest }
  conflict.value = null
  settle(removing)
  save()
}
function useLatest() {
  keptDraft.discard()
  const latest = conflict.value.latest
  base.value = { ...latest }
  conflict.value = null
  saving.reset()
  settle(removing)
  draft.value = { title: latest.title, category: latest.category, date: '', body: latest.body || '' }
}
// 고정도 연 때의 version으로 보내고, 내 변경이면 기준 version을 따라 올린다(이어서 저장할 때 내 변경과 충돌하지 않게)
async function pin() {
  if (!item.value) return
  const saved = await togglePin({ ...item.value, version: base.value?.version ?? item.value.version })
  if (saved && saved.id === base.value?.id) base.value = { ...base.value, version: saved.version, pinned: saved.pinned }
}
// 저장·고정을 보내는 동안에는 지우지 않는다. 저장소가 겹친 요청을 거절해, 보내지도 않은 삭제를 실패했다고 하게 된다(IMP-076 (14))
const sending = computed(() => saving.state.status === 'saving' || (!!item.value && ddayStore.isPending(item.value)))
const removeMessage = computed(() => (removing.state.status === 'failed' || removing.state.status === 'conflict') ? (removing.state.error?.kind === 'conflict' ? '다른 곳에서 먼저 고쳐서 삭제하지 않았어요. 최신 내용을 확인한 뒤 다시 삭제해 주세요.' : removing.state.message.replace('저장하지', '삭제하지')) : '')
async function remove() {
  if (!item.value || sending.value || removing.state.status === 'saving') return
  const opened = base.value, owner = session.userId
  if (!(await tbConfirm({ tone: 'destructive', title: tr('‘{title}’ D-Day를 삭제할까요?', { title: item.value.title }), description: deleteScopeText(ddayMode.value), confirmLabel: tr('D-Day 삭제') }))) return
  // 묻는 사이 화면이나 계정이 바뀌었으면 지우지 않는다
  if (!alive || base.value !== opened || session.userId !== owner) return
  // 비교 화면에 보인 최신 내용이 있으면 그 version으로 지운다. 저장 기준(base)은 거기서 고를 때만 올린다(UF-84)
  const { id } = opened
  held = false
  const target = conflict.value ? conflict.value.latest : base.value
  removal = removing.run(() => removeDday(id, target))
  const result = await removal
  // 그사이 옮겼으면 이동·비교 화면·화면 문구 없이 두고 실패는 위쪽 알림이 맡는다
  if (!alive || base.value?.id !== id) {
    removing.reset()
    if (result.error) reportFailedDelete({ key: 'dday:' + id, name: target.title, owner, error: result.error, base: target, store: ddayStore, open: () => router.push('/dday/' + id) })
    return
  }
  if (result.ok || result.error?.kind === 'notFound') { removed = true; keptDraft.discard(); if (!held) router.push('/dday') }
  else if (result.error?.kind === 'conflict') conflict.value = { latest: { ...result.error.latest } }
  else void reveal(removeNote)
}
</script>

<template>
  <div class="crumbs"><RouterLink to="/dday">D-Day</RouterLink> {{ tr('/ 상세') }}</div>
  <section v-if="item" class="card" style="max-width: 480px; margin: 0 auto">
    <div class="head">
      <div>
        <span v-if="item.category" class="badge brand">{{ categoryText(item.category) }}</span>
        <h2 style="margin: 10px 0 4px">{{ item.title }}</h2>
        <p>{{ bodyLocale === 'ko' || !item.isoDate ? tr(item.date) : formatDate(item.isoDate + 'T00:00:00', bodyLocale, { month: 'short', day: 'numeric' }) }}</p>
      </div>
      <button class="icon" :class="{ pinned: item.pinned }" :title="item.pinned ? tr('고정 해제') : tr('고정하기')" :aria-label="item.pinned ? tr('고정 해제') : tr('고정하기')" :aria-pressed="item.pinned ? 'true' : 'false'" @click="pin"><AppIcon name="star" :size="18" :class="{ filled: item.pinned }" /></button>
    </div>
    <b class="dday-num" style="display: block; margin: 12px 0">{{ ddayText(item) }}</b>
    <p v-if="ddayNotice.message" class="input-field-help" data-state="error" role="status">{{ tr(ddayNotice.message) }}</p>
    <StorageNote :mode="ddayMode" />
    <KeptNotice :draft="keptDraft" />

    <div style="margin-top: 10px; padding-top: 20px; border-top: 1px solid var(--color-hairline)">
      <label>{{ tr('제목') }}<input v-model="draft.title" /></label>
      <label>{{ tr('날짜 변경') }}<input v-model="draft.date" type="date" /></label>
      <label>{{ tr('내용 · 태그 · 멘션') }}<TagMentionInput v-model="draft.body" /></label>
      <label>{{ tr('카테고리') }}<CategorySelect v-model="draft.category" :saved="base?.category ?? ''" /></label>
      <p v-if="saving.state.fieldMessage" class="input-field-help" data-state="error" role="alert">{{ tr(saving.state.fieldMessage) }}</p>
      <ConflictCompare v-if="conflict" :rows="compareRows" :busy="saving.state.status === 'saving'" @keep-mine="keepMine" @use-latest="useLatest" />
      <SaveStatus ref="saveNote" :state="saving.state" :mode="ddayMode" @retry="save" />
      <button class="primary" style="width: 100%; margin-top: 16px" :disabled="!!conflict" :aria-busy="saving.state.status === 'saving' ? 'true' : undefined" @click="save">{{ saving.state.status === 'saving' ? tr('저장하는 중') : tr('저장하기') }}</button>
      <TbButton class="dday-remove" variant="ghost" icon="trash" block style="margin-top: var(--sp-8)" :loading="removing.state.status === 'saving'" :disabled="sending && removing.state.status !== 'saving'" :disabled-reason="tr('저장이 끝나면 지울 수 있어요.')" @click="remove">{{ removing.state.status === 'saving' ? tr('삭제하는 중') : tr('삭제하기') }}</TbButton>
      <p v-if="removeMessage" ref="removeNote" class="input-field-help" data-state="error" role="status">{{ tr(removeMessage) }}</p>
    </div>
  </section>
  <p v-else>{{ tr('D-Day 항목을 찾을 수 없어요.') }} <RouterLink class="inline-link" to="/dday">{{ tr('목록으로 돌아가기') }}</RouterLink></p>
</template>
