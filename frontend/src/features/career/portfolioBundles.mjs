// 목적별 포트폴리오 묶음(PR-26): 담은 항목 찾기, 편집 값, 순서 바꾸기, 저장·삭제 실패 안내.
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

/** 만들기의 409는 버전 충돌이 아니라 개수 상한이다. 서버 안내를 그대로 보이고 비교 화면은 열지 않는다. */
export function rejectCreate(error) {
  if (error.kind === 'conflict') error.kind = 'invalid'
  throw error
}

/** 삭제에는 비교할 입력이 없어 저장용 충돌 문구를 쓰지 않는다. 이미 지워졌거나 계정이 바뀌었으면 알리지 않는다. */
export function deleteFailureText(error) {
  if (error?.kind === 'notFound' || error?.kind === 'stale') return ''
  return {
    conflict: '다른 곳에서 먼저 고쳐서 삭제하지 않았어요. 최신 내용을 확인한 뒤 다시 삭제해 주세요.',
    network: '삭제하지 못했어요. 연결을 확인하고 다시 시도해 주세요.',
  }[error?.kind] ?? '삭제하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
}
