// 사용자 유형·내 메뉴(start 구역)와 홈 위젯 배치(dashboard 구역)를 계정 설정에 읽고 저장한다(설계 18, DEC-57).
// 저장은 같은 구역의 다른 값을 지우지 않도록 읽어서 합친 뒤 version과 함께 보낸다. 처음 저장이면 version을 보내지 않는다.
import { cleanPersona } from './personas.mjs'

export const START_PATH = '/api/settings/start'
export const DASHBOARD_PATH = '/api/settings/dashboard'
const SIZES = ['sm', 'md', 'lg']

const objectOf = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {})

/** 계정 값을 믿지 않는다. 모르는 유형은 null, 메뉴는 경로 문자열만, 펼치기는 참·거짓만 남긴다. */
export function cleanStart(value) {
  const v = objectOf(value)
  return {
    persona: cleanPersona(v.persona),
    menu: Array.isArray(v.menu) ? v.menu.filter((path) => typeof path === 'string' && /^\/[a-z0-9/-]{0,60}$/.test(path)) : null,
    expandAll: v.expandAll === true,
  }
}
/** 위젯 배치. {id, size, visible} 형식이 아닌 항목은 버린다. 비면 null(기본 배치를 쓴다). */
export function cleanLayout(value) {
  const layout = objectOf(value).layout
  if (!Array.isArray(layout)) return null
  const clean = layout.filter((w) => w && typeof w.id === 'string' && /^[A-Za-z0-9]{1,40}$/.test(w.id) && SIZES.includes(w.size) && typeof w.visible === 'boolean').map(({ id, size, visible }) => ({ id, size, visible }))
  return clean.length ? clean : null
}

/** 구역별 저장 형식. body는 계정에 보내는 값이고, clean은 계정에서 받은 값이다. */
const PARTS = {
  start: { path: START_PATH, clean: cleanStart, body: ({ persona, menu, expandAll }) => ({ persona: cleanPersona(persona), menu: [...menu], expandAll: expandAll === true }) },
  layout: { path: DASHBOARD_PATH, clean: cleanLayout, body: ({ layout }) => ({ layout: layout.map(({ id, size, visible }) => ({ id, size, visible })) }) },
}
export const cleanPart = (part, value) => PARTS[part].clean(value)
/** 같은 값인지 견줄 글자. 서버가 돌려준 JSON의 키 순서가 달라도 같다. */
export const partKey = (part, value) => JSON.stringify(cleanPart(part, value))
/**
 * 남겨 둔 값(body)을 다시 보내도 되는지 계정의 지금 값(row)으로 정한다(DEC-62).
 * saved는 응답만 잃고 이미 저장된 것, conflict는 그 사이 다른 곳에서 바꾼 것이다. base는 마지막으로 본 version, tried는 보냈지만 결과를 모르는 값들이다.
 */
export function leftFate(part, row, { body, base, tried }) {
  const now = partKey(part, row?.value)
  if (now === partKey(part, body)) return 'saved'
  return (row?.version ?? 0) === base || tried.includes(now) ? 'send' : 'conflict'
}

/** 읽는 사이에 계정이 바뀌면 앞 계정의 값을 다음 계정에 쓰지 않는다. */
export async function readForSave(request, path, owner) {
  const asked = owner()
  const row = await request(path)
  if (owner() !== asked) throw Object.assign(new Error('계정이 바뀌어 저장하지 않았어요.'), { kind: 'stale' })
  return row
}

/** request는 apiRequest처럼 성공 응답의 data를 돌려주고 실패하면 status를 담아 던진다. owner는 지금 계정을 나타내는 값이다. */
export function createStartAccount({ request, owner = () => null }) {
  return {
    async load() {
      const [start, dashboard] = await Promise.all([request(START_PATH), request(DASHBOARD_PATH)])
      const hasStart = start?.version > 0
      return { start: hasStart ? cleanStart(start.value) : null, layout: dashboard?.version > 0 ? cleanLayout(dashboard.value) : null, rows: { start, layout: dashboard } }
    },
    /** 보낸 값은 seen.tried에 적는다. 남겨 둔 값이 있으면(seen.left) 그 사이 다른 곳에서 바꾼 값을 덮지 않고, 이미 저장됐으면 보내지 않는다. */
    async save(part, value, seen = { tried: [] }) {
      const { path, body } = PARTS[part], patch = body(value)
      const row = await readForSave(request, path, owner)
      const fate = seen.left ? leftFate(part, row, { ...seen, body: patch }) : 'send'
      if (fate === 'saved') return row
      if (fate === 'conflict') throw Object.assign(new Error('다른 곳에서 먼저 바꿔 저장하지 않았어요.'), { status: 409 })
      const key = partKey(part, patch)
      if (!seen.tried.includes(key)) seen.tried.push(key)
      const merged = { ...objectOf(row?.value), ...patch }
      return request(path, { method: 'POST', body: JSON.stringify(row?.version ? { value: merged, version: row.version } : { value: merged }) })
    },
  }
}

export const WAITING_NOTE = '아직 계정에 저장됐는지 확인하지 못했어요. 바꾼 값은 이 기기에 남겨 두었고, 연결이 돌아오거나 이 창을 다시 열면 보내요.'
export const TAKEN_NOTE = '이 기기에서 보내지 못한 변경이 있었지만, 그 사이 다른 곳에서 먼저 바꿔 저장하지 않았어요. 필요하면 다시 바꿔 주세요.'
export function startErrorText(error) {
  if (error?.status === 409) return '다른 기기에서 설정이 바뀌었어요. 화면을 새로 고친 뒤 다시 해 주세요.'
  return '계정에 저장하지 못했어요. 바뀐 값은 지금 화면에만 있고 새로 고치면 사라져요.'
}
