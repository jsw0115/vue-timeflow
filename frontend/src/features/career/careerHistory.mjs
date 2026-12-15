// 경력 수정·삭제 이력(PR-24): 요청 경로와, 이력을 칸별 이전·이후 행으로 바꾸는 규칙.
import { EMPLOYMENT_STATUSES, employmentTypeLabel, korean } from './careerPeriods.mjs'

const historyPath = '/api/work/career/history'
export function createCareerHistoryClient(request) {
  return {
    list: () => request(historyPath),
    purge: (careerId) => request(`${historyPath}/${encodeURIComponent(careerId)}`, { method: 'DELETE' }),
  }
}

// 404는 다른 곳에서 이미 지운 것일 수 있어 다시 읽고, 그 경력의 이력이 남아 있으면(동시 수정이 지우기를 되돌린 것) 실패로 본다
export async function purgeFailed(careerId, { purge, reload }) {
  let missing = false
  try { await purge(careerId) } catch (error) {
    if (error.status !== 404) return true
    missing = true
  }
  const list = await reload()
  return missing && !!list?.some((group) => group.careerId === careerId)
}

// 문서 버전의 기간은 월까지라 일만 고친 것이 사라지므로 날짜를 그대로 보인다. 기간은 시작일이 없을 때만 넣는다
export function historyRows(item, { maskCompany = false, t = korean } = {}) {
  const c = item ?? {}
  const status = EMPLOYMENT_STATUSES.find((s) => s.value === c.employmentStatus)?.label
  return [
    [t('프로젝트'), c.title],
    [t('역할'), c.role],
    [t('회사'), maskCompany && c.company ? t('회사명 비공개') : c.company],
    [t('부서'), c.department],
    [t('고용 형태'), c.employmentType ? t(employmentTypeLabel(c.employmentType)) : ''],
    [t('재직 상태'), status ? t(status) : ''],
    [t('시작일'), c.startDate],
    [t('종료일'), c.endDate],
    ...(c.startDate ? [] : [[t('기간'), c.period]]),
    [t('기술'), c.stack],
    [t('담당 업무'), c.duties],
    [t('성과'), (c.achievements ?? []).join('\n')],
  ].map(([label, value]) => [label, String(value ?? '')])
}

export const shown = (value, t = korean) => value || t('(비어 있음)')
// 여러 줄 값(성과)은 '이전 → 이후'가 줄 중간에 붙어 경계가 흐려지므로 이전·이후 두 덩어리로 나눈다. 삭제 항목은 이전 내용만 있다
export const isPair = (action, { before, after }) => action !== 'deleted' && (before.includes('\n') || after.includes('\n'))
export const changeText = (action, change, t = korean) => (action === 'deleted' ? change.before : `${shown(change.before, t)} → ${shown(change.after, t)}`)

/**
 * 서버 목록(entries는 최신순, snapshot은 그 변경 전 내용)을 화면 묶음으로 바꾼다. 최신 수정은 지금 내용과, 그 전 수정은 바로 뒤 이력과 비교한다.
 * 삭제 항목은 지우기 전에 채워져 있던 칸을 모두 보인다.
 */
export function historyGroups(list, options = {}) {
  // 빈 항목에는 시작일이 없어 모든 칸 이름이 순서대로 나온다. 기간 행은 한쪽에만 있을 수 있어 이름으로 짝을 맞춘다
  const labels = historyRows({}, options).map(([label]) => label)
  return (list ?? []).map(({ careerId, current, entries }) => ({
    careerId,
    title: (current ?? entries[0]?.snapshot)?.title ?? '',
    deleted: !current,
    entries: entries.map(({ version, action, changedAt, snapshot }, index) => {
      const before = new Map(historyRows(snapshot, options))
      const after = new Map(action === 'deleted' ? [] : historyRows(index ? entries[index - 1].snapshot : current, options))
      const changes = labels
        .map((label) => ({ label, before: before.get(label) ?? '', after: after.get(label) ?? '' }))
        .filter((change) => change.before !== change.after)
      return { version, action, changedAt, changes }
    }),
  }))
}
