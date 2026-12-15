<script setup>
// 포트폴리오 항목 수정 창의 첨부 구역. 올리는 즉시 서버에 저장하고, 파일마다 공개 링크에 포함할지 정한다(PR-26 ②).
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { portfolioAttachmentStore as store } from '../store/career'
import { portfolioAttachmentClient } from '../features/career/portfolioAttachmentClient'
import { ACCEPT, MAX_PER_ITEM, attachmentLabel, attachmentProblem, portfolioAttachmentErrorText } from '../features/career/portfolioAttachments.mjs'
import { formatBytes } from '../features/attachments/attachmentClient.mjs'
import { tr } from '../store/locale'

// itemId가 비어 있으면 아직 저장 전인 새 항목이다
const props = defineProps({ itemId: { type: String, default: '' } })
const rows = computed(() => (props.itemId ? store.forItem(props.itemId) : []))
const heading = ref(null)
const fileInput = ref(null)
const uploading = ref(false)
const notice = ref('')
const busyId = ref('')
const rowError = ref({ id: '', text: '' })
// 항목이 바뀌거나 창이 닫힌 뒤에 도착한 응답은 화면 상태에 반영하지 않는다(목록은 저장소가 계정 기준으로 지킨다)
let epoch = 0, alive = true
onBeforeUnmount(() => { alive = false })
watch(() => props.itemId, () => {
  epoch++
  uploading.value = false
  notice.value = ''
  busyId.value = ''
  rowError.value = { id: '', text: '' }
}, { immediate: true })
watch(() => !!props.itemId, (saved) => { if (saved) void store.ensure() }, { immediate: true })
const current = (mine) => alive && mine === epoch

function choose(event) {
  const file = event.target.files?.[0]
  event.target.value = '' // 같은 파일을 다시 골라도 change가 나게 한다
  if (file) void upload(file)
}
async function upload(file) {
  if (uploading.value) return
  notice.value = attachmentProblem(file, { existing: rows.value.length, totalBytes: store.totalBytes() }, tr)
  if (notice.value) return
  const mine = epoch
  uploading.value = true
  try { await store.upload(props.itemId, file) } catch (error) {
    if (error.kind !== 'stale' && current(mine)) notice.value = portfolioAttachmentErrorText(error, tr)
  } finally { if (current(mine)) uploading.value = false }
}
// 공개 바꾸기·내려받기·삭제는 한 번에 하나씩 하고, 실패는 누른 줄 아래에 보인다
async function act(row, run) {
  if (busyId.value) return false
  const mine = epoch
  busyId.value = row.id
  rowError.value = { id: '', text: '' }
  try { await run(mine) } catch (error) {
    if (error.kind !== 'stale' && current(mine)) rowError.value = { id: row.id, text: portfolioAttachmentErrorText(error, tr) }
    return false
  } finally { if (current(mine)) busyId.value = '' }
  return true
}
const toggle = (row) => act(row, () => store.setShared(row.id, !row.shared))
const download = (row) => act(row, async (mine) => {
  const blob = await portfolioAttachmentClient.download(row.id)
  if (!current(mine)) return
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = row.name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
})
async function remove(row) {
  if (busyId.value || !window.confirm(tr('‘{name}’ 파일을 삭제할까요? 공개 링크에서도 사라져요.', { name: row.name }))) return
  if (!(await act(row, () => store.remove(row.id))) || !alive) return
  await nextTick()
  heading.value?.focus() // 지운 줄의 버튼이 사라져 포커스를 제목으로 돌린다
}
</script>

<template>
  <section class="attach-panel" aria-labelledby="portfolio-attach-title">
    <h4 id="portfolio-attach-title" ref="heading" tabindex="-1">{{ tr('첨부 파일') }} <span v-if="itemId && store.state.loaded" class="figure">{{ rows.length }}/{{ MAX_PER_ITEM }}</span></h4>
    <p v-if="!itemId" class="input-field-help">{{ tr('항목을 저장하면 파일을 올릴 수 있어요.') }}</p>
    <template v-else>
      <p class="input-field-help">{{ tr('PDF·PNG·JPEG·WebP, 파일당 5 MiB까지. 올리는 즉시 저장돼요(취소해도 남아요).') }}</p>
      <p v-if="store.state.loading && !store.state.loaded" class="input-field-help" role="status">{{ tr('첨부 파일을 불러오는 중이에요.') }}</p>
      <div v-else-if="!store.state.loaded" class="attach-failed">
        <p class="input-field-help" data-state="error" role="alert">{{ tr('첨부 파일을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.') }}</p>
        <button type="button" class="button-secondary" @click="store.load()">{{ tr('다시 시도') }}</button>
      </div>
      <template v-else>
        <div class="attach-upload">
          <button type="button" class="button-secondary" :aria-busy="uploading ? 'true' : undefined" :aria-describedby="notice ? 'portfolio-attach-notice' : undefined" @click="uploading || fileInput.click()">{{ uploading ? tr('올리는 중') : tr('파일 올리기') }}</button>
          <input ref="fileInput" class="attach-file" type="file" hidden :accept="ACCEPT" tabindex="-1" @change="choose" />
          <span v-if="uploading" class="input-field-help" role="status">{{ tr('파일을 올리는 중이에요.') }}</span>
        </div>
        <p v-if="notice" id="portfolio-attach-notice" class="input-field-help" data-state="error" role="alert">{{ notice }}</p>
        <ul v-if="rows.length" class="attach-list">
          <li v-for="row in rows" :key="row.id">
            <div class="attach-info">
              <b>{{ row.name }}</b>
              <span class="input-field-help">{{ attachmentLabel(row.mediaType, tr) }} · <span class="figure">{{ formatBytes(row.sizeBytes) }}</span></span>
            </div>
            <div class="attach-actions">
              <label class="attach-share">{{ tr('공개 링크에 포함') }}
                <button type="button" role="switch" class="toggle" :class="{ on: row.shared }" :aria-checked="row.shared" :aria-label="tr('{name} 공개 링크에 포함', { name: row.name })" :aria-busy="busyId === row.id ? 'true' : undefined" @click="toggle(row)"><em></em></button>
                <span v-if="row.shared" class="tag">{{ tr('공개') }}</span>
              </label>
              <button type="button" class="button-secondary" :aria-label="tr('{name} 내려받기', { name: row.name })" @click="download(row)">{{ tr('내려받기') }}</button>
              <button type="button" class="button-secondary" :aria-label="tr('{name} 삭제', { name: row.name })" @click="remove(row)">{{ tr('삭제') }}</button>
            </div>
            <p v-if="rowError.id === row.id" class="input-field-help attach-error" data-state="error" role="alert">{{ rowError.text }}</p>
          </li>
        </ul>
        <p v-else class="empty-state">{{ tr('아직 첨부한 파일이 없어요.') }}</p>
        <p class="input-field-help">{{ tr('공개 링크에 포함한 파일은 이 항목을 담은 링크를 연 사람이 내려받을 수 있어요(비밀번호 링크는 비밀번호를 넣은 뒤). 켜고 끄는 것은 이미 만든 링크에도 바로 적용돼요.') }}</p>
      </template>
    </template>
  </section>
</template>

<style scoped>
.attach-panel { display: grid; gap: var(--space-md); margin: var(--space-lg) 0 0; padding: var(--space-xl); border: 1px solid var(--color-hairline); border-radius: var(--radius-md); min-width: 0; }
.attach-panel h4, .attach-panel p { margin: 0; }
.attach-panel h4 { font-size: var(--type-body-size); font-weight: var(--type-heading-weight); }
.attach-failed, .attach-upload { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-md); }
/* 공용 보조 버튼(42px)로는 모자라 누르는 높이를 44px로 받친다 */
.attach-panel :is(button.button-secondary, .attach-share) { min-height: var(--input-height); }
.attach-file { display: none; }
.attach-list { display: grid; margin: 0; padding: 0; list-style: none; }
.attach-list > li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-sm) var(--space-md); padding: var(--space-md) 0; border-top: 1px solid var(--color-hairline); }
.attach-info { display: grid; flex: 1 1 200px; gap: var(--space-xs); min-width: 0; overflow-wrap: anywhere; }
.attach-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-sm) var(--space-md); }
/* 켜고 끄는 스위치는 40×24라 글자와 함께 줄 전체를 누르는 영역(44px)으로 만든다. 공용 모달 label 규칙(굵게·위 여백)은 되돌린다 */
.attach-share { display: inline-flex; align-items: center; gap: var(--space-sm); margin: 0; font-size: var(--type-body-sm-size); font-weight: 400; cursor: pointer; }
.attach-error { flex-basis: 100%; }
.figure { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
.attach-info b { overflow-wrap: anywhere; }
@media (max-width: 480px) { .attach-panel { padding: var(--space-md); } }
</style>
