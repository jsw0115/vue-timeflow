<script setup>
import { tr } from '../../store/locale'
import { computed, ref } from 'vue'
import TbModal from '../../design-system/components/TbModal.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'

/** 카테고리 관리 — 추가/수정/삭제와 하위 카테고리가 실제로 동작한다. */
// 사용자가 고르는 색은 분류색 6종이다(DEC-129)
const SWATCHES = [
  { name: '파랑', base: 'var(--c-cat-slate)' },
  { name: '초록', base: 'var(--c-cat-sage)' },
  { name: '노랑', base: 'var(--c-cat-ochre)' },
  { name: '핑크', base: 'var(--c-cat-rose)' },
  { name: '보라', base: 'var(--c-cat-violet)' },
  { name: '청록', base: 'var(--c-cat-teal)' },
]

const cats = ref([
  { id: 1, label: '업무', color: 'var(--c-cat-slate)', subs: ['회의', '개발', '문서화'] },
  { id: 2, label: '공부', color: 'var(--c-cat-violet)', subs: [] },
  { id: 3, label: '건강', color: 'var(--c-cat-sage)', subs: [] },
  { id: 4, label: '휴식', color: 'var(--c-cat-ochre)', subs: [] },
  { id: 5, label: '개인', color: 'var(--c-cat-rose)', subs: [] },
  { id: 6, label: '기타', color: 'var(--c-cat-teal)', subs: [] },
])

const editing = ref(null)
const draft = ref({ label: '', color: SWATCHES[0].base, subText: '' })
const pristine = ref('')

function openAdd() {
  editing.value = 'new'
  draft.value = { label: '', color: SWATCHES[0].base, subText: '' }
  pristine.value = JSON.stringify(draft.value)
}
function openEdit(c) {
  editing.value = c.id
  draft.value = { label: c.label, color: c.color, subText: c.subs.join(', ') }
  pristine.value = JSON.stringify(draft.value)
}
function save() {
  const label = draft.value.label.trim()
  if (!label) return
  const subs = draft.value.subText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  if (editing.value === 'new') {
    cats.value.push({ id: Math.max(0, ...cats.value.map((c) => c.id)) + 1, label, color: draft.value.color, subs })
  } else {
    const target = cats.value.find((c) => c.id === editing.value)
    if (target) Object.assign(target, { label, color: draft.value.color, subs })
  }
  editing.value = null
}
async function remove(c) {
  // 이 화면의 목록은 시연이라 지워도 기록의 분류는 바뀌지 않는다(예전 확인 문구는 '기타'로 옮긴다고 했다. PR-32 12단계에서 고침)
  if (!(await tbConfirm({ tone: 'destructive', title: tr('‘{name}’ 카테고리를 목록에서 지울까요? 시연 화면이라 기록의 분류는 바뀌지 않아요.', { name: tr(c.label) }), confirmLabel: tr('지우기') }))) return
  cats.value = cats.value.filter((x) => x.id !== c.id)
  editing.value = null
}
const subCount = computed(() => cats.value.reduce((a, c) => a + c.subs.length, 0))
</script>

<template>
  <section class="card setting-content">
    <div class="setting-head">
      <div>
        <h2>{{ tr('카테고리') }}</h2>
        <p>{{ tr('기록을 분류하는 기준이에요. 카테고리 {n}개 · 하위 {m}개', { n: cats.length, m: subCount }) }}</p>
        <p class="sample-label">{{ tr('이 화면의 카테고리는 시연용이에요. 바꿔도 저장되지 않고 기록의 분류도 바뀌지 않아요.') }}</p>
      </div>
      <button type="button" class="button-secondary" @click="openAdd">{{ tr('+ 카테고리 추가') }}</button>
    </div>

    <div class="trow" v-for="c in cats" :key="c.id">
      <span style="display: flex; align-items: center; gap: 8px; flex: 1">
        <span class="cat-dot" :style="{ background: c.color }"></span>
        <b>{{ tr(c.label) }}</b>
        <span v-for="s in c.subs" :key="s" class="tag">{{ tr(s) }}</span>
        <small v-if="!c.subs.length" style="color: var(--color-muted)">{{ tr('하위 없음') }}</small>
      </span>
      <button class="review" style="margin: 0" @click="openEdit(c)">{{ tr('수정') }}</button>
      <button class="review" style="margin: 0" @click="remove(c)">{{ tr('삭제') }}</button>
    </div>
  </section>

  <TbModal v-if="editing" size="sm" :title="editing === 'new' ? tr('카테고리 추가') : tr('카테고리 수정')" :dirty="JSON.stringify(draft) !== pristine" @close="editing = null">
    <form id="category-form" @submit.prevent="save">
      <label class="input-field">{{ tr('이름') }}<input v-model="draft.label" :placeholder="tr('예: 사이드 프로젝트')" autofocus /></label>
      <div class="input-field" role="group" :aria-label="tr('색상')">
        {{ tr('색상') }}
        <div class="swatch-row">
          <button
            v-for="s in SWATCHES"
            :key="s.base"
            type="button"
            class="cat-swatch"
            :class="{ picked: draft.color === s.base }"
            :style="{ background: s.base }"
            :title="tr(s.name)"
            :aria-label="tr(s.name)"
            :aria-pressed="draft.color === s.base"
            @click="draft.color = s.base"
          ></button>
        </div>
      </div>
      <label class="input-field">{{ tr('하위 카테고리') }}<input v-model="draft.subText" :placeholder="tr('쉼표로 구분 · 예: 회의, 개발, 문서화')" /></label>
    </form>

    <template #footer>
      <TbButton variant="secondary" @click="editing = null">{{ tr('취소') }}</TbButton>
      <TbButton variant="primary" type="submit" form="category-form">{{ editing === 'new' ? tr('추가하기') : tr('저장하기') }}</TbButton>
    </template>
  </TbModal>
</template>
