// 배포 설정의 로그 용량 한도와 요청 번호 로그를 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')

/** services 아래 서비스별 본문. YAML 파서 의존성을 두지 않으려고 들여쓰기로 나눈다. */
const services = (yaml) => {
  const [, body] = yaml.match(/^services:\n((?:(?: .*)?\n)+)/m) ?? []
  return [...(body ?? '').matchAll(/^ {2}([\w-]+):\n((?:(?: {4}.*)?\n)*)/gm)].map(([, name, block]) => ({ name, block }))
}

test('모든 서비스에 로그 용량 한도가 있다', () => {
  const limit = /driver: json-file\n\s+options:\n\s+max-size: "10m"\n\s+max-file: "5"/
  for (const file of ['infra/deploy/compose.yml', 'infra/deploy/compose.https.yml']) {
    const yaml = read(file)
    const list = services(yaml)
    assert.ok(list.length > 0, `${file}에서 서비스를 찾지 못했습니다.`)
    const anchor = yaml.match(/^x-logging: &logging\n((?: .*\n)+)/m)?.[1] ?? ''
    for (const { name, block } of list) {
      const logging = /^ {4}logging: \*logging$/m.test(block) ? anchor : block
      assert.match(logging, limit, `${file}의 ${name}`)
    }
  }
})

test('로그 설정 세 개가 모두 요청 번호를 찍는다', () => {
  for (const name of ['log4j2.xml', 'log4j2-deploy.xml', 'log4j2-chat-local.xml']) {
    const patterns = [...read(`backend/src/main/resources/${name}`).matchAll(/(?:pattern="|name="layoutPattern">)([^"<]*%t[^"<]*)/g)]
    assert.ok(patterns.length > 0, `${name}의 패턴을 찾지 못했습니다.`)
    for (const [, pattern] of patterns) assert.ok(pattern.includes('[%t] [%X{requestId}]'), `${name}: ${pattern}`)
  }
})
