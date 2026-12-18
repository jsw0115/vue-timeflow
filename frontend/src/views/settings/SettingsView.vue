<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { findSection, visibleSettingsGroups } from '../../router/settingsSections'
import AppIcon from '../../components/icons/AppIcon.vue'
import TbPageHeader from '../../design-system/components/TbPageHeader.vue'
import TbListRow from '../../design-system/components/TbListRow.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbIconButton from '../../design-system/components/TbIconButton.vue'
import TbBanner from '../../design-system/components/TbBanner.vue'
import { localeState } from '../../store/locale'
import { settingDesc, settingLabel, settingsGroupLabel, shellText } from '../../features/i18n/locale.mjs'

/**
 * 환경설정 — 4묶음 구역 목록(TbListRow)과 구역 화면(IA 5절·12-6).
 * 840 미만: /settings는 목록만, /settings/<id>는 구역만 보이고 머리에 '환경설정' 링크를 둔다.
 * 840 이상: 왼쪽 목록(현재 구역 selected) + 오른쪽 구역. 주소가 곧 선택이라 새로고침·북마크·뒤로 가기가 그대로 동작한다.
 */
const route = useRoute()
const router = useRouter()
const DEFAULT_ID = 'profile'
// 경로의 구역. 없는 id는 구역 없음(/settings)과 같게 읽는다
const section = computed(() => findSection(route.params.section))
// 오른쪽 열에 그릴 구역. 구역 없이 넓은 화면이면 첫 구역(프로필)이다(IA 5절: expanded·large는 프로필)
const shown = computed(() => section.value ?? findSection(DEFAULT_ID))
// 넓은 화면에서 /settings를 열면 지금처럼 프로필을 연다. 주소에 남겨 목록의 선택 표시와 맞춘다(다른 화면으로 떠날 때는 경로가 달라 건드리지 않는다)
const wide = () => typeof window !== 'undefined' && !!window.matchMedia?.('(min-width: 840px)').matches
watch(() => route.path, (path) => { if (path.replace(/\/$/, '') === '/settings' && wide()) router.replace('/settings/' + DEFAULT_ID) }, { immediate: true })

const query = ref('')
const locale = computed(() => localeState.locale)
const t = (key) => shellText(key, locale.value)
const title = computed(() => (section.value ? settingLabel(section.value, locale.value) : t('settings')))
// 숨긴 구역(구독·연동, D10)은 목록에 없고 주소로만 열린다
const groups = visibleSettingsGroups()
const filteredGroups = computed(() => {
  const k = query.value.trim()
  if (!k) return groups
  return groups.map((g) => ({
    ...g,
    // 보이는 언어의 이름·설명과 한국어 원문 둘 다로 찾는다(PR-32)
    items: g.items.filter((i) => [i.label, i.desc ?? '', settingLabel(i, locale.value), settingDesc(i, locale.value)].some((text) => text.toLowerCase().includes(k.toLowerCase()))),
  })).filter((g) => g.items.length)
})
const noResult = computed(() => query.value.trim() && !filteredGroups.value.length)

// 포커스: 2열에서는 고른 행에 그대로 둔다. 좁은 화면에서 목록이 감춰지면 구역 제목으로 옮기고,
// '환경설정' 링크·뒤로 가기로 목록에 돌아와 포커스를 잃었으면 열었던 구역의 행으로 돌린다
const listEl = ref(null)
const searchEl = ref(null)
const paneEl = ref(null)
watch(() => route.params.section, async (id, prev) => {
  await nextTick()
  // 다른 화면으로 떠나 목록이 사라졌으면 건드리지 않는다
  if (!listEl.value) return
  if (id) {
    if (listEl.value.getClientRects().length) {
      // 2열: 긴 구역을 내려 읽다가 다른 행을 누르면 새 구역 머리가 화면 위에 남는다. 목록은 붙어 있어 행은 그대로 보인다
      if (paneEl.value && paneEl.value.getBoundingClientRect().top < 0) paneEl.value.scrollIntoView({ block: 'start' })
      return
    }
    const heading = paneEl.value?.querySelector('h2')
    if (heading) { heading.tabIndex = -1; heading.focus() }
    return
  }
  const active = document.activeElement
  if (active && active !== document.body && active.isConnected && active.getClientRects().length) return
  listEl.value.querySelector(`a[href$="/settings/${prev}"]`)?.focus()
})
</script>

<template>
  <TbPageHeader :title="title" :lang="locale" />
  <div class="settings-layout" :data-section="!!section">
    <nav ref="listEl" class="settings-list" :aria-label="t('settingsSection')" :lang="locale">
      <!-- 지우기 버튼을 label 안에 두면 조작이 겹치므로 div로 묶고 입력 이름은 aria-label로 준다 -->
      <div class="list-search settings-search">
        <AppIcon name="search" :size="16" />
        <input ref="searchEl" v-model="query" type="search" :placeholder="t('searchSettings')" :aria-label="t('searchSettings')" />
        <!-- 지우면 버튼이 사라지므로 포커스를 입력칸으로 돌린다 -->
        <TbIconButton v-if="query" icon="close" :label="t('clear')" @click="query = ''; searchEl?.focus()" />
      </div>

      <template v-for="g in filteredGroups" :key="g.label">
        <h2 class="settings-group-title">{{ settingsGroupLabel(g.label, locale) }}</h2>
        <ul class="settings-rows">
          <TbListRow v-for="item in g.items" :key="item.id" :to="'/settings/' + item.id" :selected="section?.id === item.id" :title="settingLabel(item, locale)">
            <template #trailing><AppIcon name="chevronRight" :size="16" /></template>
          </TbListRow>
        </ul>
      </template>

      <p v-if="noResult" class="settings-empty" role="status">{{ t('noSettingResult') }}</p>
    </nav>

    <section ref="paneEl" class="settings-pane" :aria-label="settingLabel(shown, locale)">
      <!-- 좁은 화면에서 구역만 보일 때 목록으로 돌아가는 링크. 2열에서는 목록이 옆에 있어 감춘다 -->
      <TbButton class="settings-back" variant="ghost" icon="chevronLeft" to="/settings">{{ t('settings') }}</TbButton>
      <!-- 메뉴에서 숨긴 구역(D10)을 주소로 열면: 구독·연동은 제공자가 연결되지 않은 화면이라 연결 전 띠로 알린다 -->
      <TbBanner v-if="section?.hidden" tone="unconnected" />
      <component :is="shown.component" />
    </section>
  </div>
</template>

<style>
/* 기본(좁은 화면)은 한 열이다. 구역을 열면 목록을, 목록이면 구역을 뺀다. 화면 이동 상태라 C4(좁은 화면이 내용을 숨김)와 다르고, display:none이라 포커스·낭독에서도 빠진다 */
.settings-layout { display: grid; gap: var(--sp-24); align-items: start; }
.settings-list, .settings-pane { min-width: 0; }
.settings-pane { scroll-margin-top: var(--sp-16); }
/* 옛 전역 nav 규칙(사이드바용 grid·음수 여백·세로 스크롤, nav span 폭 18px·가운데 정렬)이 이 목록에 걸려 되돌린다. span 폭 규칙은 행 제목을 한 글자 폭으로 줄였다 */
.settings-list { display: block; margin: 0; padding: 0; overflow: visible; }
.settings-list span { width: auto; text-align: start; }
.settings-layout[data-section="true"] .settings-list { display: none; }
.settings-layout[data-section="false"] .settings-pane { display: none; }
.settings-list .settings-search { margin: 0; min-width: 0; padding-top: 0; padding-bottom: 0; }
/* label로 감싸지 않아 입력칸 자체가 눌림 영역이다: 높이 --hit-min, 글자 1rem(iOS 입력 확대 방지) */
.settings-list .settings-search input { min-height: var(--hit-min); font-size: var(--t-body-size); }
.settings-search .app-icon { flex: none; color: var(--c-muted); }
.settings-group-title { margin: var(--sp-24) 0 var(--sp-8); color: var(--c-muted); font-size: var(--t-label-size); line-height: var(--t-label-line); font-weight: var(--t-label-weight); }
.settings-rows { margin: 0; padding: 0; border: 1px solid var(--c-line); border-radius: var(--r-10); overflow: hidden; }
.settings-rows > .tb-row + .tb-row { border-top: 1px solid var(--c-line); }
.settings-empty { margin: var(--sp-16) 0 0; color: var(--c-muted); font-size: var(--t-label-size); }
.settings-pane .settings-back { margin-bottom: var(--sp-8); }
.settings-pane > .tb-banner { margin-bottom: var(--sp-16); }
/* 840 이상: 목록 4 : 구역 8(IA 12-6). 같은 목록이 왼쪽에 늘 보인다 */
@media (min-width: 840px) {
  .settings-layout { grid-template-columns: minmax(0, 4fr) minmax(0, 8fr); }
  .settings-layout[data-section] .settings-list,
  .settings-layout[data-section] .settings-pane { display: block; }
  .settings-pane .settings-back { display: none; }
  /* 목록(13행)이 화면보다 길다. 붙여 두고 목록 안에서만 스크롤해 아래 행을 눌러도 오른쪽 구역 머리와 고른 행이 함께 보인다 */
  .settings-layout .settings-list { position: sticky; top: var(--sp-16); max-height: calc(var(--vh, 1vh) * 100 - var(--sp-32)); overflow-y: auto; }
}
</style>
