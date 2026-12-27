<script setup>
// 마감 알림 시점(Q-32)과 루틴 알림 켜고 끄기(PR-09). 로그인 계정 설정에 바로 저장한다. 알림은 앱·알림함을 열 때 서버가 만든다. 메일·메신저 발송은 아직 연결 전이다.
import { tr } from '../store/locale'
import { computed, onMounted, ref } from 'vue'
import { apiRequest } from '../features/auth/apiRequest.js'
import { LEAD_DAYS, LEAD_MINUTES, createDueSettings } from '../features/notifications/dueSettings.mjs'

const client = createDueSettings({ request: apiRequest })
const form = ref({ enabled: true, leadMinutes: 60, leadDays: null, routineEnabled: true })
const status = ref('loading')
// 처음 읽기에 실패하면 기본값이 저장된 값처럼 보이므로 컨트롤을 막는다. 읽은 뒤의 저장 실패는 이전 값으로 되돌리기만 한다
const loaded = ref(false)
const locked = computed(() => status.value === 'loading' || !loaded.value)
const message = ref('')
onMounted(async () => {
  try { form.value = await client.load(); loaded.value = true; status.value = 'ready' } catch { status.value = 'error'; message.value = '마감 알림 설정을 불러오지 못했어요.' }
})
// unsure는 시간 초과해 반영됐는지 아직 모르는 저장의 안내다. 서버 값을 다시 읽거나 뒤 저장이 성공하면 비운다
// confirmed는 성공한 저장, finished는 끝난 저장의 가장 큰 번호다
let saves = 0, confirmed = 0, finished = 0, unsure = ''
async function save(patch) {
  const mine = ++saves
  const before = form.value
  form.value = { ...form.value, ...patch }
  status.value = 'saving'; message.value = ''
  try {
    form.value = await client.save(patch)
    confirmed = Math.max(confirmed, mine); finished = Math.max(finished, mine)
    unsure = ''; status.value = 'saved'; message.value = '저장했어요.'
  } catch (error) {
    finished = Math.max(finished, mine)
    if (error?.timeout) {
      // 뒤 저장이 성공했으면 그 응답이 서버 값이다. 아직 기다리는 중이면 그 결과가 정한다
      if (mine < confirmed) return
      unsure = error.message
      if (finished < saves) return
    }
    form.value = before; status.value = 'error'
    if (unsure) {
      message.value = unsure
      // 저장됐을 수 있어 서버 값을 다시 읽어 보인다. 못 읽으면 이전 값을 두고, 그 사이 다시 골랐으면 버린다
      const at = saves, latest = await client.load().catch(() => null)
      if (latest && at === saves) { form.value = latest; unsure = '' }
      return
    }
    message.value = error?.status === 409 ? '다른 기기에서 설정이 바뀌었어요. 화면을 새로 고친 뒤 다시 바꿔 주세요.' : '저장하지 못했어요. 이전 설정을 유지했어요.'
  }
}
</script>

<template>
  <div class="due-settings">
    <div class="section-label">{{ tr('마감 알림') }}</div>
    <label class="task due-toggle">
      <input type="checkbox" :checked="form.enabled" :disabled="locked" @change="save({ enabled: $event.target.checked })" />
      <span><b>{{ tr('할 일·지원 마감·D-Day 알림 받기') }}</b><small>{{ tr('알림은 앱이나 알림함을 열 때 만들어져요.') }}</small></span>
    </label>
    <div v-if="form.enabled" class="form-row due-selects">
      <label>{{ tr('할 일 마감') }}<select :value="form.leadMinutes" :disabled="locked" @change="save({ leadMinutes: Number($event.target.value) })"><option v-for="o in LEAD_MINUTES" :key="o.value" :value="o.value">{{ tr(o.label) }}</option></select></label>
      <label>{{ tr('지원 마감·면접') }}<select :value="form.leadDays ?? ''" :disabled="locked" @change="save({ leadDays: $event.target.value === '' ? null : Number($event.target.value) })"><option value="">{{ tr('커리어 목표에 따라') }}</option><option v-for="o in LEAD_DAYS" :key="o.value" :value="o.value">{{ tr(o.label) }}</option></select></label>
    </div>
    <p class="form-note">{{ tr('시각이 없는 할 일은 그날 하루가 시작될 때 알려요. D-Day는 D-Day마다 고른 시점에 알려요. 지원 일정은 커리어 목표가 취업·이직 준비면 3일 전, 그 밖에는 하루 전에 알려요. 메일·메신저로 받는 마감 알림은 발송 서비스를 연결한 뒤 켤 수 있어요(준비 중).') }}</p>
    <div class="section-label">{{ tr('루틴 알림') }}</div>
    <label class="task due-toggle">
      <input type="checkbox" :checked="form.routineEnabled" :disabled="locked" @change="save({ routineEnabled: $event.target.checked })" />
      <span><b>{{ tr('루틴 알림을 알림함에 받기') }}</b><small>{{ tr('알림함에만 보여요. 아래 푸시·이메일·카카오톡은 아직 이 채널로는 보내지 않아요.') }}</small></span>
    </label>
    <p v-if="message" class="input-field-help" role="status" :data-state="status === 'error' ? 'error' : status === 'saved' ? 'success' : undefined">{{ tr(message) }}</p>
  </div>
</template>

<style scoped>
.due-settings { display: grid; gap: var(--space-sm); margin-bottom: var(--space-xl); }
.due-toggle { display: inline-flex; margin: 0; border: 0; }
.due-toggle span { flex: 1; }
.due-selects { margin: 0; }
.due-settings p { margin: 0; }
@media (max-width: 480px) { .due-selects { flex-direction: column; } }
</style>
