// 일정 템플릿 저장소와 적용(FD-20). 로그인하면 계정의 서버 템플릿(/api/events/templates)을 쓰고, 로그아웃이면 저장하지 않는다(화면은 예시를 보인다).
import { reactive, ref } from 'vue'
import { createFeatureStore } from '../features/records/featureStore.mjs'
import { session } from '../features/auth/session.js'
import { uuid } from '../utils/uuid.mjs'
import { eventStore } from './appState'

// repeat·alarm은 화면에서 쓰지 않지만, 수정할 때 저장돼 있던 값을 지우지 않으려고 함께 보낸다
export const eventTemplateStore = createFeatureStore({ local: ref([]), path: '/api/events/templates', kind: 'event-template', fields: ['title', 'color', 'category', 'duration', 'repeat', 'alarm'], demoFields: ['title'] })

// 결과를 모르는 적용 요청. 계정·템플릿마다 하나를 기억해, 화면을 다시 열고 눌러도 일정이 하나만 생긴다
// shortcut: 메모리에만 둔다. 새로고침하면 잊으므로, 문제가 되면 sessionStorage에 남긴다
const unsettled = reactive(new Map())
const slotOf = (templateId) => `${session.userId}:${templateId}`
export const unsettledApply = (templateId) => unsettled.get(slotOf(templateId))?.latest

/** 템플릿으로 일정을 만든다. 만들어졌는지 모르는 요청이 있으면 같은 키로 그 일정을 먼저 확인하고, 내용이 달라졌으면 고친다. */
export async function applyTemplate(templateId, fields) {
  // 로그아웃 상태의 create는 말없이 브라우저 목록에 넣는다
  if (!eventStore.onServer()) throw Object.assign(new Error(), { kind: 'stale' })
  const slot = slotOf(templateId), before = unsettled.get(slot)
  const held = before ?? { key: uuid(), fields }
  held.latest = fields // 창을 다시 열면 마지막에 고른 값을 채운다
  unsettled.set(slot, held)
  let event
  try {
    event = await eventStore.create(held.fields, { idempotencyKey: held.key })
    // 날짜·시각은 서버의 지금 값과 비교한다. 제목·분류는 템플릿에서 바뀐 적이 있을 때만 보내, 일정 화면에서 고친 것을 덮지 않는다
    const renamed = (held.renamed ??= {})
    const change = Object.fromEntries(Object.entries(fields).filter(([name, value]) =>
      name === 'title' || name === 'category' ? (renamed[name] ||= value !== held.fields[name]) : value !== event[name]))
    if (Object.keys(change).length) event = await eventStore.update(event, change)
  } catch (error) {
    // 앞서 만든 일정이 그사이 지워졌다
    if (before && error.status === 404) { unsettled.delete(slot); return applyTemplate(templateId, fields) }
    // 확실한 거절만 잊는다. 409는 처음 요청을 아직 처리하는 중일 수 있고, 다시 보낸 요청의 401·429는 처음 결과를 알려주지 않는다
    const refused = error.status === 400 || (!before && (error.notApplied || (error.status > 400 && error.status < 500 && error.status !== 409)))
    if (!event && refused) unsettled.delete(slot)
    throw error
  }
  unsettled.delete(slot)
  return event
}
