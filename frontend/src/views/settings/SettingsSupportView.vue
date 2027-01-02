<script setup>
// 고객지원. 로그인하면 1:1 문의를 서버(/api/support/tickets)에 남기고 내 문의의 처리 상태와 답변을 본다(PR-10 UF-117).
import OperatorContact from '../../components/OperatorContact.vue'
import KeptNotice from '../../components/KeptNotice.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import { tr } from '../../store/locale'
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { session } from '../../features/auth/session.js'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { useKeptDraft } from '../../features/records/useKeptDraft.mjs'
import { listFocus } from '../../composables/useOverlayFocus.js'
import { radioKeys } from '../../utils/radioKeys.mjs'
import { FAQ } from '../../features/support/faq.mjs'
import { TICKET_CATEGORIES, bugInfo, categoryLabel, createSupportClient, dayOf, emptyDraft, stageLabel, statusLabel, statusOf } from '../../features/support/tickets.mjs'
import { lastScreen } from '../../features/support/lastScreen.mjs'
import { MAX_SCREENSHOTS, prepareScreenshot } from '../../features/support/screenshots.mjs'
import { onDesktop } from '../../features/auth/appSession.js'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'

// FAQ 열림은 이 화면 안에서만 기억하고 저장하지 않는다(여러 개 동시에 열 수 있다)
const openFaq = reactive({})
const client = createSupportClient({ request: apiRequest })
const signedIn = computed(() => Boolean(session.userId))
const tickets = ref([])
const load = ref({ state: 'idle', message: '' })
// 겹친 읽기는 마지막 것만 쓴다
let turn = 0
async function reload() {
  const mine = ++turn
  if (!signedIn.value) { tickets.value = []; return }
  load.value = { state: 'loading', message: '' }
  try {
    const rows = await client.mine()
    if (mine !== turn) return
    tickets.value = rows
    load.value = { state: 'ready', message: '' }
  } catch {
    if (mine !== turn) return
    load.value = { state: 'error', message: '내 문의를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.' }
  }
}
watch(() => session.userId, reload, { immediate: true })
async function retry() {
  const refocus = listFocus('.support-retry', '#support-mine')
  await reload()
  await refocus()
}

const writing = ref(false)
const draft = ref(emptyDraft())
const current = computed(() => TICKET_CATEGORIES.find((c) => c.id === draft.value.category) ?? TICKET_CATEGORIES[0])
const send = ref({ state: 'idle', message: '' })
// 답을 기다리는 전송의 번호. 안내 글(send)을 지워도 남아 같은 문의를 두 번 보내지 않는다
const pending = ref(null)
let sends = 0
const sending = computed(() => pending.value !== null)
const canSend = computed(() => draft.value.title.trim() && draft.value.body.trim() && !sending.value && !preparing.value)

// 버그 제보에 함께 보내는 정보. 화면에 보인 것과 보내는 것이 같게 한 값을 같이 쓴다
const platform = ref(onDesktop ? 'desktop' : 'web')
import('@capacitor/core').then(({ Capacitor }) => { if (Capacitor.getPlatform() !== 'web') platform.value = Capacitor.getPlatform() }).catch(() => {})
const sizeNow = () => (globalThis.innerWidth ? `${Math.round(globalThis.innerWidth)}x${Math.round(globalThis.innerHeight)}` : '')
const viewport = ref(sizeNow())
const resized = () => { viewport.value = sizeNow() }
globalThis.window?.addEventListener?.('resize', resized)
const info = computed(() => bugInfo({ screen: lastScreen(session.userId), appVersion: import.meta.env.VITE_APP_VERSION ?? '', platform: platform.value, viewport: viewport.value, userAgent: globalThis.navigator?.userAgent }))

// 고른 스크린샷은 이 화면 메모리에만 있고 만료 때 보관하지 않는다
const shots = ref([])
const preparing = ref(false)
const shotError = ref('')
let batch = 0
function dropShots() {
  batch += 1
  for (const shot of shots.value) URL.revokeObjectURL(shot.url)
  shots.value = []
  preparing.value = false
  shotError.value = ''
}
watch(() => session.userId, () => { dropShots(); pending.value = null; send.value = { state: 'idle', message: '' }; listMessage.value = null }, { flush: 'sync' })
onBeforeUnmount(() => { dropShots(); globalThis.window?.removeEventListener?.('resize', resized) })
async function pick(event) {
  const files = [...event.target.files]
  // 같은 파일을 다시 고를 수 있게 비운다
  event.target.value = ''
  const mine = batch
  shotError.value = files.length > MAX_SCREENSHOTS - shots.value.length ? '스크린샷은 3장까지 붙일 수 있어요.' : ''
  preparing.value = true
  for (const file of files.slice(0, MAX_SCREENSHOTS - shots.value.length)) {
    try {
      const shot = await prepareScreenshot(file)
      // 그사이 계정이 바뀌었거나 화면을 떠났으면 버린다
      if (mine !== batch) return URL.revokeObjectURL(shot.url)
      shots.value = [...shots.value, shot]
    } catch (error) {
      if (mine !== batch) return
      shotError.value = error.message
    }
  }
  preparing.value = false
  await nextTick()
  // 준비하는 동안 파일 칸이 비활성이라 빠진 키보드 포커스를 돌려놓는다
  if (globalThis.document && document.activeElement === document.body) document.getElementById('support-shots')?.focus()
}
async function removeShot(index) {
  URL.revokeObjectURL(shots.value[index].url)
  shots.value = shots.value.filter((_, at) => at !== index)
  shotError.value = ''
  await nextTick()
  const next = globalThis.document?.querySelectorAll('.shot-remove')[index] ?? globalThis.document?.getElementById('support-shots')
  next?.focus()
}

const listMessage = ref(null)
async function removeScreenshots(ticket) {
  const owner = session.userId
  const refocus = listFocus('.ticket-shots-delete', '#support-mine')
  const agreed = await tbConfirm({ tone: 'destructive', title: tr('스크린샷을 지울까요?'), description: tr('이 문의에 붙인 스크린샷을 모두 지워요. 되돌릴 수 없어요.'), confirmLabel: tr('지우기') })
  if (!agreed || owner !== session.userId) return
  try {
    await client.removeScreenshots(ticket.id)
    if (owner !== session.userId) return
    listMessage.value = { failed: false, text: '스크린샷을 지웠어요.' }
    await reload()
    await refocus()
  } catch {
    if (owner !== session.userId) return
    listMessage.value = { failed: true, text: '스크린샷을 지우지 못했어요. 잠시 뒤에 다시 시도해 주세요.' }
  }
}
function clearForm() {
  draft.value = emptyDraft()
  writing.value = false
}
// 로그인이 만료되면 쓰던 문의를 보관했다가 같은 계정으로 다시 로그인하면 채운다(DEC-341~343)
const keptDraft = useKeptDraft('support', {
  id: () => (writing.value ? null : undefined),
  path: () => '/settings/support',
  label: () => draft.value.title.trim() || tr('제목 없음'),
  read: () => (draft.value.title || draft.value.body ? { data: { ...draft.value } } : null),
  fill({ data }) {
    draft.value = { ...emptyDraft(), ...data }
    writing.value = true
    return true
  },
  clear: clearForm,
  guard: true,
})
/** 보내지 못한 이유. 그림이 있을 때만 나오는 상태 코드는 따로 말한다. */
function failure(error, withShots) {
  if (error?.timeout) return error.message
  if (error?.status === 413) return '파일이 너무 커요. 더 작은 그림을 골라 주세요.'
  // 그림 한도와 상태 코드가 같아 서버 안내의 앞부분으로 가린다(SupportScreenshots.checkDailyTickets)
  if (error?.status === 429 && error.message?.startsWith('문의는 24시간에')) return '문의는 24시간에 20건까지 보낼 수 있어요. 쓴 내용은 그대로 두었으니 나중에 다시 보내 주세요.'
  if (withShots && error?.status === 429) return '지금은 스크린샷을 더 보낼 수 없어요. 잠시 뒤에 다시 시도하거나 그림을 빼고 보내 주세요. 24시간에 10장까지 보낼 수 있어요.'
  if (withShots && error?.status === 503) return '지금 그림을 처리하는 요청이 많아요. 잠시 뒤에 다시 보내 주세요.'
  if (error?.status === 400) return withShots ? '보내지 못했어요. 그림과 내용을 확인해 주세요. 제목은 200자, 내용은 20,000자까지 쓸 수 있어요.' : '보내지 못했어요. 제목은 200자, 내용은 20,000자까지 쓸 수 있어요.'
  return '문의를 보내지 못했어요. 쓴 내용은 그대로 두었으니 다시 시도해 주세요.'
}
async function submit() {
  if (!canSend.value) return
  const owner = session.userId, bug = draft.value.category === 'BUG'
  const files = bug ? shots.value.map((shot) => shot.blob) : []
  const extra = { info: bug && draft.value.includeInfo ? info.value : {}, files }
  send.value = { state: 'saving', message: '' }
  const sent = JSON.stringify(draft.value)
  try {
    const mine = pending.value = ++sends
    try {
      await keptDraft.send(() => client.create(draft.value, extra))
    } finally {
      if (pending.value === mine) pending.value = null
    }
    // 그사이 계정이 바뀌었으면 앞 계정의 결과를 새 화면에 적지 않는다
    if (owner !== session.userId) return
    // 답을 기다리는 사이 다시 채워 더 고친 글은 남긴다
    const cleared = JSON.stringify(draft.value) === sent
    if (cleared) clearForm()
    if (cleared || files.length) dropShots()
    send.value = { state: 'saved', message: '문의를 보냈어요. 답변이 오면 아래 목록에서 볼 수 있어요.' }
    await reload()
  } catch (error) {
    if (owner !== session.userId) return
    send.value = { state: 'failed', message: failure(error, files.length > 0) }
    // 시간 초과는 접수됐을 수 있어 내 문의를 다시 읽어 확인하게 한다. 쓴 내용은 남긴다
    if (error?.timeout) await reload()
  }
}
const sorted = computed(() => [...tickets.value].sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''))))
</script>

<template>
  <section class="card setting-content">
    <h2>{{ tr('고객지원') }}</h2>
    <div class="section-label">{{ tr('자주 묻는 질문') }}</div>
    <div class="faq-list">
      <div v-for="item in FAQ" :key="item.id" class="faq-item">
        <button type="button" class="faq-q" :id="`faq-q-${item.id}`" :aria-expanded="!!openFaq[item.id]" :aria-controls="`faq-a-${item.id}`" @click="openFaq[item.id] = !openFaq[item.id]">
          <b>{{ tr(item.question) }}</b><span class="faq-mark" aria-hidden="true">{{ openFaq[item.id] ? '−' : '+' }}</span>
        </button>
        <div :id="`faq-a-${item.id}`" role="region" :aria-labelledby="`faq-q-${item.id}`" :hidden="!openFaq[item.id]"><p class="faq-a">{{ tr(item.answer) }}</p></div>
      </div>
    </div>

    <div class="section-label" id="support-inquiry">{{ tr('1:1 문의') }}</div>
    <template v-if="!signedIn">
      <p class="form-note">{{ tr('1:1 문의는 로그인한 계정으로 남기고, 답변도 그 계정에서 확인해요.') }}</p>
      <router-link class="button-secondary" to="/auth/login">{{ tr('로그인') }}</router-link>
    </template>
    <template v-else>
      <button v-if="!writing" type="button" class="button-secondary" @click="writing = true; send = { state: 'idle', message: '' }">{{ tr('문의하기') }}</button>
      <form v-else class="support-form" aria-labelledby="support-inquiry" @submit.prevent="submit">
        <KeptNotice :draft="keptDraft" />
        <div class="section-label">{{ tr('문의 유형') }}</div>
        <div class="policy-row type-row" role="radiogroup" :aria-label="tr('문의 유형')" @keydown="radioKeys">
          <button
            v-for="c in TICKET_CATEGORIES"
            :key="c.id"
            type="button"
            role="radio"
            :aria-checked="draft.category === c.id"
            :tabindex="draft.category === c.id ? 0 : -1"
            :class="{ selected: draft.category === c.id }"
            @click="draft.category = c.id"
          >
            <b>{{ tr(c.label) }}</b>
          </button>
        </div>
        <label>{{ tr('제목') }}<input v-model="draft.title" maxlength="200" required /></label>
        <label>{{ tr('내용') }}<textarea v-model="draft.body" rows="5" maxlength="20000" required :placeholder="tr(current.placeholder)" aria-describedby="support-body-hint"></textarea></label>
        <p id="support-body-hint" class="input-field-help">{{ tr(current.hint) }}</p>
        <template v-if="draft.category === 'BUG'">
          <div class="bug-info">
            <div class="bug-info-head">
              <b id="bug-info-title">{{ tr('함께 보내는 정보') }}</b>
              <button type="button" role="switch" class="toggle" aria-labelledby="bug-info-title" :aria-checked="draft.includeInfo" :class="{ on: draft.includeInfo }" @click="draft.includeInfo = !draft.includeInfo"><em></em></button>
            </div>
            <dl v-if="draft.includeInfo">
              <dt>{{ tr('직전 화면') }}</dt><dd>{{ info.screen ?? tr('알 수 없음') }}</dd>
              <template v-if="info.appVersion"><dt>{{ tr('앱 버전') }}</dt><dd>{{ info.appVersion }}</dd></template>
              <dt>{{ tr('기기') }}</dt><dd>{{ [info.platform, info.viewport].filter(Boolean).join(' · ') }}</dd>
              <template v-if="info.userAgent"><dt>{{ tr('브라우저') }}</dt><dd>{{ info.userAgent }}</dd></template>
            </dl>
            <p v-else class="form-note">{{ tr('이 정보는 보내지 않아요') }}</p>
          </div>
          <label for="support-shots">{{ tr('스크린샷 (선택, 최대 3장)') }}<input id="support-shots" class="shot-input" type="file" accept="image/png,image/jpeg,image/webp" multiple :disabled="preparing || sending" aria-describedby="support-shots-note" @change="pick" /></label>
          <div id="support-shots-note">
            <p class="form-note">{{ tr('일기·돈·업무·대화나 다른 사람 정보가 보이면 가리거나 빼 주세요') }}</p>
            <p class="form-note">{{ tr('스크린샷은 운영 관리자만 볼 수 있고, 답변 후 90일(최대 180일) 뒤 지워져요') }}</p>
          </div>
          <p v-if="preparing" class="input-field-help" role="status">{{ tr('이미지를 준비하는 중이에요') }}</p>
          <p v-if="shotError" class="input-field-help" role="alert" data-state="error">{{ tr(shotError) }}</p>
          <ul v-if="shots.length" class="shot-list">
            <li v-for="(shot, index) in shots" :key="shot.url">
              <img :src="shot.url" :alt="tr('스크린샷 {n}', { n: index + 1 })" />
              <button type="button" class="button-secondary shot-remove" :aria-label="tr('스크린샷 {n} 빼기', { n: index + 1 })" :disabled="sending" @click="removeShot(index)">×</button>
            </li>
          </ul>
        </template>
        <p class="form-note">{{ tr('문의 내용은 운영 관리자만 볼 수 있어요. 비밀번호나 결제 카드 번호는 적지 마세요.') }}</p>
        <div class="support-actions">
          <button type="button" class="button-secondary" @click="writing = false">{{ tr('취소') }}</button>
          <TbButton type="submit" variant="primary" :loading="sending" :disabled="!sending && !canSend">{{ sending ? tr('보내는 중') : tr('문의 보내기') }}</TbButton>
        </div>
      </form>
      <p v-if="send.message" class="input-field-help" role="status" :data-state="send.state === 'failed' ? 'error' : 'success'">{{ tr(send.message) }}</p>

      <h3 id="support-mine" class="support-subhead" tabindex="-1">{{ tr('내 문의') }}</h3>
      <p v-if="listMessage" class="input-field-help" role="status" :data-state="listMessage.failed ? 'error' : 'success'">{{ tr(listMessage.text) }}</p>
      <p v-if="load.state === 'loading'" class="input-field-help" role="status">{{ tr('내 문의를 불러오는 중이에요.') }}</p>
      <div v-else-if="load.state === 'error'" class="empty-state" role="status"><p>{{ tr(load.message) }}</p><button type="button" class="button-secondary support-retry" @click="retry">{{ tr('다시 시도') }}</button></div>
      <p v-else-if="!sorted.length" class="empty-state">{{ tr('아직 남긴 문의가 없어요. 궁금한 점이 있으면 문의하기를 눌러 남겨 주세요.') }}</p>
      <ul v-else class="support-list">
        <li v-for="ticket in sorted" :key="ticket.id">
          <div class="support-row"><b>{{ ticket.title }}</b><span class="support-tags"><span class="tag tag-type">{{ tr(categoryLabel(ticket)) }}</span><span class="tag" :data-status="statusOf(ticket)">{{ tr(statusLabel(ticket)) }}</span><span v-if="stageLabel(ticket)" class="tag">{{ tr(stageLabel(ticket)) }}</span></span></div>
          <p class="input-field-help"><span class="figure">{{ dayOf(ticket.createdAt) }}</span> {{ tr('접수') }}</p>
          <p class="support-body">{{ ticket.body }}</p>
          <p v-if="ticket.screenshotCount" class="support-shots">
            <span class="input-field-help">{{ tr('스크린샷 {n}장', { n: ticket.screenshotCount }) }}</span>
            <button type="button" class="button-secondary ticket-shots-delete" @click="removeScreenshots(ticket)">{{ tr('스크린샷 지우기') }}</button>
          </p>
          <div v-if="ticket.reply" class="support-reply"><b>{{ tr('답변') }}</b><p>{{ ticket.reply }}</p></div>
        </li>
      </ul>
    </template>
    <div class="section-label">{{ tr('운영자 연락처') }}</div>
    <OperatorContact />
    <RouterLink class="trow" to="/legal"><b>{{ tr('이용약관 및 개인정보처리방침') }}</b><span aria-hidden="true">›</span></RouterLink>
  </section>
</template>

<style scoped>
.faq-item { border-bottom: 1px solid var(--color-hairline); }
.faq-item:last-child { border-bottom: 0; }
.faq-q { display: flex; align-items: center; justify-content: space-between; gap: var(--space-md); width: 100%; min-height: 44px; padding: var(--space-sm) 0; text-align: left; }
.faq-q b { font-size: var(--type-body-sm-size); font-weight: 600; }
.faq-mark { flex: none; min-width: 1.5em; text-align: center; }
.faq-a { margin: 0 0 var(--space-md); color: var(--color-body); font-size: var(--type-body-sm-size); overflow-wrap: anywhere; }
.support-form { display: grid; gap: var(--space-sm); }
.support-form .section-label { margin: 0; }
/* 760px 이하는 공용 .policy-row의 한 열을 쓴다(세 열이면 영어 "Improvement"가 단어 중간에서 끊김) */
.type-row { margin-top: 0; }
@media (min-width: 840px) { .type-row { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
.type-row button { min-height: 44px; text-align: center; }
.support-tags { display: inline-flex; flex-wrap: wrap; gap: var(--space-xs); }
/* 유형 이름표는 윤곽선으로 상태 이름표(채움)와 모양을 달리해 색 없이도 구분한다 */
.tag-type { background: transparent; border: 1px solid var(--color-control-border); }
.support-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: var(--space-sm); }
.support-subhead { margin: var(--space-lg) 0 var(--space-sm); font-size: var(--type-body-size); }
.support-list { display: grid; gap: 0; margin: 0 0 var(--space-lg); padding: 0; list-style: none; }
.support-list li { display: grid; gap: var(--space-xs); padding: var(--space-md) 0; border-top: 1px solid var(--color-hairline); }
.support-list li:first-child { border-top: 0; }
.support-row { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-sm); }
.support-row b { overflow-wrap: anywhere; }
.support-list p { margin: 0; }
.support-body { white-space: pre-wrap; overflow-wrap: anywhere; color: var(--color-body); }
.support-reply { padding: var(--space-sm) var(--space-md); border-left: 3px solid var(--color-accent); background: var(--color-surface); border-radius: var(--radius-sm); }
.support-reply p { margin: var(--space-xs) 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.figure { font-size: var(--type-time-size); font-variant-numeric: tabular-nums; }
.bug-info { display: grid; gap: var(--space-xs); padding: var(--space-sm) var(--space-md); border: 1px solid var(--color-hairline); border-radius: var(--radius-sm); }
.bug-info-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-sm); }
.bug-info-head .toggle { flex: none; }
.bug-info dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: var(--space-xs) var(--space-md); margin: 0; font-size: var(--type-body-sm-size); }
.bug-info dt { color: var(--color-muted); }
.bug-info dd { margin: 0; overflow-wrap: anywhere; }
.bug-info p, #support-shots-note p { margin: 0; }
.shot-input { min-height: var(--hit-min); max-width: 100%; }
.shot-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(120px, 100%), 1fr)); gap: var(--space-sm); margin: 0; padding: 0; list-style: none; }
.shot-list li { display: grid; gap: var(--space-xs); }
.shot-list img { width: 100%; aspect-ratio: 4 / 3; object-fit: contain; border: 1px solid var(--color-hairline); border-radius: var(--radius-sm); }
.shot-remove { min-height: var(--hit-min); }
.support-shots { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-sm); }
@media (max-width: 599.98px) { .bug-info dl { grid-template-columns: minmax(0, 1fr); } .support-actions > button { width: 100%; } }
</style>
