// 일일 보고 창의 상태: 일일 양식의 읽기·저장·되돌리기와 적고 있는 업무일지로 만든 글(가져오기 설계 8-5).
import { computed, onScopeDispose, reactive } from 'vue'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import { session, sessionNotice } from '../../features/auth/session.js'
import { DAILY_TEMPLATE, renderDaily } from '../../features/work/weeklyReport.mjs'
import { tr } from '../../store/locale'
import { resetTemplate, templateDraft, workRecord } from './workRecord.mjs'

// 자리표시는 글에 그대로 적는 이름이라 옮기지 않는다
export const DAILY_FIELDS = [
  { key: 'body', label: '전체 글', marks: '{날짜} {이름} {연차} {공수} {작업} {예정}', rows: 9 },
  { key: 'project', label: '프로젝트 줄', marks: '{프로젝트}', rows: 2 },
  { key: 'sub', label: '하위 구분 줄', marks: '{하위}', rows: 2 },
  { key: 'item', label: '작업 줄', marks: '{작업}', rows: 2 },
  { key: 'detail', label: '세부 줄', marks: '{세부}', rows: 2 },
]

/** source()는 renderDaily에 넘길 { name, log, day }다. 돌려주는 모양은 TemplateDialog의 weekly와 같다. */
export function useDaily(client, source) {
  const owner = session.userId
  const template = workRecord({ read: () => client.dailyTemplate(), write: (_, body) => client.saveDailyTemplate(body), toDraft: templateDraft(DAILY_TEMPLATE) })
  // 양식을 읽기 전에는 글을 만들지 않는다. 저장해 둔 양식 대신 기본 양식의 글을 복사하게 된다
  const render = (shape) => (template.state.status === 'ready' ? renderDaily({ template: shape, ...source() }) : { text: '', removedLines: 0 })
  const report = computed(() => render(template.state.record))
  const preview = computed(() => render(template.state.draft))
  let left = false
  const reset = () => resetTemplate(template, { read: () => client.dailyTemplate(), remove: (version) => client.resetDailyTemplate(version), blank: DAILY_TEMPLATE, confirm: tbConfirm, tr, moved: () => left, left: () => left })
  onScopeDispose(() => {
    left = true
    // 고치던 일일 양식은 보관하지 않는다. 계정이 바뀌어 사라지면 사실만 알린다
    if (session.userId !== owner && template.state.dirty) sessionNotice.lostDraft = true
    template.dispose()
  })
  void template.load()
  return reactive({ template, report, preview, phaseNote: '', resetTemplate: reset })
}
