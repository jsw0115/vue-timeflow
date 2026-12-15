// 공개 포트폴리오 화면의 첨부 내려받기(PR-26 ②)를 소스 모양으로 검사한다. 비밀번호는 메모리에만 두고 본문으로만 보낸다.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EN } from '../src/features/i18n/dictionary.mjs'

const view = readFileSync(new URL('../src/views/share/PublicPortfolioView.vue', import.meta.url), 'utf8')
const template = view.match(/<template>([\s\S]*?)<\/template>\s*<style/)[1]
const style = view.match(/<style scoped>([\s\S]*?)<\/style>/)[1]
const trKeys = [...view.matchAll(/\btr\('((?:\\'|[^'])*)'/g)].map((m) => m[1].replaceAll("\\'", "'"))

test('첨부 구역은 item.attachments가 있을 때만 그린다(없으면 이전 화면 그대로)', () => {
  assert.match(template, /<div v-if="item\.attachments\?\.length" class="public-portfolio-files">/)
  assert.match(template, /<h3>\{\{ tr\('첨부 파일'\) \}\}<\/h3>/)
  assert.match(template, /<li v-for="file in item\.attachments" :key="file\.id">/)
  assert.match(template, /<div v-if="safeLinks\(item\)\.length" class="public-portfolio-links">/)
})

test('파일 이름은 글자로만 보이고 v-html을 쓰지 않으며 긴 이름을 줄바꿈한다', () => {
  assert.doesNotMatch(view, /v-html|innerHTML/)
  assert.match(template, /\{\{ file\.name \}\}/)
  assert.match(template, /attachmentLabel\(file\.mediaType, tr\)/)
  assert.match(template, /formatBytes\(file\.sizeBytes\)/)
  assert.match(style, /\.public-portfolio-files[^{]*\{[^}]*overflow-wrap: anywhere/)
})

test('내려받기 버튼은 이름이 있는 aria-label과 aria-busy를 갖고, 실패는 그 줄 아래 role=alert로 보인다', () => {
  assert.match(template, /<button type="button" class="button-secondary"[^>]*:aria-label="tr\('\{name\} 내려받기', \{ name: file\.name \}\)"/)
  assert.match(template, /:aria-busy="busy\[file\.id\] \? 'true' : undefined"/)
  assert.match(template, /@click="download\(file\)"/)
  // 받는 동안은 눈에 보이게 막고 글자도 바꾼다(aria-busy만으로는 보이지 않는다)
  assert.match(template, /:disabled="busy\[file\.id\] \? true : undefined"/)
  assert.match(template, /\{\{ busy\[file\.id\] \? tr\('받는 중…'\) : tr\('내려받기'\) \}\}/)
  assert.equal(EN['받는 중…'], 'Downloading…')
  assert.match(template, /<p v-if="errors\[file\.id\]"[^>]*role="alert"[^>]*>\{\{ errors\[file\.id\] \}\}<\/p>/)
})

test('비밀번호 링크만 열 때 넣은 비밀번호로 POST하고, 비밀번호는 메모리 ref에만 둔다', () => {
  assert.match(view, /const unlockedPassword = ref\(''\)/)
  assert.match(view, /portfolioAttachmentClient\.downloadPublic\(token, file\.id, isProtected\.value \? unlockedPassword\.value : ''\)/)
  assert.match(view, /isProtected\.value = data\?\.protected === true/)
  assert.match(view, /unlockedPassword\.value = password\.value[\s\S]*?password\.value = ''/)
  assert.match(view, /onBeforeUnmount\([\s\S]*?unlockedPassword\.value = ''/)
  assert.doesNotMatch(view, /localStorage|sessionStorage|[?&]password=|document\.cookie/)
  assert.doesNotMatch(template, /unlockedPassword/)
})

test('받은 blob은 임시 a[download]로 저장하고 주소를 해제한다. 실패 문구는 publicDownloadErrorText를 거친다', () => {
  assert.match(view, /URL\.createObjectURL\(blob\)/)
  assert.match(view, /link\.download = file\.name/)
  assert.match(view, /URL\.revokeObjectURL\(url\)/)
  assert.match(view, /publicDownloadErrorText\(error, tr\)/)
})

test('새 문구는 모두 tr을 거치고 영어 사전에 있다', () => {
  assert.ok(trKeys.includes('첨부 파일') && trKeys.includes('내려받기'))
  assert.deepEqual(trKeys.filter((ko) => !(ko in EN)), [])
})

test('누르는 곳은 44px(--input-height)이고 새 색·모서리·그림자를 만들지 않는다', () => {
  assert.match(style, /\.public-portfolio-files[^{]*button[^{]*\{[^}]*min-height: var\(--input-height\)/)
  assert.doesNotMatch(style, /#[0-9a-fA-F]{3,8}\b|box-shadow|rgb\(/)
  assert.match(style, /flex-wrap: wrap/)
})
