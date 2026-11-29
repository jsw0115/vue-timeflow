<script setup>
// 사용자 유형 고르기(설계 18, DEC-53). 다섯 유형 가운데 하나를 고르면 바뀔 내 메뉴와 홈 위젯을 미리 보여 준다. 저장은 부모가 store/personaStart로 한다.
import { bodyLocale, tr } from '../store/locale'
import { navName } from '../features/i18n/locale.mjs'
import { computed, useId } from 'vue'
import { PERSONAS } from '../features/start/personas.mjs'
import { MAX_FAVORITES } from '../features/nav/favorites.mjs'
import { WIDGET_CATALOG } from '../store/dashboard'
import { pinnableMenus } from '../store/navFavorites'
import { planPersona } from '../store/personaStart'

const persona = defineModel({ type: String, default: '' })
const id = useId()

// 메뉴·위젯 이름은 본문 언어로 보인다(PR-32)
const menuName = (path) => { const item = pinnableMenus().find((entry) => entry.path === path); return item ? navName(item, bodyLocale.value) : path }
const widgetName = (w) => (WIDGET_CATALOG[w]?.title ? tr(WIDGET_CATALOG[w].title) : w)
const plan = computed(() => (persona.value ? planPersona(persona.value) : null))
</script>

<template>
  <div class="persona-picker">
    <fieldset class="persona-group">
      <legend>{{ tr('지금 어떤 걸 준비하고 있나요?') }}</legend>
      <div class="persona-options">
        <label v-for="p in PERSONAS" :key="p.id" class="persona-option" :class="{ selected: persona === p.id }">
          <input v-model="persona" type="radio" :name="id + '-persona'" :value="p.id" />
          <span><b>{{ tr(p.label) }}</b><small>{{ tr(p.desc) }}</small></span><em v-if="persona === p.id" class="persona-check">{{ tr('선택됨') }}</em>
        </label>
      </div>
    </fieldset>
    <section v-if="plan" class="persona-preview" :aria-labelledby="id + '-preview'">
      <h3 :id="id + '-preview'">{{ tr('고르면 이렇게 바뀌어요') }}</h3>
      <ul>
        <li>{{ tr('사이드바 내 메뉴({n}개): {names}', { n: plan.menus.length, names: plan.menus.map(menuName).join(', ') }) }}</li>
        <li v-if="plan.dropped.length">{{ tr('내 메뉴 한도({max}개)를 넘어 빠지는 메뉴: {names}', { max: MAX_FAVORITES, names: plan.dropped.map(menuName).join(', ') }) }}</li>
        <li>{{ tr('홈에 켜는 위젯: {names}. 나머지 위젯은 꺼지고 홈의 화면 편집에서 다시 켤 수 있어요.', { names: plan.widgets.map(widgetName).join(', ') }) }}</li>
        <li>{{ tr('나머지 메뉴는 사이드바 \'모든 메뉴\'를 누르면 모두 보여요. 지우는 기록은 없어요.') }}</li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.persona-picker { display: grid; gap: var(--space-xl); }
.persona-group { display: grid; gap: var(--space-md); margin: 0; padding: 0; border: 0; min-width: 0; }
.persona-group legend { margin-bottom: var(--space-sm); padding: 0; font-size: var(--type-body-size); font-weight: 600; }
.persona-options { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: var(--space-md); }
.persona-option { position: relative; display: block; margin: 0; padding: var(--space-lg); border: 1px solid var(--color-hairline); border-radius: var(--radius-lg); background: var(--color-card); cursor: pointer; font-weight: 400; transition: border-color var(--motion-fast); }
.persona-option:hover { border-color: var(--color-control-border); }
.persona-option.selected { border-color: var(--color-accent); background: var(--color-accent-soft); box-shadow: inset 0 0 0 1px var(--color-accent); }
.persona-option:focus-within { outline: 2px solid var(--color-accent); outline-offset: 2px; }
.persona-option input { position: absolute; opacity: 0; pointer-events: none; }
.persona-option span { display: grid; gap: var(--space-xs); padding-right: var(--space-xxl); }
.persona-option b { font-size: var(--type-body-size); }
.persona-option small { color: var(--color-body); font-size: var(--type-body-sm-size); line-height: 1.5; }
.persona-check { position: absolute; top: var(--space-lg); right: var(--space-lg); color: var(--color-accent); font-size: var(--type-caption-size); font-style: normal; font-weight: 600; }
.persona-preview { padding: var(--space-lg); border: 1px solid var(--color-hairline); border-radius: var(--radius-md); background: var(--color-surface); }
.persona-preview h3 { margin: 0 0 var(--space-sm); font-size: var(--type-body-sm-size); }
.persona-preview ul { display: grid; gap: var(--space-xs); margin: 0; padding-left: var(--space-xl); font-size: var(--type-body-sm-size); }
</style>
