<script setup>
import { computed, provide, ref, watch, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { navGroups } from './router'
import { isGroupCollapsed, setGroupCollapsed } from './store/navCollapse'
import { localeState, setBodyLocale, tr } from './store/locale'
import { formatDate, groupLabel, navName, navTitle, shellText } from './features/i18n/locale.mjs'
import { documentLang } from './features/i18n/translatedRoutes.mjs'
import { composer, openPostComposer } from './store/appState'
import PostComposer from './components/PostComposer.vue'
import LocalMigrationPrompt from './components/LocalMigrationPrompt.vue'
import OutboxPanel from './components/OutboxPanel.vue'
import NoticeBanner from './components/NoticeBanner.vue'
import './store/postIndex'
import { storageWarning } from './store/localCollection'
import { communityComposer } from './store/communities'
import CommunityCreateModal from './components/CommunityCreateModal.vue'
import { favoriteMenus, initNavFavorites } from './store/navFavorites'
import { personaStart } from './store/personaStart'
import { MENU_STATUS, personaOf } from './features/start/personas.mjs'
// 계정의 하루 시작 시각을 로그인하면 바로 불러온다(불러오는 일은 모듈이 맡는다)
import './features/records/dayBoundary.mjs'
import GlobalSearchModal from './components/GlobalSearchModal.vue'
import ProfileModal from './components/ProfileModal.vue'
import SidePanel from './components/SidePanel.vue'
import HiddenScreenNotice from './shell/HiddenScreenNotice.vue'
import FloatingChat from './features/chat/components/FloatingChat.vue'
import PlannerViewSettings from './components/PlannerViewSettings.vue'
import { togglePanel, unreadNotifications } from './store/people'
import { hasUnreadMentions } from './features/chat/model/chatStore'
import BrandMark from './components/brand/BrandMark.vue'
import AppIcon from './components/icons/AppIcon.vue'
import { NAV_ICONS } from './components/icons/iconPaths.mjs'
import { session, sessionNotice } from './features/auth/session.js'
import { apiRequest } from './features/auth/apiRequest.js'
import { themeState, themeMigrationNotice, dismissThemeMigrationNotice } from './store/theme'
import { createThemeAccount, sameTheme } from './features/settings/themeAccount.mjs'
import { unreadMentions as unreadPostMentions } from './store/tagging'
import { adminButton, refreshAdminButton } from './features/admin/admin.js'
import { useOverlayFocus } from './composables/useOverlayFocus.js'

const route = useRoute()
const router = useRouter()
const mobileNav = ref(false)
const sidebarEl = ref(null)
const menuButton = ref(null)
// 모바일 드로어: 열리면 포커스를 가두고 바깥을 숨기며, 닫히면 햄버거로 포커스를 돌려준다
useOverlayFocus(mobileNav, sidebarEl, { onClose: () => { mobileNav.value = false }, returnTo: menuButton })
const isBare = computed(() => route.meta?.bare === true)
const isChat = computed(() => route.path === '/chat' || route.path.startsWith('/chat/') || ['/mentions', '/tags'].includes(route.path))
// 화면 대표 행동 자리(components/PageActions.vue). 헤더가 있을 때만 헤더 오른쪽으로 옮기고, 화면이 대표 행동을 내놓으면 좁은 화면에서 전역 '새 글 작성'을 접는다.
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
// 본문 바로가기: 주소(해시 라우터 포함)를 건드리지 않고 본문 영역으로 초점만 옮긴다
const skipToMain = () => document.getElementById('main-content')?.focus()
// 본문까지 옮긴 화면에서만 문서 언어와 본문 문구(tr)를 바꾼다(대화 상자 포함). 나머지 화면은 본문이 한국어라 ko다
watch(() => [locale.value, route.path], () => {
  const lang = documentLang(locale.value, route.path)
  setBodyLocale(lang)
  if (typeof document !== 'undefined') document.documentElement.lang = lang
}, { immediate: true })
const todayLabel = computed(() => formatDate(new Date(), locale.value))
const currentNav = computed(() => navGroups.flatMap((group) => group.items).find((item) => item.path === route.path))
const pageName = computed(() => {
  if (route.name === '화면 상세') return route.params.id ? tr('{id} 화면 미리보기', { id: route.params.id }) : tr('화면 상세')
  if (route.name === '홈') return t('today')
  if (route.path.startsWith('/settings')) return t('settings')
  if (currentNav.value) return navName(currentNav.value, locale.value)
  // 메뉴에 없는 화면(플래너 일·주·월·연 등)은 라우트 이름표를 본문 언어로 보인다
  return route.name ? tr(route.name) : route.meta?.label ? tr(route.meta.label) : ''
})
// 페이지 제목(BUG-016): 화면을 옮기면 탭 제목도 화면 이름으로 바꿔 화면 읽기 프로그램과 탭 목록에서 어느 화면인지 알 수 있게 한다
watchEffect(() => { if (typeof document !== 'undefined') document.title = pageName.value ? `${pageName.value} · Timebar Diary` : 'Timebar Diary · 계획과 실제 기록' })
const pageDesc = computed(() => {
  if (route.path.startsWith('/settings')) return ''
  const desc = route.name === '홈' ? todayLabel.value : currentNav.value ? navTitle(currentNav.value, locale.value) : route.meta?.title ? tr(route.meta.title) : ''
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
const headingLang = computed(() => (locale.value !== 'ko' && (currentNav.value || route.name === '홈' || route.path.startsWith('/settings')) ? locale.value : undefined))
// 사이드바 계정 영역은 로그인한 계정만 보인다. 로그아웃이면 로그인 안내다(시연 계정을 실제 계정처럼 보이지 않는다).
const accountName = computed(() => session.nickname || session.email || tr('내 계정'))
const accountInitial = computed(() => (accountName.value || '나').trim().slice(0, 1).toUpperCase())

// 계정에 저장한 화면 테마가 있으면 로그인할 때 그 테마를 쓴다(다른 기기에서 적용한 테마). 저장한 적이 없거나 서버에 닿지 못하면 이 브라우저 테마를 그대로 둔다.
const themeAccount = createThemeAccount({ request: apiRequest })
watch(() => session.userId, async (id) => {
  if (!id) return
  try {
    const saved = await themeAccount.load()
    if (saved && session.userId === id && !sameTheme(saved, themeState)) Object.assign(themeState, saved)
  } catch {
    // 로컬 테마 유지: 서버에 닿지 못하면 이 브라우저 테마를 그대로 쓴다
  }
}, { immediate: true })
// 관리자 콘솔 진입 버튼은 서버가 DB에서 읽어 준 내 역할(/api/auth/me)이 관리자인 계정에만 보인다(IMP-021). 메뉴 숨김은 보안 통제가 아니며 관리자 API는 서버가 매 요청 검사하고, 콘솔은 들어갈 때 권한을 다시 확인한다(docs/design 03 §8-5, 09 §2)
watch([() => session.userId, () => route.path], ([id]) => refreshAdminButton(id), { immediate: true })
const canOpenAdmin = computed(() => adminButton.visible)
function isNavActive(item) {
  if (item.path === '/planner') return ['/planner', '/planner/daily', '/planner/weekly', '/planner/monthly', '/planner/yearly'].includes(route.path)
  return route.path === item.path
}

// 메뉴 즐겨찾기(UF-131): 사이드바 맨 위 바로가기. 원래 묶음의 메뉴는 그대로 둔다
initNavFavorites(navGroups)
const favorites = computed(() => favoriteMenus())
// 사용자 유형(설계 18, DEC-54): 유형을 고르면 즐겨찾기가 '내 메뉴'가 되고, 묶음 7개는 '모든 메뉴'를 펼쳐야 보인다.
// 지금 화면이 내 메뉴 밖이면 '모든 메뉴'를 자동으로 펼친다. 유형이 없으면 예전처럼 모든 묶음을 보인다
const persona = computed(() => personaOf(personaStart.persona))
const allMenusManual = ref(false)
const outsideMyMenu = computed(() => Boolean(persona.value) && !favorites.value.some((item) => isNavActive(item))
  && navGroups.some((group) => group.items.some((item) => isNavActive(item) || (item.path !== '/' && route.path.startsWith(item.path + '/')))))
const allMenusOpen = computed(() => !persona.value || personaStart.expandAll || allMenusManual.value || outsideMyMenu.value)
const menuStatus = (path) => MENU_STATUS[path] ?? ''

// 묶음 접힘은 store/navCollapse.js가 이 브라우저에 저장한다(시작 구성과 함께 쓴다)
function toggleGroup(label) {
  if (label === '플래너') {
    setGroupCollapsed(label, false)
    void router.push('/planner')
    return
  }
  setGroupCollapsed(label, !isGroupCollapsed(label))
}
// 지금 보고 있는 화면이 속한 그룹은 접혀 있어도 자동으로 펼쳐서, 현재 위치를 놓치지 않게 한다
watch(
  () => route.path,
  () => {
    const activeGroup = navGroups.find((g) => g.items.some((item) => isNavActive(item)))
    if (activeGroup && isGroupCollapsed(activeGroup.label)) setGroupCollapsed(activeGroup.label, false)
  },
  { immediate: true },
)

// 우측 상단 고정 액션바: 통합검색 모달, 공유 바로가기, 빠른 기록(퀵 캡처)
const showSearch = ref(false)
function goSearch() {
  showSearch.value = true
}

/**
 * 관리자 화면은 앱 안(iframe/라우터)에서 열지 않고 별도 창으로 띄운다.
 * 같은 이름("timeflow-admin")으로 열기 때문에, 이미 열려 있으면 새 창을 만들지 않고 그 창으로 포커스가 간다.
 */
let adminWindow = null
function openAdmin(path) {
  if (adminWindow && !adminWindow.closed) {
    adminWindow.focus()
    if (path) adminWindow.location.href = new URL(path, window.location.origin).href
    return
  }
  adminWindow = window.open(new URL(path, window.location.origin).href, 'timeflow-admin')
  adminWindow?.focus()
}

// 평일·주말 기본 모드(UF-133): 앱을 열 때, 1분마다, 화면으로 돌아올 때, 계정 하루 기준을 불러온 뒤 확인한다
function openComposer() {
  const kind = route.path.startsWith('/tasks') ? '할 일' : route.path.startsWith('/diary') ? '다이어리' : route.path.startsWith('/memos') ? '메모' : route.path.startsWith('/routines') ? '루틴' : route.path.startsWith('/money') ? '머니로그' : route.path.startsWith('/dday') || route.path === '/events/dday' ? 'D-Day' : route.path === '/work/wiki' ? '업무 위키' : route.path === '/work/wbs' ? '업무 기록' : '일정'
  openPostComposer(kind)
}
watch(() => route.path, () => { mobileNav.value = false })
</script>

<template>
  <!-- 앱 셸 밖 화면(로그인·안내·약관·공개 포트폴리오)도 본문 영역(main) 안에 둔다(IMP-023) -->
  <main v-if="isBare" class="bare-main"><router-view /></main>
  <div v-else class="app">
    <!-- 본문 바로가기(BUG-013): 첫 Tab에서 보이고, 누르면 사이드바를 건너뛰어 본문으로 초점을 옮긴다. 해시 주소를 바꾸지 않는다 -->
    <a class="skip-link" href="#main-content" :lang="locale" @click.prevent="skipToMain">{{ t('skipToContent') }}</a>
    <aside id="app-sidebar" ref="sidebarEl" class="sidebar" :class="{ open: mobileNav }" :lang="locale">
      <router-link to="/" class="brand" :aria-label="t('homeLink')"><BrandMark class="brand-mark" label="" /><span class="brand-name">Timebar Diary</span></router-link>
      <nav>
        <template v-if="favorites.length">
          <div class="nav-section nav-favorites-head">{{ persona ? t('myMenu') + ' · ' + tr(persona.label) : t('favorites') }}<router-link to="/settings/menu" class="nav-favorites-edit" :aria-label="persona ? t('editMyMenu') : t('editFavorites')" @click="mobileNav = false">{{ t('edit') }}</router-link></div>
          <router-link v-for="item in favorites" :key="'fav:' + item.path" :to="item.path" custom v-slot="{ navigate }">
            <button :class="{ active: isNavActive(item) }" :aria-current="isNavActive(item) ? 'page' : undefined" @click="navigate(); mobileNav = false">
              <span class="nav-icon"><AppIcon :name="NAV_ICONS[item.path]" :fallback="item.icon" /></span><span class="nav-text">{{ navName(item, locale) }}</span>
            </button>
          </router-link>
        </template>
        <button v-if="persona" type="button" class="nav-all" :aria-expanded="allMenusOpen" aria-controls="nav-all-groups" :disabled="personaStart.expandAll || outsideMyMenu" @click="allMenusManual = !allMenusManual">
          <span class="nav-icon"><AppIcon name="menu" :size="18" /></span><span class="nav-text">{{ t('allMenus') }}</span><i class="chev" :class="{ open: allMenusOpen }" aria-hidden="true"><AppIcon name="chevronDown" :size="14" /></i>
        </button>
        <div v-if="allMenusOpen" id="nav-all-groups" class="nav-all-groups">
        <template v-for="group in navGroups" :key="group.label">
          <button type="button" class="nav-section" :class="{ collapsed: isGroupCollapsed(group.label) }" :aria-expanded="group.label === '플래너' ? undefined : !isGroupCollapsed(group.label)" @click="toggleGroup(group.label)">
            {{ groupLabel(group.label, locale) }}<i class="chev" aria-hidden="true"><AppIcon name="chevronDown" :size="14" /></i>
          </button>
          <template v-if="!isGroupCollapsed(group.label)">
            <template v-for="item in group.items.filter(item => !['/chat', '/planner'].includes(item.path))" :key="item.path">
              <router-link :to="item.path" custom v-slot="{ navigate }">
                <button :class="{ active: isNavActive(item) }" :aria-current="isNavActive(item) ? 'page' : undefined" @click="item.path === '/community/new' ? (communityComposer = true) : navigate(); mobileNav = false">
                  <span class="nav-icon"><AppIcon :name="NAV_ICONS[item.path]" :fallback="item.icon" /></span><span class="nav-text">{{ navName(item, locale) }}</span><small v-if="menuStatus(item.path)" class="nav-status">{{ t(menuStatus(item.path) === 'demo' ? 'menuDemo' : 'menuOffline') }}</small>
                </button>
              </router-link>
            </template>
          </template>
        </template>
        </div>
      </nav>

      <!-- 스크롤과 무관하게 항상 보이는 하단 고정 영역 -->
      <div class="nav-footer">
        <!-- 환경설정은 항목을 LNB에 늘어놓지 않고 버튼 하나로 들어간다 -->
        <router-link to="/settings" custom v-slot="{ navigate }">
          <button class="nav-link" :class="{ active: route.path.startsWith('/settings') }" :aria-current="route.path.startsWith('/settings') ? 'page' : undefined" @click="navigate(); mobileNav = false">
            <span class="nav-icon"><AppIcon name="sliders" /></span><span class="nav-text">{{ t('settings') }}</span>
          </button>
        </router-link>
        <!-- 관리자 콘솔은 사용자 화면과 분리된 별도 창으로 연다 -->
        <button v-if="canOpenAdmin" class="nav-link" @click="openAdmin('/admin'); mobileNav = false">
          <span class="nav-icon"><AppIcon name="shield" /></span><span class="nav-text">{{ t('adminConsole') }}</span><small class="nav-ext" :aria-label="t('newWindow')"><AppIcon name="external" :size="14" /></small>
        </button>
      </div>
      <router-link v-if="session.userId" to="/settings/profile" class="account"><i aria-hidden="true">{{ accountInitial }}</i><span><b>{{ accountName }}</b><small>{{ session.email || t('viewProfile') }}</small></span></router-link>
      <router-link v-else to="/auth/login" class="account"><i aria-hidden="true">?</i><span><b>{{ t('signIn') }}</b><small>{{ t('signInHelp') }}</small></span></router-link>
    </aside>
    <div v-if="mobileNav" class="scrim" @click="mobileNav = false"></div>
    <main id="main-content" tabindex="-1" :class="{ 'chat-shell': isChat }">
      <div v-if="isChat" class="chat-mobile-menu"><button :aria-label="t('openFullMenu')" @click="mobileNav = true"><AppIcon name="menu" /></button><span :lang="locale">{{ t('chatTitle') }}</span></div>
      <header v-else>
        <button ref="menuButton" class="hamburger" :aria-label="t('openMenu')" :aria-expanded="mobileNav ? 'true' : 'false'" aria-controls="app-sidebar" @click="mobileNav = true"><AppIcon name="menu" /></button>
        <div class="page-heading" :lang="headingLang">
          <p v-if="pageGroup" class="eyebrow">{{ pageGroupText }}</p>
          <h1>{{ pageName }}</h1>
          <p v-if="pageDesc" class="page-desc">{{ pageDesc }}</p>
        </div>
        <div class="actions" :lang="locale">
          <button class="icon header-search" :title="t('search')" :aria-label="t('search')" @click="goSearch"><AppIcon name="search" /></button>
          <button class="icon icon-badge" :title="t('notifications')" :aria-label="unreadNotifications ? t('unreadNotifications', { n: unreadNotifications }) : t('notifications')" @click="togglePanel('notif')">
            <AppIcon name="bell" /><em v-if="unreadNotifications">{{ unreadNotifications }}</em>
          </button>
          <router-link to="/mentions" custom v-slot="{ navigate }">
            <button class="icon icon-badge" :title="t('mentions')" :aria-label="hasUnreadMentions || unreadPostMentions ? t('mentionsUnread') : t('mentions')" @click="navigate">
              <AppIcon name="at" /><em v-if="hasUnreadMentions || unreadPostMentions" :aria-label="t('unreadMentions')">N</em>
            </button>
          </router-link>
          <!-- 화면당 주 버튼 하나(DESIGN.md 4장 Buttons). 홈에서만 주 버튼이고, 다른 화면에서는 그 화면의 주 행동을 가리지 않도록 보조 버튼이다 -->
          <!-- 화면이 자기 주 행동을 내놓으면 '새 글 작성'은 같은 줄의 다른 도구처럼 아이콘 버튼으로 물러난다(+ 버튼 두 개가 나란히 경쟁하지 않게) -->
          <button v-if="pageActionCount > 0" class="icon compose-icon" :title="t('newPost')" :aria-label="t('newPost')" @click="openComposer"><AppIcon name="pen" /></button>
          <button v-else :class="route.name === '홈' ? 'primary' : 'button-secondary'" @click="openComposer"><AppIcon name="plus" :size="16" />{{ t('newPost') }}</button>
          <div id="page-actions" class="page-actions"></div>
        </div>
      </header>
      <!-- 서버가 세션을 끝냈으면(정지·강제 로그아웃·만료) 조용히 로그아웃하지 않고 알린다(BUG-015) -->
      <p v-if="sessionNotice.ended && !session.userId" class="callout session-ended" role="alert" :lang="locale">{{ t('sessionEnded') }} <router-link to="/auth/login" class="inline-link">{{ t('signIn') }}</router-link> <button type="button" class="button-text" @click="sessionNotice.ended = false">{{ t('close') }}</button></p>
      <NoticeBanner v-if="!isChat" />
      <p v-if="themeMigrationNotice" class="callout" role="status" :lang="locale">{{ t('themeMigrated') }} <button type="button" class="button-text" @click="dismissThemeMigrationNotice">{{ t('close') }}</button></p>
      <p v-if="storageWarning" class="callout" role="alert">{{ storageWarning }}</p>
      <OutboxPanel />
      <PlannerViewSettings v-if="['/planner/daily', '/planner/weekly', '/planner/monthly', '/planner/yearly'].includes(route.path)" />
      <!-- 메뉴에서 숨긴 화면(D6·D10)을 주소로 열면 화면은 그대로 열고 위에 안내를 둔다 -->
      <HiddenScreenNotice :path="route.path" />
      <p v-if="route.path === '/chat'" class="callout" :lang="locale">{{ t('chatCallout') }}</p>
      <router-view v-else />
    </main>
    <GlobalSearchModal v-if="showSearch" @close="showSearch = false" />
    <SidePanel />
    <ProfileModal />
    <PostComposer v-if="composer" />
    <LocalMigrationPrompt />
    <CommunityCreateModal v-if="communityComposer" @close="communityComposer = false" />
  </div>
  <!-- 로그인·약관·점검·공개 포트폴리오 같은 앱 셸 밖 화면에는 대화 버튼을 띄우지 않는다 -->
  <FloatingChat v-if="!isBare" />
</template>
