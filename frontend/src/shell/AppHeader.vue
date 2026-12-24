<script setup>
// 앱 상단 바: 화면 제목, 화면 대표 행동 자리(#page-actions), 검색·알림·만들기(+)·프로필 메뉴(DESIGN.md 5장 App shell, IA 2-5절).
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { localeState } from '../store/locale'
import { shellText } from '../features/i18n/locale.mjs'
import { togglePanel, unreadNotifications } from '../store/people'
import { session } from '../features/auth/session.js'
import { adminButton } from '../features/admin/admin.js'
import AppIcon from '../components/icons/AppIcon.vue'
import TbRecordingBar from '../design-system/components/TbRecordingBar.vue'
import { useBackClose } from './backButton.js'

defineProps({
  pageName: { type: String, default: '' },
  pageGroup: { type: String, default: '' },
  pageDesc: { type: String, default: '' },
  headingLang: { type: String, default: undefined },
  hasPageActions: { type: Boolean, default: false },
  recording: { type: Object, default: null },
  elapsed: { type: String, default: '' },
})
const emit = defineEmits(['open-search', 'open-create', 'stop-recording'])

const route = useRoute()
const locale = computed(() => localeState.locale)
const t = (key, vars) => shellText(key, locale.value, vars)
const accountName = computed(() => session.nickname || session.email || t('myAccount'))
const accountInitial = computed(() => (accountName.value || '나').trim().slice(0, 1).toUpperCase())

// 관리자 콘솔 진입 버튼은 서버가 DB에서 읽어 준 내 역할(/api/auth/me)이 관리자인 계정에만 보인다(IMP-021). 메뉴 숨김은 보안 통제가 아니며 관리자 API는 서버가 매 요청 검사한다
const canOpenAdmin = computed(() => adminButton.visible)
/**
 * 관리자 화면은 앱 안(iframe/라우터)에서 열지 않고 별도 창으로 띄운다.
 * 같은 이름("timeflow-admin")으로 열기 때문에, 이미 열려 있으면 새 창을 만들지 않고 그 창으로 포커스가 간다.
 */
let adminWindow = null
const router = useRouter()
// 라우터가 만든 주소(해시 모드면 #/admin)를 지금 주소 기준으로 푼다. file://에서는 origin이 "null"이라 origin 기준은 깨진다
const adminUrl = (path) => new URL(router.resolve(path).href, window.location.href).href
function openAdmin(path) {
  if (adminWindow && !adminWindow.closed) {
    adminWindow.focus()
    if (path) adminWindow.location.href = adminUrl(path)
    return
  }
  adminWindow = window.open(adminUrl(path), 'timeflow-admin')
  adminWindow?.focus()
}

// 프로필 메뉴(펼침 목록): Esc·바깥 누르기·포커스가 밖으로 나가면 닫고, Esc는 트리거로 포커스를 돌린다
const menuOpen = ref(false)
const menuEl = ref(null)
const menuButton = ref(null)
function closeMenu(returnFocus) {
  if (!menuOpen.value) return
  menuOpen.value = false
  if (returnFocus) menuButton.value?.focus()
}
const onOutside = (event) => { if (!menuEl.value?.contains(event.target)) closeMenu(false) }
const onFocusOut = (event) => { if (!menuEl.value?.contains(event.relatedTarget)) closeMenu(false) }
watch(menuOpen, (open) => {
  if (typeof document === 'undefined') return
  if (open) document.addEventListener('pointerdown', onOutside)
  else document.removeEventListener('pointerdown', onOutside)
})
watch(() => route.path, () => closeMenu(false))
useBackClose(menuOpen, () => closeMenu(true))
onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside))
</script>

<template>
  <header class="app-header">
    <!-- 본문에 TbPageHeader(h1)가 있는 화면(meta.ownHeading)은 바에 제목·묶음 이름·설명을 두지 않는다. 제목은 본문 h1 한 번만 보이고 읽힌다(COMPONENT_SPECIFICATION 9-5, IA 12-1 와이어프레임) -->
    <div class="page-heading" :lang="headingLang">
      <template v-if="!route.meta.ownHeading">
        <p v-if="pageGroup" class="eyebrow">{{ pageGroup }}</p>
        <h1>{{ pageName }}</h1>
        <p v-if="pageDesc" class="page-desc">{{ pageDesc }}</p>
      </template>
    </div>
    <!-- 기록 중 칩(600 이상, IA 3-5): 제목 오른쪽. 오늘(/)은 타임라인이 같은 정보를 보이므로 숨긴다 -->
    <TbRecordingBar :recording="route.path === '/' ? null : recording" :elapsed="elapsed" placement="chip" @stop="emit('stop-recording')" />
    <!-- 화면 대표 행동(PageActions.vue)이 여기로 옮겨 온다. 좁은 화면에서는 제목 아래 줄이다 -->
    <div id="page-actions" class="page-actions" :class="{ filled: hasPageActions }"></div>
    <div class="actions" :lang="locale">
      <button type="button" class="icon header-search" :title="t('search')" :aria-label="t('search')" @click="emit('open-search')"><AppIcon name="search" /><span class="header-search-label">{{ t('search') }}</span></button>
      <button type="button" class="icon icon-badge" :title="t('notifications')" :aria-label="unreadNotifications ? t('unreadNotifications', { n: unreadNotifications }) : t('notifications')" @click="togglePanel('notif')">
        <AppIcon name="bell" /><em v-if="unreadNotifications">{{ unreadNotifications }}</em>
      </button>
      <button type="button" class="icon header-create" :title="t('create')" :aria-label="t('create')" @click="emit('open-create')"><AppIcon name="plus" /></button>
      <!-- 좁은 화면에서는 프로필을 더보기 맨 위 계정 행으로 옮긴다(IA 2-5절) -->
      <div ref="menuEl" class="profile-menu" @keydown.esc="closeMenu(true)" @focusout="onFocusOut">
        <button ref="menuButton" type="button" class="icon profile-button" :title="accountName" :aria-label="accountName" :aria-expanded="menuOpen ? 'true' : 'false'" aria-controls="profile-menu-list" @click="menuOpen = !menuOpen">
          <i v-if="session.userId" aria-hidden="true">{{ accountInitial }}</i><AppIcon v-else name="user" />
        </button>
        <div v-if="menuOpen" id="profile-menu-list" class="profile-menu-list" @click="menuOpen = false">
          <router-link v-if="session.userId" to="/settings/profile" class="profile-menu-item"><AppIcon name="user" /><span><b>{{ accountName }}</b><small>{{ session.email || t('viewProfile') }}</small></span></router-link>
          <router-link v-else to="/auth/login" class="profile-menu-item"><AppIcon name="user" /><span><b>{{ t('signIn') }}</b><small>{{ t('signInHelp') }}</small></span></router-link>
          <router-link to="/settings" class="profile-menu-item"><AppIcon name="sliders" /><span>{{ t('settings') }}</span></router-link>
          <!-- 관리자 콘솔은 사용자 화면과 분리된 별도 창으로 연다 -->
          <button v-if="canOpenAdmin" type="button" class="profile-menu-item" @click="openAdmin('/admin')"><AppIcon name="shield" /><span>{{ t('adminConsole') }}</span><small class="nav-ext" :aria-label="t('newWindow')"><AppIcon name="external" :size="14" /></small></button>
        </div>
      </div>
    </div>
  </header>
</template>
