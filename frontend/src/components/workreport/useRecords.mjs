// 기간과 상관없는 계정 기록 세 건(단가·실적 분류·결함 유형)의 상태(설계 4-6·11-3·11-4).
import { onScopeDispose } from 'vue'
import { moveItem } from '../../features/career/portfolioBundles.mjs'
import { tr } from '../../store/locale'
import { uuid } from '../../utils/uuid.mjs'
import { workRecord } from './workRecord.mjs'

const LIMITS = { categories: 50, moves: 500, picks: 2000 }
const cleaned = (words) => [...new Set((words ?? []).map((word) => word.trim()).filter(Boolean))]
const ratesOf = (record) => Object.fromEntries((record?.rates ?? []).map((entry) => [entry.projectId, entry.rate]))

export function useRecords(client) {
  // 단가 칸은 프로젝트마다 글자로 두고, 비운 칸은 보내지 않아 지워진다
  const rates = workRecord({
    read: () => client.rates(), write: (_, body) => client.saveRates(body),
    toDraft: (record) => ({ enabled: record?.enabled === true, rates: ratesOf(record) }),
    toBody: (draft) => ({ enabled: draft.enabled, rates: Object.entries(draft.rates).filter(([, rate]) => rate !== '' && rate != null).map(([projectId, rate]) => ({ projectId, rate: Number(rate) })) }),
  })
  const categories = workRecord({
    read: () => client.classify('categories'), write: (_, body) => client.saveClassify('categories', body),
    toDraft: (record) => ({ categories: record?.categories ?? [], moves: record?.moves ?? [] }),
    toBody: (draft) => ({ ...draft, categories: draft.categories.map((entry) => ({ ...entry, keywords: cleaned(entry.keywords), names: cleaned(entry.names) })) }),
  })
  const defects = workRecord({
    read: () => client.classify('defects'), write: (_, body) => client.saveClassify('defects', body),
    toDraft: (record) => ({ items: record?.items ?? [] }),
  })

  /** 켜고 끄기는 저장한 단가를 그대로 두고 enabled만 바꾼다. 다른 곳에서 먼저 저장했으면 최신 단가로 한 번 더 저장한다. */
  async function toggleAmounts() {
    const enabled = !rates.state.draft.enabled
    // 끌 때는 저장을 기다리지 않고 바로 감춘다
    if (!enabled) rates.state.draft.enabled = false
    const flip = () => {
      const record = rates.state.record
      return rates.submit((version) => client.saveRates({ enabled, rates: record?.rates ?? [], ...(version == null ? {} : { version }) }), { enabled, rates: ratesOf(record) })
    }
    let done = await flip()
    if (!done && rates.state.latest) {
      const before = ratesOf(rates.state.record)
      const typed = Object.entries(rates.state.draft.rates).filter(([projectId, rate]) => rate !== before[projectId])
      rates.open(rates.state.latest.record)
      Object.assign(rates.state.draft.rates, Object.fromEntries(typed))
      if (!enabled) rates.state.draft.enabled = false
      done = await flip()
    }
    if (done) rates.state.draft.enabled = enabled
  }
  function rateProblem() {
    const bad = Object.values(rates.state.draft?.rates ?? {}).some((rate) => rate !== '' && rate != null && !(Number.isInteger(Number(rate)) && Number(rate) >= 0))
    return bad ? tr('단가는 0 이상의 정수로 적어 주세요.') : ''
  }

  /** categoryId가 비면 옮김을 지워 자동 배정으로 돌린다. */
  function move(key, categoryId) {
    const draft = categories.state.draft
    draft.moves = [...draft.moves.filter((entry) => entry.key !== key), ...(categoryId ? [{ key, categoryId }] : [])]
  }
  const addCategory = () => { categories.state.draft.categories.push({ id: uuid(), name: '', projectIds: [], keywords: [], names: [] }) }
  /** 같은 기준에 여러 분류가 맞으면 앞의 분류에 들어가므로(classify) 순서도 저장하는 값이다. */
  function moveCategory(index, delta) {
    const draft = categories.state.draft
    draft.categories = moveItem(draft.categories, index, delta)
  }
  function removeCategory(id) {
    const draft = categories.state.draft
    draft.categories = draft.categories.filter((entry) => entry.id !== id)
    draft.moves = draft.moves.filter((entry) => entry.categoryId !== id)
  }
  function categoryProblem() {
    const draft = categories.state.draft
    if (!draft) return ''
    if (draft.categories.some((entry) => !entry.name.trim())) return tr('분류 이름을 적어 주세요.')
    if (draft.categories.length > LIMITS.categories) return tr('분류는 50개까지 저장할 수 있어요.')
    return draft.moves.length > LIMITS.moves ? tr('옮긴 작업은 500개까지 저장할 수 있어요. 분류에 키워드를 넣어 줄여 주세요.') : ''
  }
  function pickDefect(number, type) {
    const draft = defects.state.draft
    draft.items = [...draft.items.filter((entry) => String(entry.number) !== number), ...(type ? [{ number, type }] : [])]
  }
  const defectProblem = () => ((defects.state.draft?.items.length ?? 0) > LIMITS.picks ? tr('고른 유형은 2000개까지 저장할 수 있어요.') : '')

  onScopeDispose(() => { for (const record of [rates, categories, defects]) record.dispose() })
  return { rates, categories, defects, toggleAmounts, rateProblem, move, addCategory, moveCategory, removeCategory, categoryProblem, pickDefect, defectProblem }
}
