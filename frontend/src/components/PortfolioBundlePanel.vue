<script setup>
// 목적별 포트폴리오 묶음(PR-26). 내 항목을 골라 이름·목적 메모·순서를 저장한다. 이름과 메모는 이 패널에만 보인다.
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import Modal from './Modal.vue'
import SaveStatus from './SaveStatus.vue'
import ConflictCompare from './ConflictCompare.vue'
import { bundleEditor, bundleStore, portfolioStore } from '../store/career'
import { MAX_BUNDLE_ITEMS, bundleItems, deleteFailureText, missingCount, moveItem, rescueFocus, toggleItem } from '../features/career/portfolioBundles.mjs'
import { tr } from '../store/locale'
import { tbConfirm } from '../design-system/components/tbConfirm.js'
import { deleteScopeText } from '../features/records/deleteNotice.mjs'

const props = defineProps({ items: { type: Array, required: true }, itemsLoaded: Boolean })
const bundles = computed(() => bundleStore.list.value)
// 항목을 모르는 채로 저장하면 담은 항목이 모두 빠지므로, 둘 다 불러온 뒤에만 만들고 고친다
const ready = computed(() => props.itemsLoaded && !!bundleStore.state.loaded)
const itemsFailed = computed(() => !props.itemsLoaded && !!portfolioStore.state.error)
const bundlesFailed = computed(() => !bundleStore.state.loaded && !!bundleStore.state.error)
const heading = ref(null)
// 다시 시도를 누르면 안내와 버튼이 바로 사라져 포커스가 문서로 떨어지므로 제목으로 옮긴다
function retry() {
  if (!bundleStore.state.loaded) bundleStore.reload()
  if (!props.itemsLoaded) portfolioStore.reload()
  return rescueFocus(document, heading.value, nextTick)
}
const titles = (ids) => ids.map((id) => props.items.find((item) => item.id === id)?.title ?? tr('지운 항목')).join('\n')

const { editor, failed, busy, canSave, open, close, reopen, forget, save, keepMine } = bundleEditor
// 상태는 패널 밖에 남고 창만 닫는다. 저장 중이었다면 실패가 failed에 남는다
onBeforeUnmount(close)
const chosen = computed(() => (editor.value ? bundleItems(editor.value.draft, props.items) : []))
const announce = ref('')
watch(editor, (value) => {
  announce.value = ''
  // 창이 닫히며 돌려줄 버튼이 비활성이거나 없으면 포커스가 문서로 떨어진다
  if (!value) return rescueFocus(document, heading.value, nextTick)
})
const compareRows = computed(() => {
  if (!editor.value?.conflict) return []
  const latest = editor.value.conflict.latest, mine = editor.value.draft
  return [
    { label: '이름', mine: mine.title.trim(), latest: latest.title },
    { label: '목적 메모', mine: mine.purpose, latest: latest.purpose },
    { label: '담은 항목', mine: titles(mine.itemIds), latest: titles(latest.itemIds) },
  ]
})
const orderList = ref(null)
async function move(index, delta) {
  const draft = editor.value.draft
  draft.itemIds = moveItem(draft.itemIds, index, delta)
  announce.value = tr('‘{title}’ 항목을 {n}번째로 옮겼어요.', { title: chosen.value[index + delta].title, n: index + delta + 1 })
  await nextTick()
  // 옮긴 항목의 같은 버튼에 포커스를 남긴다. 끝에 닿아 비활성이면 그 항목의 반대 버튼에 둔다
  const [up, down] = orderList.value.children[index + delta].querySelectorAll('button')
  const [same, other] = delta < 0 ? [up, down] : [down, up]
  ;(same.disabled ? other : same).focus()
}

const deleting = ref('')
const failure = ref({ id: '', text: '' })
async function remove(bundle, event) {
  const button = event.currentTarget
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('‘{title}’ 묶음을 삭제할까요?', { title: bundle.title }),
    description: tr('묶음만 지워지고 안의 항목과 이미 만든 공개 링크는 그대로예요.') + ' ' + deleteScopeText('server'),
    confirmLabel: tr('묶음 삭제'),
  }))) return
  deleting.value = bundle.id
  failure.value = { id: '', text: '' }
  try {
    await bundleStore.remove(bundle)
    forget(bundle.id)
  } catch (error) {
    failure.value = { id: bundle.id, text: deleteFailureText(error) }
  }
  deleting.value = ''
  await nextTick()
  // 지워져 줄이 없어졌으면 제목으로, 남았으면 누른 버튼으로 돌려보낸다
  if (button.isConnected) button.focus()
  else heading.value?.focus()
}
</script>

<template>
  <section class="card portfolio-bundles" aria-labelledby="portfolio-bundles-title">
    <div class="bundle-head">
      <h3 id="portfolio-bundles-title" ref="heading" tabindex="-1">{{ tr('묶음') }}</h3>
      <button type="button" class="button-secondary" :disabled="!ready || busy" @click="open()">{{ tr('묶음 만들기') }}</button>
    </div>
    <div v-if="itemsFailed || bundlesFailed" class="bundle-failed" role="status">
      <p class="input-field-help" data-state="error">{{ itemsFailed ? tr('포트폴리오 항목을 불러오지 못해 묶음을 만들거나 고칠 수 없어요. 연결을 확인하고 다시 시도해 주세요.') : tr('묶음을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.') }}</p>
      <button type="button" class="button-secondary" @click="retry">{{ tr('다시 시도') }}</button>
    </div>
    <p v-else-if="!ready" class="input-field-help" role="status">{{ tr('묶음을 불러오는 중이에요.') }}</p>
    <p v-if="busy && !editor" class="input-field-help" role="status">{{ tr('묶음을 저장하는 중이에요.') }}</p>
    <div v-if="failed" class="bundle-failed">
      <p class="input-field-help" data-state="error" role="alert">{{ tr('‘{title}’ 묶음: {message}', { title: failed.draft.title.trim(), message: tr(failed.saving.state.message) }) }}</p>
      <button type="button" class="button-secondary" :disabled="busy || bundleStore.isPending(failed.base)" @click="reopen">{{ tr('다시 열기') }}</button>
    </div>
    <ul v-if="bundles.length" class="bundle-list">
      <li v-for="bundle in bundles" :key="bundle.id">
        <div class="bundle-info">
          <p><b>{{ bundle.title }}</b><template v-if="itemsLoaded">{{ ' ' + tr('· {n}개', { n: bundleItems(bundle, items).length }) }}</template><template v-if="itemsLoaded && missingCount(bundle, items)"> · {{ tr('지운 항목 {n}건', { n: missingCount(bundle, items) }) }}</template></p>
          <p v-if="itemsLoaded">{{ bundleItems(bundle, items).map((item) => item.title).join(', ') }}</p>
          <p v-if="bundle.purpose" class="input-field-help">{{ tr('메모: {text}', { text: bundle.purpose }) }}</p>
        </div>
        <div class="bundle-actions">
          <button type="button" class="button-secondary" :disabled="!ready || busy || bundleStore.isPending(bundle)" :aria-label="tr('{name} 수정', { name: bundle.title })" @click="open(bundle)">{{ tr('수정') }}</button>
          <button type="button" class="button-secondary" :disabled="!!deleting || bundleStore.isPending(bundle)" :aria-busy="deleting === bundle.id ? 'true' : undefined" :aria-label="tr('{name} 삭제', { name: bundle.title })" @click="remove(bundle, $event)">{{ tr('삭제') }}</button>
        </div>
        <p v-if="failure.id === bundle.id" class="input-field-help bundle-error" data-state="error" role="alert">{{ tr(failure.text) }}</p>
      </li>
    </ul>
    <p v-else-if="bundleStore.state.loaded" class="empty-state">{{ tr('아직 묶음이 없어요. 자주 함께 보여 주는 항목을 묶어 두면 링크를 만들거나 내보낼 때 한 번에 고를 수 있어요.') }}</p>

    <Modal v-if="editor" :title="editor.base ? tr('묶음 수정') : tr('묶음 만들기')" wide @close="close">
      <label>{{ tr('이름') }}<input v-model="editor.draft.title" maxlength="200" /></label>
      <label>{{ tr('목적 메모(나만 보여요)') }}<input v-model="editor.draft.purpose" maxlength="200" /></label>
      <fieldset class="bundle-pick">
        <legend>{{ tr('담을 항목') }} <span class="figure">{{ editor.draft.itemIds.length }}/{{ MAX_BUNDLE_ITEMS }}</span></legend>
        <label v-for="item in items" :key="item.id" class="bundle-check"><input type="checkbox" :checked="editor.draft.itemIds.includes(item.id)" :disabled="!editor.draft.itemIds.includes(item.id) && editor.draft.itemIds.length >= MAX_BUNDLE_ITEMS" @change="editor.draft.itemIds = toggleItem(editor.draft.itemIds, item.id)" />{{ item.title }}</label>
        <p v-if="!items.length" class="input-field-help">{{ tr('먼저 포트폴리오 항목을 추가해 주세요.') }}</p>
      </fieldset>
      <template v-if="chosen.length">
        <p id="bundle-order-title" class="bundle-order-title">{{ tr('순서') }}</p>
        <ol ref="orderList" class="bundle-order" aria-labelledby="bundle-order-title">
          <li v-for="(item, index) in chosen" :key="item.id">
            <span><span class="figure">{{ index + 1 }}</span> {{ item.title }}</span>
            <span class="bundle-actions">
              <button type="button" class="button-secondary" :disabled="index === 0" :aria-label="tr('{title} 위로', { title: item.title })" @click="move(index, -1)">{{ tr('위로') }}</button>
              <button type="button" class="button-secondary" :disabled="index === chosen.length - 1" :aria-label="tr('{title} 아래로', { title: item.title })" @click="move(index, 1)">{{ tr('아래로') }}</button>
            </span>
          </li>
        </ol>
      </template>
      <p class="sr-only" role="status">{{ announce }}</p>
      <p v-if="!editor.draft.title.trim() || !editor.draft.itemIds.length" class="form-note">{{ tr('이름을 넣고 담을 항목을 하나 이상 골라야 저장할 수 있어요.') }}</p>
      <ConflictCompare v-if="editor.conflict" :rows="compareRows" :busy="busy" @keep-mine="keepMine" @use-latest="open(editor.conflict.latest)" />
      <SaveStatus :state="editor.saving.state" mode="server" @retry="save" />
      <template #footer>
        <button type="button" class="modal-secondary bundle-target" @click="close">{{ tr('취소') }}</button>
        <button type="button" class="primary bundle-target" :disabled="!canSave || !!editor.conflict" :aria-busy="busy ? 'true' : undefined" @click="save">{{ busy ? tr('저장하는 중') : editor.base ? tr('저장하기') : tr('묶음 만들기') }}</button>
      </template>
    </Modal>
  </section>
</template>

<style scoped>
.portfolio-bundles { display: grid; gap: var(--space-md); margin-bottom: var(--space-xl); }
.portfolio-bundles h3, .portfolio-bundles p { margin: 0; }
.bundle-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-sm); }
.bundle-failed { display: grid; justify-items: start; gap: var(--space-sm); }
/* compact의 --control-height(42px)로는 모자라 누르는 높이를 따로 받친다 */
.bundle-head button, .bundle-failed button, .bundle-actions button, .bundle-target { min-height: var(--input-height); }
.bundle-list, .bundle-order { margin: 0; padding: 0; list-style: none; }
.bundle-list > li, .bundle-order > li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-sm); padding: var(--space-sm) 0; border-top: 1px solid var(--color-hairline); }
.bundle-info, .bundle-order > li > span:first-child { flex: 1 1 200px; min-width: 0; overflow-wrap: anywhere; }
.bundle-info { display: grid; gap: var(--space-xs); }
.bundle-actions { display: flex; flex-wrap: wrap; gap: var(--space-sm); }
.bundle-error { flex-basis: 100%; }
.bundle-pick { display: grid; gap: var(--space-xs); min-width: 0; margin: var(--space-lg) 0 0; padding: 0; border: 0; }
.bundle-pick legend { font-weight: 600; }
.bundle-check { display: flex; align-items: center; gap: var(--space-sm); min-height: var(--input-height); margin: 0; font-weight: 400; overflow-wrap: anywhere; }
.bundle-check input { flex: none; width: auto; margin: 0; }
.bundle-order-title { margin: var(--space-lg) 0 var(--space-xs); font-weight: 600; }
.figure { font-variant-numeric: tabular-nums; }
</style>
<style>
/* 공용 편집 창의 글 입력(41px)·닫기(40px)·다시 시도와 비교 버튼(42px)을 이 창(.bundle-pick)에서만 44px로 받친다 */
.app-dialog:has(.bundle-pick) :is(button, input:not([type='checkbox'])) { min-height: var(--input-height); }
.app-dialog:has(.bundle-pick) .modal-head button { min-width: var(--input-height); }
</style>
