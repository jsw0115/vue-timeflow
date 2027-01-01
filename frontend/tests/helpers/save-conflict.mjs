// 저장 충돌 시험 도구: version을 검사하는 가짜 서버와 화면 스크립트 실행기.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createSender, saveResult } from '../../src/features/records/resend.mjs'

const src = fileURLToPath(new URL('../../src/', import.meta.url))
export const read = (file) => readFileSync(src + file, 'utf8')
export const settle = async () => { for (let i = 0; i < 3; i++) await new Promise((resolve) => setImmediate(resolve)) }
// 목록 주소의 마지막 이름
const LISTS = ['nodes', 'wiki', 'records', 'templates']
const fail = (status) => Object.assign(new Error('실패'), { status })

/** version을 검사하는 가짜 서버. hold('PUT' | 'LIST')는 그 응답을 붙잡고, 돌려준 함수를 부르면 푼다. */
export function fakeServer(rows) {
  const db = new Map(rows.map((row) => [row.id, { ...row }]))
  const puts = [], posts = []
  const gates = {}
  const flags = { itemFails: false }
  let created = 0
  return {
    db, puts, posts, flags,
    hold(key) {
      let release
      gates[key] = new Promise((resolve) => { release = resolve })
      return () => { delete gates[key]; release() }
    },
    /** 다른 화면·기기에서 고친 것처럼 서버 값만 바꾼다. */
    change(id, patch) { const row = db.get(id); db.set(id, { ...row, ...patch, version: row.version + 1 }) },
    async request(url, init = {}) {
      const id = decodeURIComponent(url.split('?')[0].split('/').pop())
      if (!init.method) {
        if (LISTS.includes(id)) { await gates.LIST; return { items: [...db.values()].map((row) => ({ ...row })), total: db.size } }
        if (flags.itemFails) throw fail(500)
        if (!db.has(id)) throw fail(404)
        return { ...db.get(id) }
      }
      const body = JSON.parse(init.body)
      if (init.method === 'POST') {
        const row = { ...body, id: 'new' + ++created, version: 1 }
        db.set(row.id, row)
        posts.push(row)
        return { ...row }
      }
      puts.push({ id, ...body })
      await gates.PUT
      const row = db.get(id)
      if (!row) throw fail(404)
      if (row.version !== body.version) throw fail(409)
      // 실제 서버처럼 없는 상위를 가리키면 404다
      if (body.parentId && !db.has(body.parentId)) throw fail(404)
      // 실제 서버(FeatureStore.replace)처럼 합치지 않고 통째로 바꾼다. 보내지 않은 값은 남지 않는다
      const next = { ...body, id, version: row.version + 1, updatedAt: row.updatedAt }
      db.set(id, next)
      return { ...next }
    },
  }
}

/**
 * 화면의 <script setup>을 import만 빼고 그대로 실행한다. 돌려준 함수로 안의 이름을 읽는다.
 * new Function·eval에는 저장소 안의 화면 소스와 시험이 넘긴 이름만 들어간다(시험 전용, 외부 입력 없음).
 */
export function runScript(file, more) {
  // 만료 뒤 다시 채우기는 kept-*.test.mjs가 실제 화면으로 본다
  const deps = { createSender, saveResult, refillEditor: () => 'gone', editMade: () => {}, useKeptDraft: () => ({ slot: { value: 'slot' }, begin: () => () => {}, discard() {} }), ...more }
  const script = read(file).match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import\b[\s\S]*?from\s+'[^']+';?[ \t]*$/gm, '')
  return new Function(...Object.keys(deps), `${script}\nreturn (wanted) => eval(wanted)`)(...Object.values(deps))
}
