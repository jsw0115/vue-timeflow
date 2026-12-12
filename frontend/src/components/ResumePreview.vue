<script setup>
// 이력서 템플릿(PR-25) 미리보기: composeResume 결과를 템플릿 순서 그대로 보인다. 내보내기와 같은 조립이다.
import { tr } from '../store/locale'

defineProps({ sections: { type: Array, required: true } })
</script>

<template>
  <section class="card resume-preview" :aria-label="tr('이력서 미리보기')">
    <p class="resume-preview-tag">{{ tr('미리보기') }}</p>
    <template v-for="s in sections" :key="s.id">
      <header v-if="s.id === 'profile'" class="resume-preview-head">
        <h3>{{ s.name || tr('이름 없음') }}</h3>
        <p v-if="s.headline || Number(s.years) > 0">{{ [s.headline, Number(s.years) > 0 ? tr('경력 {n}년', { n: s.years }) : ''].filter(Boolean).join(' · ') }}</p>
      </header>
      <section v-else class="resume-preview-section">
        <h4>{{ s.heading }}</h4>
        <p v-if="s.text" class="resume-preview-text">{{ s.text }}</p>
        <ul v-if="s.lines"><li v-for="(line, i) in s.lines" :key="i">{{ line }}</li></ul>
        <div v-if="s.table" class="resume-preview-table">
          <table>
            <thead><tr><th v-for="h in s.table.head" :key="h" scope="col">{{ h }}</th></tr></thead>
            <tbody><tr v-for="(row, i) in s.table.rows" :key="i"><td v-for="(cell, j) in row" :key="j">{{ cell }}</td></tr></tbody>
          </table>
        </div>
        <div v-for="(item, i) in s.items ?? []" :key="i" class="resume-preview-item">
          <b>{{ item.title }}</b>
          <p v-if="item.meta">{{ item.meta }}</p>
          <ul v-if="item.bullets.length"><li v-for="(b, k) in item.bullets" :key="k">{{ b }}</li></ul>
        </div>
      </section>
    </template>
  </section>
</template>

<style scoped>
.resume-preview { display: grid; gap: var(--space-md); align-content: start; min-width: 0; overflow-wrap: anywhere; }
.resume-preview-tag { margin: 0; color: var(--color-muted); font-size: var(--type-caption-size); }
.resume-preview-head h3 { margin: 0; }
.resume-preview-head p { margin: var(--space-xxs) 0 0; color: var(--color-body); }
.resume-preview-section { display: grid; gap: var(--space-xs); padding-top: var(--space-md); border-top: 1px solid var(--color-hairline); }
.resume-preview-section h4 { margin: 0; font-size: var(--type-body-size); }
.resume-preview-section p, .resume-preview-section ul { margin: 0; }
.resume-preview-section ul { padding-left: var(--space-lg); }
.resume-preview-text { white-space: pre-line; }
.resume-preview-table { overflow-x: auto; }
.resume-preview-table table { width: 100%; border-collapse: collapse; font-size: var(--type-body-sm-size); }
/* 좁은 화면에서 칸이 한 글자씩 끊기지 않게 줄바꿈하지 않고, 표 안에서만 가로로 스크롤한다 */
.resume-preview-table th, .resume-preview-table td { padding: var(--space-xs); border-bottom: 1px solid var(--color-hairline); text-align: left; vertical-align: top; white-space: nowrap; }
.resume-preview-table th { color: var(--color-muted); font-weight: 600; }
.resume-preview-item { display: grid; gap: var(--space-xxs); }
.resume-preview-item p { color: var(--color-body); font-size: var(--type-body-sm-size); }
</style>
