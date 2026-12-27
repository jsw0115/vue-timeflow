<script setup>
import AppIcon from '../../components/icons/AppIcon.vue'
import { bodyLocale, tr } from '../../store/locale'
import { categoryText } from '../../store/categories'
import { formatDate } from '../../features/i18n/locale.mjs'
// 날짜 이름은 저장소가 한국어로 만든다("12월 10일"). 다른 언어는 ISO 날짜로 다시 만든다
const shownDate = (d) => (bodyLocale.value === 'ko' || !d.isoDate ? tr(d.date) : formatDate(d.isoDate + 'T00:00:00', bodyLocale.value, { month: 'short', day: 'numeric' }))

import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { openPostComposer } from '../../store/appState'
import ListFilterBar from '../../components/ListFilterBar.vue'
import { ddays, isPast, togglePin, removeDday, notifyLabel, ddayNotice, ddayStore } from '../../store/ddays'
import { ddayText } from '../../features/records/dayBoundary.mjs'
import ListLoadState from '../../components/ListLoadState.vue'
import { listPending } from '../../features/records/listLoadState.mjs'
import { saveFailureMessage } from '../../features/records/saveState.mjs'
import StorageNote from '../../components/StorageNote.vue'
import PageActions from '../../components/PageActions.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import { deleteScopeText } from '../../features/records/deleteNotice.mjs'
const ddayMode = ddayStore.mode

/**
 * D-Day 관리 — 목록 화면(/dday)과 같은 ddays 스토어를 쓴다.
 * 이쪽은 표 형태로 한눈에 보고 일괄 정리하는 용도다.
 */
const router = useRouter()
const query = ref('')
const filters = ref({ scope: '전체', category: '전체' })
const FILTER_GROUPS = computed(() => [
  {
    id: 'scope',
    all: '전체',
    options: [
      { value: '전체', label: '전체' },
      { value: '예정', label: '예정' },
      { value: '지남', label: '지남' },
      { value: '고정', label: '고정됨' },
    ],
  },
  {
    id: 'category',
    all: '전체',
    options: [{ value: '전체', label: '분류 전체' }, ...[...new Set(ddays.value.map((d) => d.category).filter(Boolean))].map((c) => ({ value: c, label: categoryText(c), translated: true }))],
  },
])

const visible = computed(() => {
  const k = query.value.trim()
  return ddays.value.filter((d) => {
    if (filters.value.scope === '예정' && isPast(ddayText(d))) return false
    if (filters.value.scope === '지남' && !isPast(ddayText(d))) return false
    if (filters.value.scope === '고정' && !d.pinned) return false
    if (filters.value.category !== '전체' && d.category !== filters.value.category) return false
    if (k && !d.title.includes(k) && !d.category.includes(k)) return false
    return true
  })
})

function openModal() { openPostComposer('D-Day') }
async function remove(d) {
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('‘{title}’ D-Day를 삭제할까요?', { title: d.title }),
    description: deleteScopeText(ddayMode.value),
    confirmLabel: tr('D-Day 삭제'),
  }))) return
  ddayNotice.message = ''
  try { await removeDday(d.id) } catch (error) {
    if (error.kind !== 'stale' && error.kind !== 'notFound') ddayNotice.message = error.kind === 'conflict' ? '다른 곳에서 먼저 고쳐서 삭제하지 않았어요. 최신 내용을 확인한 뒤 다시 삭제해 주세요.' : saveFailureMessage(error).replace('저장하지', '삭제하지')
  }
}
</script>

<template>
  <div class="page-tools">
    <span class="form-note" style="margin: 0">{{ tr('D-Day 화면과 같은 목록이에요') }}</span>
    <span></span>
    <PageActions><button class="primary" @click="openModal">{{ tr('+ 새 D-Day') }}</button></PageActions>
  </div>
  <StorageNote :mode="ddayMode" />
  <p v-if="ddayNotice.message" class="input-field-help" data-state="error" role="status">{{ tr(ddayNotice.message) }}</p>

  <ListFilterBar
    v-model:query="query"
    v-model:filters="filters"
    :groups="FILTER_GROUPS"
    :placeholder="tr('이름·분류 검색')"
    :result-count="visible.length"
    :total-count="ddays.length"
  />

  <section class="card list">
    <div class="list-head" style="grid-template-columns: 2fr 1fr .8fr 1.4fr .8fr 1.2fr">
      <span>{{ tr('이름') }}</span><span>{{ tr('날짜') }}</span><span>D-Day</span><span>{{ tr('알림') }}</span><span>{{ tr('고정') }}</span><span>{{ tr('관리') }}</span>
    </div>
    <div class="row" style="grid-template-columns: 2fr 1fr .8fr 1.4fr .8fr 1.2fr" v-for="d in visible" :key="d.id" :style="{ opacity: isPast(ddayText(d)) ? 0.55 : 1 }">
      <label>{{ d.title }}<small v-if="d.category" style="display: block; color: var(--color-muted)">{{ categoryText(d.category) }}</small></label>
      <span>{{ shownDate(d) }}</span>
      <b class="figure">{{ ddayText(d) }}</b>
      <span class="tag">{{ notifyLabel(d, tr) }}</span>
      <span>
        <button class="person-info" :title="d.pinned ? tr('고정 해제') : tr('고정하기')" :aria-label="d.pinned ? tr('{name} 고정 해제', { name: d.title }) : tr('{name} 고정하기', { name: d.title })" :aria-pressed="d.pinned ? 'true' : 'false'" @click="togglePin(d)"><AppIcon name="star" :size="18" :class="{ filled: d.pinned }" /></button>
      </span>
      <span style="display: flex; gap: 6px">
        <button class="review" style="margin: 0" @click="router.push('/dday/' + d.id)">{{ tr('상세') }}</button>
        <button class="review" style="margin: 0" @click="remove(d)">{{ tr('삭제') }}</button>
      </span>
    </div>
    <ListLoadState :store="ddayStore" loading="D-Day를 불러오는 중이에요." failed="D-Day를 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요." />
    <p v-if="!visible.length && !listPending(ddayStore)" class="empty-state" role="status">{{ tr('조건에 맞는 D-Day가 없어요. 검색어나 필터를 바꿔 보세요.') }}</p>
  </section>

</template>
