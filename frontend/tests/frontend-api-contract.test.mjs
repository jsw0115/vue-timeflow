// 생성된 API 계약의 참조·인증·버전·외부 연동 응답 일관성을 검증한다.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
const api = JSON.parse(readFileSync(new URL('../../docs/api/frontend-backend-2026-10-10/openapi.json', import.meta.url), 'utf8'))
const operations = JSON.parse(readFileSync(new URL('../../docs/api/frontend-backend-2026-10-10/operations.json', import.meta.url), 'utf8'))

test('OpenAPI references and path parameters resolve and operation IDs are unique', () => {
  const identifiers = new Set()
  function inspect(value) {
    if (!value || typeof value !== 'object') return
    if (value.$ref) assert.ok(api.components.schemas[value.$ref.split('/').at(-1)], value.$ref)
    Object.values(value).forEach(inspect)
  }
  inspect(api)
  for (const [route, methods] of Object.entries(api.paths)) for (const operation of Object.values(methods)) {
    assert.ok(!identifiers.has(operation.operationId), operation.operationId)
    identifiers.add(operation.operationId)
    for (const parameter of route.matchAll(/\{([^}]+)\}/g)) assert.ok(operation.parameters.some(item => item.in === 'path' && item.name === parameter[1] && item.required))
  }
  assert.equal(identifiers.size, operations.length)
})
test('Public portfolio and ADMIN boundaries match their security contracts', () => {
  assert.deepEqual(api.paths['/api/public/portfolios/{token}'].get.security, [])
  for (const [route, methods] of Object.entries(api.paths)) if (route.startsWith('/api/admin/')) for (const operation of Object.values(methods)) {
    assert.equal(operation['x-admin-required'], true)
    assert.deepEqual(operation.security, [{ bearerAuth: [] }])
  }
})
test('External provider commands document unavailable responses without a success response', () => {
  const boundary = operations.filter(operation => operation.externalBoundary)
  assert.ok(boundary.length > 0)
  for (const operation of boundary.filter(item => item.method !== 'GET')) {
    const responses = api.paths[operation.route][operation.method.toLowerCase()].responses
    assert.ok(responses['503'])
    assert.ok(Object.keys(responses).every(status => !status.startsWith('2')))
  }
})
test('New record mutations require versions and reject unknown input fields', () => {
  for (const name of ['DIARY', 'SCHEDULE', 'ROUTINE_RECORD', 'MEMO', 'MONEY', 'WORK_RECORD', 'WIKI', 'WBS', 'PORTFOLIO']) {
    const schema = api.components.schemas[name + 'Update']
    assert.equal(schema.additionalProperties, false)
    assert.ok(schema.required.includes('version'))
    assert.equal(schema.properties.version.minimum, 1)
  }
  assert.ok(!api.components.schemas.REVIEWDateUpsert.required.includes('date'))
  assert.equal(api.components.schemas.Attachment.properties.sizeBytes.maximum, 10485760)
})

test('플래너 응답·수정·상태 변경·삭제는 공개 버전을 요구하고 생성 버전은 서버가 정한다', () => {
  const schemas = api.components.schemas
  assert.ok(schemas.PlannerItem.required.includes('version'))
  assert.equal(schemas.PlannerItem.properties.version.minimum, 1)
  assert.ok(schemas.PlannerItemUpdate.required.includes('version'))
  assert.ok(!schemas.PlannerItemCreate.required.includes('version'))
  assert.equal(schemas.PlannerItemCreate.properties.version.maximum, 0)
  for (const operation of [api.paths['/api/planner/items/{id}'].delete, api.paths['/api/planner/items/{id}/status'].patch]) {
    const version = operation.parameters.find(parameter => parameter.name === 'version')
    assert.equal(version.required, true)
    assert.equal(version.schema.minimum, 1)
    assert.ok(operation.responses['409'])
  }
  assert.equal(api.paths['/api/planner/items/{id}'].put.requestBody.content['application/json'].schema.$ref, '#/components/schemas/PlannerItemUpdate')
})

const statuses = (route, method) => Object.keys(api.paths[route]?.[method]?.responses ?? {})
const data = (route, method) => api.paths[route][method].responses['200'].content['application/json'].schema.properties.data

test('2단계 인증의 로그인 단계 셋은 공개이고 확인표 오류(401·403)를 가진다', () => {
  for (const step of ['setup', 'confirm', 'verify']) {
    const route = `/api/auth/2fa/${step}`
    assert.deepEqual(api.paths[route]?.post.security, [], route)
    for (const status of ['401', '403', '409', '503']) assert.ok(statuses(route, 'post').includes(status), route + ' ' + status)
  }
})

test('관리자 API는 확인 시각을 보지 않는 두 요청 말고 모두 428이 있고, 그 밖에는 비밀번호 재설정만 있다', () => {
  const unchecked = ['get /api/admin/2fa', 'post /api/admin/2fa/verify']
  for (const [route, methods] of Object.entries(api.paths)) for (const method of Object.keys(methods)) {
    const expected = route.startsWith('/api/auth/password-reset') || (route.startsWith('/api/admin/') && !unchecked.includes(`${method} ${route}`))
    assert.equal(statuses(route, method).includes('428'), expected, `${method} ${route}`)
  }
  assert.ok(!statuses('/api/admin/2fa', 'get').includes('503'))
})

test('재설정 코드는 로그인해서 받고, 재설정은 토큰 없이 부르며 204다', () => {
  assert.deepEqual(data('/api/user/password-reset-code', 'get').required, ['issued', 'changedAt'])
  assert.deepEqual(data('/api/user/password-reset-code', 'post').required, ['resetCode'])
  for (const method of ['get', 'post']) assert.equal(api.paths['/api/user/password-reset-code'][method].security.length, 1)
  const reset = api.paths['/api/auth/password-reset'].post
  assert.deepEqual(reset.security, [])
  assert.deepEqual(reset.requestBody.content['application/json'].schema.required, ['email', 'resetCode', 'newPassword'])
  assert.deepEqual(['204', '400', '403', '428', '429', '503'].filter((status) => !reset.responses[status]), [])
  assert.ok(!reset.responses['401'])
  const temporary = api.paths['/api/auth/password-reset/temporary'].post
  assert.deepEqual(temporary.security, [])
  assert.deepEqual(temporary.requestBody.content['application/json'].schema.required, ['challenge', 'newPassword'])
  assert.deepEqual(['204', '400', '401', '403', '428', '503'].filter((status) => !temporary.responses[status]), [])
  assert.ok(!temporary.responses['429'])
})

test('임시 비밀번호 발급과 확인 자료는 관리자 경로이고 정한 칸만 있다', () => {
  const check = '/api/admin/users/{id}/recovery-check', issue = '/api/admin/users/{id}/temporary-password'
  assert.deepEqual(data(check, 'get').required, ['lastLoginAt', 'sessions', 'blockedUntil'])
  assert.deepEqual(Object.keys(data(check, 'get').properties.sessions.items.properties), ['client', 'platform', 'signedInAt', 'lastSeenAt'])
  assert.deepEqual(data(issue, 'post').required, ['temporaryPassword', 'expiresAt'])
  const body = api.paths[issue].post.requestBody.content['application/json'].schema
  assert.deepEqual(body.required, ['currentPassword'])
  assert.deepEqual(Object.keys(body.properties), ['currentPassword', 'discardPassword', 'unsuspend'])
  for (const status of ['400', '403', '404', '409', '428']) { assert.ok(statuses(issue, 'post').includes(status), status); assert.ok(statuses(check, 'get').includes(status), status) }
})

test('로그인 응답은 관리자 확인 단계를, 2단계 요청은 본문과 응답 필드를 적는다', () => {
  assert.ok(api.paths['/api/auth/login'].post.responses['429'])
  const login = api.components.schemas.LoginResponse.properties
  assert.deepEqual(login.twoFactor?.anyOf[0].enum, ['code', 'setup', 'newPassword'])
  assert.ok(login.challenge)
  const codes = api.paths['/api/admin/2fa/recovery-codes'].post.requestBody.content['application/json'].schema
  assert.deepEqual(codes.required, ['password'])
  assert.deepEqual(Object.keys(codes.properties), ['password'])
  assert.equal(data('/api/admin/2fa/recovery-codes', 'post').properties.recoveryCodes.minItems, 10)
  for (const status of ['400', '401', '403', '409', '428', '503']) assert.ok(statuses('/api/admin/2fa/recovery-codes', 'post').includes(status), status)
  for (const route of ['/api/admin/users/{id}', '/api/admin/users/{id}/2fa-reset']) {
    const method = route.endsWith('reset') ? 'post' : 'get'
    assert.equal(data(route, method).$ref, '#/components/schemas/AdminUser')
  }
  assert.ok(!api.components.schemas.AdminUser.required.includes('twoFactor'))
  assert.equal(data('/api/admin/policy', 'get').properties.adminTwoFactor.type, 'boolean')
})

test('refresh는 401·403을 적고, 인증 앱 등록 시작의 응답 두 칸은 항상 온다', () => {
  for (const status of ['401', '403']) assert.ok(statuses('/api/auth/refresh', 'post').includes(status), status)
  for (const route of ['/api/auth/2fa/setup', '/api/admin/2fa/setup']) assert.deepEqual(data(route, 'post').required, ['key', 'otpauthUri'], route)
})

const schemas = api.components.schemas
const requestOf = (route, method) => api.paths[route][method].requestBody.content['application/json'].schema
const dataOf = (route, method, status = '200') => api.paths[route][method].responses[status].content['application/json'].schema.properties.data
const nullable = (definition) => ({ anyOf: [definition, { type: 'null' }] })

test('공수 저장의 요청 스키마는 items와 version뿐이고 확정 시각은 응답에만 있다', () => {
  const upsert = schemas.WORK_LABORUpsert
  assert.deepEqual(Object.keys(upsert.properties), ['items', 'version'])
  assert.deepEqual(upsert.required, ['items'])
  assert.equal(upsert.additionalProperties, false)
  assert.deepEqual(requestOf('/api/work/labor/{month}', 'put'), { $ref: '#/components/schemas/WORK_LABORUpsert' })
  assert.equal(schemas.WORK_LABORCreate, undefined)
  assert.equal(schemas.WORK_LABORUpdate, undefined)
  assert.deepEqual(schemas.WORK_LABORResponse.properties.confirmedAt, nullable({ type: 'string', format: 'date-time' }))
  assert.equal(schemas.WORK_LABORResponse.properties.date.format, 'date')
  assert.deepEqual(dataOf('/api/work/labor/{month}', 'get'), nullable({ $ref: '#/components/schemas/WORK_LABORResponse' }))
  for (const [route, method] of [['/api/work/labor/{month}', 'put'], ['/api/work/labor/{month}/confirm', 'post'], ['/api/work/labor/{month}/unlock', 'post']])
    assert.deepEqual(dataOf(route, method), { $ref: '#/components/schemas/WORK_LABORResponse' }, route)
})

test('공수·인계 항목 스키마의 한도가 서버와 같다', () => {
  const text = (maxLength, minLength) => ({ type: 'string', maxLength, ...(minLength ? { minLength } : {}) })
  const labor = schemas.WorkLaborItem
  assert.equal(labor.additionalProperties, false)
  assert.deepEqual(labor.required, ['id', 'title', 'people', 'days', 'ratio', 'actualMd'])
  assert.deepEqual(labor.properties, {
    id: text(100, 1), title: text(200, 1), role: nullable(text(100)), projectId: nullable(text(100)),
    people: { type: 'integer', minimum: 1, maximum: 100 }, days: { type: 'integer', minimum: 1, maximum: 31 }, ratio: { type: 'integer', minimum: 1, maximum: 100 },
    rate: nullable({ type: 'integer', minimum: 0, maximum: 100000000 }), actualMd: { type: 'number', minimum: 0, maximum: 3100, multipleOf: 0.01 },
  })
  assert.equal(schemas.WORK_LABORUpsert.properties.items.maxItems, 100)
  const handover = schemas.WorkHandoverItem
  assert.equal(handover.additionalProperties, false)
  assert.deepEqual(handover.required, ['name', 'md'])
  assert.deepEqual(handover.properties, { projectId: nullable(text(100)), name: text(200, 1), md: { type: 'number', minimum: 0, maximum: 400, multipleOf: 0.01 }, tasks: nullable(text(1000)) })
  const doc = schemas.WORK_HANDOVERCreate
  assert.deepEqual(doc.required, ['title', 'receiver', 'from', 'to', 'items'])
  assert.deepEqual([doc.properties.items.minItems, doc.properties.items.maxItems], [1, 100])
  assert.deepEqual([doc.properties.title.minLength, doc.properties.title.maxLength, doc.properties.receiver.minLength, doc.properties.receiver.maxLength], [1, 200, 1, 100])
  assert.deepEqual(doc.properties.author, nullable(text(100)))
  for (const key of ['pending', 'contacts', 'cautions']) assert.deepEqual(doc.properties[key], nullable(text(5000)), key)
})

test('인계 문서 생성은 Idempotency-Key를 적고 목록은 쪽 응답이다', () => {
  const create = api.paths['/api/work/handovers'].post
  assert.ok(create.parameters.some((item) => item.in === 'header' && item.name === 'Idempotency-Key'))
  assert.deepEqual(requestOf('/api/work/handovers', 'post'), { $ref: '#/components/schemas/WORK_HANDOVERCreate' })
  assert.deepEqual(dataOf('/api/work/handovers', 'post', '201'), { $ref: '#/components/schemas/WORK_HANDOVERResponse' })
  const list = dataOf('/api/work/handovers', 'get')
  assert.deepEqual(list.required, ['items', 'page', 'size', 'total'])
  assert.deepEqual(list.properties.items.items, { $ref: '#/components/schemas/WORK_HANDOVERResponse' })
  assert.deepEqual(Object.keys(api.paths['/api/work/handovers/{id}']), ['delete'])
})

test('확정·해제 요청은 version만 받는다', () => {
  for (const action of ['confirm', 'unlock'])
    assert.deepEqual(requestOf(`/api/work/labor/{month}/${action}`, 'post'), { type: 'object', properties: { version: { type: 'integer', minimum: 1 } }, required: ['version'], additionalProperties: false }, action)
})

test('버그 제보의 선택 정보 다섯은 형식이 있고 필수가 아니다', () => {
  const ticket = schemas.TICKETCreate
  assert.deepEqual(ticket.required, ['title', 'body'])
  const [screen] = ticket.properties.screen.anyOf
  assert.match('/tasks/:id', new RegExp(screen.pattern))
  assert.doesNotMatch('/tasks/01JABCDEFGHJKMNPQRSTVWXYZ0', new RegExp(screen.pattern))
  assert.deepEqual(ticket.properties.platform.anyOf[0].enum, ['web', 'ios', 'android', 'desktop'])
  for (const field of ['appVersion', 'viewport', 'userAgent']) assert.ok(schemas.TICKETResponse.properties[field], field)
})

test('문의 접수는 JSON과 스크린샷을 붙인 형식을 한 경로에서 받는다', () => {
  const create = api.paths['/api/support/tickets'].post
  assert.deepEqual(Object.keys(create.requestBody.content), ['application/json', 'multipart/form-data'])
  assert.equal(requestOf('/api/support/tickets', 'post').$ref, '#/components/schemas/TICKETCreate')
  const form = create.requestBody.content['multipart/form-data'].schema
  assert.deepEqual(form.required, ['ticket', 'files'])
  assert.equal(form.properties.ticket.$ref, '#/components/schemas/TICKETCreate')
  assert.deepEqual([form.properties.files.minItems, form.properties.files.maxItems, form.properties.files.items.format], [1, 3, 'binary'])
  assert.equal(create.responses['429'].description, '스크린샷 24시간 10장 또는 10분 20번 한도 초과, 또는 같은 계정의 앞 요청을 처리하는 중.')
  assert.equal(create.responses['503'].description, '그림을 처리하는 요청이 몰림. 잠시 뒤 다시 보낸다.')
  assert.ok(create.responses['413'])
  assert.equal(dataOf('/api/support/tickets', 'post', '201').$ref, '#/components/schemas/SupportTicket')
  assert.equal(dataOf('/api/support/tickets', 'get').properties.items.items.$ref, '#/components/schemas/SupportTicket')
  assert.equal(schemas.SupportTicket.properties.screenshotCount.type, 'integer')
  assert.equal(operations.filter(operation => operation.method === 'POST' && operation.route === '/api/support/tickets').length, 1)
})

test('스크린샷 지우기와 관리자 열람이 명세에 있다', () => {
  const remove = api.paths['/api/support/tickets/{id}/screenshots'].delete
  assert.ok(remove.responses['204'] && remove.responses['404'])
  const file = api.paths['/api/admin/tickets/screenshots/{fileId}'].get
  assert.deepEqual(Object.keys(file.responses['200'].content), ['application/octet-stream'])
  assert.ok(file['x-admin-required'] && file.responses['403'] && file.responses['404'] && file.responses['428'])
  assert.equal(dataOf('/api/admin/tickets', 'get').items.$ref, '#/components/schemas/AdminTicket')
  assert.equal(dataOf('/api/admin/tickets/{id}', 'put').$ref, '#/components/schemas/AdminTicket')
  assert.deepEqual(schemas.AdminTicket.properties.screenshots.items.required, ['id', 'width', 'height', 'sizeBytes', 'expiresAt'])
})
