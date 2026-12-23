<script setup>
// 리포트 표 한 벌. 좁은 화면에서는 머리를 숨기고 칸마다 이름을 붙여 쌓는다. 칸 모양을 바꾸려면 열 key와 같은 이름의 slot을 쓴다.
defineProps({
  caption: { type: String, required: true },
  // [{ key, label, num? }]. 첫 열이 행의 이름이다
  columns: { type: Array, required: true },
  // 행마다 key가 있어야 한다
  rows: { type: Array, required: true },
})
</script>

<template>
  <div class="report-table-wrap" role="region" :aria-label="caption" tabindex="0">
    <table class="report-table">
      <caption>{{ caption }}</caption>
      <thead><tr><th v-for="column in columns" :key="column.key" scope="col" :class="{ num: column.num }">{{ column.label }}</th></tr></thead>
      <tbody>
        <tr v-for="row in rows" :key="row.key">
          <component :is="index ? 'td' : 'th'" v-for="(column, index) in columns" :key="column.key" :scope="index ? undefined : 'row'" :class="{ num: column.num }">
            <span v-if="index" class="report-cell-name">{{ column.label }}</span>
            <slot :name="column.key" :row="row">{{ row[column.key] }}</slot>
          </component>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.report-table-wrap { max-width: 100%; overflow-x: auto; }
.report-table { width: 100%; border-collapse: collapse; font-size: var(--type-body-sm-size); }
.report-table caption { padding: 0 0 var(--sp-8); text-align: left; color: var(--c-muted); font-size: var(--type-caption-size); }
.report-table :is(th, td) { height: var(--row-height); padding: var(--sp-8) var(--sp-12) var(--sp-8) 0; border-bottom: 1px solid var(--c-line); text-align: left; font-weight: 400; overflow-wrap: anywhere; }
.report-table thead th { height: auto; color: var(--c-muted); font-size: var(--type-caption-size); font-weight: 500; }
.report-table tbody th { font-weight: 600; }
.report-table .num { text-align: right; white-space: nowrap; }
.report-cell-name { display: none; }
@media (max-width: 600px) {
  .report-table, .report-table tbody { display: block; }
  .report-table thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  .report-table caption { display: block; }
  .report-table tbody tr { display: grid; padding: var(--sp-8) 0; border-bottom: 1px solid var(--c-line); }
  .report-table tbody :is(th, td) { display: flex; align-items: center; justify-content: space-between; gap: var(--sp-12); height: auto; padding: var(--sp-4) 0; border: 0; }
  .report-cell-name { display: inline; flex: none; color: var(--c-muted); font-size: var(--type-caption-size); }
}
</style>
