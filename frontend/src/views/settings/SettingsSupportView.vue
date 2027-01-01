<script setup>
// 고객지원. 로그인하면 1:1 문의를 서버(/api/support/tickets)에 남기고 내 문의의 처리 상태와 답변을 본다(PR-10 UF-117).
import OperatorContact from '../../components/OperatorContact.vue'
import KeptNotice from '../../components/KeptNotice.vue'
import { tr } from '../../store/locale'
import { computed, reactive, ref, watch } from 'vue'
import { session } from '../../features/auth/session.js'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { useKeptDraft } from '../../features/records/useKeptDraft.mjs'
import { radioKeys } from '../../utils/radioKeys.mjs'
import { FAQ } from '../../features/support/faq.mjs'
import { TICKET_CATEGORIES, categoryLabel, createSupportClient, emptyDraft, statusLabel, statusOf } from '../../features/support/tickets.mjs'

// FAQ 열림은 이 화면 안에서만 기억하고 저장하지 않는다(여러 개 동시에 열 수 있다)
const openFaq = reactive({})
const client = createSupportClient({ request: apiRequest })
const signedIn = computed(() => Boolean(session.userId))
const tickets = ref([])
const load = ref({ state: 'idle', message: '' })
async function reload() {
  if (!signedIn.value) { tickets.value = []; return }
  load.value = { state: 'loading', message: '' }
  try {
    tickets.value = await client.mine()
    load.value = { state: 'ready', message: '' }
  } catch {
    load.value = { state: 'error', message: '내 문의를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.' }
  }
}
watch(() => session.userId, reload, { immediate: true })

const writing = ref(false)
const draft = ref(emptyDraft())
const current = computed(() => TICKET_CATEGORIES.find((c) => c.id === draft.value.category) ?? TICKET_CATEGORIES[0])
const send = ref({ state: 'idle', message: '' })
const canSend = computed(() => draft.value.title.trim() && draft.value.body.trim() && send.value.state !== 'saving')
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
    draft.value = { ...data }
    writing.value = true
    return true
  },
  clear: clearForm,
  guard: true,
})
async function submit() {
  if (!canSend.value) return
  send.value = { state: 'saving', message: '' }
  const sent = JSON.stringify(draft.value)
  try {
    await keptDraft.send(() => client.create(draft.value))
    // 답을 기다리는 사이 다시 채워 더 고친 글은 남긴다
    if (JSON.stringify(draft.value) === sent) clearForm()
    send.value = { state: 'saved', message: '문의를 보냈어요. 답변이 오면 아래 목록에서 볼 수 있어요.' }
    await reload()
  } catch (error) {
    send.value = { state: 'failed', message: error?.timeout ? error.message : error?.status === 400 ? '보내지 못했어요. 제목은 200자, 내용은 20,000자까지 쓸 수 있어요.' : '문의를 보내지 못했어요. 쓴 내용은 그대로 두었으니 다시 시도해 주세요.' }
    // 시간 초과는 접수됐을 수 있어 내 문의를 다시 읽어 확인하게 한다. 쓴 내용은 남긴다
    if (error?.timeout) await reload()
  }
}
const sorted = computed(() => [...tickets.value].sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? ''))))
const dateOf = (ticket) => String(ticket.createdAt ?? '').slice(0, 10)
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
        <p class="form-note">{{ tr('문의 내용은 운영 관리자만 볼 수 있어요. 비밀번호나 결제 카드 번호는 적지 마세요.') }}</p>
        <div class="support-actions">
          <button type="button" class="button-secondary" @click="writing = false">{{ tr('취소') }}</button>
          <button type="submit" class="primary" :disabled="!canSend" :aria-busy="send.state === 'saving' ? 'true' : undefined">{{ send.state === 'saving' ? tr('보내는 중') : tr('문의 보내기') }}</button>
        </div>
      </form>
      <p v-if="send.message" class="input-field-help" role="status" :data-state="send.state === 'failed' ? 'error' : 'success'">{{ tr(send.message) }}</p>

      <h3 class="support-subhead">{{ tr('내 문의') }}</h3>
      <p v-if="load.state === 'loading'" class="input-field-help" role="status">{{ tr('내 문의를 불러오는 중이에요.') }}</p>
      <div v-else-if="load.state === 'error'" class="empty-state" role="status"><p>{{ tr(load.message) }}</p><button type="button" class="button-secondary" @click="reload">{{ tr('다시 시도') }}</button></div>
      <p v-else-if="!sorted.length" class="empty-state">{{ tr('아직 남긴 문의가 없어요. 궁금한 점이 있으면 문의하기를 눌러 남겨 주세요.') }}</p>
      <ul v-else class="support-list">
        <li v-for="ticket in sorted" :key="ticket.id">
          <div class="support-row"><b>{{ ticket.title }}</b><span class="support-tags"><span class="tag tag-type">{{ tr(categoryLabel(ticket)) }}</span><span class="tag" :data-status="statusOf(ticket)">{{ tr(statusLabel(ticket)) }}</span></span></div>
          <p class="input-field-help"><span class="figure">{{ dateOf(ticket) }}</span> {{ tr('접수') }}</p>
          <p class="support-body">{{ ticket.body }}</p>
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
</style>
