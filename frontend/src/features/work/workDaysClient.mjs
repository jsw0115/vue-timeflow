// 업무일지·차주 계획·보고 양식·단가·이력·분류·공수 계산표·인계 문서 API를 부른다(설계 8절·11-7). request는 apiRequest처럼 성공 응답의 data를 돌려준다.
const q = encodeURIComponent

export function createWorkDaysClient(request) {
  // 서버는 모르는 필드를 400으로 거절한다. 읽은 기록을 그대로 넘겨도 되게 id·createdAt·updatedAt를 빼고, version은 있을 때만 보낸다
  const put = (path, record, extra) => {
    const { id, createdAt, updatedAt, version, ...fields } = record
    return request(path, { method: 'PUT', body: JSON.stringify({ ...fields, ...extra, ...(version == null ? {} : { version }) }) })
  }
  const remove = (path, version) => request(version == null ? path : `${path}?version=${q(version)}`, { method: 'DELETE' })
  const post = (path, body, headers) => request(path, { method: 'POST', body: JSON.stringify(body), ...(headers ? { headers } : {}) })
  const laborPath = (month) => `/api/work/labor/${q(month)}`
  const logPath = (date) => `/api/work/logs/${q(date)}`
  return {
    days: (from, to) => request(`/api/work/days?from=${q(from)}&to=${q(to)}`),
    // 빈 시각 칸은 서버가 형식 오류로 보므로 보내지 않는다
    saveLog: (date, { startTime, endTime, ...record }) => put(logPath(date), record, { date, ...(startTime ? { startTime } : {}), ...(endTime ? { endTime } : {}) }),
    removeLog: (date, version) => remove(logPath(date), version),
    week: (monday) => request(`/api/work/weeks/${q(monday)}`),
    saveWeek: (monday, record) => put(`/api/work/weeks/${q(monday)}`, record, { date: monday }),
    template: () => request('/api/work/report-template'),
    saveTemplate: (record) => put('/api/work/report-template', record),
    resetTemplate: (version) => remove('/api/work/report-template', version),
    dailyTemplate: () => request('/api/work/daily-template'),
    saveDailyTemplate: (record) => put('/api/work/daily-template', record),
    resetDailyTemplate: (version) => remove('/api/work/daily-template', version),
    rates: () => request('/api/work/rates'),
    saveRates: (record) => put('/api/work/rates', record),
    history: (date) => request(`${logPath(date)}/history`),
    clearHistory: (date) => request(`${logPath(date)}/history`, { method: 'DELETE' }),
    // kind는 'categories'(분류 규칙)나 'defects'(결함 유형)다
    classify: (kind) => request(`/api/work/classify/${q(kind)}`),
    saveClassify: (kind, record) => put(`/api/work/classify/${q(kind)}`, record),
    labor: (month) => request(laborPath(month)),
    // 날짜와 확정 시각은 서버가 정하고 보내면 거절한다. 두 칸만 골라 보낸다
    saveLabor: (month, { items, version }) => request(laborPath(month), { method: 'PUT', body: JSON.stringify({ items, ...(version == null ? {} : { version }) }) }),
    confirmLabor: (month, version) => post(`${laborPath(month)}/confirm`, { version }),
    unlockLabor: (month, version) => post(`${laborPath(month)}/unlock`, { version }),
    // 늘 첫 쪽을 읽고 크기만 늘린다. 쪽을 이어 붙이면 지운 뒤에 빠지거나 겹친다
    handovers: (size) => request(`/api/work/handovers?page=0&size=${size}`),
    createHandover: (body, idempotencyKey) => post('/api/work/handovers', body, { 'Idempotency-Key': idempotencyKey }),
    removeHandover: (id, version) => remove(`/api/work/handovers/${q(id)}`, version),
    importLogs: (body, idempotencyKey) => post('/api/work/imports', body, { 'Idempotency-Key': idempotencyKey }),
    lastImport: () => request('/api/work/imports/last'),
    undoImport: () => request('/api/work/imports/last/undo', { method: 'POST' }),
  }
}
