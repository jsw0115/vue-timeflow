<script setup>
// 할 일·일정·메모·알림·설정 항목 한 줄(COMPONENT_SPECIFICATION 5-5). 본문 링크 하나가 주 행동이고, 앞 슬롯·행동 슬롯은 링크 밖 형제라 조작이 겹치지 않는다.
import { RouterLink } from 'vue-router'
import { tr } from '../../store/locale'

defineProps({
  title: { type: String, required: true },
  meta: { type: String, default: undefined },
  to: { type: [String, Object], required: true },
  selected: { type: Boolean, default: false },
  recording: { type: Boolean, default: false },
})
// 부모는 <ul>·<ol>(TbListGroup)이다. 뒤 슬롯(값·배지·chevron)에는 조작 없는 표시만 넣고, 메뉴·버튼은 actions에 둔다.
// RouterLink 기본 렌더는 현재 경로와 같으면 aria-current="page"를 스스로 단다. 선택은 selected 하나로만 알리려고 custom으로 그린다.
</script>

<template>
  <li class="tb-row" :data-selected="selected ? 'true' : undefined" :data-recording="recording ? 'true' : undefined">
    <div v-if="$slots.leading" class="tb-row-leading"><slot name="leading" /></div>
    <RouterLink v-slot="{ href, navigate }" :to="to" custom>
      <a :href="href" class="tb-row-link" :aria-current="selected ? 'true' : undefined" @click="navigate">
        <span class="tb-row-text">
          <span class="tb-row-title">{{ title }}</span>
          <span v-if="meta || recording" class="tb-row-meta">
            <span v-if="recording" class="tb-row-recording"><span class="tb-row-dot" aria-hidden="true"></span>{{ tr('기록 중') }}</span>
            <span v-if="meta">{{ meta }}</span>
          </span>
        </span>
        <span v-if="$slots.trailing" class="tb-row-trailing"><slot name="trailing" /></span>
      </a>
    </RouterLink>
    <div v-if="$slots.actions" class="tb-row-actions"><slot name="actions" /></div>
  </li>
</template>

<style>
.tb-row {
  position: relative;
  display: flex;
  align-items: stretch;
  list-style: none;
  background: var(--c-surface);
  color: var(--c-ink);
}
.tb-row-leading, .tb-row-actions { display: flex; flex: none; align-items: center; min-height: var(--hit-min); }
.tb-row-leading { padding-left: var(--sp-16); }
.tb-row-actions { padding-right: var(--sp-8); gap: var(--sp-8); }
.tb-row-link {
  position: relative;
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  gap: var(--sp-12);
  min-width: 0;
  min-height: var(--row-h);
  padding: var(--sp-12) var(--sp-16);
  color: inherit;
  text-decoration: none;
}
.tb-row-leading + .tb-row-link { padding-left: var(--sp-12); }
.tb-row-text { display: grid; flex: 1 1 auto; min-width: 0; gap: var(--sp-2); }
.tb-row-title { font-size: var(--t-body-size); line-height: var(--t-body-line); overflow-wrap: anywhere; word-break: keep-all; }
.tb-row-meta { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-4) var(--sp-8); color: var(--c-muted); font-size: var(--t-label-size); line-height: var(--t-label-line); font-variant-numeric: tabular-nums; }
.tb-row-trailing { display: flex; flex: none; align-items: center; gap: var(--sp-8); color: var(--c-muted); }
/* 상태 레이어(TbButton과 같은 덧칠): hover 6%, pressed 10% */
.tb-row-link::after { content: ""; position: absolute; inset: 0; background: currentColor; opacity: 0; pointer-events: none; }
@media (hover: hover) and (pointer: fine) { .tb-row-link:hover:not(:active)::after { opacity: 0.06; } }
.tb-row-link:active::after { opacity: 0.1; }
:root[data-platform="ios"] .tb-row-link:active::after { opacity: 0; }
:root[data-platform="ios"] .tb-row-link:active { opacity: 0.7; }
/* 포커스 링은 행 안쪽에 그려 목록 상자(overflow)에 잘리지 않는다. iOS 14는 :focus 링 + data-pointer로 끈다(PLATFORM 4-6) */
.tb-row-link:focus { outline: 2px solid var(--c-ink); outline-offset: -2px; }
.tb-row-link:focus:not(:focus-visible) { outline: none; }
.tb-row-link:focus-visible { outline: 2px solid var(--c-ink); outline-offset: -2px; }
[data-pointer="mouse"] .tb-row-link:focus { outline: none; }
[data-theme="contrast"] .tb-row-link:focus-visible { outline-width: calc(var(--sp-2) + 1px); outline-offset: calc((var(--sp-2) + 1px) * -1); }
/* 선택: sunken 바탕 + 왼쪽 2px ink 막대 + 제목 600(색만으로 알리지 않는다). 앞·행동 칸까지 행 전체에 칠한다 */
.tb-row::before { content: ""; position: absolute; top: 0; bottom: 0; left: 0; width: var(--sp-2); background: transparent; pointer-events: none; }
.tb-row[data-selected="true"] { background: var(--c-surface-sunken); }
.tb-row[data-selected="true"]::before { background: var(--c-ink); }
.tb-row[data-selected="true"] .tb-row-title { font-weight: var(--t-body-strong-weight); }
/* 기록 중: 신호색은 이 행에만, 왼쪽 2px 막대·점과 보이는 "기록 중" 글자를 함께 쓴다. 글자는 ink */
.tb-row[data-recording="true"] { background: var(--c-signal-tint); }
.tb-row[data-recording="true"]::before { background: var(--c-signal); }
.tb-row[data-recording="true"] .tb-row-dot { width: var(--sp-8); height: var(--sp-8); border-radius: var(--r-full); background: var(--c-signal); }
.tb-row-recording { display: inline-flex; align-items: center; gap: var(--sp-4); color: var(--c-ink); font-weight: var(--t-body-strong-weight); }
</style>
