<script setup>
// 관리자 첫 화면. 지금 처리할 것, 운영 지표, 최근 관리자 조치를 내 역할에 맞는 것만 보인다(관리자 운영 설계 5-6).
import { computed, onMounted, ref } from 'vue'
import { bodyLocale, tr } from '../../store/locale'
import { adminClient, adminRequest } from '../../features/admin/admin.js'
import { adminErrorText } from '../../features/admin/adminClient.mjs'
import { describeAudit } from '../../features/admin/auditLog.mjs'
import { homeMetrics, loadHome, todoTiles } from '../../features/admin/homeClient.mjs'
import { formatDate } from '../../features/i18n/locale.mjs'
import TbButton from '../../design-system/components/TbButton.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'

const home = ref(null)
const names = ref(new Map())
const error = ref('')
const loading = ref(false)
async function load() {
  loading.value = true
  error.value = ''
  try {
    home.value = await loadHome(adminRequest)
  } catch (failure) { error.value = adminErrorText(failure); return } finally { loading.value = false }
  if (!home.value.recentAudit?.length) return
  try {
    const users = await adminClient.allUsers()
    names.value = new Map((users?.items ?? []).map((user) => [user.id, user.nickname || user.email || user.id]))
  } catch { names.value = new Map() }
}
onMounted(load)
const tiles = computed(() => todoTiles(home.value))
const metrics = computed(() => homeMetrics(home.value ?? {}))
const number = (value) => Number(value).toLocaleString('ko-KR')
const nameOf = (id) => names.value.get(id) ?? tr('계정 {id}', { id: String(id ?? '').slice(0, 8) })
</script>

<template>
  <div class="admin-page-head">
    <div><h2>{{ tr('관리자 홈') }}</h2><p>{{ tr('지금 처리할 것과 운영 지표를 내 역할에 맞게 보여요') }}</p></div>
    <TbButton :loading="loading" @click="load">{{ tr('새로 불러오기') }}</TbButton>
  </div>

  <p v-if="error && home" class="input-field-help" data-state="error" role="alert">{{ tr(error) }}</p>
  <TbStateView v-if="error && !home" state="error" :title="tr(error)" :action="{ label: tr('다시 시도'), onClick: load }" />
  <TbStateView v-else-if="!home" state="loading" :title="tr('첫 화면을 불러오는 중이에요')" />
  <template v-else>
    <section v-if="tiles.length" class="home-section" aria-labelledby="home-todo">
      <h3 id="home-todo">{{ tr('지금 처리할 것') }}</h3>
      <ul class="home-grid">
        <li v-for="tile in tiles" :key="tile.key"><router-link class="home-tile" :to="tile.to"><span>{{ tr(tile.label) }}</span><b class="figure">{{ number(tile.count) }}</b></router-link></li>
      </ul>
    </section>

    <section class="home-section" aria-labelledby="home-metrics">
      <h3 id="home-metrics">{{ tr('운영 지표') }}</h3>
      <dl class="home-metrics">
        <div v-for="[label, value] in metrics" :key="label"><dt>{{ tr(label) }}</dt><dd class="figure">{{ number(value) }}</dd></div>
      </dl>
    </section>

    <section v-if="home.recentAudit" class="home-section" aria-labelledby="home-audit">
      <div class="home-head"><h3 id="home-audit">{{ tr('최근 관리자 조치') }}</h3><router-link class="inline-link" to="/admin/audit">{{ tr('감사 로그') }}</router-link></div>
      <ul v-if="home.recentAudit.length" class="home-audit">
        <li v-for="row in home.recentAudit" :key="row.createdAt + row.action + row.actor"><b>{{ tr(describeAudit(row).label) }}</b><span>{{ nameOf(row.actor) }}</span><time class="figure" :datetime="row.createdAt">{{ formatDate(row.createdAt, bodyLocale, { dateStyle: 'medium', timeStyle: 'short' }) }}</time></li>
      </ul>
      <p v-else class="home-empty">{{ tr('아직 관리자 조치가 없어요.') }}</p>
    </section>
  </template>
</template>

<style scoped>
.home-section { margin-top: var(--sp-24); }
.home-section h3 { margin: 0 0 var(--sp-12); font-size: var(--t-title-3-size); line-height: var(--t-title-3-line); }
.home-head { display: flex; flex-wrap: wrap; gap: var(--sp-8); align-items: baseline; justify-content: space-between; }
/* 칸의 가장 작은 폭은 390px에서 2열, 320px에서 1열이 되게 정했다 */
.home-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, calc(var(--sp-48) * 3)), 1fr)); gap: var(--sp-12); margin: 0; padding: 0; list-style: none; }
.home-tile { display: grid; gap: var(--sp-4); align-content: space-between; height: 100%; padding: var(--sp-16); border: 1px solid var(--color-control-border); border-radius: var(--radius-lg); background: var(--color-card); color: var(--color-foreground); text-decoration: none; }
.home-tile:hover { background: var(--color-surface); }
.home-tile span { overflow-wrap: anywhere; font-size: var(--type-body-sm-size); }
.home-tile b { font-size: var(--t-title-1-size); line-height: var(--t-title-1-line); }
.home-metrics { display: flex; flex-wrap: wrap; gap: var(--sp-8) var(--sp-24); margin: 0; }
.home-metrics > div { display: flex; gap: var(--sp-8); align-items: baseline; }
.home-metrics dt { color: var(--color-muted); }
.home-metrics dd { margin: 0; font-weight: 600; }
.home-audit { margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--color-hairline); }
.home-audit li { display: flex; flex-wrap: wrap; gap: var(--sp-4) var(--sp-16); padding: var(--sp-12) 0; border-bottom: 1px solid var(--color-hairline); }
.home-audit b { flex: 1 1 calc(var(--sp-48) * 4); font-weight: 600; }
.home-audit span, .home-audit time, .home-empty { color: var(--color-muted); font-size: var(--type-body-sm-size); }
</style>
