<script setup>
import { bodyLocale, tr, unit } from '../../store/locale'
import { formatDate } from '../../features/i18n/locale.mjs'
import AppIcon from '../../components/icons/AppIcon.vue'
import { computed, ref, watch, onBeforeUnmount, onMounted } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute } from 'vue-router'
import { ownSignOut, session } from '../../features/auth/session.js'
import { diaries, diaryStore } from '../../store/writing'
import { MOODS, moodCode } from '../../utils/mood.mjs'
import { createSaveState } from '../../features/records/saveState.mjs'
import { createSender, saveResult } from '../../features/records/resend.mjs'
import { mergePicks, useKeptDraft } from '../../features/records/useKeptDraft.mjs'
import KeptNotice from '../../components/KeptNotice.vue'
import SaveStatus from '../../components/SaveStatus.vue'
import ConflictCompare from '../../components/ConflictCompare.vue'
import StorageNote from '../../components/StorageNote.vue'
import { dayBoundary, followToday } from '../../features/records/dayBoundary.mjs'
import { events, eventStore } from '../../store/appState'
import TagMentionInput from '../../components/TagMentionInput.vue'
import EditPresence from '../../components/EditPresence.vue'
import DayRecords from '../../components/DayRecords.vue'
import PageActions from '../../components/PageActions.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import ListLoadState from '../../components/ListLoadState.vue'
import { listPending } from '../../features/records/listLoadState.mjs'
import { eventsOn, useNow } from '../../features/planner/dayData.js'
import { monthCalendar, presetRange, summarize } from '../../features/diary/diarySummary.mjs'
import { refreshToday, today } from '../../store/plannerDate'
import { parseTags } from '../../store/tagging'

const route = useRoute()
const entryId = ref(null)
const entryDate = ref(dayBoundary.today())
const entryTitle = ref('')
const saved = ref({ body: '', tags: [], mood: 'calm', date: entryDate.value, title: '' })

const body = ref(saved.value.body)
const tags = ref([...saved.value.tags])
const mood = ref(saved.value.mood)
const tagInput = ref('')

const TEMPLATES = [
  { label: 'KPT 회고', text: 'Keep (좋았던 점):\n- \n\nProblem (아쉬운 점):\n- \n\nTry (시도할 점):\n- ' },
  { label: '4Ls 회고', text: 'Liked (좋았던 것):\n- \n\nLearned (배운 것):\n- \n\nLacked (부족했던 것):\n- \n\nLonged for (바랐던 것):\n- ' },
  { label: '감사 일기', text: '오늘 감사한 일 세 가지\n1. \n2. \n3. ' },
]

// Enter를 누르지 않고 칸에 적어 둔 태그도 저장하지 않은 입력이고 저장에 넣는다(IMP-081 ⑪)
function withPending() {
  const value = tagInput.value.trim()
  return value && !tags.value.includes(value) ? [...tags.value, value] : [...tags.value]
}
const isDirty = computed(() => entryTitle.value !== saved.value.title || entryDate.value !== saved.value.date || body.value !== saved.value.body || mood.value !== saved.value.mood || JSON.stringify(withPending()) !== JSON.stringify(saved.value.tags))
// 뒤로 가기나 새로 고침에 쓰던 글이 사라지지 않게 떠나기 전에 묻는다. 이 창에서 로그아웃해 떠날 때와 만료 때 보관한 글만 묻지 않고, 보관하지 못했거나 그 뒤에 적은 글은 화면에 남아 있어 묻는다
// ownSignOut은 계정이 바뀌는 순간에만 켜져 있어 그때 적어 둔다
let signedOut = false
watch(() => session.userId, () => { signedOut = ownSignOut.active }, { flush: 'sync' })
const unsaved = () => isDirty.value && !signedOut && !keptDraft.wasKept()
async function mayLeave() {
  if (!unsaved()) return true
  const leaving = await tbConfirm({
    tone: 'destructive',
    title: tr('작성 중인 내용을 버릴까요?'),
    description: tr('지금까지 입력한 내용은 저장되지 않아요.'),
    confirmLabel: tr('버리기'),
  })
  if (leaving) keptDraft.discard()
  return leaving
}
onBeforeRouteLeave(mayLeave)
// 다른 다이어리를 열면 같은 화면에서 글이 바뀐다
onBeforeRouteUpdate(mayLeave)
function guardUnload(event) {
  if (!unsaved()) return
  event.preventDefault()
  event.returnValue = true
}
onMounted(() => globalThis.window?.addEventListener('beforeunload', guardUnload))
onBeforeUnmount(() => globalThis.window?.removeEventListener('beforeunload', guardUnload))

const diaryMode = diaryStore.mode
// 연 때의 다이어리. 저장은 이 version으로 보내 다른 곳의 변경을 모르고 덮어쓰지 않는다(UF-84)
const base = ref(null)
const saving = createSaveState({ fields: { title: ['title', '제목'], date: ['date', '날짜'] } })
const conflict = ref(null)
// 새 글의 결과를 모르면 처음 키와 본문을 기억했다가 먼저 다시 보낸다
const sender = createSender(diaryStore)
const typed = () => ({ title: entryTitle.value, date: entryDate.value, body: body.value, tags: withPending(), mood: mood.value })
const values = () => ({ ...typed(), title: entryTitle.value.trim() })
// 화면의 글이 다른 것으로 바뀐 횟수. 저장하는 사이 바뀌었으면 결과를 지금 글에 붙이지 않는다
let visit = 0
async function save() {
  if (saving.state.status === 'saving' || !isDirty.value || !entryTitle.value.trim() || !entryDate.value) return
  addTag()
  const payload = values(), opened = base.value, slot = keptDraft.slot.value, mine = visit
  conflict.value = null
  const finish = keptDraft.begin(opened ? null : sender.pending(slot, payload))
  const result = await saving.run(() => (opened ? diaryStore.update(opened, payload) : sender.create(slot, payload)))
  finish(result.ok ? 'saved' : saveResult(result.error, { keyed: !opened }))
  if (visit !== mine) return saving.reset()
  if (result.ok) {
    base.value = { ...result.value }
    entryId.value = result.value.id
    saved.value = payload
    // 휴대폰 키보드 등이 제목 끝에 붙인 빈칸은 저장하지 않는다. 남겨 두면 저장한 뒤 떠날 때도 묻는다
    if (entryTitle.value.trim() === payload.title) entryTitle.value = payload.title
    return
  }
  // 만든 글을 다른 곳에서 먼저 고쳤다. 다음 저장은 그 글의 수정으로 보내 비교하게 한다
  if (result.error.changed) {
    keptDraft.discard()
    base.value = result.error.made
    entryId.value = result.error.made.id
  }
  if (result.error.kind === 'conflict') conflict.value = { latest: { ...result.error.latest } }
}
const compareRows = computed(() => {
  if (!conflict.value) return []
  const latest = conflict.value.latest
  const label = (code) => MOODS.find((item) => item.code === moodCode(code))?.label ?? ''
  return [
    { label: '제목', mine: entryTitle.value.trim(), latest: latest.title },
    { label: '날짜', mine: entryDate.value, latest: latest.date },
    { label: '기분', mine: label(mood.value), latest: label(latest.mood) },
    { label: '내용', mine: body.value, latest: latest.body ?? '' },
  ]
})
function keepMine() {
  // 태그는 비교 표에 없다
  tags.value = mergePicks(base.value.tags, tags.value, conflict.value.latest.tags)
  base.value = { ...conflict.value.latest }
  conflict.value = null
  save()
}
/** 저장된 글(없으면 새 글)을 화면과 저장 기준에 놓는다. */
function put(entry) {
  visit++
  base.value = entry ? { ...entry } : null
  conflict.value = null
  saving.reset()
  entryId.value = entry?.id ?? null
  entryDate.value = entry?.date ?? dayBoundary.today()
  entryTitle.value = entry?.title ?? ''
  body.value = entry?.body ?? ''
  tags.value = [...(entry?.tags ?? [])]
  tagInput.value = ''
  mood.value = moodCode(entry?.mood) ?? 'calm'
  saved.value = typed()
}
function useLatest() {
  keptDraft.discard()
  put(conflict.value.latest)
}

// 로그인 상태에서는 목록을 불러온 뒤에 열 수 있어 목록 길이도 본다. 같은 주소를 이미 열었으면(목록을 다시 불러왔거나 방금 저장함) 입력을 지우지 않는다
let openedFor
watch(() => [route.query.id, diaries.value.length], ([id]) => {
  const entry = diaries.value.find(d => String(d.id) === String(id))
  if (openedFor === String(id ?? '') && (entry || id == null)) return
  if (id != null && !entry) return
  openedFor = String(id ?? '')
  put(entry)
}, { immediate: true })
const savedAlready = (row, { title, date, body: text, tags: picked, mood: feeling }) =>
  JSON.stringify([title.trim(), date, text, picked, feeling]) === JSON.stringify([row.title, row.date, row.body ?? '', row.tags ?? [], moodCode(row.mood) ?? 'calm'])
// 로그인이 만료되면 적던 글을 보관했다가 같은 계정으로 다시 로그인하면 채운다. 고른 사진은 담지 않는다(DEC-341~343)
const keptDraft = useKeptDraft('diary', {
  id: () => entryId.value ?? route.query.id ?? null,
  path: () => '/diary/entry' + (base.value ? '?id=' + encodeURIComponent(base.value.id) : ''),
  label: () => entryTitle.value.trim() || tr('제목 없음'),
  read: (slot) => (isDirty.value ? { data: typed(), base: base.value, sent: base.value ? null : sender.pending(slot, values()) } : null),
  ready: () => diaryStore.state.loaded,
  fill(entry, slot) {
    const row = entry.base && diaries.value.find((d) => d.id === entry.base.id)
    if (entry.base && !row) return 'gone'
    // 적던 글이 계정에 이미 있으면 저장된 것이라 최신 글만 연다(IMP-137)
    if (row && row.version !== entry.base.version && savedAlready(row, entry.data)) {
      put(row)
      openedFor = String(route.query.id ?? '')
      return 'saved'
    }
    put(row && { ...row, ...entry.base })
    openedFor = String(route.query.id ?? '')
    entryTitle.value = entry.data.title
    entryDate.value = entry.data.date
    body.value = entry.data.body
    tags.value = entry.data.tags
    tagInput.value = ''
    mood.value = entry.data.mood
    if (entry.sent) sender.restore(slot, entry.sent)
    return true
  },
  clear() {
    // 저장한 뒤 이어 적던 글은 주소에 ID가 없다. 다시 로그인하면 그 글을 찾게 ID는 둔다
    const own = entryId.value
    put(null)
    entryId.value = own
    if (route.query.id != null) openedFor = undefined
  },
})
// 계정 정보가 늦게 오면 새 일기의 손대지 않은 날짜만 옮긴다. 고친 것으로 치지 않게 저장 기준도 함께 옮긴다
followToday(() => (base.value ? null : entryDate.value), (day) => { entryDate.value = day; saved.value = { ...saved.value, date: day } })
// 요일 머리글(일요일부터). 2024-01-07은 일요일이다
const WEEK_HEAD = computed(() => Array.from({ length: 7 }, (_, i) => formatDate(new Date(2024, 0, 7 + i), bodyLocale.value, { weekday: 'short' })))
// 달력과 플래너 항목은 "기록 날짜"를 따른다. 날짜 칸을 비운 동안 달력은 오늘의 달이다
// 화면을 연 채 자정·하루 시작 시각을 넘으면 이번 주 요약의 오늘도 따라 바뀐다. 적던 기록 날짜는 그대로다
watch(useNow(), (ms) => refreshToday(ms), { immediate: true })
const validDate = computed(() => /^\d{4}-\d{2}-\d{2}$/.test(entryDate.value))
const month = computed(() => (validDate.value ? entryDate.value : today.value).slice(0, 7))
const calendar = computed(() => monthCalendar(month.value))
const monthTitle = computed(() => formatDate(new Date(month.value + '-01T12:00:00'), bodyLocale.value, { year: 'numeric', month: 'long' }))
const writtenDates = computed(() => new Set(diaries.value.map((d) => d.date)))
const plannerItems = computed(() => (validDate.value ? eventsOn(events.value, entryDate.value) : []))
const week = computed(() => {
  const { from, to } = presetRange('week', today.value)
  return summarize(diaries.value, from, to, parseTags)
})
// 템플릿은 본문에 넣는 글이라 화면 언어의 글을 넣는다(사용자가 고쳐 저장하는 내용)
async function insertTemplate(text) {
  if (body.value.trim() && body.value !== saved.value.body) {
    if (!(await tbConfirm({
      title: tr('템플릿을 이어서 추가할까요?'),
      description: tr('지금 쓰는 글 뒤에 템플릿이 붙어요. 쓴 내용은 지워지지 않아요.'),
      confirmLabel: tr('이어서 추가'),
    }))) return
    body.value = `${body.value}\n\n${text}`
  } else {
    body.value = text
  }
}

function addTag() {
  tags.value = withPending()
  tagInput.value = ''
}
function removeTag(tag) {
  tags.value = tags.value.filter((t) => t !== tag)
}
/* 사진 첨부 — 파일을 골라 본문에 참조로 남긴다 */
const photos = ref([])
const fileInput = ref(null)
onBeforeUnmount(() => photos.value.forEach(p => URL.revokeObjectURL(p.url)))
function pickPhoto() {
  fileInput.value?.click()
}
function onPhoto(e) {
  const files = [...(e.target.files ?? [])]
  files.forEach((f) => photos.value.push({ name: f.name, url: URL.createObjectURL(f) }))
  e.target.value = ''
}
function removePhoto(i) {
  URL.revokeObjectURL(photos.value[i].url)
  photos.value.splice(i, 1)
}

function linkPlannerItem(title) {
  body.value += `${body.value.endsWith('\n') || !body.value ? '' : '\n'}[참조: ${title}]`
}
</script>

<template>
  <div class="page-tools">
    <span></span>
    <input ref="fileInput" type="file" accept="image/*" multiple hidden @change="onPhoto" />
    <button type="button" class="icon-button" :title="tr('사진 첨부')" :aria-label="tr('사진 첨부')" @click="pickPhoto"><AppIcon name="image" /></button>
    <PageActions><button class="primary" :disabled="!isDirty || !entryTitle.trim() || !entryDate || !!conflict" :aria-busy="saving.state.status === 'saving' ? 'true' : undefined" @click="save">{{ saving.state.status === 'saving' ? tr('저장하는 중') : !entryId || isDirty ? tr('저장하기') : tr('저장됨') }}</button></PageActions>
  </div>
  <StorageNote :mode="diaryMode" />
  <KeptNotice :draft="keptDraft" />
  <p v-if="saving.state.fieldMessage" class="input-field-help" data-state="error" role="alert">{{ saving.state.fieldMessage }}</p>
  <ConflictCompare v-if="conflict" :rows="compareRows" :busy="saving.state.status === 'saving'" @keep-mine="keepMine" @use-latest="useLatest" />
  <SaveStatus :state="saving.state" :mode="diaryMode" @retry="save" />
  <div class="diary">
    <section class="card editor">
      <EditPresence v-if="entryId" :resource="'diary:' + entryId" />
      <div class="form-row"><label>{{ tr('기록 날짜') }}<input type="date" v-model="entryDate" /></label><label>{{ tr('제목') }}<input v-model="entryTitle" :placeholder="tr('오늘의 한 줄')" maxlength="200" /></label></div>
      <p v-if="photos.length" class="form-note">{{ tr('사진은 미리보기 전용이며 저장되지 않습니다.') }}</p>
      <div v-if="photos.length" class="diary-photos">
        <div v-for="(ph, i) in photos" :key="i" class="diary-photo">
          <img :src="ph.url" :alt="ph.name" />
          <button class="person-info" :title="tr('사진 제거')" :aria-label="tr('사진 제거')" @click="removePhoto(i)">×</button>
        </div>
      </div>
      <div class="segmented-tab diary-moods" role="group" :aria-label="tr('기분')">
        <button v-for="m in MOODS" :key="m.code" type="button" :aria-pressed="mood === m.code" @click="mood = m.code">{{ tr(m.label) }}</button>
      </div>

      <div class="filter" role="group" :aria-label="tr('글 틀 넣기')" style="width: fit-content; margin-bottom: 10px">
        <button v-for="t in TEMPLATES" :key="t.label" @click="insertTemplate(tr(t.text))">{{ tr('{name} 삽입', { name: tr(t.label) }) }}</button>
      </div>
      <label>{{ tr('내용 · 태그 · 멘션') }}<TagMentionInput v-model="body" :rows="10" :placeholder="tr('오늘 하루는 어땠나요? #회고 @이름')" /></label>

      <label style="display: block; font-size: 0.8125rem; font-weight: 600; margin-top: 15px">{{ tr('태그') }}</label>
      <div style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px">
        <span class="tag" v-for="t in tags" :key="t">#{{ t }} <button type="button" class="tag-remove" :aria-label="tr('#{name} 태그 빼기', { name: t })" @click="removeTag(t)">×</button></span>
        <input v-model="tagInput" :aria-label="tr('태그 추가')" @keydown.enter.prevent="addTag" :placeholder="tr('태그 입력 후 Enter')" style="border: 1px solid var(--color-hairline); border-radius: var(--radius-sm); padding: 4px 8px; width: 140px; background: var(--color-card)" />
      </div>
      <DayRecords :date="entryDate" />
    </section>
    <aside class="calendar card">
      <h3>{{ monthTitle }}</h3>
      <!-- 달력 칸(.calendar>div)에 섞이지 않게 상태 안내는 section에 담는다 -->
      <section><ListLoadState :store="diaryStore" loading="다이어리를 불러오는 중이에요." failed="다이어리를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요." /></section>
      <div>
        <span v-for="d in WEEK_HEAD" :key="d">{{ d }}</span>
        <span v-for="n in calendar.offset" :key="'blank' + n" aria-hidden="true"></span>
        <span v-for="date in calendar.dates" :key="date" :data-date="date" :class="{ written: writtenDates.has(date) }">{{ Number(date.slice(8)) }}<em v-if="writtenDates.has(date)" class="sr-only">{{ tr('다이어리 있음') }}</em></span>
      </div>
      <h3>{{ tr('이 날의 플래너 항목') }}</h3>
      <!-- 다시 읽기에 성공하면 포커스가 이 section으로 오므로 목록까지 감싼다 -->
      <section>
      <ListLoadState :store="eventStore" loading="일정을 불러오는 중이에요." failed="일정을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요." />
      <template v-if="!listPending(eventStore)">
        <p v-if="plannerItems.length" style="margin-bottom: 6px">{{ tr('항목을 클릭하면 일기에 참조로 삽입돼요') }}</p>
        <p v-else class="empty-state">{{ tr('이 날 플래너 항목이 없어요.') }}</p>
        <button type="button" class="event" v-for="e in plannerItems" :key="e.occurrenceKey" @click="linkPlannerItem(e.title)">
          <time>{{ e.startTime }}</time><i></i><span><b>{{ e.title }}</b><small>{{ e.tag }}</small><small v-if="e.origin === 'demo'" class="sample-label">{{ tr('예시') }}</small></span>
        </button>
      </template>
      </section>
      <h3>{{ tr('이번 주 요약') }}</h3>
      <template v-if="!listPending(diaryStore)">
        <p v-if="!week.days" class="empty-state">{{ tr('이번 주에 쓴 다이어리가 없어요.') }}</p>
        <template v-else>
          <p>{{ tr('쓴 날') }} {{ week.days }}{{ unit('일', week.days) }}</p>
          <p v-if="week.moods.length">{{ tr('기분') }}: <template v-for="(m, i) in week.moods" :key="m.code">{{ i ? ', ' : '' }}{{ tr(m.label) }} {{ m.days }}{{ unit('일', m.days) }}</template></p>
          <p v-if="week.tags.length">{{ tr('태그') }}: <template v-for="(t, i) in week.tags" :key="t.name">{{ i ? ', ' : '' }}#{{ t.name }} {{ t.days }}{{ unit('일', t.days) }}</template></p>
        </template>
      </template>
    </aside>
  </div>
</template>

<style scoped>
/* 쓴 날은 채움색만이 아니라 밑줄과 굵기로도 구분한다 */
.calendar .written { font-weight: 700; text-decoration: underline; }
</style>
