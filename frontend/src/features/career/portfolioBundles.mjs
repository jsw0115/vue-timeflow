// 목적별 포트폴리오 묶음(PR-26): 담은 항목 찾기, 편집 값, 순서 바꾸기, 편집 창 상태, 저장·삭제 실패 안내, 내보낼 범위와 문서.
import { computed, ref, watch } from 'vue'
import { createSaveState } from '../records/saveState.mjs'
import { filledSections } from './portfolioItems.mjs'

/** 서버 FeatureInput의 PORTFOLIO_BUNDLE_ITEM_LIMIT·PORTFOLIO_BUNDLE_LIMIT과 같다. */
export const MAX_BUNDLE_ITEMS = 50
export const MAX_BUNDLES = 20

/** 묶음 순서대로의 항목. 지운 항목의 ID는 건너뛴다. */
export function bundleItems(bundle, items) {
  const byId = new Map(items.map((item) => [item.id, item]))
  return (bundle?.itemIds ?? []).map((id) => byId.get(id)).filter(Boolean)
}
export const missingCount = (bundle, items) => (bundle?.itemIds?.length ?? 0) - bundleItems(bundle, items).length

/** 편집 창 초기값. 항목을 다 불러온 뒤에 불러야 한다(아니면 담은 항목이 모두 빠진다). */
export const bundleDraft = (bundle, items) => ({ title: bundle?.title ?? '', purpose: bundle?.purpose ?? '', itemIds: bundleItems(bundle, items).map((item) => item.id) })

export const toggleItem = (ids, id) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])

export function moveItem(ids, index, delta) {
  const next = [...ids]
  const to = index + delta
  if (index >= 0 && index < ids.length && to >= 0 && to < ids.length) next.splice(to, 0, ...next.splice(index, 1))
  return next
}

/** 내보낼 문서(PR-26). 묶음 이름·목적 메모가 나가지 않도록 묶음이 아니라 항목만 받는다. */
export function portfolioDocument(items, { name, visibilityLabel }) {
  return {
    title: name + ' 포트폴리오',
    sections: [
      { type: 'title', text: name + ' 포트폴리오' },
      { type: 'meta', text: '항목 ' + items.length + '건 · 공개 범위 ' + visibilityLabel },
      { type: 'table', head: ['항목', '종류', '수정일'], rows: items.map((p) => [p.title, p.kind, p.updated]) },
      // 항목별 구성 칸과 결과물 링크(PR-26). 근거 연결(활동·경력)은 내보내지 않는다
      ...items.flatMap((p) => [
        { type: 'h2', text: p.title },
        ...filledSections(p).flatMap((sec) => [{ type: 'meta', text: sec.label }, { type: 'p', text: sec.value }]),
        ...((p.links ?? []).length ? [{ type: 'meta', text: '결과물 링크' }, { type: 'list', items: p.links }] : []),
      ]),
    ],
  }
}

/** 고른 내보내기 범위. bundles는 지금 고를 수 있는 묶음을 돌려주는 함수다. 고른 묶음이 사라지면(삭제·계정 전환) 전체('')로 되돌린다. */
export function createBundlePick(bundles) {
  const id = ref('')
  const bundle = computed(() => bundles().find((b) => b.id === id.value) ?? null)
  watch(bundle, (found) => { if (!found) id.value = '' }, { flush: 'sync' })
  return { id, bundle }
}

/** 누른 버튼이 사라져 포커스가 문서로 떨어졌으면 제목으로 돌려보낸다. wait는 화면이 갱신될 때까지 기다리는 nextTick이다. */
export async function rescueFocus(doc, heading, wait) {
  await wait()
  if (doc.activeElement === doc.body) heading?.focus()
}

/** 만들기의 409는 버전 충돌이 아니라 개수 상한이다. 서버 안내를 그대로 보이고 비교 화면은 열지 않는다. */
export function rejectCreate(error) {
  if (error.status === 409) error.kind = 'invalid'
  throw error
}

/** 삭제에는 비교할 입력이 없어 저장용 충돌 문구를 쓰지 않는다. 이미 지워졌거나 계정이 바뀌었으면 알리지 않는다. */
export function deleteFailureText(error) {
  if (error?.kind === 'notFound' || error?.kind === 'stale') return ''
  return {
    conflict: '다른 곳에서 먼저 고쳐서 삭제하지 않았어요. 최신 내용을 확인한 뒤 다시 삭제해 주세요.',
    unread: '다른 곳에서 먼저 고쳐서 삭제하지 않았어요. 최신 내용을 불러오지 못했으니 다시 시도해 주세요.',
    network: '삭제하지 못했어요. 연결을 확인하고 다시 시도해 주세요.',
  }[error?.kind] ?? '삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
}

/**
 * 편집 창의 상태. 탭·화면을 옮겨도 남도록 패널 밖에 하나만 만든다(store/career.js).
 * store는 bundleStore, items·ready·owner는 지금 값을 돌려주는 함수다. 창마다 { base, draft, saving, conflict }를 따로 갖는다.
 * 창은 저장 중에도 닫힌다(Chromium은 Esc를 두 번 누르면 cancel을 막아도 dialog를 닫는다). 닫은 창의 저장이 실패하면 failed에 남긴다.
 * 저장·삭제가 끝나지 않은 기록에 다시 보내면 요청 없이 성공으로 답하므로(syncedCollection), 그동안은 열거나 보내지 않는다.
 */
export function createBundleEditor({ store, items, ready, owner }) {
  const editor = ref(null)
  const sending = ref(null)
  const failed = ref(null)
  const busy = computed(() => !!sending.value)
  const canSave = computed(() => ready() && !!editor.value?.draft.title.trim() && editor.value.draft.itemIds.length > 0 && editor.value.draft.itemIds.length <= MAX_BUNDLE_ITEMS)
  // 이전 계정의 입력은 어디에도 남기지 않는다
  watch(owner, () => { editor.value = sending.value = failed.value = null }, { flush: 'sync' })
  // 창의 입력은 남아 있는 항목만 담는다(열려 있는 창·다시 연 실패 입력). 지운 ID가 남으면 순서 자리·개수·저장 가능이 어긋난다
  watch([editor, () => items().map((item) => item.id).join()], () => {
    if (editor.value && ready()) editor.value.draft.itemIds = bundleItems(editor.value.draft, items()).map((item) => item.id)
  }, { flush: 'sync' })
  function open(bundle = null) {
    if (!ready() || busy.value || (bundle && store.isPending(bundle))) return
    const draft = bundleDraft(bundle, items())
    // pristine은 작성 중 닫기의 기준이다. 저장에 실패한 입력을 다시 열어도 작성 중으로 남는다
    editor.value = { base: bundle ? { ...bundle } : null, draft, pristine: JSON.stringify(draft), saving: createSaveState(), conflict: null }
  }
  function close() { editor.value = null }
  function reopen() {
    if (!failed.value || busy.value || store.isPending(failed.value.base)) return
    editor.value = failed.value
    failed.value = null
  }
  /** 지운 묶음의 실패 안내는 걷는다. */
  function forget(id) { if (failed.value?.base?.id === id) failed.value = null }
  async function save() {
    const current = editor.value
    if (!canSave.value || busy.value || store.isPending(current.base)) return
    const { base, draft } = current
    const values = { title: draft.title.trim(), purpose: draft.purpose, itemIds: [...draft.itemIds] }
    current.conflict = null
    sending.value = current
    const result = await current.saving.run(() => (base ? store.update(base, values) : store.create(values).catch(rejectCreate)))
    // 그사이 계정이 바뀌어 비웠으면 결과를 버린다
    if (sending.value !== current) return
    sending.value = null
    if (result.ok) {
      if (base) forget(base.id)
      // 만들기에는 ID가 없어 같은 이름으로 다시 만들었으면 같은 묶음으로 본다. 남겨 두면 "다시 열기"로 저장해 둘이 된다
      else if (failed.value && !failed.value.base && failed.value.draft.title.trim() === values.title) failed.value = null
      if (editor.value === current) editor.value = null
      return
    }
    if (result.error.kind === 'conflict') current.conflict = { latest: { ...result.error.latest } }
    if (editor.value !== current) failed.value = current
  }
  function keepMine() {
    editor.value.base = { ...editor.value.conflict.latest }
    editor.value.conflict = null
    save()
  }
  return { editor, failed, busy, canSave, open, close, reopen, forget, save, keepMine }
}
