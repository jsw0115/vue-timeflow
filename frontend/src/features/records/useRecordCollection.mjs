// 로그인 계정의 서버 기록 목록을 보관하고, 계정이 바뀌면 비우며 이전 계정의 늦은 응답을 버린다(PR-07, UF-80·UF-85).
import { reactive, watch, onScopeDispose } from 'vue'
import { session } from '../auth/session.js'

/**
 * client는 createRecordClient의 결과다. toLocal은 서버 응답을 화면에서 쓰는 모양으로 바꾼다.
 * 저장 결과는 서버 성공 응답 뒤에만 목록에 넣는다. 요청 중에 계정이 바뀌면 결과를 버리고 kind가 'stale'인 오류를 던진다.
 */
export function useRecordCollection(client, { owner = () => session.userId, toLocal = (row) => row } = {}) {
  const state = reactive({ items: [], loaded: false, loading: false, error: null })
  let generation = 0, loads = 0
  // 목록을 읽는 동안 끝난 저장·추가·삭제. id → 행, 삭제는 null
  let touched = new Map()

  // cause는 버린 실패다. saved면 요청은 성공했고 답만 버린 것이다(resend.mjs가 본다)
  const staleError = (cause) => Object.assign(new Error('계정이 바뀌어 이전 요청의 결과를 반영하지 않았어요.', { cause }), { kind: 'stale' })
  async function guarded(run) {
    const expected = generation
    let result
    try {
      result = await run()
    } catch (error) {
      if (expected !== generation) throw staleError(error)
      throw error
    }
    if (expected !== generation) throw Object.assign(staleError(), { saved: true })
    return result
  }
  const place = (row) => {
    touched.set(row.id, row)
    const index = state.items.findIndex((item) => item.id === row.id)
    if (index >= 0) state.items.splice(index, 1, row)
    return row
  }
  // 멱등 키로 다시 보낸 생성은 이미 목록에 있는 기록을 돌려줄 수 있다
  const add = (row) => {
    if (state.items.some((item) => item.id === row.id)) return place(row)
    touched.set(row.id, row)
    state.items.unshift(row)
    return row
  }
  const drop = (id) => { touched.set(id, null); state.items = state.items.filter((item) => item.id !== id) }
  // 충돌이면 목록을 최신 서버 값으로, 다른 곳에서 지워졌으면 목록에서 뺀다. 입력 중인 내용은 화면이 따로 보관한다
  async function mutate(record, run, put = (row) => place(toLocal(row))) {
    try {
      return put(await guarded(run))
    } catch (error) {
      if (error.kind === 'conflict' && error.latest) error.latest = place(toLocal(error.latest))
      if (error.kind === 'notFound') drop(record.id)
      throw error
    }
  }

  async function load() {
    const expected = ++loads
    if (!owner()) return
    state.loading = true
    state.error = null
    try {
      touched = new Map()
      let rows = await guarded(() => client.list())
      if (expected !== loads) return
      // 읽는 동안 저장·추가·삭제가 끝났으면 그 전에 읽은 목록일 수 있어 한 번 더 읽는다
      if (touched.size) {
        const before = touched
        touched = new Map()
        try {
          rows = await guarded(() => client.list())
        } catch (error) {
          if (expected !== loads) return
          // 다시 읽지 못하면 첫 목록에 그동안 끝난 저장·추가·삭제를 겹쳐 넣는다
          touched = new Map([...before, ...touched])
        }
        if (expected !== loads) return
      }
      // 마지막으로 읽는 동안 끝난 것은 겹쳐 넣는다(목록의 version이 더 새것이면 목록 값). 저장이 이어져도 계속 다시 읽지 않는다
      const newest = (id, row) => (touched.has(id) && !(touched.get(id)?.version < row.version) ? touched.get(id) : row)
      const listed = new Map((rows ?? []).map((row) => [row.id, toLocal(row)]))
      const added = [...touched].filter(([id, row]) => row && !listed.has(id)).map(([, row]) => row)
      state.items = [...added.reverse(), ...[...listed].map(([id, row]) => newest(id, row)).filter(Boolean)]
      state.loaded = true
    } catch (error) {
      if (expected === loads && error.kind !== 'stale') state.error = error
    } finally {
      if (expected === loads) state.loading = false
    }
  }
  function reset() {
    generation++
    loads++
    state.items = []
    state.loaded = false
    state.loading = false
    state.error = null
  }

  watch(owner, () => { client.forgetRejected?.(); reset(); void load() }, { immediate: true, flush: 'sync' })
  onScopeDispose(() => { generation++; loads++ })

  return {
    state,
    load,
    async create(body, options) {
      const row = toLocal(await guarded(() => client.create(body, options)).catch((error) => {
        // 새 기록에는 비교할 최신 값이 없다. 충돌로 두면 비교 화면도 문구도 나오지 않으므로 서버가 준 이유를 보인다
        if (error.kind === 'conflict') error.kind = 'invalid'
        throw error
      }))
      return add(row)
    },
    /** 한 기록을 둘로 나누고 { original, tail }을 돌려준다. 다시 보낸 요청이면 그사이 지워진 쪽은 null이다. */
    split: (record, body, options) => mutate(record, () => client.split(record, body, options), ({ original, tail }) => {
      if (!original) drop(record.id)
      return { original: original && place(toLocal(original)), tail: tail && add(toLocal(tail)) }
    }),
    update: (record, body) => mutate(record, () => client.update(record, body)),
    command: (record, action, method) => mutate(record, () => client.command(record, action, method)),
    async remove(record) {
      try {
        await guarded(() => client.remove(record))
      } catch (error) {
        if (error.kind === 'conflict' && error.latest) error.latest = place(toLocal(error.latest))
        if (error.kind === 'notFound') drop(record.id)
        throw error
      }
      drop(record.id)
    },
  }
}
