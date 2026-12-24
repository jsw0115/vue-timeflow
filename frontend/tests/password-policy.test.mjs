// 화면 비밀번호 검사가 서버 PasswordPolicy와 같은 결과를 내는지 확인한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { passwordProblem } from '../src/features/auth/passwordPolicy.mjs'
import { EN } from '../src/features/i18n/dictionary.mjs'

test('서버 정책과 같은 기준으로 통과·실패를 가른다', () => {
  for (const ok of ['abcd1234', 'abcdefg!', '12345678!', 'Passw0rd!'.padEnd(72, 'x')]) assert.equal(passwordProblem(ok), '', ok)
  assert.match(passwordProblem('abc123'), /8~72자/)
  assert.match(passwordProblem('a1'.repeat(37)), /8~72자/)
  assert.match(passwordProblem('abcd 1234'), /공백/)
  assert.match(passwordProblem('abcdefgh'), /2가지 이상/)
  assert.match(passwordProblem('12345678'), /2가지 이상/)
})

test('UTF-8로 72바이트까지다. 한글·이모지는 72자 안에서도 넘는다', () => {
  assert.equal(passwordProblem('가'.repeat(23) + 'ab1'), '')
  for (const over of ['가'.repeat(23) + 'ab12', '😀'.repeat(18) + 'a']) assert.match(passwordProblem(over), /72바이트/)
})

test('어느 규칙에 걸려도 같은 말투(해요체)로 알리고, 영어도 있다', () => {
  for (const wrong of ['abc123', '가'.repeat(24) + '1', 'abcd 1234', 'abcdefgh']) {
    const reason = passwordProblem(wrong)
    assert.doesNotMatch(reason, /니다/, reason)
    assert.ok(EN[reason], reason)
  }
})

test('공백은 자르지 않고 어디에 있든 거절한다. 전각 공백과 줄바꿈 없는 공백도 같다', () => {
  for (const code of [0x20, 0x3000, 0xA0]) {
    const space = String.fromCharCode(code)
    for (const typed of [`${space}abcd1234`, `abcd1234${space}`, `abcd${space}1234`]) assert.match(passwordProblem(typed), /공백/, code.toString(16))
  }
})

test('서버 PasswordPolicy의 길이·종류 기준이 바뀌면 이 검사도 함께 고친다', () => {
  const server = readFileSync(new URL('../../backend/src/main/java/kr/timebar/diary/auth/PasswordPolicy.java', import.meta.url), 'utf8')
  // 기준 값은 관리자 정책 보기(Q-30)와 같이 쓰려고 상수로 옮겼다
  assert.match(server, /MIN_LENGTH = 8;/)
  assert.match(server, /MAX_LENGTH = 72;/)
  assert.match(server, /MIN_KINDS = 2;/)
  assert.match(server, /length\(\) < MIN_LENGTH \|\| rawPassword\.length\(\) > MAX_LENGTH/)
  assert.match(server, /kinds < MIN_KINDS/)
  assert.match(server, /getBytes\(StandardCharsets\.UTF_8\)\.length > MAX_LENGTH/)
  assert.match(server, /"\\\\s", Pattern\.UNICODE_CHARACTER_CLASS/)
})
