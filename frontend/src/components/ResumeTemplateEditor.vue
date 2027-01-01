<script setup>
// 이력서 템플릿(PR-25) 입력: 템플릿·연락처·학력·자격증·어학·수상·넣을 기록·넣지 않을 항목·보유 기술 추천.
import { computed, watch } from 'vue'
import { tr } from '../store/locale'
import { periodLabel } from '../features/career/careerPeriods.mjs'
import { linksFromText, MAX_LINKS } from '../features/career/portfolioItems.mjs'
import { HIDEABLE_SECTIONS, TEMPLATES, initialSelection, selectRecords, skillSuggestions, templateOf, toggleSelection, unselectedCount } from '../features/career/resumeTemplate.mjs'

const props = defineProps({
  modelValue: { type: Object, required: true },
  careers: { type: Array, default: () => [] },
  activities: { type: Array, default: () => [] },
  portfolio: { type: Array, default: () => [] },
  /** 로그아웃 예시는 템플릿만 바꿔 볼 수 있다 */
  editable: { type: Boolean, default: true },
  /** 경력 목록을 다 불러왔는지. 예전 이력서의 선택을 빈 경력으로 고정하지 않게 한다 */
  careersReady: { type: Boolean, default: true },
})
const emit = defineEmits(['update:modelValue', 'update:linksInvalid'])
const uid = 'resume-' + Math.random().toString(36).slice(2, 8)
const ENTRY_LIMIT = 30
const ENTRY_KINDS = [
  { key: 'certificates', legend: '자격증', first: 'name', firstLabel: '자격증 이름', second: 'issuer', secondLabel: '발급 기관' },
  { key: 'languages', legend: '어학', first: 'test', firstLabel: '시험', second: 'score', secondLabel: '점수·등급' },
  { key: 'awards', legend: '수상', first: 'name', firstLabel: '상 이름', second: 'issuer', secondLabel: '수여 기관' },
]
const PICKS = [
  { key: 'careerIds', list: 'careers', legend: '경력', empty: '경력 프로젝트가 아직 없어요.' },
  { key: 'activityIds', list: 'activities', legend: '커리어 활동', empty: '커리어 활동이 아직 없어요.' },
  { key: 'portfolioIds', list: 'portfolio', legend: '포트폴리오', empty: '포트폴리오 항목이 아직 없어요.' },
]

const r = computed(() => props.modelValue)
const template = computed(() => templateOf(r.value.template))
const set = (patch) => emit('update:modelValue', { ...r.value, ...patch })
const lists = computed(() => ({ careers: props.careers, activities: props.activities, portfolio: props.portfolio }))

/* 넣을 기록: 한 번이라도 고르면 세 선택을 모두 배열로 고정한다 */
const selection = computed(() => initialSelection(r.value, props.careers))
const picksLocked = computed(() => !Array.isArray(r.value.careerIds) && !props.careersReady)
function toggle(key, id) {
  const next = toggleSelection(r.value, props.careers, key, id, props.careersReady)
  if (next) set(next)
}
const notPicked = computed(() => unselectedCount(r.value, lists.value))
const recordLabel = (kind, row) => (kind === 'careers' ? [row.title, periodLabel(row, tr)] : kind === 'activities' ? [row.date, row.title] : [row.title, row.kind]).filter(Boolean).join(' · ')

/* 넣지 않을 항목 */
const hidden = computed(() => (Array.isArray(r.value.hiddenSections) ? r.value.hiddenSections : []))
const toggleHidden = (id) => set({ hiddenSections: hidden.value.includes(id) ? hidden.value.filter((x) => x !== id) : [...hidden.value, id] })

/* 자격증·어학·수상 줄 */
const rows = (key) => (Array.isArray(r.value[key]) ? r.value[key] : [])
const addRow = (kind) => set({ [kind.key]: [...rows(kind.key), { [kind.first]: '', [kind.second]: '', date: '' }] })
const removeRow = (key, index) => set({ [key]: rows(key).filter((_, i) => i !== index) })
const editRow = (key, index, field, value) => set({ [key]: rows(key).map((row, i) => (i === index ? { ...row, [field]: value } : row)) })

/* 링크는 한 줄에 하나. http·https가 아닌 줄은 저장을 막는다 */
// 아직 주소가 아닌 줄도 화면이 보관할 수 있게 적던 글은 부모가 함께 든다
const linksText = defineModel('linksText', { type: String, default: '' })
watch(() => r.value.links, (links) => { if (linksFromText(linksText.value).links.join('\n') !== (links ?? []).join('\n')) linksText.value = (links ?? []).join('\n') }, { immediate: true })
const parsedLinks = computed(() => linksFromText(linksText.value))
const linksError = computed(() => (parsedLinks.value.invalid.length ? tr('http 또는 https 주소만 넣을 수 있어요: {links}', { links: parsedLinks.value.invalid.join(', ') }) : parsedLinks.value.links.length > MAX_LINKS ? tr('링크는 {n}개까지예요.', { n: MAX_LINKS }) : ''))
watch(linksError, (error) => emit('update:linksInvalid', !!error), { immediate: true })
function onLinks(text) {
  linksText.value = text
  set({ links: linksFromText(text).links })
}

/* 보유 기술 추천: 넣기로 고른 경력·활동의 기술 중 아직 적지 않은 것 */
const suggestions = computed(() => { const picked = selectRecords(r.value, lists.value); return skillSuggestions(r.value.skills, picked.careers, picked.activities) })
const addSkill = (word) => set({ skills: String(r.value.skills ?? '').trim() ? String(r.value.skills).trim() + ' · ' + word : word })
</script>

<template>
  <div class="resume-editor">
    <fieldset class="resume-templates">
      <legend>{{ tr('템플릿') }}</legend>
      <div class="resume-template-options">
        <label v-for="t in TEMPLATES" :key="t.id" class="resume-template-option" :class="{ selected: template.id === t.id }">
          <input type="radio" :name="uid + '-template'" :value="t.id" :checked="template.id === t.id" @change="set({ template: t.id })" />
          <span><b>{{ tr(t.label) }}</b><small>{{ tr(t.summary) }}</small></span>
          <em v-if="template.id === t.id" class="resume-template-check">{{ tr('선택됨') }}</em>
        </label>
      </div>
    </fieldset>

    <template v-if="editable">
      <div v-if="suggestions.length" class="resume-suggest">
        <p class="input-field-help">{{ tr('고른 기록에 있는 기술이에요. 누르면 보유 기술에 더해요.') }}</p>
        <div class="resume-chips"><button v-for="word in suggestions" :key="word" type="button" class="button-secondary" @click="addSkill(word)">+ {{ word }}</button></div>
      </div>

      <fieldset class="resume-group">
        <legend>{{ tr('연락처') }}</legend>
        <div class="resume-grid">
          <label class="input-field">{{ tr('이메일') }}<input type="email" maxlength="200" autocomplete="email" :value="r.email" @input="set({ email: $event.target.value })" /></label>
          <label class="input-field">{{ tr('전화번호') }}<input type="tel" maxlength="40" autocomplete="tel" :value="r.phone" @input="set({ phone: $event.target.value.replace(/[^0-9 +()-]/g, '') })" /></label>
        </div>
        <label class="input-field">{{ tr('링크(한 줄에 하나, 최대 {n}개)', { n: MAX_LINKS }) }}<textarea rows="2" placeholder="https://" :value="linksText" :aria-invalid="linksError ? 'true' : undefined" :aria-describedby="uid + '-links'" @input="onLinks($event.target.value)"></textarea></label>
        <p :id="uid + '-links'" class="input-field-help" :data-state="linksError ? 'error' : undefined">{{ linksError || tr('깃허브·블로그 같은 주소를 넣어요.') }}</p>
      </fieldset>

      <label class="input-field">{{ tr('학력') }}<textarea rows="2" maxlength="2000" :value="r.education" @input="set({ education: $event.target.value })"></textarea></label>

      <fieldset v-for="kind in ENTRY_KINDS" :key="kind.key" class="resume-group">
        <legend>{{ tr(kind.legend) }} <span class="figure">{{ rows(kind.key).length }}/{{ ENTRY_LIMIT }}</span></legend>
        <div v-for="(row, i) in rows(kind.key)" :key="i" class="resume-entry">
          <label class="input-field">{{ tr(kind.firstLabel) }}<input maxlength="200" :value="row[kind.first]" :aria-invalid="!String(row[kind.first] ?? '').trim() ? 'true' : undefined" @input="editRow(kind.key, i, kind.first, $event.target.value)" /></label>
          <label class="input-field">{{ tr(kind.secondLabel) }}<input :maxlength="kind.second === 'score' ? 100 : 200" :value="row[kind.second]" @input="editRow(kind.key, i, kind.second, $event.target.value)" /></label>
          <label class="input-field">{{ tr('취득·수상 월') }}<input type="month" :value="String(row.date ?? '').slice(0, 7)" @input="editRow(kind.key, i, 'date', $event.target.value)" /></label>
          <button type="button" class="button-text" :aria-label="tr('{name} 줄 삭제', { name: tr(kind.legend) + ' ' + (i + 1) })" @click="removeRow(kind.key, i)">{{ tr('삭제') }}</button>
        </div>
        <button type="button" class="button-secondary" :disabled="rows(kind.key).length >= ENTRY_LIMIT" @click="addRow(kind)">{{ tr('{name} 추가', { name: tr(kind.legend) }) }}</button>
      </fieldset>

      <fieldset class="resume-group">
        <legend>{{ tr('넣을 기록') }}</legend>
        <p class="input-field-help">{{ tr('이력서에 넣을 기록만 골라요. 새로 남긴 기록은 저절로 들어가지 않아요.') }}</p>
        <p v-if="picksLocked" class="input-field-help" role="status">{{ tr('경력을 불러온 뒤에 고를 수 있어요.') }}</p>
        <p v-if="notPicked" class="input-field-help" role="status">{{ tr('아직 고르지 않은 기록이 {n}건 있어요.', { n: notPicked }) }}</p>
        <div v-for="pick in PICKS" :key="pick.key" class="resume-pick">
          <b>{{ tr(pick.legend) }} <span class="figure">{{ selection[pick.key].length }}</span></b>
          <p v-if="!props[pick.list].length" class="input-field-help">{{ tr(pick.empty) }}</p>
          <div v-else class="resume-pick-list">
            <label v-for="row in props[pick.list]" :key="row.id" class="menu-check"><input type="checkbox" :checked="selection[pick.key].includes(row.id)" :disabled="picksLocked" @change="toggle(pick.key, row.id)" />{{ recordLabel(pick.list, row) }}</label>
          </div>
        </div>
      </fieldset>

      <fieldset class="resume-group">
        <legend>{{ tr('넣지 않을 항목') }}</legend>
        <div class="resume-hidden">
          <label v-for="id in HIDEABLE_SECTIONS" :key="id" class="menu-check"><input type="checkbox" :checked="hidden.includes(id)" @change="toggleHidden(id)" />{{ tr(template.headings[id]) }}</label>
        </div>
      </fieldset>
    </template>
  </div>
</template>

<style scoped>
.resume-editor { display: grid; gap: var(--space-lg); min-width: 0; }
.resume-templates, .resume-group { display: grid; gap: var(--space-sm); margin: 0; padding: 0; border: 0; min-width: 0; }
.resume-templates legend, .resume-group legend { margin-bottom: var(--space-xs); padding: 0; font-weight: 600; }
.resume-template-options { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: var(--space-sm); }
.resume-template-option { position: relative; display: block; margin: 0; padding: var(--space-md); border: 1px solid var(--color-hairline); border-radius: var(--radius-lg); background: var(--color-card); cursor: pointer; font-weight: 400; transition: border-color var(--motion-fast); }
.resume-template-option:hover { border-color: var(--color-control-border); }
.resume-template-option.selected { border-color: var(--color-accent); background: var(--color-accent-soft); box-shadow: inset 0 0 0 1px var(--color-accent); }
.resume-template-option:focus-within { outline: 2px solid var(--color-accent); outline-offset: 2px; }
.resume-template-option input { position: absolute; opacity: 0; pointer-events: none; }
.resume-template-option span { display: grid; gap: var(--space-xxs); padding-right: var(--space-xxl); }
.resume-template-option small { color: var(--color-body); font-size: var(--type-body-sm-size); }
.resume-template-check { position: absolute; top: var(--space-md); right: var(--space-md); color: var(--color-accent); font-size: var(--type-caption-size); font-style: normal; font-weight: 600; }
.resume-group label, .resume-editor > label { margin: 0; }
.resume-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: var(--space-sm); }
.resume-entry { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: var(--space-sm); align-items: end; padding-bottom: var(--space-sm); border-bottom: 1px solid var(--color-hairline); }
.resume-group > .button-secondary { justify-self: start; }
.resume-suggest p { margin: 0 0 var(--space-xs); }
.resume-chips { display: flex; flex-wrap: wrap; gap: var(--space-xs); }
.resume-pick { display: grid; gap: var(--space-xs); min-width: 0; }
.resume-pick-list { display: grid; max-height: 220px; overflow-y: auto; padding: 2px; }
.resume-pick-list .menu-check, .resume-hidden .menu-check { display: flex; align-items: center; gap: var(--space-sm); margin: 0; min-height: var(--input-height); font-weight: 400; overflow-wrap: anywhere; }
.resume-pick-list .menu-check input, .resume-hidden .menu-check input { width: auto; margin: 0; }
.resume-hidden { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); }
.input-field-help { margin: 0; }
.figure { color: var(--color-muted); font-weight: 400; }
</style>
