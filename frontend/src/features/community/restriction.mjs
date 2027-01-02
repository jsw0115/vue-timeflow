// 내 커뮤니티 이용 제한. 커뮤니티·선배 화면이 함께 보는 상태와, 막힌 단추가 배너를 가리키는 속성을 준다. 실제로 막는 것은 서버다.
import { computed, reactive, watch } from 'vue'
import { apiRequest } from '../auth/apiRequest.js'
import { session } from '../auth/session.js'
import { formatDate } from '../i18n/locale.mjs'

export const RESTRICTION_ID = 'community-restriction'

const state = reactive({ userId: null, row: null })
/** 적용 중인 정지·영구 정지 { kind, endsAt, reason }. 없거나 아직 모르면 null이다. */
export const restriction = computed(() => (session.userId && state.userId === session.userId ? state.row : null))

let asks = 0
async function load(userId) {
  const asked = ++asks
  if (state.userId !== userId) Object.assign(state, { userId, row: null })
  if (!userId) return
  let row = null
  try { row = await apiRequest('/api/user/community-restriction') } catch { /* 읽지 못하면 배너 없이 두고, 막힌 요청은 서버 안내를 보인다 */ }
  if (asked === asks) state.row = row?.kind ? row : null
}

/** 끝나는 날은 서버 안내와 같은 서울 날짜다. */
export const restrictionText = ({ endsAt }, tr, locale) => (endsAt
  ? tr('커뮤니티 이용이 제한됐어요. {date}까지 글과 댓글을 쓸 수 없어요.', { date: formatDate(endsAt, locale, { month: 'long', day: 'numeric', timeZone: 'Asia/Seoul' }) })
  : tr('커뮤니티 이용이 제한됐어요. 글과 댓글을 쓸 수 없어요.'))

/** 커뮤니티 방의 같이 하기 참여 단추에 붙이는 안내(DEC-371). 서버의 403 문구와 같다. */
export const joinRestrictionText = ({ endsAt }, tr, locale) => (endsAt
  ? tr('커뮤니티 이용이 정지된 동안에는 커뮤니티 방에 참여할 수 없어요. ({date}까지)', { date: formatDate(endsAt, locale, { month: 'long', day: 'numeric', timeZone: 'Asia/Seoul' }) })
  : tr('커뮤니티 이용이 정지된 동안에는 커뮤니티 방에 참여할 수 없어요.'))

/** 화면을 열 때마다 다시 읽는다. blocked는 막힌 단추에 v-bind로 넣고, 누르기와 보내기는 restricted로 막는다. */
export function useRestriction(describedby = RESTRICTION_ID) {
  watch(() => session.userId, load, { immediate: true })
  const restricted = computed(() => !!restriction.value)
  const blocked = computed(() => (restricted.value ? { 'aria-disabled': 'true', 'aria-describedby': describedby } : {}))
  return { restricted, blocked }
}
