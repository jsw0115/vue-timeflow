<script setup>
// 경력 수정·삭제 이력(PR-24). 고치거나 지우기 전 내용을 경력마다 읽기 전용으로 보이고, 이력을 지울 수 있다.
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { apiRequest } from '../features/auth/apiRequest.js'
import { changeText, createCareerHistoryClient, historyGroups, isPair, purgeFailed, shown } from '../features/career/careerHistory.mjs'
import { rescueFocus } from '../features/career/portfolioBundles.mjs'
import { savedAt } from '../features/career/documentVersions.mjs'
import { tr } from '../store/locale'
import { tbConfirm } from '../design-system/components/tbConfirm.js'
import { deleteScopeText } from '../features/records/deleteNotice.mjs'

const props = defineProps({ projects: { type: Array, required: true }, maskCompany: Boolean })
const client = createCareerHistoryClient(apiRequest)
const history = ref([])
const status = ref('loading')
const busy = ref('')
const failedId = ref('')
// 지우기가 시간 초과했을 때의 안내. 지워졌을 수 있어 못 지웠다고 하지 않는다
const unknown = ref('')
const heading = ref(null)
const announce = ref('')
const groups = computed(() => historyGroups(history.value, { maskCompany: props.maskCompany, t: tr }))

// 늦게 온 응답이 새 목록을 덮지 않게 마지막 요청만 반영한다
let latest = 0
async function load() {
  const request = ++latest
  try {
    const result = (await client.list()) ?? []
    if (request === latest) { history.value = result; status.value = 'ready' }
    // 더 늦은 요청에 밀렸어도 지우기 결과 확인에는 쓸 수 있다
    return result
  } catch { if (request === latest) status.value = 'error' }
}
onMounted(load)
// 경력을 저장·삭제하면 다시 불러온다
watch(() => props.projects.map((p) => p.id + ':' + p.version).join(), load)
// 안내와 버튼이 '불러오는 중'으로 바뀌며 사라져 포커스가 문서로 떨어지므로 제목으로 옮긴다
function retry() { status.value = 'loading'; load(); return rescueFocus(document, heading.value, nextTick) }

async function purge(group, event) {
  const button = event.currentTarget
  const vars = { title: group.title }
  if (!(await tbConfirm({
    tone: 'destructive',
    title: tr('‘{title}’의 변경 이력을 모두 지울까요?', vars),
    description: (group.deleted ? tr('이미 지운 경력이라 이 이력이 그 내용의 마지막 기록이에요.') : tr('경력은 그대로 두고 이력만 지워져요.')) + ' ' + deleteScopeText('server'),
    confirmLabel: tr('이력 지우기'),
  }))) return
  busy.value = group.careerId; failedId.value = ''; announce.value = ''; unknown.value = ''
  const done = () => { announce.value = tr('‘{title}’의 변경 이력을 지웠어요.', vars) }
  let failed = await purgeFailed(group.careerId, {
    purge: async (id) => {
      try { await client.purge(id) } catch (error) { if (error.timeout) unknown.value = error.message; throw error }
      done()
    },
    reload: load,
  })
  if (unknown.value) {
    // 다시 읽어 없어졌으면 지워진 것이다
    const list = await load()
    if (list && !list.some((row) => row.careerId === group.careerId)) { failed = false; done() }
  }
  if (failed) failedId.value = group.careerId
  busy.value = ''
  await nextTick()
  // 누른 버튼은 비활성화되며 포커스를 잃는다. 실패하면 되돌리고, 지워졌거나 목록을 못 읽어 버튼이 없으면 제목으로 보낸다
  if (!failed || status.value === 'error') return heading.value?.focus()
  button.focus()
  button.parentElement?.scrollIntoView({ block: 'nearest' })
}
</script>

<template>
  <section class="card career-history" aria-labelledby="career-history-title">
    <h3 id="career-history-title" ref="heading" tabindex="-1">{{ tr('변경 이력') }}</h3>
    <p class="input-field-help">{{ tr('고치거나 지우기 전 내용을 경력마다 최근 20건까지 남겨요. 나만 볼 수 있어요.') }}</p>
    <p v-if="status === 'loading'" class="input-field-help" role="status">{{ tr('이력을 불러오는 중이에요.') }}</p>
    <div v-else-if="status === 'error'" class="history-failed" role="status">
      <!-- 다시 읽기까지 실패하면 목록이 숨으므로, 지워졌는지 모른다는 안내를 여기에 보인다 -->
      <p v-if="failedId && unknown" class="input-field-help" data-state="error" role="alert">{{ tr(unknown) }}</p>
      <p class="input-field-help" data-state="error">{{ tr('이력을 불러오지 못했어요. 연결을 확인하고 다시 시도해 주세요.') }}</p>
      <button type="button" class="button-secondary" @click="retry">{{ tr('다시 시도') }}</button>
    </div>
    <ul v-else-if="groups.length" class="history-list">
      <li v-for="group in groups" :key="group.careerId">
        <details>
          <summary>{{ group.title }} <span v-if="group.deleted" class="tag">{{ tr('삭제됨') }}</span> {{ tr('· {n}건', { n: group.entries.length }) }}</summary>
          <ol>
            <li v-for="entry in group.entries" :key="entry.version">
              <p><span class="figure">{{ savedAt(entry.changedAt) }}</span> {{ entry.action === 'deleted' ? tr('· 삭제') : tr('· 수정') }}</p>
              <dl v-if="entry.changes.length">
                <div v-for="change in entry.changes" :key="change.label">
                  <dt>{{ change.label }}</dt>
                  <dd v-if="isPair(entry.action, change)" class="history-pair">
                    <p><span class="history-side">{{ tr('이전') }}</span>{{ shown(change.before, tr) }}</p>
                    <p><span class="history-side">{{ tr('이후') }}</span>{{ shown(change.after, tr) }}</p>
                  </dd>
                  <dd v-else>{{ changeText(entry.action, change, tr) }}</dd>
                </div>
              </dl>
              <p v-else class="input-field-help">{{ tr('표시할 바뀐 내용이 없어요.') }}</p>
            </li>
          </ol>
          <div class="history-purge">
            <button type="button" class="button-text" :disabled="!!busy" :aria-busy="busy === group.careerId ? 'true' : undefined" :aria-label="tr('{name} 이력 지우기', { name: group.title })" @click="purge(group, $event)">{{ tr('이력 지우기') }}</button>
            <p v-if="failedId === group.careerId" class="input-field-help" data-state="error" role="alert">{{ unknown ? tr(unknown) : tr('이력을 지우지 못했어요. 잠시 뒤 다시 시도해 주세요.') }}</p>
          </div>
        </details>
      </li>
    </ul>
    <p v-else class="input-field-help">{{ tr('아직 이력이 없어요. 경력을 고치거나 지우면 이전 내용이 여기에 남아요.') }}</p>
    <p class="sr-only" role="status">{{ announce }}</p>
  </section>
</template>

<style scoped>
.career-history { display: grid; gap: var(--space-sm); margin-top: var(--space-lg); }
.career-history h3, .career-history p { margin: 0; }
.history-failed { display: grid; justify-items: start; gap: var(--space-sm); }
.history-failed button, .history-list button { min-height: 44px; }
.history-list, .history-list ol { margin: 0; padding: 0; list-style: none; }
.history-list > li { padding: var(--space-xs) 0; border-top: 1px solid var(--color-hairline); }
.history-list details { overflow-wrap: anywhere; }
/* compact의 --space-lg(9px)에서는 42px이라 누르는 높이를 따로 받친다 */
.history-list summary { min-height: 44px; padding-block: var(--space-lg); cursor: pointer; }
/* 80px: 화면 아래에 떠 있는 채팅 버튼에 안내가 가리지 않게 남기는 자리 */
.history-purge { display: grid; justify-items: start; scroll-margin-bottom: 80px; }
.history-list ol { display: grid; gap: var(--space-md); padding: 0 0 var(--space-sm) var(--space-lg); }
/* 이름표 칸은 줄마다 맞추되(subgrid) 영어 'Employment status'도 한 줄이 되게 내용 폭을 따른다 */
.history-list dl { display: grid; grid-template-columns: fit-content(10rem) minmax(0, 1fr); gap: var(--space-xs) var(--space-sm); margin: var(--space-xs) 0 0; }
.history-list dl div { display: grid; grid-column: 1 / -1; grid-template-columns: subgrid; }
.history-list dt { color: var(--color-muted); }
.history-list dd { margin: 0; white-space: pre-line; overflow-wrap: anywhere; }
/* 여러 줄 값: 이전·이후를 글자 라벨이 붙은 두 덩어리로 나눈다(색만으로 구분하지 않는다) */
.history-pair { display: grid; gap: var(--space-xs); }
.history-side { display: block; color: var(--color-muted); font-size: var(--type-caption-size); font-weight: 600; }
/* 좁은 화면(390px): 이름표를 값 위에 쌓아 값 칸이 패널 폭을 쓴다 */
@media (max-width: 600px) { .history-list dl { grid-template-columns: minmax(0, 1fr); } }
.figure { font-variant-numeric: tabular-nums; }
</style>
