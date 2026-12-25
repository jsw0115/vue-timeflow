<script setup>
// 업무일지의 작업 한 줄(설계 5-1): 프로젝트·하위 구분·제목·상태·세부 줄·보고에서 빼기. 목록에 없는 프로젝트는 여기서 바로 만든다.
import { computed, nextTick, ref, useId } from 'vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbIconButton from '../../design-system/components/TbIconButton.vue'
import { LIMITS, STATUS_TEXT } from './logEditor.mjs'
import { tr } from '../../store/locale'

const props = defineProps({ log: { type: Object, required: true }, item: { type: Object, required: true }, number: { type: Number, required: true }, projects: { type: Array, required: true } })
const emit = defineEmits(['remove'])
const NEW = '__new__'
const id = useId(), select = ref(null), nameInput = ref(null)
const adding = ref(false), name = ref(''), busy = ref(false), addError = ref('')
const error = (field) => props.log.errors[`${props.item.id}:${field}`]
const described = (field) => (error(field) ? `${id}-${field}` : undefined)
// 업무 계획에서 지운 프로젝트도 저장된 이름으로 남겨 그대로 다시 저장할 수 있게 한다
const missing = computed(() => props.item.projectId && !props.projects.some((project) => project.id === props.item.projectId))
const subs = computed(() => props.log.subsOf(props.item.projectId))

function choose(event) {
  const value = event.target.value
  if (value === NEW) {
    event.target.value = props.item.projectId
    adding.value = true
    void nextTick(() => nameInput.value?.focus())
    return
  }
  adding.value = false
  props.item.projectId = value
  props.item.projectName = props.projects.find((project) => project.id === value)?.title ?? props.item.projectName
}
function closeAdding() {
  adding.value = false
  name.value = addError.value = ''
  void nextTick(() => select.value?.focus())
}
async function create() {
  if (busy.value) return
  busy.value = true
  addError.value = await props.log.addProject(props.item.id, name.value)
  busy.value = false
  if (addError.value) nameInput.value?.focus()
  else closeAdding()
}
</script>

<template>
  <fieldset class="worklog-item" :data-item="item.id" tabindex="-1">
    <legend class="sr-only">{{ tr('작업 {n}', { n: number }) }}</legend>
    <div class="worklog-item-row">
      <label class="input-field worklog-project">{{ tr('프로젝트') }}
        <select ref="select" :value="item.projectId" :aria-invalid="error('project') ? 'true' : undefined" :aria-describedby="described('project')" @change="choose">
          <option value="" disabled>{{ tr('골라 주세요') }}</option>
          <option v-if="missing" :value="item.projectId">{{ item.projectName || item.projectId }}</option>
          <option v-for="project in projects" :key="project.id" :value="project.id">{{ project.title }}</option>
          <option :value="NEW">{{ tr('+ 새 프로젝트') }}</option>
        </select>
        <span v-if="error('project')" :id="`${id}-project`" class="input-field-help" data-state="error">{{ tr(error('project')) }}</span>
      </label>
      <label class="input-field worklog-sub">{{ tr('하위 구분') }}
        <input v-model="item.sub" :list="`${id}-subs`" :maxlength="LIMITS.text" autocomplete="off" />
        <datalist :id="`${id}-subs`"><option v-for="sub in subs" :key="sub" :value="sub"></option></datalist>
      </label>
      <label class="input-field worklog-title">{{ tr('제목') }}
        <input v-model="item.title" :maxlength="LIMITS.text" :aria-invalid="error('title') ? 'true' : undefined" :aria-describedby="described('title')" />
        <span v-if="error('title')" :id="`${id}-title`" class="input-field-help" data-state="error">{{ tr(error('title')) }}</span>
      </label>
      <label class="input-field worklog-status">{{ tr('상태') }}
        <select v-model="item.status"><option v-for="(text, value) in STATUS_TEXT" :key="value" :value="value">{{ tr(text) }}</option></select>
      </label>
    </div>
    <div v-if="adding" class="worklog-new" role="group" :aria-label="tr('새 프로젝트')">
      <label class="input-field">{{ tr('새 프로젝트 이름') }}
        <input ref="nameInput" v-model="name" :maxlength="LIMITS.text" :aria-invalid="addError ? 'true' : undefined" :aria-describedby="addError ? `${id}-new` : undefined" @keydown.enter.prevent="create" />
        <span v-if="addError" :id="`${id}-new`" class="input-field-help" data-state="error">{{ tr(addError) }}</span>
      </label>
      <TbButton variant="secondary" :loading="busy" @click="create">{{ tr('프로젝트 만들기') }}</TbButton>
      <TbButton variant="ghost" :disabled="busy" @click="closeAdding">{{ tr('취소') }}</TbButton>
    </div>
    <label class="input-field">{{ tr('세부 내용 (한 줄에 하나)') }}
      <textarea v-model="item.detail" rows="3" :aria-invalid="error('detail') ? 'true' : undefined" :aria-describedby="described('detail')"></textarea>
      <span v-if="error('detail')" :id="`${id}-detail`" class="input-field-help" data-state="error">{{ tr(error('detail')) }}</span>
    </label>
    <div class="worklog-item-foot">
      <label class="worklog-exclude"><input v-model="item.excluded" type="checkbox" />{{ tr('보고에서 빼기') }}</label>
      <TbIconButton icon="trash" :label="tr('작업 {n} 삭제', { n: number })" @click="emit('remove')" />
    </div>
  </fieldset>
</template>

<style scoped>
.worklog-item { display: grid; gap: var(--sp-12); min-width: 0; margin: 0; padding: var(--sp-16) 0; border: 0; border-top: 1px solid var(--c-line); }
.worklog-item-row { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--sp-12); }
.worklog-new { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--sp-8); padding: var(--sp-12); border-radius: var(--r-6); background: var(--c-surface-sunken); }
.worklog-new > .input-field { flex: 1 1 200px; }
.worklog-item textarea { resize: vertical; }
.worklog-item [aria-invalid="true"] { border-color: var(--c-danger); box-shadow: inset 0 0 0 1px var(--c-danger); }
.worklog-item-foot { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-8); }
.worklog-exclude { display: inline-flex; align-items: center; gap: var(--sp-8); min-height: var(--hit-min); font-size: var(--t-label-size); line-height: var(--t-label-line); cursor: pointer; }
.worklog-exclude input { flex: none; width: var(--sp-20); height: var(--sp-20); margin: 0; }
@media (min-width: 600px) { .worklog-item-row { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (min-width: 840px) { .worklog-item-row { grid-template-columns: minmax(0, 3fr) minmax(0, 2fr) minmax(0, 5fr) minmax(0, 2fr); } }
</style>
