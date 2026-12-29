// 업무 히스토리와 인수인계 문서(DEC-258·DEC-260)의 누적 계산, 저장·내보내기와 처리방침 문구를 검증한다.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'

const read = (path) => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')

test('처리방침의 업무 기록에 공수 계산표와 인수인계 문서, 적은 다른 사람의 정보가 있다', () => {
  const legal = read('components/LegalDocument.vue')
  assert.match(legal, /업무 기록\(공수 계산표, 인수인계 문서 포함\. 인수인계 문서에 이용자가 적은 인수자 이름과 담당자·연락처 같은 다른 사람의 정보 포함\)/)
  // 판은 그대로 v2.6이다
  assert.match(legal, /\[PRIVACY\]: 'v2\.6 · 2027\.01\.01 시행'/)
})
