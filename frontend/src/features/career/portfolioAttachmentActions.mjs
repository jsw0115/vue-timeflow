// 포트폴리오 첨부의 화면 동작(PR-26 ②, IMP-032). 첨부 패널은 줄마다 따로 돌고, 공개 화면은 파일마다 따로 받는다.
import { reactive } from 'vue'
import { savedText } from '../attachments/saveBlob.mjs'
import { attachmentProblem, portfolioAttachmentErrorText, publicDownloadErrorText } from './portfolioAttachments.mjs'

/**
 * 첨부 패널의 올리기와 줄 작업(공개 바꾸기·내려받기·삭제). 줄 하나가 진행 중이면 그 줄만 다시 누를 수 없고 다른 줄은 따로 돈다.
 * 목록·합계는 저장소가 한 곳에서 지키므로(id로 바꿔 넣고 걸러 냄) 줄 작업이 겹쳐도 어긋나지 않는다. 올리기는 한 번에 하나이고,
 * 개수·합계 한도는 올리기를 시작할 때 지금 목록으로 센다(지우는 중인 줄은 아직 목록에 있어 더 보수적으로 센다).
 * itemId·rows는 지금 값을 돌려주는 함수, save는 받은 파일 저장(saveBlob), tr은 화면 번역이다.
 */
export function createAttachmentActions({ store, client, tr, itemId, rows, save }) {
  const state = reactive({ uploading: false, notice: '', busy: {}, rowError: {}, rowNote: {} })
  // 항목이 바뀌거나 창이 닫힌 뒤에 도착한 응답은 화면 상태에 반영하지 않는다(목록은 저장소가 계정 기준으로 지킨다)
  let epoch = 0, alive = true
  const current = (mine) => alive && mine === epoch
  function reset() {
    epoch++
    state.uploading = false
    state.notice = ''
    state.busy = {}
    state.rowError = {}
    state.rowNote = {}
  }
  const dispose = () => { alive = false }

  async function upload(file) {
    if (state.uploading) return
    state.notice = attachmentProblem(file, { existing: rows().length, totalBytes: store.totalBytes() }, tr)
    if (state.notice) return
    const mine = epoch
    state.uploading = true
    try { await store.upload(itemId(), file) } catch (error) {
      if (error.kind !== 'stale' && current(mine)) state.notice = portfolioAttachmentErrorText(error, tr)
    } finally { if (current(mine)) state.uploading = false }
  }
  // 같은 줄은 한 번에 하나만 한다. 실패는 누른 줄 아래에 보이고, 그 줄을 다시 누르면 지워진다
  async function act(row, run) {
    if (state.busy[row.id]) return false
    const mine = epoch
    state.busy[row.id] = true
    delete state.rowError[row.id]
    delete state.rowNote[row.id]
    try { await run(mine) } catch (error) {
      if (error.kind !== 'stale' && current(mine)) state.rowError[row.id] = portfolioAttachmentErrorText(error, tr)
      return false
    } finally { if (current(mine)) delete state.busy[row.id] }
    return true
  }
  const toggle = (row) => act(row, () => store.setShared(row.id, !row.shared))
  const download = (row) => act(row, async (mine) => {
    const blob = await client.download(row.id)
    if (!current(mine)) return
    // 웹은 브라우저가 내려받기를 보여 주므로 문구를 더하지 않는다
    const note = savedText(await save(blob, row.name), '')
    if (note && current(mine)) state.rowNote[row.id] = note
  })
  /** ask는 확인 창(동기 값이나 Promise, 취소하면 false). 지웠으면 true를 돌려 화면이 포커스를 옮기게 한다. */
  async function remove(row, ask) {
    if (state.busy[row.id] || !(await ask())) return false
    return act(row, () => store.remove(row.id))
  }
  return { state, reset, dispose, upload, toggle, download, remove }
}

/** 공개 화면의 첨부 내려받기. 파일마다 한 번에 하나씩 받고, 실패는 그 파일 줄 아래에 보인다. token·password는 지금 값을 돌려주는 함수다. */
export function createPublicDownloads({ client, token, password, tr, save }) {
  const busy = reactive({}), errors = reactive({}), notes = reactive({})
  let alive = true
  async function download(file) {
    if (busy[file.id]) return
    busy[file.id] = true
    delete errors[file.id]
    delete notes[file.id]
    try {
      const blob = await client.downloadPublic(token(), file.id, password())
      if (!alive) return
      const note = savedText(await save(blob, file.name), '')
      if (note && alive) notes[file.id] = note
    } catch (error) { if (alive) errors[file.id] = publicDownloadErrorText(error, tr) } finally { if (alive) delete busy[file.id] }
  }
  return { busy, errors, notes, download, dispose: () => { alive = false } }
}
