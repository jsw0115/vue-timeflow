<script setup>
// 분류 편집: 이름과 자동 배정에 쓸 키워드·프로젝트·이름 목록. 바꾼 값은 실적 탭의 '분류 저장'으로 함께 저장한다(설계 11-4).
import { computed, ref, useId } from 'vue'
import TbButton from '../../design-system/components/TbButton.vue'
import { tr } from '../../store/locale'
import { wbsNodes } from '../../store/wbs'

const props = defineProps({ period: { type: Object, required: true }, records: { type: Object, required: true } })
const open = ref(false)
const id = useId()
const categories = computed(() => props.records.categories.state.draft.categories)
// WBS에서 지운 프로젝트도 이 기간의 일지나 분류에 남아 있으면 고를 수 있다
const projects = computed(() => {
  const names = new Map(categories.value.flatMap((entry) => entry.projectIds).map((projectId) => [projectId, projectId]))
  for (const project of props.period.summary?.projects ?? []) names.set(project.projectId, project.name)
  for (const node of wbsNodes.value) if (typeof node.id === 'string' && !node.parentId) names.set(node.id, node.title)
  return [...names].map(([projectId, name]) => ({ projectId, name }))
})
// 칸을 벗어날 때 반영하면 아래 목록이 다시 나뉘며 '분류 저장'이 밀려 첫 클릭이 사라진다. 빈 줄은 저장할 때 뺀다
const lines = (event) => event.target.value.split('\n')
</script>

<template>
  <div class="category-editor">
    <TbButton :aria-expanded="String(open)" :aria-controls="id" @click="open = !open">{{ open ? tr('분류 편집 닫기') : tr('분류 편집') }}</TbButton>
    <div v-show="open" :id="id" class="category-list">
      <p class="input-field-help">{{ tr('직접 옮긴 것, 키워드, 프로젝트, 이름 순서로 배정하고 맞는 것이 없으면 미분류예요.') }}</p>
      <fieldset v-for="(category, index) in categories" :key="category.id">
        <legend>{{ category.name || tr('분류 {n}', { n: index + 1 }) }}</legend>
        <label class="input-field">{{ tr('분류 이름') }}<input v-model="category.name" type="text" maxlength="100" /></label>
        <label class="input-field">{{ tr('키워드(한 줄에 하나)') }}<textarea :value="category.keywords.join('\n')" rows="3" @input="category.keywords = lines($event)"></textarea></label>
        <label class="input-field">{{ tr('묶을 이름(고객사 등, 한 줄에 하나)') }}<textarea :value="category.names.join('\n')" rows="3" @input="category.names = lines($event)"></textarea></label>
        <div v-if="projects.length" class="category-projects" role="group" :aria-label="tr('{name}에 넣을 프로젝트', { name: category.name || tr('분류 {n}', { n: index + 1 }) })">
          <label v-for="project in projects" :key="project.projectId"><input v-model="category.projectIds" type="checkbox" :value="project.projectId" />{{ project.name }}</label>
        </div>
        <TbButton variant="ghost" :aria-label="tr('{name} 분류 빼기', { name: category.name || tr('분류 {n}', { n: index + 1 }) })" @click="records.removeCategory(category.id)">{{ tr('분류 빼기') }}</TbButton>
      </fieldset>
      <TbButton icon="plus" @click="records.addCategory()">{{ tr('분류 더하기') }}</TbButton>
    </div>
  </div>
</template>

<style scoped>
.category-list { display: grid; justify-items: start; gap: var(--sp-16); margin-top: var(--sp-12); }
.category-list > p { margin: 0; }
.category-list fieldset > .tb-button { justify-self: start; }
.category-list fieldset { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); align-items: start; gap: var(--sp-12); width: 100%; min-width: 0; margin: 0; padding: var(--sp-12); border: 1px solid var(--c-line); border-radius: var(--r-10); }
.category-list legend { padding: 0 var(--sp-4); font-weight: 600; overflow-wrap: anywhere; }
.category-projects { display: flex; flex-wrap: wrap; gap: 0 var(--sp-16); }
.category-projects label { display: inline-flex; align-items: center; gap: var(--sp-8); min-height: var(--hit-min); margin: 0; overflow-wrap: anywhere; }
</style>
