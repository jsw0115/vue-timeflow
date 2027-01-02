<script setup>
import { tr } from '../store/locale'
import { ref, computed } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { DOMAINS, SCREENS, adminLink } from '../data/screens'

const search = ref('')
const phase = ref(0)

const phaseTabs = [
  { v: 0, label: '전체' },
  { v: 1, label: 'Phase 1' },
  { v: 2, label: 'Phase 2' },
  { v: 3, label: 'Phase 3' },
  { v: 4, label: 'Phase 4' },
  { v: 5, label: 'Phase 5' },
]

const filtered = computed(() =>
  SCREENS.filter((s) => {
    if (phase.value && s.phase !== phase.value) return false
    if (!search.value) return true
    const q = search.value.toLowerCase()
    return s.id.toLowerCase().includes(q) || s.name.includes(search.value) || s.role.includes(search.value)
  })
)

const groups = computed(() =>
  DOMAINS.map((d) => ({ ...d, screens: filtered.value.filter((s) => s.domain === d.id) })).filter((g) => g.screens.length)
)

const router = useRouter()
const linkOf = (s) => adminLink(router, s.existingPath ?? `/screens/${s.id}`)
</script>

<template>
  <div class="sitemap-tools">
    <div class="filter" role="group" :aria-label="tr('개발 단계')"><button v-for="t in phaseTabs" :key="t.v" :class="{ selected: phase === t.v }" :aria-pressed="phase === t.v" @click="phase = t.v">{{ tr(t.label) }}</button></div>
    <input v-model="search" :aria-label="tr('화면 검색')" :placeholder="tr('화면 ID, 이름, 기능으로 검색 (예: PLAN, 캘린더, 채팅)')" />
  </div>
  <p style="margin-bottom:18px">{{ tr('design-implementation-plan.md 기준 기능 도메인 {d}개 · 전체 화면 {total}개 중 {n}개 표시 · 관리자 화면 카드를 누르면 그 화면으로 이동해요.', { d: DOMAINS.length, total: SCREENS.length, n: filtered.length }) }}</p>

  <section class="domain-group card" v-for="g in groups" :key="g.id">
    <div class="domain-group-head">
      <h3>{{ tr(g.label) }}</h3>
      <span class="phase-badge" :class="'p' + g.phase">Phase {{ g.phase }}</span>
      <small>{{ tr('{n}개 화면', { n: g.screens.length }) }}</small>
    </div>
    <div class="screen-grid">
      <component :is="linkOf(s) ? RouterLink : 'div'" class="screen-card" v-for="s in g.screens" :key="s.id" :to="linkOf(s)">
        <div class="sc-top">
          <span class="sc-id">{{ s.id }}</span>
          <span class="phase-badge" :class="'p' + s.phase">P{{ s.phase }}</span>
        </div>
        <b>{{ s.name }}</b>
        <p>{{ s.role }}</p>
        <div class="sc-tags">
          <span class="tag">{{ s.type }}</span>
          <span class="tag">{{ !s.existingPath ? s.pattern : linkOf(s) ? tr('화면 있음') : s.existingPath }}</span>
        </div>
      </component>
    </div>
  </section>
</template>
