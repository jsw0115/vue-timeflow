<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, provide, ref, watch, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { navGroups } from './router'
import { localeState, setBodyLocale, tr } from './store/locale'
import { formatDate, groupLabel, navName, navTitle, shellText } from './features/i18n/locale.mjs'
import { documentLang } from './features/i18n/translatedRoutes.mjs'
import { composer, openPostComposer } from './store/appState'
import PostComposer from './components/PostComposer.vue'
import LocalMigrationPrompt from './components/LocalMigrationPrompt.vue'
import OutboxPanel from './components/OutboxPanel.vue'
import FailedSaves from './components/FailedSaves.vue'
import NoticeBanner from './components/NoticeBanner.vue'
import WithdrawalBanner from './components/account/WithdrawalBanner.vue'
import ResetCodeBanner from './components/account/ResetCodeBanner.vue'
import { withdrawal } from './features/account/withdrawal.mjs'
import './store/postIndex'
import { storageWarning } from './store/localCollection'
import { communityComposer } from './store/communities'
import CommunityCreateModal from './components/CommunityCreateModal.vue'
import { initNavFavorites } from './store/navFavorites'
// 계정의 하루 시작 시각을 로그인하면 바로 불러온다(불러오는 일은 모듈이 맡는다)
import { dayBoundary } from './features/records/dayBoundary.mjs'
import { useNow } from './features/planner/dayData.js'
import { forgetDateOnLeave } from './store/plannerDate'
import GlobalSearchModal from './components/GlobalSearchModal.vue'
import ProfileModal from './components/ProfileModal.vue'
import SidePanel from './components/SidePanel.vue'
import HiddenScreenNotice from './shell/HiddenScreenNotice.vue'
import ContrastHint from './shell/ContrastHint.vue'
import AppHeader from './shell/AppHeader.vue'
import AppNav from './shell/AppNav.vue'
import { shortcutFor } from './shell/shortcuts.mjs'
import { hasOpenOverlay } from './composables/useOverlayFocus.js'
import { holdChatWhileSignedIn } from './features/chat/model/chatStore'
import PlannerViewSettings from './components/PlannerViewSettings.vue'
import { session, sessionNotice } from './features/auth/session.js'
import { closeKeptNotices, endNotices, kept, keptEntries } from './features/auth/keptDrafts.mjs'
import { everywhere } from './features/auth/logoutEverywhere.js'
import { translate } from './features/i18n/translate.mjs'
import { contrastHintVisible, themeMigrationNotice, dismissThemeMigrationNotice } from './store/theme'
import { useRecording } from './features/recording/useRecording.js'
import { recordingSeconds } from './features/recording/recordingClient.mjs'
import { confirmStop } from './features/recording/confirmStop.js'
import { clockText } from './features/recording/timer.mjs'
import { formatMinutes } from './features/stats/statsClient.mjs'
import TbBottomSheet from './design-system/components/TbBottomSheet.vue'
import TbButton from './design-system/components/TbButton.vue'
import TbRecordingBar from './design-system/components/TbRecordingBar.vue'
import TbToast from './design-system/components/TbToast.vue'

const route = useRoute()
// 셸 밖 화면(로그인·약관)에서는 내비게이션이 사라져, 늘 떠 있는 여기서 경로를 지켜본다
forgetDateOnLeave(route)
const router = useRouter()
const isBare = computed(() => route.meta?.bare === true)
const isChat = computed(() => route.path === '/chat' || route.path.startsWith('/chat/') || ['/mentions', '/tags'].includes(route.path))
// 화면 대표 행동 자리(components/PageActions.vue). 헤더가 있을 때만 헤더(AppHeader #page-actions)로 옮긴다.
const pageActionCount = ref(0)
provide('pageActionSlot', {
  available: computed(() => !isBare.value && !isChat.value),
  register: () => { pageActionCount.value += 1 },
  unregister: () => { pageActionCount.value = Math.max(0, pageActionCount.value - 1) },
})
// 페이지 헤더(DESIGN.md 5장 Page composition): 현재 위치(메뉴 묶음) → 화면 이름 제목 → 짧은 설명.
// 예전에는 제목 자리에 화면 문구(meta.title)를 보였다. 이제 문구는 설명으로 내리고 제목은 화면 이름이다.
// 표시 언어(PR-32 1단계): 사이드바·머리글 문구만 바꾸고 화면 본문은 한국어 그대로다. 바뀐 부분에만 lang을 붙인다
const locale = computed(() => localeState.locale)
const t = (key, vars) => shellText(key, locale.value, vars)
// 모든 기기에서 로그아웃하지 못했다는 안내. 로그인한 채 보안 · 계정에 있으면 그 자리(SignOutSection)가 알린다
const everywhereFailure = computed(() => (session.userId && route.path === '/settings/security' ? '' : translate(everywhere.failure, locale.value)))
// 여러 안내가 겹치면 한 줄에 잃은 것부터 적는다
const endLines = computed(() => [
  ...endNotices(Boolean(session.userId), sessionNotice).map((key) => (key.startsWith('session') && everywhereFailure.value) || t(key)),
  ...(session.userId && everywhereFailure.value ? [everywhereFailure.value] : []),
])
/** 안내만 닫는다. 보관한 내용은 남는다. */
function closeEnd() {
  if (session.userId) everywhere.failure = ''
  sessionNotice.ended = sessionNotice.lostBoard = sessionNotice.lostDraft = sessionNotice.changeUnknown = false
  closeKeptNotices()
}
// 본문 바로가기: 주소(해시 라우터 포함)를 건드리지 않고 본문 영역으로 초점만 옮긴다
const skipToMain = () => document.getElementById('main-content')?.focus()
// 본문까지 옮긴 화면에서만 문서 언어와 본문 문구(tr)를 바꾼다(대화 상자 포함). 나머지 화면은 본문이 한국어라 ko다
watch(() => [locale.value, route.path], () => {
  const lang = documentLang(locale.value, route.path)
  setBodyLocale(lang)
  if (typeof document !== 'undefined') document.documentElement.lang = lang
}, { immediate: true })
// 홈 본문과 같은 계정 오늘(하루 시작 시각 포함)이고, 날이 바뀌면 본문처럼 따라간다
const now = useNow()
const todayLabel = computed(() => formatDate(new Date(dayBoundary.today(new Date(now.value)) + 'T12:00:00'), locale.value))
const currentNav = computed(() => navGroups.flatMap((group) => group.items).find((item) => item.path === route.path))
const pageName = computed(() => {
  if (route.path === '/') return t('today')
  if (route.path.startsWith('/settings')) return t('settings')
  if (currentNav.value) return navName(currentNav.value, locale.value)
  // 메뉴에 없는 화면(플래너 일·주·월·연 등)은 라우트 이름표를 본문 언어로 보인다
  return route.name ? tr(route.name) : route.meta?.label ? tr(route.meta.label) : ''
})
// 페이지 제목(BUG-016): 화면을 옮기면 탭 제목도 화면 이름으로 바꿔 화면 읽기 프로그램과 탭 목록에서 어느 화면인지 알 수 있게 한다
watchEffect(() => { if (typeof document !== 'undefined') document.title = pageName.value ? `${pageName.value} · Timebar Diary` : 'Timebar Diary · 계획과 실제 기록' })
const pageDesc = computed(() => {
  if (route.path.startsWith('/settings')) return ''
  const desc = route.path === '/' ? todayLabel.value : currentNav.value ? navTitle(currentNav.value, locale.value) : route.meta?.title ? tr(route.meta.title) : ''
  return desc === pageName.value ? '' : desc
})
const pageGroup = computed(() => {
  if (route.path.startsWith('/settings')) return t('settings')
  // 정확히 일치하는 메뉴의 묶음을 먼저 찾는다. 상세 화면처럼 메뉴에 없는 경로만 접두어로 찾는다(/work/history가 /work 묶음으로 잡히지 않게)
  return (navGroups.find((group) => group.items.some((item) => isNavActive(item)))
    ?? navGroups.find((group) => group.items.some((item) => route.path.startsWith(item.path + '/'))))?.label ?? ''
})
const pageGroupText = computed(() => groupLabel(pageGroup.value, locale.value))
// 머리글은 메뉴에 있는 화면·홈·환경설정만 옮긴다. 상세 화면 제목은 한국어 그대로라 그때는 lang을 붙이지 않는다
const headingLang = computed(() => (locale.value !== 'ko' && (currentNav.value || route.path === '/' || route.path.startsWith('/settings')) ? locale.value : undefined))
function isNavActive(item) {
  if (item.path === '/planner') return ['/planner', '/planner/daily', '/planner/weekly', '/planner/monthly', '/planner/yearly'].includes(route.path)
  return route.path === item.path
}

// 메뉴 즐겨찾기(UF-131) 목록을 넘긴다. 셸 밖 화면(온보딩)에서도 내 메뉴를 다듬으므로 AppNav가 아니라 여기서 한 번 부른다
initNavFavorites(navGroups)

// 통합 검색 대화상자. 헤더 검색 버튼이 연다
const showSearch = ref(false)

// 만들기(+)·단축키로 여는 작성 창. 지금 화면에 맞는 종류(할 일·다이어리·메모 등)로 연다
function openComposer() {
  const kind = route.path.startsWith('/tasks') ? '할 일' : route.path.startsWith('/diary') ? '다이어리' : route.path.startsWith('/memos') ? '메모' : route.path.startsWith('/routines') ? '루틴' : route.path.startsWith('/money') ? '머니로그' : route.path.startsWith('/dday') ? 'D-Day' : route.path === '/work/wiki' ? '업무 위키' : route.path === '/work/wbs' ? '업무 기록' : '일정'
  openPostComposer(kind)
}

// 로그인 전에 적던 글쓰기 창과 커뮤니티 만들기 창은 그 주소로 돌아오거나 `열기`를 고르면 다시 연다. 채우는 일은 창이 한다(DEC-341)
const waitingWindow = (name, open) => () => {
  if (isBare.value || open.value || kept.moving) return null
  const rows = keptEntries().filter((entry) => entry.key.startsWith(name + ':')), here = rows.filter((entry) => entry.path === route.fullPath)
  return rows.find((entry) => entry.key === kept.opening) ?? (here.length === 1 ? here[0] : null)
}
watch(waitingWindow('composer', composer), (entry) => { if (entry) openPostComposer(entry.data.kind) }, { immediate: true })
watch(waitingWindow('communitycreate', communityComposer), (entry) => { if (entry) communityComposer.value = true }, { immediate: true })

// 기록 중 표시(IA 3-5). 상태는 useRecording 한 벌이고, 서버 기록만 있다(로그아웃이면 없음). 막대·칩은 AppNav·AppHeader가 그린다
const { active: recording, pending: recordingPending, error: recordingError, elapsed: recordingTime, busy: recordingBusy, finish: finishRecording, retry: retryRecording, undoable, undoResult, reopen: reopenRecording, dismissUndo } = useRecording()
const recordingElapsed = computed(() => (recording.value ? clockText(recordingTime.value) : ''))
// 공용 알림 영역: 기록 시작(화면이 announceStart로)과 막대·칩·R로 끝낸 결과를 한 번씩 알린다. 경과 시간은 알리지 않는다.
// 알림·실패 문구는 그 계정 것만 보인다. 계정이 바뀌면 이전 계정의 기록 제목·오류가 다시 나오지 않는다
const recordingNotice = ref({ owner: null, announce: '', error: '' })
const recordingAnnounce = computed(() => (recordingNotice.value.owner === session.userId ? recordingNotice.value.announce : ''))
const recordingStopError = computed(() => (recordingNotice.value.owner === session.userId ? recordingNotice.value.error : ''))
const clearRecordingError = () => { recordingNotice.value = { ...recordingNotice.value, error: '' } }
const savedTime = (row) => ({ title: row.title, time: formatMinutes(Math.floor(recordingSeconds(row) / 60), tr) })
// R로 끝낸 것인지. 알림은 종료 응답과 함께 떠서 stopRecording이 이어지기 전에 포커스를 정한다
let stoppedByKey = false
async function stopRecording({ byKey = false } = {}) {
  // 보관된 종료 요청은 종료 시각이 이미 정해져 있어 묻지 않고 다시 보낸다. 묻는 사이 기록이 바뀌었으면 끝내지 않는다
  if (recordingPending.value?.kind !== 'finish') {
    const id = recording.value?.id
    if (!id || !(await confirmStop()) || recording.value?.id !== id) return
  }
  const owner = session.userId
  recordingNotice.value = { owner, announce: '', error: '' }
  stoppedByKey = byKey
  // 멈추는 길에서는 새 기록을 시작하지 않는다(toggle은 기록이 없으면 시작한다)
  const result = recordingPending.value?.kind === 'finish' ? await retryRecording() : await finishRecording()
  if (!result) { stoppedByKey = false; recordingNotice.value = { owner, announce: '', error: recordingError.value }; return }
  if (result.state !== 'COMPLETED') return
  // 되돌리기 알림이 뜨면 그 글자가 읽히므로 여기서는 비운다
  if (undoable.value?.record.id !== result.id) recordingNotice.value = { owner, announce: tr('{title} {time}을(를) 실제 기록으로 저장했어요.', savedTime(result)), error: '' }
  // 누른 종료 버튼이 막대와 함께 사라졌으면 본문으로 포커스를 옮긴다
  await nextTick()
  stoppedByKey = false
  if (document.activeElement === document.body) document.getElementById('main-content')?.focus()
}

// 방금 끝낸 기록 되돌리기(DEC-313). 어느 화면에서 끝냈든 알림 하나이고, 실패는 알림이 아니라 오류 띠로 알린다
const undoToast = ref(null)
const undoText = computed(() => (!undoable.value ? '' : undoable.value.checking ? tr('되돌렸는지 확인하는 중이에요.') : tr('{title} {time}을(를) 저장했어요.', savedTime(undoable.value.record))))
const undoHeld = computed(() => recordingBusy.value || !!undoable.value?.checking)
/** 새 알림이 떴을 때: R로 끝냈거나 키보드로 누른 단추가 사라졌으면 "되돌리기"로 포커스를 옮긴다 */
function onUndoShown(undo, old) {
  if (!undo || undo.record.id === old?.record.id) return
  const lost = document.activeElement === document.body && document.documentElement.dataset.pointer !== 'mouse'
  if ((stoppedByKey || lost) && !hasOpenOverlay() && !recordingStopError.value) undoToast.value?.focusAction()
  stoppedByKey = false
}
function onUndoSettled(result) {
  if (!result) return
  recordingNotice.value = { owner: session.userId, announce: result.ok ? tr('{title} 기록을 이어서 해요.', { title: result.record.title }) : '', error: result.ok ? '' : result.message }
  // 결과를 늦게 안 사이 다른 곳을 쓰고 있으면 포커스를 빼앗지 않는다
  if (result.ok && document.activeElement === document.body) [...document.querySelectorAll('.tb-recording button, .today-recording button')].find((button) => button.getClientRects().length)?.focus()
}
/** 포커스가 안에 있는 채 알림이 닫혔을 때. 다른 처리가 먼저 옮겼으면 그대로 둔다 */
async function leaveUndo() {
  await nextTick()
  if (document.activeElement === document.body) document.getElementById('main-content')?.focus()
}
watch(undoable, onUndoShown, { flush: 'post' })
watch(undoResult, onUndoSettled, { flush: 'post' })
// 로그아웃이면 기록은 서버 전용이라 로그인 안내 시트를 연다(IA 3-5, F4). 로그인 화면으로 가면 닫는다(로그인 뒤 다시 열리지 않게)
const loginSheet = ref(false)
watch(() => route.path, () => { loginSheet.value = false })
// 오늘 화면은 셸 막대 대신 화면 안 기록 행을 그린다(DESIGN.md 5장 App shell). 정지·로그인 안내는 셸과 같은 길(공용 알림 영역·로그인 시트)을 쓴다
// 시작도 화면이 이 영역에 한 번 알린다(COMPONENT_SPECIFICATION 10-6 "시작·정지를 공용 알림 영역에 한 번씩")
const announceStart = (row) => { recordingNotice.value = { owner: session.userId, announce: tr('{title} 기록을 시작했어요.', { title: row.title }), error: '' } }
provide('recordingShell', { stop: stopRecording, started: announceStart, requireLogin: () => { loginSheet.value = true } })

// 전역 단축키(IA 3-1·3-2·3-4): `/`·⌘K·Ctrl+K 검색, N 만들기, R 기록. 입력 중·한글 조합 중(shortcutFor), 겹침이 열려 있을 때, 셸 밖 화면, 키를 누르고 있을 때는 쓰지 않는다
function onShortcut(e) {
  if (isBare.value || e.repeat || e.defaultPrevented || hasOpenOverlay()) return
  const action = shortcutFor(e)
  if (!action) return
  e.preventDefault()
  switch (action) {
    case 'record':
      // 기록 중(또는 보관된 종료 요청)이면 끝낸다. 아니면 오늘 화면의 기록 입력으로 간다(?record=1은 T6 오늘 화면이 읽는다)
      if (!session.userId) loginSheet.value = true
      else if (recording.value || recordingPending.value?.kind === 'finish') stopRecording({ byKey: true })
      else router.push({ path: '/', query: { record: '1' } })
      break
    case 'search':
    case 'create':
      // 포커스가 풀려 있을 때 키로 열었으면(화면을 옮긴 뒤에는 본문이 받아 두므로 본문으로 돌아간다), 닫을 때 같은 일을 하는 헤더 버튼으로 포커스가 돌아오게 한다
      // 헤더가 화면 밖으로 밀렸으면 옮기지 않는다. 포커스가 본문을 맨 위로 끌어올려 보던 위치를 잃는다
      if (document.activeElement === document.body) {
        const opener = document.querySelector(action === 'search' ? '.header-search' : '.header-create')
        if (opener?.getBoundingClientRect().top >= 0) opener.focus()
      }
      if (action === 'search') showSearch.value = true
      else openComposer()
  }
}
// :focus-visible 대체(PLATFORM 4-6, iOS 14): 마우스·터치로 누르면 'mouse', 키를 누르면 'keyboard'로 표시해 포커스 링을 가른다
const markMouse = () => { document.documentElement.dataset.pointer = 'mouse' }
const markKeyboard = () => { document.documentElement.dataset.pointer = 'keyboard' }
// SSR(테스트 렌더)에서 window를 건드리지 않도록 마운트 뒤에 단다
onMounted(() => {
  // 로그인한 동안 안 읽은 대화 수를 셸이 살려 둔다(더보기 배지, IA O-IA-6)
  holdChatWhileSignedIn()
  window.addEventListener('pointerdown', markMouse, true)
  window.addEventListener('keydown', markKeyboard, true)
  window.addEventListener('keydown', onShortcut)
})
onBeforeUnmount(() => {
  window.removeEventListener('pointerdown', markMouse, true)
  window.removeEventListener('keydown', markKeyboard, true)
  window.removeEventListener('keydown', onShortcut)
})
</script>

<template>
  <!-- 앱 셸 밖 화면(로그인·안내·약관·공개 포트폴리오)도 본문 영역(main) 안에 둔다(IMP-023) -->
  <main v-if="isBare" id="main-content" class="bare-main" tabindex="-1"><router-view /></main>
  <div v-else class="app-shell">
    <!-- 본문 바로가기(BUG-013): 첫 Tab에서 보이고, 누르면 내비게이션을 건너뛰어 본문으로 초점을 옮긴다. 해시 주소를 바꾸지 않는다 -->
    <a class="skip-link" href="#main-content" :lang="locale" @click.prevent="skipToMain">{{ t('skipToContent') }}</a>
    <AppNav :recording="recording" :elapsed="recordingElapsed" @stop-recording="stopRecording" />
    <main id="main-content" tabindex="-1" :class="{ 'chat-shell': isChat }">
      <!-- 채팅 화면은 헤더가 없어 600 이상에서 기록 칩을 본문 맨 위에 둔다(600 미만은 탭 바 위 막대) -->
      <TbRecordingBar v-if="isChat" class="chat-recording" :recording="recording" :elapsed="recordingElapsed" placement="chip" @stop="stopRecording" />
      <AppHeader v-if="!isChat" :page-name="pageName" :page-group="pageGroupText" :page-desc="pageDesc" :heading-lang="headingLang" :has-page-actions="pageActionCount > 0" :recording="recording" :elapsed="recordingElapsed" @open-search="showSearch = true" @open-create="openComposer" @stop-recording="stopRecording" />
      <!-- 서버가 세션을 끝냈으면(정지·강제 로그아웃·만료) 조용히 로그아웃하지 않고 알린다(BUG-015). 다른 창의 로그아웃까지 포함해 저장하지 못한 캔버스 변경이 사라졌으면 함께 알린다(IMP-046) -->
      <p v-if="endLines.length && !session.userId" class="callout session-ended" role="alert" :lang="locale">{{ endLines.join(' ') }} <router-link to="/auth/login" class="inline-link">{{ t('signIn') }}</router-link> <button type="button" class="button-text" @click="closeEnd">{{ t('close') }}</button></p>
      <p v-if="endLines.length && session.userId" class="callout session-ended" role="alert" :lang="locale">{{ endLines.join(' ') }} <button type="button" class="button-text" @click="closeEnd">{{ t('close') }}</button></p>
      <WithdrawalBanner v-if="!isChat" />
      <NoticeBanner v-if="!isChat" />
      <p v-if="themeMigrationNotice" class="callout" role="status" :lang="locale">{{ t('themeMigrated') }} <button type="button" class="button-text" @click="dismissThemeMigrationNotice">{{ t('close') }}</button></p>
      <!-- 시스템이 높은 대비를 원하면 고대비 모드를 한 번 제안한다. 자동으로 바꾸지 않고, 배너는 한 번에 하나만 보이도록 세피아 이관·탈퇴 안내가 있으면 뒤로 미룬다 -->
      <ContrastHint v-if="!isChat && !themeMigrationNotice && !withdrawal.closesAt" />
      <!-- 재설정 코드 안내는 홈에서, 위의 안내가 모두 없을 때만 보인다 -->
      <ResetCodeBanner v-if="route.path === '/' && !themeMigrationNotice && !withdrawal.closesAt && withdrawal.status !== 'loading' && !contrastHintVisible" />
      <p v-if="storageWarning" class="callout" role="alert">{{ storageWarning }}</p>
      <p v-if="recordingStopError" class="callout" role="alert">{{ tr(recordingStopError) }} <button type="button" class="button-text" @click="clearRecordingError">{{ tr('닫기') }}</button></p>
      <FailedSaves />
      <OutboxPanel />
      <PlannerViewSettings v-if="['/planner/daily', '/planner/weekly', '/planner/monthly', '/planner/yearly'].includes(route.path)" />
      <!-- 메뉴에서 숨긴 화면(D6·D10)을 주소로 열면 화면은 그대로 열고 위에 안내를 둔다 -->
      <HiddenScreenNotice :path="route.path" />
      <router-view />
    </main>
    <GlobalSearchModal v-if="showSearch" @close="showSearch = false" />
    <SidePanel />
    <ProfileModal />
    <PostComposer v-if="composer" />
    <LocalMigrationPrompt />
    <CommunityCreateModal v-if="communityComposer" @close="communityComposer = false" />
    <p class="sr-only" role="status">{{ recordingAnnounce }}</p>
    <TbToast ref="undoToast" :open="!!undoable && !undoable.hidden" :message="undoText" :action="{ label: tr('되돌리기'), disabled: undoHeld }" :duration="5000" :until="undoable?.until" :hold="undoHeld" @action="reopenRecording" @close="dismissUndo" @lost-focus="leaveUndo" />
    <TbBottomSheet :open="loginSheet" :title="tr('로그인이 필요해요')" :detents="['medium']" @close="loginSheet = false">
      <p>{{ tr('로그인하면 기록을 계정에 저장할 수 있어요.') }}</p>
      <template #actions><TbButton variant="primary" to="/auth/login">{{ tr('로그인') }}</TbButton></template>
    </TbBottomSheet>
  </div>
</template>
