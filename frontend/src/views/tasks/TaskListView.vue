<script setup>
import { tr } from '../../store/locale'
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { tasks, taskStore, openPostComposer } from '../../store/appState'
import Modal from '../../components/Modal.vue'
import StorageNote from '../../components/StorageNote.vue'
import ListFilterBar from '../../components/ListFilterBar.vue'
import { OFFLINE_LABEL } from '../../features/records/syncedCollection.mjs'
import PageActions from '../../components/PageActions.vue'

const route = useRoute()
const query = ref('')
const filters = ref({ state: '전체', category: '전체' })
const FILTER_GROUPS = computed(() => [
  {
    id: 'state',
    all: '전체',
    options: [
      { value: '전체', label: '전체' },
      { value: '진행중', label: '진행중' },
      { value: '완료', label: '완료' },
    ],
  },
  {
    id: 'category',
    all: '전체',
    options: [
      { value: '전체', label: '전체 분류' },
      ...[...new Set(tasks.value.map((t) => t.category))].map((c) => ({ value: c, label: c })),
    ],
  },
])
const visible = computed(() => {
  const k = query.value.trim()
  return tasks.value.filter((t) => {
    if (filters.value.state === '진행중' && t.done) return false
    if (filters.value.state === '완료' && !t.done) return false
    if (filters.value.category !== '전체' && t.category !== filters.value.category) return false
    if (k && !t.title.includes(k) && !t.category.includes(k)) return false
    return true
  })
})
const taskMode = taskStore.mode
// 다른 기기에서 바꾼 내용을 보이도록 목록에 들어올 때 다시 불러온다
onMounted(() => { if (taskMode.value === 'server' && taskStore.state.loaded) taskStore.reload() })
function openModal() { openPostComposer('할 일') }
watch(() => route.query.new, (v) => { if (v) openModal() }, { immediate: true })
</script>

<template>
  <PageActions><button class="primary" @click="openModal">{{ tr('+ 새 할 일') }}</button></PageActions>

  <StorageNote :mode="taskMode" />
  <p v-if="taskStore.notice.message" class="input-field-help" data-state="error" role="status">{{ taskStore.notice.message }}</p>
  <ListFilterBar
    v-model:query="query"
    v-model:filters="filters"
    :groups="FILTER_GROUPS"
    :placeholder="tr('할 일 제목·분류 검색')"
    :result-count="visible.length"
    :total-count="tasks.length"
  />
  <section class="card list">
    <div class="list-head"><span>{{ tr('할 일') }}</span><span>{{ tr('카테고리') }}</span><span>{{ tr('상태') }}</span></div>
    <div class="row task-row" style="grid-template-columns: 2.2fr 1fr 0.8fr" v-for="t in visible" :key="t.id">
      <div class="task-title">
        <label @click.stop>
          <span class="check-hit"><input type="checkbox" :checked="t.done" :aria-labelledby="`task-title-${t.id}`" :aria-busy="taskStore.isPending(t) ? 'true' : undefined" @click.prevent="taskStore.toggle(t)" /></span>
        </label>
        <RouterLink :to="`/tasks/${t.id}`" class="row-link"><b :id="`task-title-${t.id}`" :class="{ done: t.done }">{{ t.title }}</b></RouterLink>
        <span v-if="t.offline" class="tag" :class="{ warn: t.offline === 'review' }">{{ OFFLINE_LABEL[t.offline] }}</span>
      </div>
      <span class="tag">{{ tr(t.category) }}</span>
      <span class="badge" :class="{ ok: t.done }">{{ t.done ? tr('완료') : tr('진행중') }}</span>
    </div>
    <p v-if="taskMode === 'server' && taskStore.state.loading && !taskStore.state.loaded" class="input-field-help" role="status">{{ tr('할 일을 불러오는 중이에요.') }}</p>
    <div v-else-if="taskMode === 'server' && taskStore.state.error && !taskStore.state.loaded" class="empty-state" role="status"><p>{{ tr('할 일을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.') }}</p><button type="button" class="button-secondary" @click="taskStore.reload()">{{ tr('다시 시도') }}</button></div>
    <p v-else-if="!visible.length" class="empty-state" role="status">{{ tr('조건에 맞는 할 일이 없어요. 검색어나 필터를 바꾸거나 \'+ 새 할 일\'로 추가해 보세요.') }}</p>
  </section>

</template>
<style>
/* 제목 링크의 ::after가 행 전체를 덮어 행 어디를 눌러도 상세로 간다. 체크박스 label만 그 위에 둔다. */
.task-row{position:relative}
.task-title{display:flex;align-items:center;gap:10px;min-width:0}
.task-title label{position:relative;z-index:1}
.row-link{color:inherit;text-decoration:none}
.row-link:hover b{text-decoration:underline;text-underline-offset:2px}
.row-link::after{content:'';position:absolute;inset:0}
</style>
