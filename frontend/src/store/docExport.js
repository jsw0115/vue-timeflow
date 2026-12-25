import { inApp } from '../features/auth/session.js'
import { SAVE_FAILED, safeName, saveBlob, shareMade } from '../features/attachments/saveBlob.mjs'

/**
 * 문서 내보내기 — 경력기술서·이력서·포트폴리오·인수인계 문서를 PDF/Word로 저장한다.
 *
 * 라이브러리를 새로 넣지 않고 브라우저 기능만 쓴다.
 *  - PDF: 웹은 인쇄용 창을 열고 window.print()를 띄운다(사용자가 "PDF로 저장" 선택).
 *    앱(Capacitor)은 window.open이 앱 화면을 문서로 바꿔 버려, 앱 안 플러그인 PdfExport가 맡는다(Android는 시스템 인쇄 화면, iOS는 PDF 파일과 공유 창).
 *  - Word: application/msword MIME의 HTML을 .doc로 내려받는다(워드가 그대로 연다).
 * 워터마크·마스킹 같은 보안 설정은 호출부에서 내용에 이미 반영해 넘긴다.
 */

function documentHtml({ title, bodyHtml, watermark }) {
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8" /><title>${escapeHtml(title)}</title>
<style>
  @page { size: A4; margin: 18mm; }
  body { font-family: 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif; color: #111; line-height: 1.7; font-size: 11pt; }
  h1 { font-size: 20pt; margin: 0 0 4pt; }
  h2 { font-size: 13pt; margin: 18pt 0 6pt; border-bottom: 1px solid #ccc; padding-bottom: 4pt; }
  h3 { font-size: 11.5pt; margin: 12pt 0 4pt; }
  p, li { font-size: 10.5pt; }
  .meta { color: #666; font-size: 9.5pt; margin: 0 0 12pt; }
  ul { margin: 4pt 0 0 16pt; padding: 0; }
  table { border-collapse: collapse; width: 100%; margin-top: 6pt; }
  th, td { border: 1px solid #ccc; padding: 5pt 7pt; font-size: 10pt; text-align: left; }
  th { background: #f2f2f2; }
  .watermark { position: fixed; bottom: 10mm; right: 10mm; color: #999; font-size: 8pt; }
</style></head><body>
${bodyHtml}
${watermark ? `<div class="watermark">${escapeHtml(watermark)}</div>` : ''}
</body></html>`
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

let PdfExport
async function exportPdfInApp({ title, bodyHtml, watermark }) {
  try {
    // 플러그인 코드는 앱에서만 내려받는다
    const { Capacitor, registerPlugin } = await import('@capacitor/core')
    PdfExport ??= registerPlugin('PdfExport')
    const name = title + '.pdf'
    if (Capacitor.getPlatform() === 'android') return { ok: true, ...await PdfExport.export({ html: documentHtml({ title, bodyHtml, watermark }), name: safeName(name) }) }
    // iOS는 position: fixed를 마지막 쪽에 한 번만 그린다. 워터마크는 네이티브가 쪽마다 그린다
    return { ok: true, ...await shareMade(name, async (_, file) => (await PdfExport.export({ html: documentHtml({ title, bodyHtml }), name: file, watermark })).uri) }
  } catch { return { ok: false, reason: SAVE_FAILED } }
}

/** PDF 저장 — 웹은 누른 자리에서 바로(첫 await 전에) 새 창에 인쇄용 문서를 그리고 인쇄 대화상자를 띄운다 */
export async function exportPdf({ title, bodyHtml, watermark }) {
  if (inApp) return exportPdfInApp({ title, bodyHtml, watermark })
  const win = window.open('', '_blank', 'width=900,height=1000')
  if (!win) return { ok: false, reason: '팝업이 차단됐어요. 팝업 허용 후 다시 시도해주세요.' }
  win.document.write(documentHtml({ title, bodyHtml, watermark }))
  win.document.close()
  win.focus()
  // 렌더가 끝난 뒤 인쇄 대화상자를 띄운다. onload가 안 오는 경우가 있어 타이머도 걸고, 먼저 온 쪽만 인쇄한다
  let printed = false
  const print = () => {
    if (printed) return
    // print()가 창을 붙잡는 동안 다른 쪽이 와도 다시 부르지 않게 먼저 적는다
    printed = true
    try {
      win.print()
    } catch {
      // 그 사이에 창이 닫혔으면 인쇄할 것이 없다
    }
  }
  win.onload = print
  setTimeout(print, 400)
  return { ok: true, status: 'opened' }
}

/** Word(.doc) 저장 — 워드가 그대로 여는 HTML 문서를 내보낸다. status는 saveBlob의 결과다 */
export async function exportWord({ title, bodyHtml, watermark, fileName }) {
  const html = documentHtml({ title, bodyHtml, watermark })
  const blob = new Blob(['﻿', html], { type: 'application/msword' })
  try {
    return { ok: true, ...await saveBlob(blob, (fileName || title).replace(/[\\/:*?"<>|]/g, '_') + '.doc') }
  } catch { return { ok: false, reason: SAVE_FAILED } }
}

/** 문단 배열을 문서 본문 HTML로 바꾼다 */
export function sectionsToHtml(sections) {
  return sections
    .map((s) => {
      if (s.type === 'title') return `<h1>${escapeHtml(s.text)}</h1>`
      if (s.type === 'meta') return `<p class="meta">${escapeHtml(s.text)}</p>`
      if (s.type === 'h2') return `<h2>${escapeHtml(s.text)}</h2>`
      if (s.type === 'h3') return `<h3>${escapeHtml(s.text)}</h3>`
      if (s.type === 'list') return `<ul>${s.items.map((i) => `<li>${escapeHtml(i)}</li>`).join('')}</ul>`
      if (s.type === 'table') {
        const head = `<tr>${s.head.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr>`
        const rows = s.rows.map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`).join('')
        return `<table>${head}${rows}</table>`
      }
      return `<p>${escapeHtml(s.text)}</p>`
    })
    .join('\n')
}
