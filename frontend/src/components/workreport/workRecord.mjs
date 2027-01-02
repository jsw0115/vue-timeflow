// 계정 기록 한 건의 초안·저장·충돌을 맡는다. 저장이 실패하거나 409여도 적던 초안은 지우지 않는다.
import { computed, reactive } from 'vue'
import { hideSecrets, sameHidden, showSecrets } from '../../features/work/secrets.mjs'

const copyOf = (value) => JSON.parse(JSON.stringify(value))

/** 양식 기록의 초안. 기록에 없는 칸은 기본 양식(blank)의 값이다. */
export const templateDraft = (blank) => (record) => Object.fromEntries(Object.keys(blank).map((key) => [key, record?.[key] ?? blank[key]]))

/**
 * read(key)는 서버 기록(없으면 null), write(key, body)는 저장한 기록을 준다.
 * toDraft(기록|null)는 화면에서 고치는 값, toBody(초안)는 보낼 값이다. onSaved는 저장이 끝난 뒤 부른다.
 */
export function workRecord({ read, write, toDraft, toBody = (draft) => draft, onSaved = () => {} }) {
  const state = reactive({
    status: 'idle', key: null, record: null, draft: null, base: '', saving: false, saved: false, failure: '', detail: '', latest: null,
    dirty: computed(() => state.status === 'ready' && JSON.stringify(state.draft) !== state.base),
  })
  let run = 0

  /** 읽은 기록으로 초안을 새로 연다. */
  function open(record, key = state.key, draft = toDraft(record)) {
    run++
    Object.assign(state, { status: 'ready', key, record, draft: copyOf(draft), base: JSON.stringify(draft), saving: false, saved: false, failure: '', detail: '', latest: null })
  }
  async function load(key = null) {
    const at = ++run
    Object.assign(state, { status: 'loading', key, record: null, draft: null, saving: false, saved: false, failure: '', detail: '', latest: null })
    try {
      const record = await read(key)
      if (at === run) open(record ?? null, key)
    } catch {
      if (at === run) state.status = 'error'
    }
  }
  const ensure = () => (state.status === 'idle' || state.status === 'error' ? load() : undefined)

  /** send(version)가 끝나면 sent를 저장한 값으로 본다. 409면 최신 기록을 읽어 latest에 두고, 고를 때까지 아무것도 바꾸지 않는다. */
  async function submit(send, sent) {
    if (state.saving || state.status !== 'ready') return false
    const at = run
    Object.assign(state, { saving: true, saved: false, failure: '', detail: '', latest: null })
    try {
      const record = (await send(state.record?.version)) ?? null
      if (at !== run) return false
      Object.assign(state, { record, base: JSON.stringify(sent), saving: false, saved: true })
      onSaved(record)
      return true
    } catch (error) {
      if (at !== run) return false
      if (error?.status === 409) {
        state.failure = 'conflict'
        try {
          const record = (await read(state.key)) ?? null
          if (at === run) state.latest = { record, draft: toDraft(record) }
        } catch { /* 최신 내용을 읽지 못했다. 다시 저장하면 다시 읽는다 */ }
      } else Object.assign(state, { failure: 'failed', detail: error?.status === 400 || error?.timeout ? error.message : '' })
      if (at === run) state.saving = false
      return false
    }
  }
  function save(draft = state.draft) {
    const sent = copyOf(draft)
    return submit((version) => write(state.key, { ...toBody(sent), ...(version == null ? {} : { version }) }), sent)
  }
  function keepMine() {
    state.record = state.latest.record
    return save()
  }
  const useLatest = () => open(state.latest.record)
  /** 적던 초안과 기준 version. 비밀번호로 보이는 줄은 자리만 남기고 뺀다. 고친 것이 없으면 undefined다. */
  const keep = () => (state.dirty ? { draft: hideSecrets(state.draft, toDraft(state.record)), version: state.record?.version } : undefined)
  /** keep이 준 초안을 되돌린다. 그사이 바뀌었으면 409와 같이 비교하게 한다. */
  function refill({ draft, version }) {
    const { record } = state, changed = record?.version !== version
    if (changed && sameHidden(draft, toDraft(record))) return
    state.draft = showSecrets(draft, toDraft(record))
    if (!state.dirty || !changed) return
    Object.assign(state, { failure: 'conflict', latest: { record, draft: toDraft(record) }, record: record && version != null ? { ...record, version } : null })
  }
  const dispose = () => { run++ }
  return { state, open, load, ensure, submit, save, keepMine, useLatest, keep, refill, dispose }
}

/**
 * 저장한 양식을 지워 기본 양식으로 되돌린다. template은 workRecord가 준 양식 기록이다. read·remove는 서버의 양식 읽기·지우기,
 * confirm·tr은 부르는 쪽의 확인 창·번역, moved()는 묻는 사이 보던 것이 바뀌었는지, left()는 화면을 떠났는지다.
 */
export async function resetTemplate(template, { read, remove, blank, confirm, tr, moved, left }) {
  if (!(await confirm({
    tone: 'destructive',
    title: tr('기본 양식으로 되돌릴까요?'),
    description: tr('저장한 양식을 지워요. 업무일지와 계획은 그대로예요.'),
    confirmLabel: tr('되돌리기'),
  })) || moved()) return
  const form = template.state
  let refused = false, latest = null
  // 409여도 비교 화면으로 보내지 않는다. 그 화면의 '내 내용으로 다시 저장'은 되돌리기가 아니라 고치던 양식을 저장한다
  const reset = async (version) => {
    try { return await remove(version) } catch (error) { if (error?.status !== 409) throw error }
    refused = true
    latest = null
    latest = await read()
    if (left()) throw new Error('left') // 화면을 떠났으면 다른 화면에서 묻지 않는다
    if (latest && !(await confirm({
      tone: 'destructive',
      title: tr('그래도 기본 양식으로 되돌릴까요?'),
      description: tr('다른 곳에서 양식을 먼저 바꿨어요. 되돌리면 그 양식을 지워요.'),
      confirmLabel: tr('되돌리기'),
    }))) throw new Error('declined')
    if (left()) throw new Error('left')
    refused = false
    return latest ? reset(latest.version) : null // null이면 다른 곳에서 이미 되돌렸다
  }
  if (!form.record || await template.submit(reset, templateDraft(blank)(null))) return template.open(null)
  if (!refused || left()) return
  if (latest && !form.dirty) template.open(latest)
  else form.detail = tr('다른 곳에서 양식을 먼저 바꿔서 되돌리지 않았어요. 다시 시도해 주세요.')
}
