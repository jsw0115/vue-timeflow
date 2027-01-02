<script setup>
import { computed, nextTick, onScopeDispose, ref, watch, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { adminGroups } from './admin/menu.js'
import AppIcon from './components/icons/AppIcon.vue'
import BrandMark from './components/brand/BrandMark.vue'
import { NAV_ICONS } from './components/icons/iconPaths.mjs'
import { logout, renewTokens, session } from './features/auth/session.js'
import { adminAccess, adminVerify, leaveWithSession, loadTwoFactor, loginRoute, myTwoFactor, refreshAdminAccess, twoFactorStatus } from './features/admin/admin.js'
import { ADMIN_ACCESS_TEXT, canUse, roleLabel } from './features/admin/adminClient.mjs'
import { localeState, setBodyLocale, tr } from './store/locale'
import { documentLang } from './features/i18n/translatedRoutes.mjs'
import { useOverlayFocus } from './composables/useOverlayFocus.js'
import MyTwoFactor from './features/admin/MyTwoFactor.vue'
import TwoFactorCode from './features/auth/TwoFactorCode.vue'
import { LOW_RECOVERY, twoFactorErrorText } from './features/auth/twoFactor.mjs'
import TbBanner from './design-system/components/TbBanner.vue'
import TbButton from './design-system/components/TbButton.vue'
import TbModal from './design-system/components/TbModal.vue'

/**
 * 관리자 전용 셸 — 사용자 화면과 완전히 분리된 레이아웃이다.
 * 구조(LNB + 헤더 + 콘텐츠)는 사용자 화면과 같게 두되, 사용자 메뉴는 절대 섞이지 않는다.
 */
const route = useRoute()
const router = useRouter()
const mobileNav = ref(false)
const sidebar = ref(null)
const hamburger = ref(null)
// 좁은 화면의 메뉴 서랍. 겹침 목록에 올라 Android 뒤로 가기에도 닫힌다
useOverlayFocus(mobileNav, sidebar, { onClose: () => { mobileNav.value = false }, returnTo: hamburger })
// 화면이 넓어지면 서랍이 아니라 늘 보이는 메뉴라 닫는다(styles.css의 760px)
const narrow = globalThis.window?.matchMedia?.('(max-width: 760px)')
const closeWhenWide = (event) => { if (!event.matches) mobileNav.value = false }
narrow?.addEventListener?.('change', closeWhenWide)
onScopeDispose(() => narrow?.removeEventListener?.('change', closeWhenWide))

// 관리자 앱은 사용자 셸(App.vue)을 거치지 않아, 표시 언어에 맞춘 본문 언어와 <html lang>을 여기서도 정한다(PR-32 14단계)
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
// 로그아웃했거나 세션이 끝나면 로그인 화면으로 간다. 아직 적지 못한 복구 코드가 있으면 미룬다
const goLogin = () => router.replace(loginRoute(route.fullPath))
watch(() => session.userId, (id, previous) => leaveWithSession(id, previous, goLogin))
const allowed = computed(() => adminAccess.state === 'allowed')

// 2단계 인증. 상태는 들어온 뒤 한 번 부른다. 상태를 모르면 단추를 보이고, 창에서 다시 부르게 한다
watch(allowed, (yes) => { if (yes) loadTwoFactor() }, { immediate: true })
// 창에서 다시 부르는 동안에도 단추를 둔다. 사라졌다 새로 생기면 창을 닫을 때 포커스가 돌아올 곳이 없다
const hasTwoFactor = computed(() => allowed.value && (twoFactorStatus.enabled || twoFactorStatus.state === 'error' || myTwoFactor.open))
const lowRecovery = computed(() => twoFactorStatus.enabled && twoFactorStatus.recoveryLeft <= LOW_RECOVERY)
const twoFactorStart = ref('menu')
function openTwoFactor(start) { twoFactorStart.value = start; myTwoFactor.open = true }
// 복구 코드를 새로 받으면 창을 연 배너가 사라진다. 닫은 뒤 포커스가 풀려 있으면 본문이 받는다
watch(() => myTwoFactor.open, async (open) => {
  if (open) return
  await nextTick()
  if (document.activeElement === document.body) skipToMain()
})

// 코드 확인. 들어올 때(code 상태)와 일하는 도중(428)이 같은 요청이고, 도중이면 화면을 그대로 둔다
const checking = ref(false)
const codeError = ref('')
const failedBefore = ref(0)
const verifyBox = ref(null)
watch(() => adminVerify.open, () => { adminVerify.done = false; codeError.value = '' }, { immediate: true })
async function checkCode(body) {
  if (checking.value) return
  const entering = adminAccess.state === 'code'
  checking.value = true
  codeError.value = ''
  const answer = await renewTokens('/api/admin/2fa/verify', { method: 'POST', body: JSON.stringify(body) }).catch((error) => error)
  checking.value = false
  if (answer.status !== 200) { codeError.value = twoFactorErrorText(answer); return }
  failedBefore.value = answer.data.failedBefore
  if (entering) { await refreshAdminAccess(true); skipToMain(); return }
  twoFactorStatus.recoveryLeft = answer.data.recoveryLeft
  adminVerify.done = true
  await nextTick()
  verifyBox.value?.querySelector?.('[data-initial-focus]')?.focus()
}
function closeVerify() { if (!checking.value) adminVerify.open = false }
// 역할별 메뉴(S1): 내 관리자 역할로 쓸 수 있는 메뉴만 보인다. 숨김은 편의이고, 서버가 요청마다 역할을 다시 확인한다
const visibleGroups = computed(() => adminGroups.map((group) => ({ ...group, items: group.items.filter((item) => !item.hidden && canUse(adminAccess.roles, item.roles)) })).filter((group) => group.items.length))
const firstMenu = computed(() => visibleGroups.value[0]?.items[0]?.path ?? null)
const routeAllowed = computed(() => canUse(adminAccess.roles, route.meta?.adminRoles))
const canSeeAudit = computed(() => canUse(adminAccess.roles, ['ADMIN_SYSTEM']))
const roleNames = computed(() => (adminAccess.roles ?? []).filter((id) => id !== 'MENTOR' && id !== 'RECRUITER').map((id) => tr(roleLabel(id))).join(' · '))
const skipToMain = () => document.getElementById('main-content')?.focus()
// 서버에 연결한 관리 화면. 나머지는 아직 시연 데이터라 화면 위에 알린다
const SERVER_PATHS = new Set(['/admin', '/admin/users', '/admin/stats', '/admin/cs', '/admin/notices', '/admin/content', '/admin/audit', '/admin/logs', '/admin/moderation', '/admin/mentor-review', '/admin/posts', '/admin/settings'])
const demo = computed(() => route.path.startsWith('/admin') && !SERVER_PATHS.has(route.path))
const accountName = computed(() => session.nickname || session.email || tr('관리자'))
</script>

<template>
  <div class="app admin-shell">
    <!-- 본문 바로가기(BUG-013) -->
    <a class="skip-link" href="#main-content" @click.prevent="skipToMain">{{ tr('본문 바로가기') }}</a>
    <aside ref="sidebar" class="sidebar" :class="{ open: mobileNav }">
      <div class="brand"><BrandMark class="brand-mark" label="" /><span class="brand-name">Timebar Diary</span><small class="admin-chip">{{ tr('관리자') }}</small></div>
      <button type="button" class="workspace" @click="logout()">
        <span><b>{{ tr('로그아웃') }}</b></span>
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
      <TbButton v-if="hasTwoFactor" class="admin-two-factor" @click="openTwoFactor('menu')">{{ tr('2단계 인증') }}</TbButton>
    </aside>

    <div v-if="mobileNav" class="scrim" @click="mobileNav = false"></div>

    <main id="main-content" tabindex="-1">
      <header>
        <button ref="hamburger" class="hamburger" :aria-label="tr('메뉴 열기')" @click="mobileNav = true"><AppIcon name="menu" /></button>
        <div><p class="eyebrow">{{ tr('관리자 콘솔') }}</p><h1>{{ allowed ? pageTitle : tr('관리자 화면') }}</h1></div>
        <div v-if="allowed && canSeeAudit" class="actions">
          <button class="review" style="margin: 0" @click="router.push('/admin/audit')">{{ tr('감사 로그') }}</button>
        </div>
      </header>
      <div v-if="allowed && (failedBefore > 0 || lowRecovery)" class="admin-banners">
        <TbBanner v-if="failedBefore > 0" tone="warning">{{ tr('지난 확인 뒤 틀린 코드가 {n}번 있었어요. 직접 한 일이 아니면 비밀번호를 바꿔 주세요.', { n: failedBefore }) }}<template #action><TbButton @click="failedBefore = 0; skipToMain()">{{ tr('닫기') }}</TbButton></template></TbBanner>
        <TbBanner v-if="lowRecovery" tone="warning">{{ tr('복구 코드가 {n}개 남았어요. 새로 받아 두세요.', { n: twoFactorStatus.recoveryLeft }) }}<template #action><TbButton @click="openTwoFactor('codes')">{{ tr('새로 받기') }}</TbButton></template></TbBanner>
      </div>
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
      <section v-else-if="adminAccess.state === 'code'" class="card admin-code"><TwoFactorCode :busy="checking" :error="codeError" @submit="checkCode" /></section>
      <section v-else class="card">
        <div class="empty-state" role="alert"><p>{{ tr(ADMIN_ACCESS_TEXT[adminAccess.state] ?? ADMIN_ACCESS_TEXT.error) }}</p>
          <button v-if="adminAccess.state === 'signedOut'" type="button" class="button-secondary" @click="router.push(loginRoute(route.fullPath))">{{ tr('로그인하기') }}</button>
          <button v-else-if="adminAccess.state === 'error'" type="button" class="button-secondary" @click="refreshAdminAccess(Boolean(session.userId))">{{ tr('다시 시도') }}</button>
          <button v-else type="button" class="button-secondary" @click="logout()">{{ tr('로그아웃') }}</button>
        </div>
      </section>
    </main>

    <!-- 권한 상태와 관계없이 그린다. 로그인이 끝나도 복구 코드를 적을 수 있어야 한다 -->
    <MyTwoFactor v-if="myTwoFactor.open" :start="twoFactorStart" />
    <TbModal v-if="adminVerify.open" size="sm" :title="tr('코드를 한 번 더 확인해 주세요')" @close="closeVerify">
      <div ref="verifyBox" class="admin-verify">
        <template v-if="adminVerify.done">
          <p id="admin-verify-done">{{ tr('확인했어요. 하던 일을 다시 눌러 주세요.') }}</p>
          <TbButton variant="primary" data-initial-focus aria-describedby="admin-verify-done" @click="closeVerify">{{ tr('닫기') }}</TbButton>
        </template>
        <template v-else>
          <p>{{ tr('이 작업을 하려면 10분 안에 확인한 코드가 필요해요.') }}</p>
          <TwoFactorCode :busy="checking" :error="codeError" @submit="checkCode" />
        </template>
      </div>
    </TbModal>
  </div>
</template>

<style scoped>
.admin-demo-note { margin: 0 0 var(--space-lg); }
.admin-two-factor { flex: none; margin-top: var(--sp-12); }
.admin-banners { display: grid; gap: var(--sp-8); margin-bottom: var(--sp-16); }
.admin-code > * { max-width: calc(var(--sp-40) * 9); }
.admin-verify { display: grid; gap: var(--sp-16); }
.admin-verify p { margin: 0; }
.admin-verify > .tb-button { justify-self: start; }
</style>
