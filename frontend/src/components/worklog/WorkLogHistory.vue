<script setup>
// 그 날 업무일지의 이전 내용(설계 11-1): 저장 시각 목록 → 내용 보기 → 되돌리기, 그리고 이 날의 이력 지우기.
import { nextTick, onMounted, ref } from 'vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { formatDate } from '../../features/i18n/locale.mjs'
import { bodyLocale, tr } from '../../store/locale'

const props = defineProps({ log: { type: Object, required: true } })
// 되돌리면 이 판이 사라지므로 저장과 그 뒤 포커스는 부모가 맡는다
const emit = defineEmits(['close', 'restore'])
const heading = ref(null), picked = ref(-1), busy = ref(false)
const time = (value) => formatDate(value, bodyLocale.value, { dateStyle: 'medium', timeStyle: 'short' })
onMounted(() => heading.value?.focus())
async function clear() {
  if (busy.value) return
  busy.value = true
  const cleared = await props.log.clearHistory()
  busy.value = false
  if (!cleared) return
  picked.value = -1
  void nextTick(() => heading.value?.focus())
}
</script>

<template>
  <section class="worklog-history" :aria-label="tr('이전 내용')">
    <div class="worklog-history-head">
      <h3 ref="heading" tabindex="-1">{{ tr('이전 내용') }}</h3>
      <TbButton variant="ghost" @click="emit('close')">{{ tr('닫기') }}</TbButton>
    </div>
    <TbStateView v-if="log.history.status === 'loading'" state="loading" :title="tr('이전 내용을 불러오는 중이에요')" />
    <TbStateView v-else-if="log.history.status === 'error'" state="error" :title="tr('이전 내용을 불러오지 못했어요')" :action="{ label: tr('다시 시도'), onClick: () => log.openHistory() }" />
    <p v-else-if="!log.history.rows.length" class="input-field-help">{{ tr('이전 내용이 없어요. 다시 저장할 때마다 바로 앞 내용이 여기에 남아요.') }}</p>
    <template v-else>
      <ul class="worklog-history-list">
        <li v-for="(row, index) in log.history.rows" :key="row.savedAt + index">
          <button type="button" class="worklog-history-time" :aria-expanded="picked === index ? 'true' : 'false'" @click="picked = picked === index ? -1 : index">{{ tr('{time} 저장', { time: time(row.savedAt) }) }}</button>
          <div v-if="picked === index" class="worklog-history-body">
            <dl><template v-for="[label, text] in log.describe(row.log)" :key="label"><template v-if="text"><dt>{{ tr(label) }}</dt><dd>{{ text }}</dd></template></template></dl>
            <TbButton variant="secondary" :loading="log.saving.state.status === 'saving'" :disabled="!!log.conflict || log.removing" :disabled-reason="log.removing ? tr('지우기가 끝나면 저장할 수 있어요.') : tr('위에서 남길 내용을 먼저 골라 주세요.')" @click="emit('restore', row.log)">{{ tr('이 내용으로 되돌리기') }}</TbButton>
          </div>
        </li>
      </ul>
      <p class="input-field-help">{{ tr('되돌려도 지금 내용은 이전 내용에 남아요. 날마다 최근 20개까지 보관해요.') }}</p>
      <TbButton variant="ghost" icon="trash" :loading="busy" @click="clear">{{ tr('이 날의 이력 지우기') }}</TbButton>
    </template>
    <p v-if="log.history.error" class="input-field-help" data-state="error" role="alert">{{ tr(log.history.error) }}</p>
  </section>
</template>

<style scoped>
.worklog-history { display: grid; gap: var(--sp-8); justify-items: start; padding-top: var(--sp-16); border-top: 1px solid var(--c-line); }
.worklog-history-head { display: flex; align-items: center; justify-content: space-between; width: 100%; }
.worklog-history h3 { margin: 0; font-size: var(--t-body-strong-size); line-height: var(--t-body-strong-line); font-weight: var(--t-body-strong-weight); }
.worklog-history-list { width: 100%; margin: 0; padding: 0; list-style: none; }
.worklog-history-list > li { border-bottom: 1px solid var(--c-line); }
.worklog-history-time { width: 100%; min-height: var(--hit-min); padding: 0; border: 0; background: transparent; color: var(--c-ink); font-size: var(--t-body-size); line-height: var(--t-body-line); text-align: left; text-decoration: underline; text-underline-offset: 3px; font-variant-numeric: tabular-nums; cursor: pointer; }
.worklog-history-time:focus-visible { outline: 2px solid var(--c-ink); outline-offset: 2px; }
.worklog-history-time[aria-expanded="true"] { font-weight: var(--t-body-strong-weight); }
.worklog-history-body { display: grid; gap: var(--sp-12); justify-items: start; padding: 0 0 var(--sp-16); }
.worklog-history-body dl { margin: 0; min-width: 0; }
.worklog-history-body dt { color: var(--c-muted); font-size: var(--t-caption-size); line-height: var(--t-caption-line); }
.worklog-history-body dd { margin: 0 0 var(--sp-8); overflow-wrap: anywhere; white-space: pre-line; }
</style>
