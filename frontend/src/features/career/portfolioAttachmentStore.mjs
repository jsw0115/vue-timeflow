// 포트폴리오 첨부 목록을 계정 단위로 한 번 불러와 항목 줄의 건수와 수정 창 패널이 함께 쓴다. 계정이 바뀌면 비우고 이전 계정의 늦은 응답은 버린다(PR-26 ②).
import { reactive, watch } from 'vue'
import { publicCounts } from './portfolioAttachments.mjs'

/** client는 createPortfolioAttachmentClient의 결과, owner는 로그인 계정 ID를 돌려주는 함수다(없으면 로그아웃). */
export function createPortfolioAttachmentStore({ client, owner }) {
  const state = reactive({ list: [], loaded: false, loading: false, error: null })
  // 계정이 바뀔 때마다 오른다. 요청이 시작될 때의 값과 다르면 그 결과는 이전 계정의 것이다
  let generation = 0, loads = 0, wanted = false

  const stale = () => Object.assign(new Error('계정이 바뀌어 이전 요청의 결과를 반영하지 않았어요.'), { kind: 'stale' })
  async function guarded(run) {
    const expected = generation
    let result
    try { result = await run() } catch (error) { throw expected !== generation ? stale() : error }
    if (expected !== generation) throw stale()
    return result
  }
  const place = (row) => {
    const index = state.list.findIndex((item) => item.id === row.id)
    if (index >= 0) state.list.splice(index, 1, row)
    else state.list.push(row)
    return row
  }

  async function load() {
    wanted = true
    const mine = ++loads
    if (!owner()) return
    state.loading = true
    state.error = null
    try {
      const rows = await guarded(() => client.list())
      if (mine !== loads) return
      state.list = rows ?? []
      state.loaded = true
    } catch (error) {
      if (mine === loads && error.kind !== 'stale') state.error = error
    } finally {
      if (mine === loads) state.loading = false
    }
  }
  const ensure = () => (state.loaded || state.loading ? Promise.resolve() : load())
  // 불러 달라고 한 적이 있으면 새 계정의 목록을 바로 다시 불러온다
  watch(owner, () => {
    generation++
    loads++
    state.list = []
    state.loaded = false
    state.loading = false
    state.error = null
    if (wanted) void load()
  }, { flush: 'sync' })

  return {
    state,
    load,
    ensure,
    forItem: (itemId) => state.list.filter((row) => row.itemId === itemId),
    countsFor: (itemId) => publicCounts(state.list.filter((row) => row.itemId === itemId)),
    totalBytes: () => state.list.reduce((sum, row) => sum + (row.sizeBytes || 0), 0),
    async upload(itemId, file) { return place(await guarded(() => client.upload(itemId, file))) },
    async setShared(id, shared) { return place(await guarded(() => client.setShared(id, shared))) },
    async remove(id) {
      // 이미 지워진 파일(404)이면 지우려던 결과와 같으니 목록에서도 뺀다
      try { await guarded(() => client.remove(id)) } catch (error) { if (error.status !== 404) throw error }
      state.list = state.list.filter((row) => row.id !== id)
    },
    /** 항목을 지우면 서버가 그 첨부도 지우므로 목록에서 뺀다. */
    dropItem(itemId) { state.list = state.list.filter((row) => row.itemId !== itemId) },
  }
}
