// 주간보고 탭의 상태: 그 주의 업무일지·이번 주와 차주 계획·양식·미리보기 글(설계 4-3·4-5·6-5·11-6).
import { computed, onScopeDispose, reactive, watch } from 'vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import { session } from '../../features/auth/session.js'
import { dayBoundary } from '../../features/records/dayBoundary.mjs'
import { currentPhase, phaseTotals } from '../../features/work/phases.mjs'
import { carryOver } from '../../features/work/weekPlan.mjs'
import { DEFAULT_TEMPLATE, renderWeekly } from '../../features/work/weeklyReport.mjs'
import { addDays, summarize, weekStart } from '../../features/work/workSummary.mjs'
import { tr } from '../../store/locale'
import { wbsNodes, wbsStore } from '../../store/wbs'
import { workRecord } from './workRecord.mjs'

const TEMPLATE_KEYS = Object.keys(DEFAULT_TEMPLATE)
const templateDraft = (record) => Object.fromEntries(TEMPLATE_KEYS.map((key) => [key, record?.[key] ?? DEFAULT_TEMPLATE[key]]))
const usesPhase = (shape) => /\{단계(공수)?\}/.test(shape?.project ?? '')

const blankOwn = () => ({ projectId: '', sub: '', title: '' })

export function useWeekly(client) {
  const state = reactive({ status: 'idle', monday: '', today: '', days: null, override: null, phaseDays: null, phaseFailed: false })
  let run = 0, phaseRun = 0

  const weekPlan = (onSaved) => {
    const plan = workRecord({
      read: async (monday) => (await client.week(monday)).plan,
      write: client.saveWeek,
      toDraft: (record) => ({ items: record?.items ?? [] }),
      onSaved,
    })
    Object.assign(plan.state, { candidates: [], known: [] })
    // 더하기를 누르기 전의 직접 입력. 탭을 옮기면 칸이 사라지므로 여기에 둔다
    plan.own = reactive(blankOwn())
    return plan
  }
  function openWeek(plan, monday, answer) {
    const { items, candidates, known } = carryOver({ ...answer, logs: state.days.logs, weekStart: monday })
    plan.open(answer.plan, monday, { items })
    Object.assign(plan.state, { candidates, known })
  }
  const next = weekPlan()
  // 이번 주 계획을 저장하면 그것이 차주의 '지난 계획'이 된다. 차주를 아직 저장하거나 고치지 않았으면 다시 모은다
  const current = weekPlan((record) => {
    if (!next.state.record && !next.state.dirty && !next.state.saving) openWeek(next, next.state.key, { plan: null, previous: record })
  })
  const template = workRecord({ read: () => client.template(), write: (_, body) => client.saveTemplate(body), toDraft: templateDraft })

  /** monday를 주지 않으면 보던 주(처음이면 이번 주)를 다시 읽는다. */
  async function load(monday = state.monday) {
    const at = ++run
    Object.assign(state, { status: 'loading', monday, days: null, override: null })
    for (const plan of [current, next]) Object.assign(plan.own, blankOwn())
    // 시간대·하루 시작을 모르면 미확인과 남은 근무일이 어긋난다
    await dayBoundary.settled()
    if (at !== run) return
    state.today = dayBoundary.today()
    const week = monday || weekStart(state.today), after = addDays(week, 7)
    state.monday = week
    try {
      const [days, thisAnswer, nextAnswer] = await Promise.all([
        client.days(addDays(week, -56), addDays(week, 6)), client.week(week), client.week(after),
        template.state.status === 'ready' ? undefined : template.load(),
      ])
      if (at !== run) return
      if (template.state.status !== 'ready') throw new Error('template')
      state.days = days
      openWeek(current, week, thisAnswer)
      openWeek(next, after, nextAnswer)
      state.status = 'ready'
    } catch {
      if (at === run) state.status = 'error'
    }
  }
  const ensure = () => (state.status === 'idle' || state.status === 'error' ? load() : undefined)

  const ready = computed(() => state.status === 'ready')
  const sunday = computed(() => (state.monday ? addDays(state.monday, 6) : ''))
  const summary = computed(() => (ready.value ? summarize({ ...state.days, from: state.monday, to: sunday.value, today: state.today }) : null))

  // 양식의 프로젝트 줄에 {단계}·{단계공수}가 있을 때만 단계 시작일부터의 일지를 더 읽는다
  const wantsPhase = computed(() => ready.value && (usesPhase(template.state.record) || usesPhase(template.state.draft)))
  const targets = computed(() => {
    if (!wantsPhase.value) return []
    const ids = new Set([...summary.value.projects, ...next.state.draft.items].map((entry) => entry.projectId))
    return [...ids].map((projectId) => ({ projectId, phase: currentPhase(wbsNodes.value, projectId, addDays(state.monday, 4)) })).filter((entry) => entry.phase)
  })
  const phaseFrom = computed(() => {
    const first = targets.value.map((entry) => entry.phase.startDate).sort()[0] ?? ''
    const floor = first && addDays(sunday.value, -399)
    return first < floor ? floor : first
  })
  async function loadPhases() {
    const at = ++phaseRun
    Object.assign(state, { phaseDays: null, phaseFailed: false })
    if (!phaseFrom.value) return
    const from = phaseFrom.value, to = sunday.value
    try {
      const days = await client.days(from, to)
      if (at === phaseRun) state.phaseDays = { ...days, from, to }
    } catch {
      if (at === phaseRun) state.phaseFailed = true
    }
  }
  watch(() => phaseFrom.value && `${state.monday}|${phaseFrom.value}`, loadPhases)
  const phases = computed(() => {
    if (!state.phaseDays) return undefined
    const { rows } = phaseTotals({ summary: summarize({ ...state.phaseDays, today: state.today }), wbs: wbsNodes.value })
    return Object.fromEntries(targets.value.map(({ projectId, phase }) => [projectId, { title: phase.title, md: rows.find((row) => row.projectId === projectId && row.phaseId === phase.id)?.md ?? 0 }]))
  })
  /** 단계를 글에 넣지 못한 까닭. 빈칸으로 두고 말없이 넘어가지 않는다. */
  const phaseNote = computed(() => {
    if (!wantsPhase.value) return ''
    if (wbsStore.state.error || state.phaseFailed) return 'failed'
    return wbsStore.state.loading || (phaseFrom.value && !state.phaseDays) ? 'loading' : ''
  })
  const retryPhases = () => (wbsStore.state.error ? wbsStore.reload() : loadPhases())

  const name = computed(() => dayBoundary.state.profile?.nickname || session.nickname || '')
  const renderWith = (shape) => (ready.value
    ? renderWeekly({ template: shape, name: name.value, weekStart: state.monday, logs: state.days.logs, summary: summary.value, nextPlan: next.state.draft.items, phases: phases.value })
    : { text: '', removedLines: 0 })
  const report = computed(() => renderWith(template.state.record))
  const preview = computed(() => renderWith(template.state.draft))
  // 고친 글은 계획·양식이 바뀌어도 그대로 둔다. 다시 만들기를 눌러야 바뀐다
  const text = computed({ get: () => state.override ?? report.value.text, set: (value) => { state.override = value === report.value.text ? null : value } })
  const saving = computed(() => current.state.saving || next.state.saving)

  const unsaved = computed(() => state.override != null || [current, next].some((plan) => plan.state.dirty || plan.own.title.trim()))

  async function moveTo(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || saving.value) return
    const at = run, monday = weekStart(date)
    if (monday === state.monday) return
    if (ready.value && unsaved.value && !(await tbConfirm({
      tone: 'destructive',
      title: tr('다른 주로 옮길까요?'),
      description: tr('고친 글과 저장하지 않은 계획은 사라져요. 저장한 계획과 업무일지는 그대로예요.'),
      confirmLabel: tr('옮기기'),
    }))) return
    if (at === run) await load(monday)
  }
  async function regenerate() {
    const at = run
    if (state.override == null) return
    if (await tbConfirm({
      tone: 'destructive',
      title: tr('글을 다시 만들까요?'),
      description: tr('고친 글이 지금 기록과 계획으로 만든 글로 바뀌어요. 되돌릴 수 없어요.'),
      confirmLabel: tr('다시 만들기'),
    }) && at === run) state.override = null
  }
  let left = false
  async function resetTemplate() {
    const at = run
    if (!(await tbConfirm({
      tone: 'destructive',
      title: tr('기본 양식으로 되돌릴까요?'),
      description: tr('저장한 양식을 지워요. 업무일지와 계획은 그대로예요.'),
      confirmLabel: tr('되돌리기'),
    })) || at !== run) return
    const form = template.state
    let refused = false, latest = null
    // 409여도 비교 화면으로 보내지 않는다. 그 화면의 '내 내용으로 다시 저장'은 되돌리기가 아니라 고치던 양식을 저장한다
    const reset = async (version) => {
      try { return await client.resetTemplate(version) } catch (error) { if (error?.status !== 409) throw error }
      refused = true
      latest = null
      latest = await client.template()
      if (left) throw new Error('left') // 화면을 떠났으면 다른 화면에서 묻지 않는다
      if (latest && !(await tbConfirm({
        tone: 'destructive',
        title: tr('그래도 기본 양식으로 되돌릴까요?'),
        description: tr('다른 곳에서 양식을 먼저 바꿨어요. 되돌리면 그 양식을 지워요.'),
        confirmLabel: tr('되돌리기'),
      }))) throw new Error('declined')
      refused = false
      return latest ? reset(latest.version) : null // null이면 다른 곳에서 이미 되돌렸다
    }
    if (!form.record || await template.submit(reset, templateDraft(null))) return template.open(null)
    if (!refused || left) return
    if (latest && !form.dirty) template.open(latest)
    else form.detail = tr('다른 곳에서 양식을 먼저 바꿔서 되돌리지 않았어요. 다시 시도해 주세요.')
  }

  onScopeDispose(() => { left = true; run++; phaseRun++; for (const record of [current, next, template]) record.dispose() })
  return reactive({ state, current, next, template, summary, report, preview, text, unsaved, saving, sunday, phaseNote, load, ensure, moveTo, regenerate, resetTemplate, retryPhases })
}
