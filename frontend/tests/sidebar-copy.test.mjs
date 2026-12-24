// 휴대폰에는 사이드바가 없으므로 화면에 보이는 문구(한국어·영어)에 "사이드바"·"sidebar"가 남지 않았는지, 바꾼 문구가 영어 사전에 있는지 검사한다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { EN } from '../src/features/i18n/dictionary.mjs'
import { SETTINGS_EN } from '../src/features/i18n/messages.mjs'

const root = fileURLToPath(new URL('../src/', import.meta.url))
const files = (dir) => readdirSync(dir).flatMap((name) => { const p = join(dir, name); return statSync(p).isDirectory() ? files(p) : /\.(vue|js|mjs)$/.test(name) ? [p] : [] })
// 주석은 화면에 보이지 않는다
const code = (path) => readFileSync(path, 'utf8').replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

test('주석을 뺀 화면 코드와 영어 사전·환경설정 설명에 사이드바가 없다', () => {
  assert.deepEqual(files(root).filter((path) => code(path).includes('사이드바')).map((path) => path.slice(root.length)), [])
  assert.deepEqual(Object.entries(EN).filter(([ko, en]) => /사이드바|side ?bar/i.test(ko + en)).map(([ko]) => ko), [])
  assert.deepEqual(Object.values(SETTINGS_EN).flat().filter((text) => /side ?bar/i.test(text)), [])
})

test('바꾼 문구는 해당 화면에 있고 영어가 있다', () => {
  const texts = {
    'components/PersonaPicker.vue': ['내 메뉴({n}개): {names}', "나머지 메뉴는 '더보기'에서 모두 볼 수 있어요. 지우는 기록은 없어요."],
    'views/settings/SettingsMenuView.vue': [
      "자주 쓰는 메뉴를 따로 모아 둬요. 나머지 메뉴는 '더보기'에 그대로 있고, 접근 권한도 바뀌지 않아요.",
      "지금 유형: {name}. 넓은 화면에만 적용돼요. 끄면 내 메뉴만 보이고 '모든 메뉴'를 눌러 펼쳐요.",
      '아직 내 메뉴가 없어요. 아래 전체 메뉴에서 고르면 메뉴 위쪽에 보여요.',
    ],
    'views/settings/SettingsEnvView.vue': ['아직 유형을 고르지 않았어요. 고르면 자주 쓰는 메뉴와 홈을 내게 맞춰 줘요.'],
  }
  for (const [file, list] of Object.entries(texts)) {
    const source = readFileSync(root + file, 'utf8')
    for (const ko of list) {
      assert.ok(source.includes(`tr('${ko.replaceAll("'", "\\'")}'`), `${file}: ${ko}`)
      assert.ok(EN[ko], ko)
    }
  }
})
