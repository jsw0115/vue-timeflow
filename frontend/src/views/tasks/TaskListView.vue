<script setup>
import { tr } from '../../store/locale'
import { categoryText } from '../../store/categories'
import { ref, computed, watch, onMounted, nextTick, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import { tasks, taskStore, openPostComposer } from '../../store/appState'
import StorageNote from '../../components/StorageNote.vue'
import ListFilterBar from '../../components/ListFilterBar.vue'
import { OFFLINE_LABEL } from '../../features/records/syncedCollection.mjs'
import TbPageHeader from '../../design-system/components/TbPageHeader.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbListRow from '../../design-system/components/TbListRow.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import RecordsNav from '../records/RecordsNav.vue'
import TaskDetailView from './TaskDetailView.vue'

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
      ...[...new Set(tasks.value.map((t) => t.category).filter(Boolean))].map((c) => ({ value: c, label: categoryText(c), translated: true })),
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
// 하나도 없을 때와 검색·필터로 비었을 때를 다르게 말한다(DESIGN.md Empty states)
const emptyTitle = computed(() => (tasks.value.length ? tr('조건에 맞는 할 일이 없어요') : tr('아직 할 일이 없어요')))
const emptyBody = computed(() => (tasks.value.length ? tr('검색어나 필터를 바꿔 보세요.') : tr('\'+ 새 할 일\'로 추가해 보세요.')))
const taskMode = taskStore.mode
// 계정 목록을 처음 읽는 동안·못 읽었을 때는 목록·상세 대신 상태 하나만 보인다(두 열에 상태가 겹치지 않게)
const firstLoad = computed(() => taskMode.value === 'server' && !taskStore.state.loaded)
// 다른 기기에서 바꾼 내용을 보이도록 목록에 들어올 때 다시 불러온다. /tasks와 /tasks/:id 사이 이동은 같은 화면이라 다시 부르지 않는다
onMounted(() => { if (taskMode.value === 'server' && taskStore.state.loaded) taskStore.reload() })
function openModal() { openPostComposer('할 일') }
watch(() => route.query.new, (v) => { if (v) openModal() }, { immediate: true })

// 포커스: 2열에서는 행에 그대로 둔다. 좁은 화면에서 목록 열이 감춰지면 상세 제목으로 옮기고,
// 상세를 닫아(목록 링크·뒤로 가기·삭제) 포커스를 잃으면 열었던 행으로, 지워졌으면 그 자리 행으로, 목록이 비면 본문으로 돌린다
const listEl = ref(null)
// 선택한 행의 자리(바로 열었거나 필터가 바뀌어도 따라간다). 그 행이 지워진 뒤 포커스를 둘 다음 행을 찾는 데 쓴다
let lastIndex = 0
watchEffect(() => { const i = visible.value.findIndex((t) => String(t.id) === String(route.params.id)); if (i >= 0) lastIndex = i })
watch(() => route.params.id, async (id, prev) => {
  await nextTick()
  // 다른 화면으로 떠나 목록이 사라졌으면(또는 아직 읽는 중이면) 포커스를 건드리지 않는다
  if (!listEl.value) return
  if (id) {
    if (!listEl.value.getClientRects().length) document.getElementById('task-detail-title')?.focus()
    return
  }
  const active = document.activeElement
  if (active && active !== document.body && active.isConnected && active.getClientRects().length) return
  const rows = [...listEl.value.querySelectorAll('[data-task-id]')]
  // 열었던 행이 지워졌으면 그 자리의 다음 행으로(DESIGN.md 대화상자: 연 버튼이 사라지면 목록의 다음 항목), 목록이 비면 본문으로
  const row = rows.find((el) => el.dataset.taskId === String(prev)) ?? rows[Math.min(lastIndex, rows.length - 1)]
  const target = row?.querySelector('.tb-row-link') ?? document.getElementById('main-content')
  target?.focus()
})
</script>

<template>
  <TbPageHeader :title="tr('할 일')">
    <template #primary><TbButton variant="primary" @click="openModal">{{ tr('+ 새 할 일') }}</TbButton></template>
  </TbPageHeader>
  <RecordsNav />
  <StorageNote :mode="taskMode" />
  <p v-if="taskStore.notice.message" class="input-field-help" data-state="error" role="alert">{{ tr(taskStore.notice.message) }}</p>

  <TbStateView v-if="firstLoad && !taskStore.state.error" state="loading" />
  <!-- 기본 오류 본문의 "쓴 내용은 그대로 있어요"는 목록을 읽을 때 사실이 아니라 본문을 직접 넘긴다 -->
  <TbStateView v-else-if="firstLoad" state="error" :title="tr('할 일을 불러오지 못했어요')" :body="tr('연결을 확인한 뒤 다시 시도해 주세요')" :action="{ label: tr('다시 시도'), onClick: () => taskStore.reload() }" />
  <div v-else class="tasks-layout" :data-detail="!!route.params.id">
    <section ref="listEl" class="tasks-list" :aria-label="tr('할 일 목록')">
      <ListFilterBar
        v-model:query="query"
        v-model:filters="filters"
        :groups="FILTER_GROUPS"
        :placeholder="tr('할 일 제목·분류 검색')"
        :result-count="visible.length"
        :total-count="tasks.length"
      />
      <ul v-if="visible.length" class="tasks-rows">
        <!-- 행 본문은 상세로 가는 링크 하나, 완료 체크는 링크 밖 앞 슬롯의 독립 조작이다(C1, 명세 5-5) -->
        <TbListRow v-for="t in visible" :key="t.id" :to="`/tasks/${t.id}`" :selected="String(t.id) === String(route.params.id)" :title="t.title" :meta="categoryText(t.category)" :data-task-id="t.id">
          <template #leading>
            <label class="task-check"><span class="check-hit"><input type="checkbox" :checked="t.done" :aria-label="tr('{title} 완료', { title: t.title })" :aria-busy="taskStore.isPending(t) ? 'true' : undefined" @click.prevent="taskStore.toggle(t)" /></span></label>
          </template>
          <template #trailing>
            <span v-if="t.offline" class="tag" :class="{ warn: t.offline === 'review' }">{{ tr(OFFLINE_LABEL[t.offline]) }}</span>
            <span>{{ t.done ? tr('완료') : tr('진행중') }}</span>
          </template>
        </TbListRow>
      </ul>
      <TbStateView v-else state="empty" :title="emptyTitle" :body="emptyBody" />
    </section>
    <section class="tasks-detail" :aria-label="tr('할 일 상세')">
      <!-- 좁은 화면에서 상세만 보일 때 목록으로 돌아가는 링크. 2열에서는 목록이 옆에 있어 감춘다 -->
      <TbButton class="tasks-back" variant="ghost" icon="chevronLeft" to="/tasks">{{ tr('목록') }}</TbButton>
      <TaskDetailView v-if="route.params.id" :id="String(route.params.id)" embedded />
      <p v-else class="tasks-detail-hint">{{ tr('목록에서 할 일을 고르면 여기에 자세히 보여요.') }}</p>
    </section>
  </div>
</template>

<style>
/* 기본(좁은 화면)은 한 열. 840 이상은 목록 5 : 상세 7(IA 12-3) */
.tasks-layout { display: grid; gap: var(--sp-24); align-items: start; }
.tasks-list, .tasks-detail { min-width: 0; }
.tasks-rows { margin: var(--sp-12) 0 0; padding: 0; border: 1px solid var(--c-line); border-radius: var(--r-10); overflow: hidden; }
.tasks-rows > .tb-row + .tb-row { border-top: 1px solid var(--c-line); }
/* 체크 상자 눌림 영역 44(--hit-min). 행 안 겹침용 음수 여백(.check-hit)은 앞 슬롯에서는 쓰지 않는다 */
.task-check { display: flex; }
.task-check .check-hit { justify-content: center; width: var(--hit-min); height: var(--hit-min); margin: 0; cursor: pointer; }
.tasks-detail-hint { margin: 0; padding: var(--sp-48) var(--sp-16); color: var(--c-muted); text-align: center; }
/* 화면 이동 상태라 C4(좁은 화면이 내용을 숨김)와 다르다. display:none이라 포커스·낭독에서도 빠진다 */
@media (max-width: 839.98px) {
  .tasks-layout[data-detail="true"] .tasks-list { display: none; }
  .tasks-layout[data-detail="false"] .tasks-detail { display: none; }
}
@media (min-width: 840px) {
  .tasks-layout { grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); }
  .tasks-detail .tasks-back { display: none; }
}
</style>
