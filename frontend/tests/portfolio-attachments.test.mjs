// 포트폴리오 첨부(PR-26 ②)의 브라우저 확인·요청 모양·오류 문구·영어 사전을 검사한다. 서버 검사가 기준이고 이 확인은 요청을 아끼는 편의다.
import test from 'node:test'
import assert from 'node:assert/strict'
import {
  ACCEPT, ALLOWED_EXTENSIONS, MAX_BYTES, MAX_PER_ITEM, MAX_TOTAL_BYTES,
  attachmentCountText, attachmentLabel, attachmentProblem, createPortfolioAttachmentClient, portfolioAttachmentErrorText, publicCounts, publicDownloadErrorText,
} from '../src/features/career/portfolioAttachments.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'
import { translate } from '../src/features/i18n/translate.mjs'

const file = (size, name = 'a.pdf') => ({ size, name })
const MiB = 1024 * 1024

test('상수는 서버 한도와 같다', () => {
  assert.equal(MAX_BYTES, 5 * MiB)
  assert.equal(MAX_PER_ITEM, 5)
  assert.equal(MAX_TOTAL_BYTES, 50 * MiB)
  assert.deepEqual(ALLOWED_EXTENSIONS, ['pdf', 'png', 'jpg', 'jpeg', 'webp'])
  assert.equal(ACCEPT, '.pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp')
})

test('확장자: 허용 5가지는 대소문자와 상관없이 통과하고, 그 밖과 이중 확장자는 거부한다', () => {
  for (const name of ['a.pdf', 'a.PNG', 'a.Jpg', 'a.jpeg', 'b.WebP', '내 파일.pdf']) assert.equal(attachmentProblem(file(10, name)), '', name)
  for (const name of ['a.exe', 'a.pdf.exe', 'a.svg', 'a.gif', 'a.html', 'a', 'a.', '.pdf.', 'pdf']) assert.match(attachmentProblem(file(10, name)), /PDF·PNG·JPEG·WebP 파일만/, name)
  assert.match(attachmentProblem(null), /파일을 골라/)
})

test('크기: 0바이트 거부, 5 MiB 정확히는 통과, 1바이트 넘으면 거부', () => {
  assert.equal(attachmentProblem(file(1)), '')
  assert.equal(attachmentProblem(file(MAX_BYTES)), '')
  assert.equal(attachmentProblem(file(0)), '파일은 1바이트~5 MiB까지 올릴 수 있어요.')
  assert.equal(attachmentProblem(file(MAX_BYTES + 1)), '파일은 1바이트~5 MiB까지 올릴 수 있어요.')
})

test('개수·합계: 6번째와 합계 50 MiB 넘김을 거부한다', () => {
  assert.equal(attachmentProblem(file(10), { existing: 4 }), '')
  assert.equal(attachmentProblem(file(10), { existing: 5 }), '항목마다 파일을 5개까지 붙일 수 있어요. 쓰지 않는 파일을 먼저 지워 주세요.')
  assert.equal(attachmentProblem(file(MiB), { existing: 1, totalBytes: 49 * MiB }), '')
  assert.equal(attachmentProblem(file(MiB + 1), { existing: 1, totalBytes: 49 * MiB }), '첨부 파일은 합계 50 MiB까지예요. 쓰지 않는 파일을 먼저 지워 주세요.')
})

test('번역 함수를 받으면 영어로 낸다', () => {
  const en = (ko, vars) => translate(ko, 'en', vars)
  assert.match(attachmentProblem(file(0), {}, en), /^Files must be/)
  assert.equal(attachmentLabel('application/pdf', en), 'PDF')
})

test('형식 이름', () => {
  assert.deepEqual(['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/html', undefined].map((t) => attachmentLabel(t)), ['PDF', 'PNG', 'JPEG', 'WebP', '파일', '파일'])
})

test('오류 문구: 연결 실패·413·404·403·서버 문구·기본', () => {
  assert.match(portfolioAttachmentErrorText({}), /서버에 연결하지 못했어요/)
  assert.match(portfolioAttachmentErrorText({ status: 0 }), /서버에 연결하지 못했어요/)
  assert.match(portfolioAttachmentErrorText(null), /서버에 연결하지 못했어요/)
  assert.equal(portfolioAttachmentErrorText({ status: 413 }), '파일은 1바이트~5 MiB까지 올릴 수 있어요.')
  assert.equal(portfolioAttachmentErrorText({ status: 404, message: '무시' }), '파일을 찾지 못했어요. 이미 지워졌을 수 있어요.')
  const locked = '비밀번호를 여러 번 틀려 이 링크를 잠갔어요. 링크를 보낸 사람에게 새 링크를 받아 주세요.'
  assert.equal(portfolioAttachmentErrorText({ status: 403, message: locked }), locked)
  assert.match(portfolioAttachmentErrorText({ status: 403 }), /요청을 처리하지 못했어요/)
  assert.equal(portfolioAttachmentErrorText({ status: 502, message: '파일을 내려받지 못했어요.' }, (ko) => translate(ko, 'en')), "Couldn't download the file.")
  assert.equal(portfolioAttachmentErrorText({ status: 409, message: '항목마다 파일을 5개까지 붙일 수 있어요. 쓰지 않는 파일을 먼저 지워 주세요.' }), '항목마다 파일을 5개까지 붙일 수 있어요. 쓰지 않는 파일을 먼저 지워 주세요.')
  assert.match(portfolioAttachmentErrorText({ status: 500 }), /요청을 처리하지 못했어요/)
})

test('공개 건수 문구', () => {
  const list = [{ shared: true }, { shared: false }, { shared: true }]
  assert.deepEqual(publicCounts(list), { total: 3, shared: 2 })
  assert.deepEqual(publicCounts(undefined), { total: 0, shared: 0 })
  assert.equal(attachmentCountText({ total: 0, shared: 0 }), '')
  assert.equal(attachmentCountText({ total: 3, shared: 0 }), '첨부 3건')
  assert.equal(attachmentCountText({ total: 3, shared: 2 }), '첨부 3건 · 공개 2건')
  assert.equal(attachmentCountText({ total: 3, shared: 2 }, (ko, vars) => translate(ko, 'en', vars)), 'Attachments: 3 · Public: 2')
})

const recorder = (result = {}) => {
  const calls = []
  return { calls, request: async (path, options = {}) => { calls.push({ path, ...options }); return result } }
}

test('목록·공개 설정·삭제의 URL·메서드·본문', async () => {
  const { calls, request } = recorder([])
  const client = createPortfolioAttachmentClient({ request })
  await client.list()
  await client.list('p/1')
  await client.setShared('a/b', true)
  await client.remove('a/b')
  assert.deepEqual(calls.map((c) => [c.method ?? 'GET', c.path, c.body]), [
    ['GET', '/api/work/portfolio-attachments', undefined],
    ['GET', '/api/work/portfolio-attachments?itemId=p%2F1', undefined],
    ['PUT', '/api/work/portfolio-attachments/a%2Fb', '{"shared":true}'],
    ['DELETE', '/api/work/portfolio-attachments/a%2Fb', undefined],
  ])
})

test('올리기: 폼 필드 file·itemId, 직접 Content-Type을 달지 않는다', async () => {
  const { calls, request } = recorder({ id: 'x' })
  const client = createPortfolioAttachmentClient({ request })
  const picked = new File([new Uint8Array(4)], 'cv.PDF')
  await client.upload('item-1', picked)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].path, '/api/work/portfolio-attachments')
  assert.equal(calls[0].method, 'POST')
  assert.ok(calls[0].body instanceof FormData)
  assert.equal(calls[0].body.get('itemId'), 'item-1')
  assert.equal(calls[0].body.get('file').name, 'cv.PDF')
  assert.equal(calls[0].headers, undefined)
})

test('올리기: 빈 파일·5 MiB 초과·허용하지 않는 확장자는 요청을 보내지 않는다', async () => {
  const { calls, request } = recorder()
  const client = createPortfolioAttachmentClient({ request })
  await assert.rejects(client.upload('i', file(0)), (e) => e.local === true && e.status === 400 && /1바이트~5 MiB/.test(e.message))
  await assert.rejects(client.upload('i', file(MAX_BYTES + 1)), (e) => e.local === true)
  await assert.rejects(client.upload('i', file(10, 'a.pdf.exe')), (e) => e.local === true && /PDF·PNG/.test(e.message))
  assert.equal(calls.length, 0)
})

const response = (ok, status, body, json) => ({ ok, status, blob: async () => body, json: async () => { if (json === undefined) throw new Error('no json'); return json } })

test('내 파일 내려받기: 주소를 인코딩하고 실패는 서버 문구와 상태를 담아 던진다', async () => {
  const urls = []
  const client = createPortfolioAttachmentClient({ fetcher: async (url) => { urls.push(url); return url.includes('bad') ? response(false, 404, null, { message: '없음' }) : response(true, 200, 'BLOB') } })
  assert.equal(await client.download('a/b'), 'BLOB')
  assert.deepEqual(urls, ['/api/work/portfolio-attachments/a%2Fb/download'])
  await assert.rejects(client.download('bad'), (e) => e.status === 404 && e.message === '없음')
  const noBody = createPortfolioAttachmentClient({ fetcher: async () => response(false, 502, null) })
  await assert.rejects(noBody.download('x'), (e) => e.status === 502 && e.message === '파일을 내려받지 못했어요.')
})

test('공개 내려받기: 비밀번호가 없으면 GET, 있으면 POST 본문으로만 보낸다', async () => {
  const calls = []
  const client = createPortfolioAttachmentClient({ publicFetcher: async (url, options) => { calls.push([url, options]); return response(true, 200, 'PUB') } })
  assert.equal(await client.downloadPublic('tok/en', 'f/1'), 'PUB')
  assert.equal(await client.downloadPublic('tok', 'f1', 'pw 1&x=2'), 'PUB')
  assert.equal(calls[0][0], '/api/public/portfolios/tok%2Fen/attachments/f%2F1')
  assert.equal(calls[0][1], undefined)
  assert.equal(calls[1][0], '/api/public/portfolios/tok/attachments/f1')
  assert.equal(calls[1][1].method, 'POST')
  assert.equal(calls[1][1].body, '{"password":"pw 1&x=2"}')
  assert.equal(calls[1][1].headers['Content-Type'], 'application/json')
  assert.ok(!calls[1][0].includes('pw'))
  assert.equal(calls[1][1].headers.Authorization, undefined)
})

test('공개 내려받기 실패: 상태와 서버 문구를 담는다', async () => {
  const client = createPortfolioAttachmentClient({ publicFetcher: async () => response(false, 401, null, { message: '비밀번호가 맞지 않아요.' }) })
  await assert.rejects(client.downloadPublic('t', 'f', 'x'), (e) => e.status === 401 && e.message === '비밀번호가 맞지 않아요.')
})

test('새 문구는 모두 영어 사전에 있다', () => {
  const ko = [
    'PDF·PNG·JPEG·WebP 파일만 올릴 수 있어요.', '파일은 1바이트~5 MiB까지 올릴 수 있어요.',
    '항목마다 파일을 5개까지 붙일 수 있어요. 쓰지 않는 파일을 먼저 지워 주세요.', '첨부 파일은 합계 50 MiB까지예요. 쓰지 않는 파일을 먼저 지워 주세요.',
    '파일 이름의 확장자와 내용의 형식이 달라요.', '파일 이름은 1~200자로 써 주세요. 점만으로 된 이름은 쓸 수 없어요.',
    '올릴 파일을 골라 주세요.', '파일', '서버에 연결하지 못했어요. 연결을 확인하고 다시 시도해 주세요.', '파일을 찾지 못했어요. 이미 지워졌을 수 있어요.',
    '파일을 내려받지 못했어요.', '요청을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.', '첨부 {n}건', '첨부 {n}건 · 공개 {m}건',
  ]
  assert.deepEqual(ko.filter((text) => !(text in EN)), [])
})

test('공개 내려받기 실패 문구: 404는 닫힌 링크·바뀐 파일, 401은 비밀번호, 403은 서버 잠금 문구, 그 밖은 첨부 공통 문구', () => {
  const e = (status, message = '') => Object.assign(new Error(message), { status })
  assert.equal(publicDownloadErrorText(e(404)), '파일을 받을 수 없어요. 링크가 닫혔거나 파일이 바뀌었을 수 있어요.')
  // 열린 뒤에는 비밀번호를 다시 넣을 곳이 없어, 다시 넣으라고 하지 않고 새로 열도록 안내한다
  assert.equal(publicDownloadErrorText(e(401, '비밀번호가 맞지 않아요.')), '비밀번호가 바뀌었을 수 있어요. 페이지를 새로 고쳐 다시 열어 주세요.')
  assert.ok('비밀번호가 바뀌었을 수 있어요. 페이지를 새로 고쳐 다시 열어 주세요.' in EN)
  assert.equal(publicDownloadErrorText(e(403, '이 링크는 잠겼어요.')), '이 링크는 잠겼어요.')
  assert.match(publicDownloadErrorText(e(403)), /잠갔어요/)
  assert.equal(publicDownloadErrorText({ status: 0 }), '서버에 연결하지 못했어요. 연결을 확인하고 다시 시도해 주세요.')
  assert.equal(publicDownloadErrorText(e(500)), '요청을 처리하지 못했어요. 잠시 뒤 다시 시도해 주세요.')
  const en = (text) => translate(text, 'en')
  assert.equal(publicDownloadErrorText(e(404), en), 'This file can\'t be downloaded. The link may be closed or the file may have changed.')
})

test('공개 화면 새 문구는 영어 사전에 있다', () => {
  assert.ok('파일을 받을 수 없어요. 링크가 닫혔거나 파일이 바뀌었을 수 있어요.' in EN)
})
