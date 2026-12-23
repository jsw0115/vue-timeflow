// 배포 Nginx의 location 정규식이 설정 문법을 깨지 않고, 관리자 API 차단이 그대로인지 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const config = readFileSync(new URL('../../infra/deploy/nginx.conf', import.meta.url), 'utf8')
const regexLocations = [...config.matchAll(/^\s*location\s+(~\*?)\s+(.*?)\s*\{\s*return 404;\s*\}\s*$/gm)].map(([, kind, raw]) => ({ kind, raw }))

test('따옴표 없는 location 정규식에는 ; { }를 쓰지 않는다. Nginx가 지시어 끝으로 읽어 뜨지 않는다', () => {
  assert.ok(regexLocations.length > 0, '정규식 location을 찾지 못했습니다.')
  for (const { raw } of regexLocations) assert.ok(/^".*"$/.test(raw) || !/[;{}]/.test(raw), raw)
})

test('관리자 API 정규식은 대소문자와 경로 매개변수 모양까지 막고 다른 경로는 두지 않는다', () => {
  const [{ kind, raw }] = regexLocations.filter((location) => location.raw.includes('api/admin'))
  const admin = new RegExp(raw.replace(/^"|"$/g, ''), kind === '~*' ? 'i' : '')
  for (const path of ['/api/admin', '/api/admin/users', '/api/admin;x', '/API/Admin/users']) assert.match(path, admin)
  for (const path of ['/api/administrator', '/api/auth/login']) assert.doesNotMatch(path, admin)
})
