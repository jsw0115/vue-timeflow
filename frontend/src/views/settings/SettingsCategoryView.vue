<script setup>
import { tr } from '../../store/locale'
import { computed, onMounted, ref, watch } from 'vue'
import TbModal from '../../design-system/components/TbModal.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import { listFocus } from '../../composables/useOverlayFocus.js'
import { session } from '../../features/auth/session.js'
import { categories, categoryText, loadCategories, saveCategories } from '../../store/categories.js'
import { uuid } from '../../utils/uuid.mjs'

/** 카테고리 관리 — 계정의 categories 설정에 저장한다(FD-72). */
// 개수·길이 한도는 서버 SettingsService와 같다
const MAX_ITEMS = 30
const MAX_NAME = 60
const MAX_SUBS = 20
// 사용자가 고르는 색은 분류색 6종이다(DEC-129)
const SWATCHES = [
  { name: '파랑', base: 'var(--c-cat-slate)' },
  { name: '초록', base: 'var(--c-cat-sage)' },
  { name: '노랑', base: 'var(--c-cat-ochre)' },
  { name: '핑크', base: 'var(--c-cat-rose)' },
  { name: '보라', base: 'var(--c-cat-violet)' },
  { name: '청록', base: 'var(--c-cat-teal)' },
]

const cats = computed(() => categories.items)
const signedIn = computed(() => !!session.userId)
const editable = computed(() => signedIn.value && categories.status === 'ready')
const full = computed(() => cats.value.length >= MAX_ITEMS)

const editing = ref(null)
const draft = ref({ label: '', color: SWATCHES[0].base, subText: '' })
const pristine = ref('')
// 오류가 난 칸(name·subs). 두 칸의 일이 아니면 빈 값이다
const invalid = ref('')
const invalidField = ref('')
const latest = ref('')
// 창을 열 때 본 version. 그 뒤 다른 곳에서 바꿨으면 덮지 않는다
let base = 0

function open(id, value) {
  editing.value = id
  draft.value = value
  pristine.value = JSON.stringify(value)
  invalid.value = invalidField.value = latest.value = categories.message = ''
  base = categories.version
}
function openAdd() {
  if (!editable.value || full.value) return
  open('new', { label: '', color: SWATCHES[0].base, subText: '' })
}
function openEdit(c) {
  if (!editable.value) return
  open(c.id, { label: c.label, color: c.color, subText: c.subs.join(', ') })
}
function closeEditor() {
  if (!categories.saving) editing.value = null
}
const colorName = (color) => tr(SWATCHES.find((s) => s.base === color)?.name ?? '')

function check(label, subs, others) {
  if (!label) return ['name', tr('이름을 적어 주세요.')]
  if (others.some((c) => c.label === label)) return ['name', tr('같은 이름의 카테고리가 있어요.')]
  if (subs.length > MAX_SUBS || subs.some((s) => s.length > MAX_NAME)) return ['subs', tr('하위 카테고리는 {n}개까지, 이름은 {max}자까지예요.', { n: MAX_SUBS, max: MAX_NAME })]
  return ['', '']
}
function fail([field, text]) {
  invalidField.value = field
  invalid.value = text
}
async function save() {
  // 저장에 실패하고 다시 읽지도 못한 뒤에는 창에서 한 번 더 읽고 저장한다
  if (categories.status === 'failed') {
    categories.message = ''
    await loadCategories()
    if (categories.status === 'failed') return fail(['', tr('카테고리를 불러오지 못해 저장하지 않았어요. 연결을 확인한 뒤 다시 시도해 주세요.')])
  }
  if (!editing.value || !editable.value || categories.saving) return
  const { color, subText } = draft.value
  const label = draft.value.label.trim()
  const subs = [...new Set(subText.split(',').map((s) => s.trim()).filter(Boolean))]
  const id = editing.value === 'new' ? uuid() : editing.value
  if (editing.value !== 'new' && !cats.value.some((c) => c.id === id)) {
    return fail(['', tr('고치던 카테고리가 다른 곳에서 지워졌어요. 창을 닫고 확인해 주세요.')])
  }
  fail(check(label, subs, cats.value.filter((c) => c.id !== id)))
  if (invalid.value) return
  latest.value = ''
  const item = { id, label, color, subs }
  const next = editing.value === 'new' ? [...cats.value, item] : cats.value.map((c) => (c.id === id ? item : c))
  if (await saveCategories(next, base)) { editing.value = null; return }
  if (categories.version === base) return
  // 최신 값을 보인 뒤에만 그 version으로 다시 저장할 수 있다
  base = categories.version
  const now = cats.value.find((c) => c.id === id)
  if (now) latest.value = tr('지금 저장된 값: {value}', { value: [categoryText(now.label), colorName(now.color), ...now.subs].join(' · ') })
}
async function remove(c) {
  if (!editable.value || categories.saving) return
  const owner = session.userId, seen = categories.version
  const restore = listFocus('.category-delete', '.category-add')
  if (!(await tbConfirm({ tone: 'destructive', title: tr('‘{name}’ 카테고리를 목록에서 지울까요? 이미 쓴 기록의 분류는 바뀌지 않아요.', { name: categoryText(c.label) }), confirmLabel: tr('지우기') }))) return
  if (session.userId !== owner) return
  if (!(await saveCategories(cats.value.filter((x) => x.id !== c.id), seen))) return
  // 누른 단추가 사라졌으면 다음 줄의 삭제 단추, 목록이 비었으면 추가 단추로 옮긴다
  await restore()
}
const subCount = computed(() => cats.value.reduce((a, c) => a + c.subs.length, 0))

watch(() => session.userId, () => { editing.value = null }, { flush: 'sync' })
onMounted(() => {
  categories.message = ''
  if (categories.status !== 'loading') loadCategories()
})
</script>

<template>
  <section class="card setting-content">
    <div class="setting-head">
      <div>
        <h2>{{ tr('카테고리') }}</h2>
        <p v-if="!signedIn || categories.status === 'ready'">{{ tr('기록을 분류하는 기준이에요. 카테고리 {n}개 · 하위 {m}개', { n: cats.length, m: subCount }) }}</p>
        <p>{{ tr('이름을 바꾸거나 지워도 이미 쓴 기록의 분류는 바뀌지 않아요. 하위 카테고리는 저장만 해요. 기록에서 고르는 기능은 없어요.') }}</p>
      </div>
      <div v-if="signedIn">
        <TbButton class="category-add" variant="secondary" :disabled="!editable || full" :disabled-reason="full ? tr('카테고리는 {n}개까지예요.', { n: MAX_ITEMS }) : undefined" @click="openAdd">{{ tr('+ 카테고리 추가') }}</TbButton>
      </div>
    </div>

    <template v-if="!signedIn">
      <p class="sample-label">{{ tr('예시 기본 목록이에요. 로그인하면 카테고리를 바꿔 계정에 저장할 수 있어요.') }}</p>
      <TbButton variant="secondary" to="/auth/login">{{ tr('로그인') }}</TbButton>
    </template>
    <p v-else-if="full" class="sample-label">{{ tr('카테고리는 {n}개까지예요.', { n: MAX_ITEMS }) }}</p>
    <p v-if="!editing && categories.message" class="form-error" role="alert">{{ categories.message }}</p>

    <TbStateView v-if="categories.status === 'loading'" state="loading" :title="tr('카테고리를 불러오는 중이에요')" />
    <TbStateView v-else-if="categories.status === 'failed'" state="error" :title="tr('카테고리를 불러오지 못했어요')" :body="tr('연결을 확인한 뒤 다시 시도해 주세요.')" :action="{ label: tr('다시 시도'), onClick: loadCategories }" />
    <TbStateView v-else-if="!cats.length" state="empty" :title="tr('카테고리가 없어요')" />

    <div class="trow" v-for="c in cats" :key="c.id">
      <span style="display: flex; align-items: center; gap: 8px; flex: 1">
        <span class="cat-dot" :style="{ background: c.color }"></span>
        <b>{{ categoryText(c.label) }}</b>
        <span v-for="s in c.subs" :key="s" class="tag">{{ s }}</span>
        <small v-if="!c.subs.length" style="color: var(--color-muted)">{{ tr('하위 없음') }}</small>
      </span>
      <template v-if="editable">
        <button type="button" class="review" style="margin: 0" @click="openEdit(c)">{{ tr('수정') }}</button>
        <button type="button" class="review category-delete" style="margin: 0" @click="remove(c)">{{ tr('삭제') }}</button>
      </template>
    </div>
  </section>

  <TbModal v-if="editing" size="sm" :title="editing === 'new' ? tr('카테고리 추가') : tr('카테고리 수정')" :dirty="!categories.saving && JSON.stringify(draft) !== pristine" :locked="categories.saving" @close="closeEditor">
    <form id="category-form" @submit.prevent="save">
      <label class="input-field">{{ tr('이름') }}<input v-model="draft.label" :maxlength="MAX_NAME" :placeholder="tr('예: 사이드 프로젝트')" :aria-invalid="invalidField === 'name' ? 'true' : undefined" :aria-describedby="invalidField === 'name' ? 'category-error' : undefined" autofocus /></label>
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
      <label class="input-field">{{ tr('하위 카테고리') }}<input v-model="draft.subText" :aria-invalid="invalidField === 'subs' ? 'true' : undefined" :aria-describedby="invalidField === 'subs' ? 'category-error' : undefined" :placeholder="tr('쉼표로 구분 · 예: 회의, 개발, 문서화')" /></label>
      <p v-if="invalid" id="category-error" class="form-error" role="alert">{{ invalid }}</p>
      <p v-if="categories.message" class="form-error" role="alert">{{ categories.message }}</p>
      <p v-if="latest">{{ latest }}</p>
    </form>

    <template #footer>
      <TbButton variant="secondary" @click="closeEditor">{{ tr('취소') }}</TbButton>
      <TbButton variant="primary" type="submit" form="category-form" :loading="categories.saving">{{ editing === 'new' ? tr('추가하기') : tr('저장하기') }}</TbButton>
    </template>
  </TbModal>
</template>
