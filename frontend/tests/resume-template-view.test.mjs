// 이력서 탭(PR-25 템플릿) 화면 소스 검사: 템플릿 고르기·미리보기·저장 본문·빈 줄 막기·내보내기 연결.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const editor = read('src/components/ResumeTemplateEditor.vue')
const preview = read('src/components/ResumePreview.vue')
const view = read('src/views/work/CareerDocsView.vue')

test('템플릿은 legend가 있는 라디오 묶음이고 선택됨을 글자로도 알린다', () => {
  assert.match(editor, /<fieldset[^>]*>\s*<legend>\{\{ tr\('템플릿'\) \}\}<\/legend>/)
  assert.match(editor, /type="radio"/)
  assert.match(editor, /tr\('선택됨'\)/)
})

test('미리보기는 이름 붙은 영역이고 aria-live·v-html을 쓰지 않는다', () => {
  assert.match(preview, /:aria-label="tr\('이력서 미리보기'\)"/)
  assert.doesNotMatch(preview, /aria-live|v-html/)
})

test('저장은 resumeSaveBody로 세 선택을 배열로 보내고, 빈 이름 줄·잘못된 링크가 있으면 막고 안내한다', () => {
  assert.match(view, /resumeStore\.save\(resumeSaveBody\(resumeDraft\.value, careerStore\.list\.value\)\)/)
  assert.match(view, /blankEntries\(resume\.value\)/)
  assert.match(view, /:disabled="[^"]*resumeBlocked/)
  assert.match(view, /이름이 빈 줄이 있어요/)
  assert.match(editor, /linksFromText/)
})

test('아직 고르지 않은 기록 안내는 unselectedCount를 쓰고, 기술 추천은 skillSuggestions를 쓴다', () => {
  assert.match(editor, /unselectedCount\(/)
  assert.match(editor, /skillSuggestions\(/)
})

test('이력서 내보내기는 미리보기와 같은 조립(toExportSections)을 쓴다', () => {
  assert.match(view, /toExportSections\(composeResume\(/)
  assert.doesNotMatch(view, /\{ type: 'h2', text: '주요 경력' \}/)
})

test('새 화면 파일에 hex 색을 쓰지 않는다', () => {
  for (const source of [editor, preview]) assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b/)
})
