<script setup>
// 더보기(/more): 목적지 첫 화면 밖의 모든 메뉴 화면을 묶음 목록으로 모아 보이는 화면(정보구조 4절 compact 배치, R-NAV-1).
import { computed } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { bodyLocale, tr } from '../../store/locale'
import { groupLabel, navName, shellText } from '../../features/i18n/locale.mjs'
import { visibleMenuGroups } from '../../features/start/personas.mjs'
import { isDestinationRoot } from '../../shell/destinations.mjs'
// router를 불러오지 않는다(router가 이 화면을 불러오므로 순환이 된다). 메뉴 묶음은 App.vue가 넘긴 것을 읽는다
import { favoriteMenus, menuGroups } from '../../store/navFavorites'
import { session } from '../../features/auth/session.js'
import { adminButton } from '../../features/admin/admin.js'
import { chatBadgeText } from '../../features/chat/model/chatStore'
import TbListRow from '../../design-system/components/TbListRow.vue'
import { version } from '../../../package.json'

const t = (key) => shellText(key, bodyLocale.value)
const favorites = computed(() => favoriteMenus())
// 숨긴 화면과 하단 탭에 이미 있는 목적지 첫 화면만 빼고, 목적지 하위 화면(캘린더·루틴·집중 모드 등)은 묶음 아래 그대로 둔다.
// 1200 미만에는 사이드바 '모든 메뉴'가 없으므로 이 목록이 그 화면들로 가는 길이다
const groups = computed(() => visibleMenuGroups(menuGroups())
  .map((group) => ({ ...group, items: group.items.filter((item) => !isDestinationRoot(item.path)) }))
  .filter((group) => group.items.length))
// 관리자 창 주소는 라우터가 만든다(해시 모드·하위 경로 배포에서도 맞다). useRouter는 router 모듈을 불러오지 않아 순환이 없다
const router = useRouter()
const adminHref = computed(() => router.resolve('/admin').href)
const accountName = computed(() => session.nickname || session.email || tr('내 계정'))
</script>

<template>
  <div class="more">
    <RouterLink v-if="session.userId" to="/settings/profile" class="more-account"><b>{{ accountName }}</b><small>{{ t('viewProfile') }}</small></RouterLink>
    <RouterLink v-else to="/auth/login" class="more-account"><b>{{ t('signIn') }}</b><small>{{ t('signInHelp') }}</small></RouterLink>

    <section v-if="favorites.length" aria-labelledby="more-pinned">
      <h2 id="more-pinned" class="more-head">{{ tr('고정 항목') }}</h2>
      <ul class="more-list">
        <TbListRow v-for="item in favorites" :key="'fav:' + item.path" :to="item.path" :title="navName(item, bodyLocale)" />
      </ul>
    </section>

    <section v-for="group in groups" :key="group.label" :aria-labelledby="'more-' + group.label">
      <h2 :id="'more-' + group.label" class="more-head">{{ groupLabel(group.label, bodyLocale) }}</h2>
      <ul class="more-list">
        <TbListRow v-for="item in group.items" :key="item.path" :to="item.path" :title="navName(item, bodyLocale)">
          <!-- 안 읽음 수는 링크 안(뒤 슬롯)에 있어 링크 이름에 함께 읽힌다 -->
          <template v-if="item.path === '/chat' && chatBadgeText" #trailing><small class="more-count">{{ tr('안 읽음 {n}', { n: chatBadgeText }) }}</small></template>
        </TbListRow>
      </ul>
    </section>

    <ul class="more-list">
      <TbListRow to="/settings/trash" :title="tr('휴지통')" />
      <TbListRow to="/settings" :title="tr('환경설정')" />
      <TbListRow to="/settings/support" :title="tr('도움말·문의')" />
      <!-- 관리자 콘솔은 사용자 화면과 분리된 창(target, App.vue와 같은 창 이름)이라 RouterLink인 TbListRow 대신 같은 행 모양의 <a>로 그린다 -->
      <li v-if="adminButton.visible" class="tb-row"><a :href="adminHref" target="timeflow-admin" class="tb-row-link"><span class="tb-row-text"><span class="tb-row-title">{{ t('adminConsole') }}</span></span><span class="tb-row-trailing"><small>{{ t('newWindow') }}</small></span></a></li>
    </ul>

    <p class="more-foot">{{ tr('버전 {version}', { version }) }} · <RouterLink to="/legal" class="inline-link">{{ tr('약관·정책') }}</RouterLink></p>
  </div>
</template>

<style scoped>
.more { display: grid; gap: var(--sp-24); }
.more-list { display: grid; margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--c-line); }
.more-list li { border-bottom: 1px solid var(--c-line); }
.more-list small { font-size: var(--t-caption-size); }
.more-account { display: grid; justify-content: start; gap: var(--sp-2); min-height: var(--hit-min); padding: var(--sp-12) var(--sp-16); border: 1px solid var(--c-line); border-radius: var(--r-10); color: var(--c-ink); text-decoration: none; font-size: var(--t-body-size); line-height: var(--t-body-line); }
.more-account:hover { background: var(--c-surface-sunken); }
.more-account small { color: var(--c-muted); font-size: var(--t-caption-size); }
.more-head { margin: 0 0 var(--sp-8); color: var(--c-muted); font-size: var(--t-label-size); font-weight: var(--t-label-weight); line-height: var(--t-label-line); }
.more-count { color: var(--c-ink); }
.more-foot { margin: 0; color: var(--c-muted); font-size: var(--t-caption-size); }
</style>
