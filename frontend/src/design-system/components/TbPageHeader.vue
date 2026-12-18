<script setup>
// 화면 머리: 화면의 유일한 <h1>, 한 줄 설명, 주 행동 하나(primary)와 보조 메뉴(more)(COMPONENT_SPECIFICATION 9-5). 쓰는 라우트는 meta.ownHeading으로 상단 바 h1을 끈다.
defineProps({
  title: { type: String, required: true },
  description: { type: String, default: undefined },
})
// 뿌리를 <header>로 두지 않는다: 옛 전역 규칙(header h1)이 제목 크기를 덮는다.
</script>

<template>
  <div class="tb-page-header">
    <div class="tb-page-header-text">
      <h1 class="tb-page-header-title">{{ title }}</h1>
      <p v-if="description" class="tb-page-header-desc">{{ description }}</p>
    </div>
    <div v-if="$slots.primary || $slots.more" class="tb-page-header-actions"><slot name="primary" /><slot name="more" /></div>
  </div>
</template>

<style>
/* compact: 제목 아래 행동 줄(주 행동은 남은 폭을 채운다). 600 이상: 제목 오른쪽에 붙는다 */
.tb-page-header { display: flex; flex-direction: column; gap: var(--sp-12); margin: 0 0 var(--sp-24); }
.tb-page-header-text { min-width: 0; }
.tb-page-header-title {
  margin: 0;
  color: var(--c-ink);
  font-size: var(--t-title-1-size);
  line-height: var(--t-title-1-line);
  font-weight: var(--t-title-1-weight);
  letter-spacing: var(--t-title-1-track);
  overflow-wrap: anywhere;
  word-break: keep-all;
}
.tb-page-header-desc { margin: var(--sp-4) 0 0; color: var(--c-muted); font-size: var(--t-body-size); line-height: var(--t-body-line); overflow-wrap: anywhere; word-break: keep-all; }
.tb-page-header-actions { display: flex; align-items: center; gap: var(--sp-8); }
.tb-page-header-actions > .tb-button { flex: 1 1 auto; }
@media (min-width: 600px) {
  .tb-page-header { flex-direction: row; align-items: flex-end; justify-content: space-between; gap: var(--sp-16); }
  .tb-page-header-text { flex: 1 1 auto; }
  .tb-page-header-actions { flex: none; }
  .tb-page-header-actions > .tb-button { flex: none; }
}
</style>
