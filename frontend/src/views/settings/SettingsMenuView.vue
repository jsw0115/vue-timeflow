<script setup>
// 내 메뉴(예전 메뉴 즐겨찾기) 설정. 고정·순서 변경·해제를 버튼과 체크박스로만 해 키보드로도 모두 된다(PR-19 UF-131, UT-233, 설계 18).
// 로그인하면 계정에, 로그아웃이면 이 브라우저에 저장한다(DEC-57). '모든 메뉴 항상 펼치기'는 사용자 유형을 고른 사이드바에서 쓴다.
import { bodyLocale, tr } from '../../store/locale'
import { groupLabel, navName } from '../../features/i18n/locale.mjs'
import { computed, nextTick, ref } from 'vue'
import { MAX_FAVORITES } from '../../features/nav/favorites.mjs'
import { initNavFavorites, isFavorite, moveMenuFavorite, navFavorites, pinnableMenus, pinnedMenus, toggleMenuFavorite } from '../../store/navFavorites'
import { LEGACY_NOTE, startLocal } from '../../store/startLocal.js'
import { personaStart, setExpandAll } from '../../store/personaStart'
import { MENU_STATUS, MENU_STATUS_LABEL, personaOf } from '../../features/start/personas.mjs'
import { session } from '../../features/auth/session.js'

// 메뉴 목록은 App.vue가 먼저 넘겨 둔다. 이 화면은 router를 직접 불러오지 않는다
initNavFavorites()
// 숨긴 화면(D6·D10)을 고정해 둔 값도 보여 개수·순서가 저장값과 같고 뺄 수 있다. 사이드바에는 보이지 않는다
const favorites = computed(() => pinnedMenus())
const statusLabel = (path) => MENU_STATUS_LABEL[MENU_STATUS[path]] ?? ''
const full = computed(() => navFavorites.paths.length >= MAX_FAVORITES)
const groups = computed(() => {
  const out = []
  for (const item of pinnableMenus()) {
    let group = out.find((entry) => entry.label === item.group)
    if (!group) out.push((group = { label: item.group, items: [] }))
    group.items.push(item)
  }
  return out
})
// 메뉴·묶음 이름은 사이드바와 같은 번역을 쓴다(PR-32)
const name = (item) => navName(item, bodyLocale.value)
const announce = ref('')
const list = ref(null)
const groupsRoot = ref(null)

function toggle(item) {
  const had = isFavorite(item.path)
  toggleMenuFavorite(item.path)
  announce.value = had ? tr('‘{name}’을 내 메뉴에서 뺐어요.', { name: name(item) }) : tr('‘{name}’을 내 메뉴에 더했어요({n}번째).', { name: name(item), n: navFavorites.paths.length })
}
/** 옮긴 뒤에도 같은 항목의 버튼에 포커스를 둔다. 끝에 닿아 그 버튼이 막히면 반대 방향 버튼으로 옮긴다. */
async function move(item, delta) {
  moveMenuFavorite(item.path, delta)
  const place = navFavorites.paths.indexOf(item.path) + 1
  announce.value = tr('‘{name}’ 순서를 {n}번째로 바꿨어요.', { name: name(item), n: place })
  await nextTick()
  const row = list.value?.querySelector(`[data-path="${CSS.escape(item.path)}"]`)
  const same = row?.querySelector(delta < 0 ? '[data-move="up"]' : '[data-move="down"]')
  const other = row?.querySelector(delta < 0 ? '[data-move="down"]' : '[data-move="up"]')
  ;(same && !same.disabled ? same : other)?.focus()
}
/** 해제하면 그 행이 사라지므로 같은 자리의 다음 행(없으면 앞 행)의 해제 버튼, 목록이 비면 전체 메뉴 첫 체크박스로 포커스를 옮긴다. */
async function remove(item) {
  const index = navFavorites.paths.indexOf(item.path)
  toggle(item)
  await nextTick()
  const rows = list.value?.querySelectorAll('[data-remove]') ?? []
  const target = rows[Math.min(index, rows.length - 1)] ?? groupsRoot.value?.querySelector('input:not(:disabled)')
  target?.focus()
}
</script>

<template>
  <section class="card setting-content">
    <h2>{{ tr('내 메뉴') }}</h2>
    <p>{{ tr('자주 쓰는 메뉴를 사이드바 맨 위에 모아 둬요. 나머지 메뉴는 \'모든 메뉴\'에 그대로 있고, 접근 권한도 바뀌지 않아요.') }} {{ personaStart.syncError ? '' : session.userId ? tr('로그인한 계정에 저장돼요.') : tr('로그아웃 상태라 이 브라우저에 저장돼요.') }} {{ !session.userId && startLocal.legacy ? tr(LEGACY_NOTE) : '' }}</p>
    <p class="input-field-help" role="status" data-state="error">{{ tr(personaStart.syncError) }}</p>

    <div class="trow expand-row">
      <span><b>{{ tr('모든 메뉴 항상 펼치기') }}</b><small>{{ personaStart.persona ? tr('지금 유형: {name}. 끄면 사이드바에 내 메뉴만 보이고 \'모든 메뉴\'를 눌러 펼쳐요.', { name: tr(personaOf(personaStart.persona).label) }) : tr('사용자 유형을 고르면 쓸 수 있어요. 지금은 모든 묶음이 보여요.') }}</small></span>
      <button type="button" role="switch" class="toggle" :aria-label="tr('모든 메뉴 항상 펼치기')" :aria-checked="personaStart.expandAll" :class="{ on: personaStart.expandAll }" :disabled="!personaStart.persona" @click="setExpandAll(!personaStart.expandAll)"><em></em></button>
    </div>

    <div class="section-label">{{ tr('내 메뉴') }} <span class="figure">{{ navFavorites.paths.length }}/{{ MAX_FAVORITES }}</span></div>
    <p v-if="!favorites.length" class="empty-state">{{ tr('아직 내 메뉴가 없어요. 아래 전체 메뉴에서 고르면 사이드바 맨 위에 보여요.') }}</p>
    <ol v-else ref="list" class="favorite-list">
      <li v-for="(item, index) in favorites" :key="item.path" :data-path="item.path">
        <span class="favorite-name"><b>{{ name(item) }} <small v-if="statusLabel(item.path)" class="favorite-status">{{ tr(statusLabel(item.path)) }}</small></b><small>{{ statusLabel(item.path) ? tr('메뉴에서 숨긴 화면이에요. 빼도 주소로는 열 수 있어요.') : groupLabel(item.group, bodyLocale) }}</small></span>
        <span class="favorite-actions">
          <button type="button" class="button-secondary" data-move="up" :disabled="index === 0" :aria-label="tr('{name} 위로 옮기기', { name: name(item) })" @click="move(item, -1)">{{ tr('위로') }}</button>
          <button type="button" class="button-secondary" data-move="down" :disabled="index === favorites.length - 1" :aria-label="tr('{name} 아래로 옮기기', { name: name(item) })" @click="move(item, 1)">{{ tr('아래로') }}</button>
          <button type="button" class="button-text" data-remove :aria-label="tr('{name} 내 메뉴에서 빼기', { name: name(item) })" @click="remove(item)">{{ tr('빼기') }}</button>
        </span>
      </li>
    </ol>
    <p class="sr-only" role="status">{{ announce }}</p>

    <div ref="groupsRoot">
      <div class="section-label">{{ tr('전체 메뉴') }}</div>
      <p v-if="full" class="input-field-help">{{ tr('내 메뉴는 {n}개까지예요. 더 넣으려면 먼저 하나를 빼 주세요.', { n: MAX_FAVORITES }) }}</p>
      <fieldset v-for="group in groups" :key="group.label" class="menu-group">
        <legend>{{ groupLabel(group.label, bodyLocale) }}</legend>
        <label v-for="item in group.items" :key="item.path" class="menu-check">
          <input type="checkbox" :checked="isFavorite(item.path)" :disabled="full && !isFavorite(item.path)" @change="toggle(item)" />{{ name(item) }}
        </label>
      </fieldset>
    </div>
  </section>
</template>

<style scoped>
.favorite-list { display: grid; gap: var(--space-sm); margin: var(--space-md) 0 var(--space-xl); padding: 0; list-style: none; }
.favorite-list li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-sm) var(--space-lg); padding: var(--space-md) var(--space-lg); border: 1px solid var(--color-hairline); border-radius: var(--radius-md); background: var(--color-card); }
.favorite-name { display: grid; gap: var(--space-xs); min-width: 0; }
.favorite-name small { color: var(--color-muted); font-size: var(--type-caption-size); }
.favorite-actions { display: flex; flex-wrap: wrap; gap: var(--space-sm); }
.favorite-actions [data-remove] { min-height: var(--hit-min); min-width: var(--hit-min); }
.favorite-status { margin-left: var(--sp-4); padding: 0 var(--sp-4); border: 1px solid var(--c-line-strong); border-radius: var(--r-4); color: var(--c-ink-2); font-size: var(--t-caption-size); font-weight: 400; }
.menu-group { margin: 0 0 var(--space-lg); padding: 0; border: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 0 var(--space-lg); }
.menu-group legend { margin-bottom: var(--space-sm); padding: 0; color: var(--color-muted); font-size: var(--type-caption-size); font-weight: 600; }
/* 설정 화면 전역 label 규칙(위 여백 16px·굵은 글씨)을 체크박스 줄에서는 쓰지 않는다 */
.menu-check { display: flex; align-items: center; gap: var(--space-sm); min-height: var(--input-height); margin: 0; font-size: var(--type-body-sm-size); font-weight: 400; }
.menu-check input { margin: 0; }
.expand-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-lg); margin: var(--space-lg) 0; }
.expand-row span { display: grid; gap: var(--space-xs); min-width: 0; }
.expand-row small { color: var(--color-muted); font-size: var(--type-caption-size); }
</style>
