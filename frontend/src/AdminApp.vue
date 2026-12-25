<script setup>
import { computed, ref, watch, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { adminGroups } from './router'
import AppIcon from './components/icons/AppIcon.vue'
import BrandMark from './components/brand/BrandMark.vue'
import { NAV_ICONS } from './components/icons/iconPaths.mjs'
import { session } from './features/auth/session.js'
import { adminAccess, refreshAdminAccess } from './features/admin/admin.js'
import { ADMIN_ACCESS_TEXT, canUse, roleLabel } from './features/admin/adminClient.mjs'
import { localeState, setBodyLocale, tr } from './store/locale'
import { documentLang } from './features/i18n/translatedRoutes.mjs'
import { useBackClose } from './shell/backButton.js'

/**
 * 관리자 전용 셸 — 사용자 화면과 완전히 분리된 레이아웃이다.
 * 구조(LNB + 헤더 + 콘텐츠)는 사용자 화면과 같게 두되, 사용자 메뉴는 절대 섞이지 않는다.
 */
const route = useRoute()
const router = useRouter()
const mobileNav = ref(false)
useBackClose(mobileNav, () => { mobileNav.value = false })

// 관리자 창은 사용자 셸(App.vue)을 거치지 않아, 표시 언어에 맞춘 본문 언어와 <html lang>을 여기서도 정한다(PR-32 14단계)
watch(() => [localeState.locale, route.path], () => {
  const lang = documentLang(localeState.locale, route.path)
  setBodyLocale(lang)
  if (typeof document !== 'undefined') document.documentElement.lang = lang
}, { immediate: true })
const pageTitle = computed(() => (route.meta?.title ? tr(route.meta.title) : ''))
// 페이지 제목(BUG-016): 관리자 화면도 화면 이름을 탭 제목 앞에 붙인다. 권한 확인 전에는 '관리자 화면'이다
watchEffect(() => { if (typeof document !== 'undefined') document.title = `${adminAccess.state === 'allowed' && route.name ? tr(route.name) : tr('관리자 화면')} · Timebar Diary`})
const collapsed = ref({})
function toggleGroup(label) {
  collapsed.value[label] = !collapsed.value[label]
}

// 권한은 서버가 정한다. 관리자 지표 API가 403이면 화면과 메뉴를 보이지 않고 안내만 둔다(PR-10 5단계, UF-117·UT-199)
watch(() => session.userId, (id) => refreshAdminAccess(Boolean(id)), { immediate: true })
// 사용자 창에서 로그아웃했거나 세션이 끝나 이 창의 세션이 비면, 사용자 창이 연 관리자 창은 닫는다
watch(() => session.userId, (id, previous) => { if (!id && previous && window.opener) window.close() })
const allowed = computed(() => adminAccess.state === 'allowed')
// 역할별 메뉴(S1): 내 관리자 역할로 쓸 수 있는 메뉴만 보인다. 숨김은 편의이고, 서버가 요청마다 역할을 다시 확인한다
const visibleGroups = computed(() => adminGroups.map((group) => ({ ...group, items: group.items.filter((item) => canUse(adminAccess.roles, item.roles)) })).filter((group) => group.items.length))
const firstMenu = computed(() => visibleGroups.value[0]?.items[0]?.path ?? null)
const routeAllowed = computed(() => canUse(adminAccess.roles, route.meta?.adminRoles))
const canSeeAudit = computed(() => canUse(adminAccess.roles, ['ADMIN_SYSTEM']))
const roleNames = computed(() => (adminAccess.roles ?? []).filter((id) => id !== 'MENTOR' && id !== 'RECRUITER').map((id) => tr(roleLabel(id))).join(' · '))
// 관리자 창 첫 화면(/admin, 사용자 관리)을 쓸 수 없는 역할이면 쓸 수 있는 첫 메뉴로 옮긴다
watch([allowed, () => route.path, firstMenu], () => {
  if (allowed.value && route.path === '/admin' && !routeAllowed.value && firstMenu.value && firstMenu.value !== '/admin') router.replace(firstMenu.value)
}, { immediate: true })
const skipToMain = () => document.getElementById('main-content')?.focus()
// 서버에 연결한 관리 화면. 나머지는 아직 시연 데이터라 화면 위에 알린다
const SERVER_PATHS = new Set(['/admin', '/admin/stats', '/admin/cs', '/admin/notices', '/admin/content', '/admin/audit', '/admin/logs', '/admin/moderation', '/admin/settings'])
const demo = computed(() => route.path.startsWith('/admin') && !SERVER_PATHS.has(route.path))
const accountName = computed(() => session.nickname || session.email || tr('관리자'))

function backToApp() {
  // 사용자 화면은 별도 창이므로, 이 창에서 나갈 때는 홈으로 보낸다
  router.push('/')
}
</script>

<template>
  <div class="app admin-shell">
    <!-- 본문 바로가기(BUG-013) -->
    <a class="skip-link" href="#main-content" @click.prevent="skipToMain">{{ tr('본문 바로가기') }}</a>
    <aside class="sidebar" :class="{ open: mobileNav }">
      <div class="brand"><BrandMark class="brand-mark" label="" /><span class="brand-name">Timebar Diary</span><small class="admin-chip">{{ tr('관리자') }}</small></div>
      <button class="workspace" @click="backToApp">
        <i aria-hidden="true"><AppIcon name="chevronLeft" :size="18" /></i><span><b>{{ tr('사용자 화면으로') }}</b><small>{{ tr('관리자 창 닫기') }}</small></span>
      </button>
      <nav v-if="allowed">
        <template v-for="group in visibleGroups" :key="group.label">
          <button type="button" class="nav-section" :class="{ collapsed: collapsed[group.label] }" @click="toggleGroup(group.label)">
            {{ tr(group.label) }}<i class="chev" aria-hidden="true"><AppIcon name="chevronDown" :size="14" /></i>
          </button>
          <template v-if="!collapsed[group.label]">
            <router-link v-for="item in group.items" :key="item.path" :to="item.path" custom v-slot="{ navigate }">
              <button :class="{ active: route.path === item.path }" :aria-current="route.path === item.path ? 'page' : undefined" @click="navigate(); mobileNav = false">
                <span class="nav-icon"><AppIcon :name="NAV_ICONS[item.path]" :fallback="item.icon" /></span><span class="nav-text">{{ tr(item.name) }}</span>
              </button>
            </router-link>
          </template>
        </template>
      </nav>
      <div v-if="allowed" class="account"><i>{{ accountName.slice(0, 1) }}</i><span><b>{{ accountName }}</b><small>{{ roleNames || tr('관리자') }}</small></span></div>
    </aside>

    <div v-if="mobileNav" class="scrim" @click="mobileNav = false"></div>

    <main id="main-content" tabindex="-1">
      <header>
        <button class="hamburger" :aria-label="tr('메뉴 열기')" @click="mobileNav = true"><AppIcon name="menu" /></button>
        <div><p class="eyebrow">{{ tr('관리자 콘솔') }}</p><h1>{{ allowed ? pageTitle : tr('관리자 화면') }}</h1></div>
        <div v-if="allowed && canSeeAudit" class="actions">
          <button class="review" style="margin: 0" @click="router.push('/admin/audit')">{{ tr('감사 로그') }}</button>
        </div>
      </header>
      <template v-if="allowed && routeAllowed">
        <p v-if="demo" class="input-field-help admin-demo-note" role="note">{{ tr('이 화면은 아직 시연 데이터예요. 바꾼 내용은 서버에 저장되지 않아요.') }}</p>
        <router-view />
      </template>
      <section v-else-if="allowed" class="card">
        <div class="empty-state" role="alert"><p>{{ tr('이 메뉴를 볼 권한이 없어요. 필요하면 최고 관리자에게 역할을 요청해 주세요.') }}</p>
          <button v-if="firstMenu" type="button" class="button-secondary" @click="router.push(firstMenu)">{{ tr('쓸 수 있는 메뉴로 가기') }}</button>
        </div>
      </section>
      <p v-else-if="adminAccess.state === 'checking'" class="input-field-help" role="status">{{ tr('관리자 권한을 확인하는 중이에요.') }}</p>
      <section v-else class="card">
        <div class="empty-state" role="alert"><p>{{ tr(ADMIN_ACCESS_TEXT[adminAccess.state] ?? ADMIN_ACCESS_TEXT.error) }}</p>
          <button v-if="adminAccess.state === 'signedOut'" type="button" class="button-secondary" @click="router.push('/auth/login')">{{ tr('로그인하기') }}</button>
          <button v-else-if="adminAccess.state === 'error'" type="button" class="button-secondary" @click="refreshAdminAccess(Boolean(session.userId))">{{ tr('다시 시도') }}</button>
          <button v-else type="button" class="button-secondary" @click="backToApp">{{ tr('사용자 화면으로') }}</button>
        </div>
      </section>
    </main>
  </div>
</template>

<style scoped>
.admin-demo-note { margin: 0 0 var(--space-lg); }
</style>
