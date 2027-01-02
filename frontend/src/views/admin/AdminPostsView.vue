<script setup>
// 새 글 확인. 커뮤니티(비공개 포함)와 선배의 새 글을 새것부터 보고 확인한 뒤 지운다. 권한과 규칙은 서버가 확인하고, 본문은 이 화면에만 둔다.
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { adminRequest } from '../../features/admin/admin.js'
import { adminErrorText } from '../../features/admin/adminClient.mjs'
import { createPostsClient } from '../../features/admin/postsClient.mjs'
import { formatDate } from '../../features/i18n/locale.mjs'
import { localeState, tr } from '../../store/locale'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import TbBadge from '../../design-system/components/TbBadge.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import TbTabs from '../../design-system/components/TbTabs.vue'
import AdminSanctionDialog from './AdminSanctionDialog.vue'

const client = createPostsClient({ request: adminRequest })
const tab = ref('community')
const page = ref(0)
const data = ref({ items: [], total: 0, size: 20 })
const status = ref('loading')
const loadError = ref('')
const actionError = ref('')
const busy = ref('')
const sanctioning = ref(null) // 제재할 사람 { userId, name }
const notice = ref('')
const opened = ref({})
const heading = ref(null)
const pages = computed(() => Math.max(1, Math.ceil(data.value.total / data.value.size)))
const panel = computed(() => `panel-${tab.value}`)

let latest = 0
async function load({ quiet = false } = {}) {
  const ticket = ++latest
  if (!quiet) status.value = 'loading'
  try {
    const found = await client.list(tab.value, page.value)
    if (ticket !== latest) return
    // 마지막 쪽을 다 지웠으면 앞쪽을 읽는다
    if (!found.items.length && page.value > 0) { page.value -= 1; return load({ quiet }) }
    data.value = found
    status.value = 'ready'
  } catch (error) {
    if (ticket !== latest) return
    loadError.value = adminErrorText(error)
    status.value = 'error'
  }
}
onMounted(load)
watch(tab, () => { page.value = 0; actionError.value = notice.value = ''; load() })
async function turn(step) {
  if (busy.value) return
  const kind = tab.value
  actionError.value = notice.value = ''
  busy.value = 'page'
  page.value += step
  await load({ quiet: true })
  busy.value = ''
  await nextTick()
  if (tab.value === kind) (document.querySelector(`[data-row="${data.value.items[0]?.id}"] button`) || heading.value)?.focus()
}
const refresh = () => { actionError.value = notice.value = ''; load() }

const OWN_REPORT = '내 글의 신고는 직접 처리할 수 없어요.'
async function remove(row, index) {
  if (busy.value) return
  const kind = tab.value
  const description = kind === 'community' ? '이 글을 지울까요? 댓글과 좋아요도 함께 없어지고 되돌릴 수 없어요.' : '이 선배 글을 숨길까요? 답변도 안 보이고 되돌릴 수 없어요.'
  if (!(await tbConfirm({ tone: 'destructive', title: tr('지우기'), description: tr(description), confirmLabel: tr('지우기') }))) return
  busy.value = row.id
  actionError.value = notice.value = ''
  // 숨긴 선배 글은 그 자리에 남아, 지금 줄이 아니라 뒤에 있던 줄을 찾는다
  const after = data.value.items.slice(index + 1).map((item) => item.id)
  try {
    await client.remove(kind, row)
  } catch (error) {
    if (error.status === 404) actionError.value = '이미 지워진 글이에요'
    else if (error.status === 409) actionError.value = error.message === OWN_REPORT ? OWN_REPORT : '내용이 바뀌었어요'
    else { actionError.value = adminErrorText(error); busy.value = ''; return }
  }
  await load({ quiet: true })
  busy.value = ''
  // 다음 줄의 첫 단추, 줄이 없으면 목록 제목으로 포커스를 옮긴다
  await nextTick()
  const next = after.map((id) => document.querySelector(`[data-row="${id}"] button`)).find(Boolean)
  ;(next || heading.value)?.focus()
}

function sanctioned() {
  sanctioning.value = null
  actionError.value = ''
  notice.value = '제재했어요. 대상에게 알림이 가요.'
}

const long = (body) => String(body ?? '').length > 120 || String(body ?? '').split('\n').length > 3
const where = (row) => tab.value === 'community'
  ? `${row.communityTitle ?? ''}${row.visibility === 'private' ? `(${tr('비공개')})` : ''} · ${row.authorName ?? ''}`
  : `${tr(row.kind === 'TIP' ? '선배 팁' : '선배 질문')} · ${row.anonymous ? tr('익명') : row.authorName ?? ''}`
const when = (value) => formatDate(value, localeState.locale, { dateStyle: 'medium', timeStyle: 'short' })
</script>

<template>
  <div class="admin-page-head">
    <div><h2 ref="heading" tabindex="-1">{{ tr('새 글 확인') }}</h2><p>{{ tr('커뮤니티와 선배에 새로 올라온 글을 확인해요') }}</p></div>
    <TbButton @click="refresh">{{ tr('새로고침') }}</TbButton>
  </div>

  <TbTabs v-model="tab" :label="tr('글 종류')" :tabs="[{ id: 'community', label: tr('커뮤니티') }, { id: 'mentor', label: tr('선배') }]">
    <template #[panel]>
      <p v-if="actionError" class="post-error" role="alert">{{ tr(actionError) }}</p>
      <p v-if="notice" role="status">{{ tr(notice) }}</p>
      <TbStateView v-if="status === 'loading'" state="loading" :title="tr('새 글을 불러오는 중이에요')" />
      <TbStateView v-else-if="status === 'error'" state="error" :title="tr(loadError)" :action="{ label: tr('다시 시도'), onClick: refresh }" />
      <TbStateView v-else-if="!data.items.length" state="empty" :title="tr('새 글이 없어요')" />
      <template v-else>
        <div class="card list">
          <div class="list-head admin-post-row" aria-hidden="true"><span>{{ tr('글') }}</span><span>{{ tr('곳 · 작성자') }}</span><span>{{ tr('올린 때') }}</span><span>{{ tr('처리') }}</span></div>
          <ul class="post-list">
            <li v-for="(row, index) in data.items" :key="row.id" class="row admin-post-row" :data-row="row.id">
              <div class="post-text">
                <strong v-if="row.title">{{ row.title }}</strong>
                <p :id="'post-body-' + row.id" :class="{ clamped: long(row.body) && !opened[row.id] }">{{ row.body }}</p>
                <TbButton v-if="long(row.body)" variant="ghost" :aria-expanded="Boolean(opened[row.id])" :aria-controls="'post-body-' + row.id" :disabled="busy === row.id" @click="opened[row.id] = !opened[row.id]">{{ tr(opened[row.id] ? '접기' : '전체 보기') }}</TbButton>
                <div class="post-tags">
                  <TbBadge v-if="row.hiddenAt" variant="status" tone="warning" :label="tr('가림')" />
                  <TbBadge v-if="row.status === 'HIDDEN'" variant="status" tone="neutral" :label="tr('숨김')" />
                  <TbBadge v-if="row.pendingReports" variant="status" tone="danger" :label="tr('신고 {n}', { n: row.pendingReports })" />
                </div>
              </div>
              <span>{{ where(row) }}</span>
              <span>{{ when(row.createdAt) }}</span>
              <span class="post-actions">
                <!-- 익명 선배 글에는 작성자 칸이 없다 -->
                <TbButton v-if="row.authorId" :aria-label="tr('{n}번째 글의 작성자 제재', { n: index + 1 })" :disabled="Boolean(busy)" @click="sanctioning = { userId: row.authorId, name: row.authorName || tr('계정 {id}', { id: row.authorId.slice(0, 8) }) }">{{ tr('작성자 제재') }}</TbButton>
                <TbButton v-if="row.status !== 'HIDDEN'" variant="destructive" :aria-label="tr('{n}번째 글 지우기', { n: index + 1 })" :loading="busy === row.id" :disabled="Boolean(busy)" @click="remove(row, index)">{{ tr('지우기') }}</TbButton>
              </span>
            </li>
          </ul>
        </div>
        <div v-if="pages > 1" class="post-pages">
          <TbButton :disabled="page === 0 || Boolean(busy)" @click="turn(-1)">{{ tr('이전 쪽') }}</TbButton>
          <span role="status">{{ page + 1 }} / {{ pages }}</span>
          <TbButton :disabled="page + 1 >= pages || Boolean(busy)" @click="turn(1)">{{ tr('다음 쪽') }}</TbButton>
        </div>
      </template>
    </template>
  </TbTabs>
  <AdminSanctionDialog v-if="sanctioning" :target="sanctioning" @close="sanctioning = null" @done="sanctioned" />
</template>

<style scoped>
.admin-post-row { grid-template-columns: minmax(0, 2.4fr) minmax(0, 1.2fr) minmax(0, .9fr) minmax(0, 1fr); }
.post-list { list-style: none; margin: 0; padding: 0; }
.post-list .row { padding-block: var(--sp-12); overflow-wrap: anywhere; }
.post-text { display: grid; gap: var(--sp-4); justify-items: start; min-width: 0; }
.post-text p { margin: 0; white-space: pre-wrap; }
.post-text p.clamped { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
.post-tags, .post-actions { display: flex; flex-wrap: wrap; gap: var(--sp-8); }
.post-error { color: var(--c-danger); }
.post-pages { display: flex; gap: var(--sp-12); align-items: center; justify-content: center; margin-top: var(--sp-12); }
</style>
