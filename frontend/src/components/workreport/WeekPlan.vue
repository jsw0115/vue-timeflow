<script setup>
// 한 주의 계획 편집: 상태 바꾸기, 빼기, 업무일지에서 찾은 일 더하기, 직접 더하기, 저장(설계 4-3).
import { computed, nextTick, ref, useId } from 'vue'
import RecordSave from './RecordSave.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbIconButton from '../../design-system/components/TbIconButton.vue'
import { sameTaskKey } from '../../features/work/weekPlan.mjs'
import { tr } from '../../store/locale'
import { wbsNodes, wbsStore } from '../../store/wbs'
import { uuid } from '../../utils/uuid.mjs'

const props = defineProps({
  plan: { type: Object, required: true },
  title: { type: String, required: true },
  saveLabel: { type: String, required: true },
})
const LIMIT = 200
const STATES = [{ id: 'todo', label: '예정' }, { id: 'doing', label: '진행 중' }, { id: 'done', label: '완료' }, { id: 'hold', label: '보류' }]
const id = useId(), heading = ref(null)
const items = computed(() => props.plan.state.draft.items)
const candidates = computed(() => {
  const keyOf = sameTaskKey([...props.plan.state.known, ...items.value]), added = new Set(items.value.map(keyOf))
  return props.plan.state.candidates.filter((entry) => !added.has(keyOf(entry)))
})
const problem = computed(() => (items.value.length > LIMIT ? tr('계획은 200개까지 저장할 수 있어요. {n}개를 빼 주세요.', { n: items.value.length - LIMIT }) : ''))
const place = (entry) => [entry.projectName, entry.sub].filter(Boolean).join(' · ')

// 누른 단추가 사라지므로 포커스를 묶음 제목으로 옮긴다
async function backToHeading() { await nextTick(); heading.value?.focus() }
function remove(index) { props.plan.state.draft.items.splice(index, 1); void backToHeading() }
function addCandidate(entry) { props.plan.state.draft.items.push({ ...entry }); void backToHeading() }

const projects = computed(() => wbsNodes.value.filter((node) => typeof node.id === 'string' && !node.parentId))
const own = computed(() => props.plan.own)
const ownError = ref('')
function addOwn() {
  const project = projects.value.find((node) => node.id === own.value.projectId), title = own.value.title.trim()
  ownError.value = !project ? tr('프로젝트를 골라 주세요.') : !title ? tr('할 일을 적어 주세요.') : ''
  if (ownError.value) return
  props.plan.state.draft.items.push({ id: uuid(), projectId: project.id, projectName: project.title, sub: own.value.sub.trim(), title, state: 'todo', carried: 0 })
  own.value.title = ''
}
const lines = (draft) => draft.items.map((entry) => `[${place(entry)}] ${entry.title} · ${tr(STATES.find((state) => state.id === entry.state)?.label)}`).join('\n')
const conflictRows = (mine, latest) => [{ label: '계획', mine: lines(mine), latest: lines(latest) }]
</script>

<template>
  <section class="report-section" :aria-labelledby="id">
    <h3 :id="id" ref="heading" tabindex="-1">{{ title }}</h3>
    <p v-if="!items.length" class="empty-state">{{ tr('이 주의 계획이 없어요. 아래에서 할 일을 더해 주세요.') }}</p>
    <ul v-else class="plan-list">
      <li v-for="(entry, index) in items" :key="entry.id">
        <div class="plan-text"><b>{{ entry.title }}</b><small>{{ place(entry) }}<template v-if="entry.carried"> · {{ tr('이월 {n}회', { n: entry.carried }) }}</template></small></div>
        <div class="input-field"><select v-model="entry.state" :aria-label="tr('{title} 상태', { title: entry.title })"><option v-for="state in STATES" :key="state.id" :value="state.id">{{ tr(state.label) }}</option></select></div>
        <TbIconButton icon="trash" :label="tr('{title} 계획에서 빼기', { title: entry.title })" @click="remove(index)" />
      </li>
    </ul>

    <template v-if="candidates.length">
      <h4>{{ tr('업무일지에서 찾은 일') }}</h4>
      <p class="input-field-help">{{ tr('아직 끝나지 않았거나 예정으로 적은 일이에요. 더한 것만 계획에 들어가요.') }}</p>
      <ul class="plan-list">
        <li v-for="entry in candidates" :key="entry.id">
          <div class="plan-text"><b>{{ entry.title }}</b><small>{{ place(entry) }}</small></div>
          <TbButton :aria-label="tr('{title} 계획에 더하기', { title: entry.title })" @click="addCandidate(entry)">{{ tr('더하기') }}</TbButton>
        </li>
      </ul>
    </template>

    <form class="plan-add" @submit.prevent="addOwn">
      <label class="input-field">{{ tr('프로젝트') }}<select v-model="own.projectId"><option value="">{{ projects.length ? tr('골라 주세요') : tr('최상위 WBS 작업이 없어요') }}</option><option v-for="project in projects" :key="project.id" :value="project.id">{{ project.title }}</option></select></label>
      <label class="input-field">{{ tr('하위 구분(선택)') }}<input v-model="own.sub" type="text" maxlength="200" /></label>
      <label class="input-field plan-add-title">{{ tr('할 일') }}<input v-model="own.title" type="text" maxlength="200" /></label>
      <TbButton type="submit">{{ tr('계획에 더하기') }}</TbButton>
    </form>
    <p v-if="ownError" class="input-field-help" data-state="error" role="alert">{{ ownError }}</p>
    <p v-if="wbsStore.state.error" class="input-field-help" data-state="error" role="alert">{{ tr('프로젝트 목록을 불러오지 못했어요.') }} <TbButton variant="ghost" @click="wbsStore.reload()">{{ tr('다시 시도') }}</TbButton></p>
    <p v-else-if="!projects.length && !wbsStore.state.loading" class="input-field-help">{{ tr('WBS에서 최상위 작업을 만들면 프로젝트로 고를 수 있어요.') }}</p>

    <RecordSave :record="plan" :label="saveLabel" :problem="problem" :fresh="tr('아직 저장하지 않은 계획이에요. 저장해야 남아요.')" :rows="conflictRows" />
  </section>
</template>

<style scoped>
.plan-list { display: grid; margin: 0; padding: 0; list-style: none; }
.plan-list li { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-8) var(--sp-12); min-height: var(--row-height); padding: var(--sp-8) 0; border-bottom: 1px solid var(--c-line); }
.plan-text { display: grid; flex: 1 1 220px; gap: var(--sp-2); min-width: 0; overflow-wrap: anywhere; }
.plan-text small { color: var(--c-muted); font-size: var(--type-caption-size); }
.plan-add { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); align-items: end; gap: var(--sp-12); }
</style>
