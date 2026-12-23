<script setup>
// 1차 내비게이션 한 벌: 하단 탭(compact)·레일(medium·expanded)·사이드바(large). 어느 것을 보일지는 layout.css가 창 등급으로 고른다(IA 2-2~2-4절).
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { navGroups } from '../router'
import { isGroupCollapsed, setGroupCollapsed } from '../store/navCollapse'
import { localeState, tr } from '../store/locale'
import { groupLabel, navName, shellText } from '../features/i18n/locale.mjs'
import { communityComposer } from '../store/communities'
import { favoriteMenus } from '../store/navFavorites'
import { personaStart } from '../store/personaStart'
import { personaOf, visibleMenuGroups } from '../features/start/personas.mjs'
import { session } from '../features/auth/session.js'
import { DESTINATIONS, activeDestination, isDestinationRoot } from './destinations.mjs'
import { accountToday } from '../features/quickInput/parseQuickInput.mjs'
import { dayBoundary } from '../features/records/dayBoundary.mjs'
import { chatBadgeCount, chatBadgeText } from '../features/chat/model/chatStore'
import BrandMark from '../components/brand/BrandMark.vue'
import AppIcon from '../components/icons/AppIcon.vue'
import TbRecordingBar from '../design-system/components/TbRecordingBar.vue'
import { NAV_ICONS } from '../components/icons/iconPaths.mjs'

const route = useRoute()
// 기록 중 막대(compact): 탭 바 바로 위에 둔다. 오늘(/)은 타임라인이 같은 정보를 보이므로 숨긴다(IA 3-5)
defineProps({ recording: { type: Object, default: null }, elapsed: { type: String, default: '' } })
const emit = defineEmits(['stop-recording'])
const locale = computed(() => localeState.locale)
const t = (key, vars) => shellText(key, locale.value, vars)
const current = computed(() => activeDestination(route.path, { date: route.query.date, today: accountToday({ startHour: dayBoundary.state.startHour }) }))
const destLabel = (d) => t(`dest.${d.id}`)
// 더보기에 안 읽은 대화 수를 단다(IA O-IA-6). 이름에 실제 개수를 넣고, 보이는 숫자는 99+로 줄인다
const destBadge = (d) => (d.id === 'more' ? chatBadgeText.value : '')
const destAria = (d) => (destBadge(d) ? t('moreUnreadChats', { n: chatBadgeCount.value }) : undefined)
// 선택된 탭을 다시 누르면 그 목적지 첫 화면의 맨 위로 간다(본문은 #main-content 안에서 스크롤한다)
function reselect(d) {
  if (route.path === d.path) document.getElementById('main-content')?.scrollTo({ top: 0 })
}

// 사이드바 '모든 메뉴': 숨긴 화면(D6·D10)은 넣지 않고 배지도 없다. 위 목적지와 겹치는 항목은 뺀다
const menuGroups = visibleMenuGroups(navGroups)
function isNavActive(item) {
  if (item.path === '/planner') return ['/planner', '/planner/daily', '/planner/weekly', '/planner/monthly', '/planner/yearly'].includes(route.path)
  return route.path === item.path
}
function follow(item, navigate, event) {
  if (item.path !== '/community/new') return navigate(event)
  event.preventDefault()
  communityComposer.value = true
}
// 내 메뉴는 유형마다 오늘·플래너·할 일(COMMON_MENUS)을 앞에 둔다. 사이드바 위 목적지와 겹치는 항목은 다시 보이지 않는다
const favorites = computed(() => favoriteMenus().filter((item) => !isDestinationRoot(item.path)))
// 사용자 유형(설계 18, DEC-54)을 고르면 즐겨찾기가 '내 메뉴'가 된다. 모든 메뉴는 처음에 접혀 있고(첫 방문 항목 12개 이하, R-IA-1),
// '항상 펼치기'를 켰거나 지금 화면이 목적지·내 메뉴 밖이면 펼친다
const persona = computed(() => personaOf(personaStart.persona))
const allMenusManual = ref(false)
const outsideMyMenu = computed(() => current.value === 'more' && route.path !== '/more' && !favorites.value.some((item) => isNavActive(item))
  && menuGroups.some((group) => group.items.some((item) => isNavActive(item) || route.path.startsWith(item.path + '/'))))
const allMenusOpen = computed(() => personaStart.expandAll || allMenusManual.value || outsideMyMenu.value)

// 사이드바 현재 위치: 지금 화면 항목(고정 항목·펼친 묶음 항목·환경설정)이 보이면 그 항목만 page이고 목적지는 true(상위 위치)다.
// 보이는 항목이 없을 때만 목적지가 page다. 하단 탭·레일은 항목이 없어 목적지가 늘 page다
const sidebarItemCurrent = computed(() => route.path.startsWith('/settings') || favorites.value.some((item) => isNavActive(item))
  || (allMenusOpen.value && menuGroups.some((g) => !isGroupCollapsed(g.label) && g.items.some((item) => !isDestinationRoot(item.path) && isNavActive(item)))))
const sidebarCurrent = (d) => (current.value !== d.id ? undefined : sidebarItemCurrent.value ? 'true' : 'page')

// 묶음 접힘은 store/navCollapse.js가 이 브라우저에 저장한다. 지금 화면이 속한 묶음은 접혀 있어도 펼친다
const toggleGroup = (label) => setGroupCollapsed(label, !isGroupCollapsed(label))
watch(() => route.path, () => {
  const activeGroup = menuGroups.find((g) => g.items.some((item) => isNavActive(item)))
  if (activeGroup && isGroupCollapsed(activeGroup.label)) setGroupCollapsed(activeGroup.label, false)
}, { immediate: true })

// 사이드바 계정 영역은 로그인한 계정만 보인다. 로그아웃이면 로그인 안내다(시연 계정을 실제 계정처럼 보이지 않는다)
const accountName = computed(() => session.nickname || session.email || t('myAccount'))
const accountInitial = computed(() => (accountName.value || '나').trim().slice(0, 1).toUpperCase())
</script>

<template>
  <TbRecordingBar :recording="route.path === '/' ? null : recording" :elapsed="elapsed" placement="bar" @stop="emit('stop-recording')" />
  <nav class="app-tabbar" :aria-label="t('mainNav')" :lang="locale">
    <router-link v-for="d in DESTINATIONS" :key="d.id" :to="d.path" class="tab-item" :aria-current="current === d.id ? 'page' : undefined" :aria-label="destAria(d)" @click="reselect(d)">
      <AppIcon :name="d.icon" :size="24" /><span class="dest-label">{{ destLabel(d) }}</span><em v-if="destBadge(d)" class="nav-count" aria-hidden="true">{{ destBadge(d) }}</em>
    </router-link>
  </nav>
  <nav class="app-rail" :aria-label="t('mainNav')" :lang="locale">
    <router-link v-for="d in DESTINATIONS" :key="d.id" :to="d.path" class="rail-item" :aria-current="current === d.id ? 'page' : undefined" :aria-label="destAria(d)" @click="reselect(d)">
      <span class="rail-pill"><AppIcon :name="d.icon" :size="24" /></span><span class="dest-label">{{ destLabel(d) }}</span><em v-if="destBadge(d)" class="nav-count" aria-hidden="true">{{ destBadge(d) }}</em>
    </router-link>
  </nav>
  <aside class="sidebar" :lang="locale">
    <router-link to="/" class="brand" :aria-label="t('homeLink')"><BrandMark class="brand-mark" label="" /><span class="brand-name">Timebar Diary</span></router-link>
    <nav :aria-label="t('mainNav')">
      <router-link v-for="d in DESTINATIONS" :key="d.id" :to="d.path" class="nav-link" :aria-current="sidebarCurrent(d)" :aria-label="destAria(d)">
        <span class="nav-icon"><AppIcon :name="d.icon" /></span><span class="nav-text">{{ destLabel(d) }}</span><em v-if="destBadge(d)" class="nav-count" aria-hidden="true">{{ destBadge(d) }}</em>
      </router-link>
      <template v-if="favorites.length">
        <div class="nav-section nav-favorites-head">{{ persona ? t('myMenu') + ' · ' + tr(persona.label) : t('favorites') }}<router-link to="/settings/menu" class="nav-favorites-edit" :aria-label="persona ? t('editMyMenu') : t('editFavorites')">{{ t('edit') }}</router-link></div>
        <router-link v-for="item in favorites" :key="'fav:' + item.path" :to="item.path" class="nav-link" :aria-current="isNavActive(item) ? 'page' : undefined">
          <span class="nav-icon"><AppIcon :name="NAV_ICONS[item.path]" :fallback="item.icon" /></span><span class="nav-text">{{ navName(item, locale) }}</span>
        </router-link>
      </template>
      <button type="button" class="nav-all" :aria-expanded="allMenusOpen" aria-controls="nav-all-groups" :disabled="personaStart.expandAll || outsideMyMenu" @click="allMenusManual = !allMenusManual">
        <span class="nav-icon"><AppIcon name="menu" :size="18" /></span><span class="nav-text">{{ t('allMenus') }}</span><i class="chev" :class="{ open: allMenusOpen }" aria-hidden="true"><AppIcon name="chevronDown" :size="14" /></i>
      </button>
      <div v-if="allMenusOpen" id="nav-all-groups" class="nav-all-groups">
        <template v-for="group in menuGroups" :key="group.label">
          <button type="button" class="nav-section" :class="{ collapsed: isGroupCollapsed(group.label) }" :aria-expanded="!isGroupCollapsed(group.label)" @click="toggleGroup(group.label)">
            {{ groupLabel(group.label, locale) }}<i class="chev" aria-hidden="true"><AppIcon name="chevronDown" :size="14" /></i>
          </button>
          <template v-if="!isGroupCollapsed(group.label)">
            <router-link v-for="item in group.items.filter((item) => !isDestinationRoot(item.path))" :key="item.path" :to="item.path" custom v-slot="{ href, navigate }">
              <a :href="href" class="nav-link" :aria-current="isNavActive(item) ? 'page' : undefined" @click="follow(item, navigate, $event)">
                <span class="nav-icon"><AppIcon :name="NAV_ICONS[item.path]" :fallback="item.icon" /></span><span class="nav-text">{{ navName(item, locale) }}</span>
              </a>
            </router-link>
          </template>
        </template>
      </div>
    </nav>
    <!-- 스크롤과 무관하게 항상 보이는 하단 고정 영역 -->
    <div class="nav-footer">
      <router-link to="/settings" class="nav-link" :aria-current="route.path.startsWith('/settings') ? 'page' : undefined">
        <span class="nav-icon"><AppIcon name="sliders" /></span><span class="nav-text">{{ t('settings') }}</span>
      </router-link>
    </div>
    <router-link v-if="session.userId" to="/settings/profile" class="account"><i aria-hidden="true">{{ accountInitial }}</i><span><b>{{ accountName }}</b><small>{{ session.email || t('viewProfile') }}</small></span></router-link>
    <router-link v-else to="/auth/login" class="account"><i aria-hidden="true">?</i><span><b>{{ t('signIn') }}</b><small>{{ t('signInHelp') }}</small></span></router-link>
  </aside>
</template>
