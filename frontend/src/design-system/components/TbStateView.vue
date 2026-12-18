<script>
// 행동은 label과 함께 to(링크) 또는 onClick(버튼) 중 정확히 하나를 가진다. 둘 다·둘 다 없음은 그리지 않는다(props 검사와 템플릿이 함께 쓰려고 setup 밖에 둔다)
const valid = a => !!a && typeof a.label === 'string' && !!a.label && (a.to != null) !== (typeof a.onClick === 'function')
</script>

<script setup>
// 화면·목록·섹션의 로딩·빈·오류·로그인·연결 전·권한 없음 상태를 한 모양으로 보인다(COMPONENT_SPECIFICATION 12-1). 상태가 바뀌어도 포커스를 옮기지 않는다.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AppIcon from '../../components/icons/AppIcon.vue'
import TbButton from './TbButton.vue'
import { tr } from '../../store/locale'

const props = defineProps({
  state: { type: String, required: true, validator: v => ['loading', 'empty', 'error', 'login', 'unconnected', 'forbidden'].includes(v) },
  title: { type: String, default: undefined },
  body: { type: String, default: undefined },
  action: { type: Object, default: undefined, validator: valid },
  secondaryAction: { type: Object, default: undefined, validator: valid },
})

// 기본 문구는 명세 12-1 표 그대로다. 할 일 화면 예시라 다른 목록은 title(필요하면 body)을 넘긴다. 사전 검사가 읽도록 tr 호출을 문구마다 글자 그대로 쓴다
function defaultTitle(state) {
  if (state === 'loading') return tr('할 일을 불러오는 중이에요')
  if (state === 'empty') return tr('오늘 계획한 일이 없어요')
  if (state === 'error') return tr('할 일을 불러오지 못했어요')
  if (state === 'login') return tr('로그인하면 이 목록을 계정에 저장할 수 있어요')
  if (state === 'unconnected') return tr('아직 연결되지 않은 기능이에요')
  return tr('이 내용을 볼 수 있는 권한이 없어요')
}
function defaultBody(state) {
  if (state === 'empty') return tr('시간을 정해 두면 실제 기록과 나란히 볼 수 있어요')
  if (state === 'error') return tr('연결을 확인한 뒤 다시 시도해 주세요. 지금까지 쓴 내용은 그대로 있어요')
  if (state === 'unconnected') return tr('준비되면 이 화면에서 바로 쓸 수 있어요')
  return undefined
}
const heading = computed(() => props.title ?? defaultTitle(props.state))
// 제목을 직접 주면 그 화면에 맞지 않을 수 있는 기본 본문을 붙이지 않는다
const text = computed(() => props.body ?? (props.title ? undefined : defaultBody(props.state)))
const ICON = { error: 'alert', login: 'user', unconnected: 'info', forbidden: 'lock' }

// 로딩: 0 = 아무것도 없음, 1 = 400ms 뒤 자리 막대 + 화면 읽기 글자, 2 = 1초 뒤 보이는 글자. 타이머는 마운트 뒤에만 건다(SSR에서는 빈 상태)
const phase = ref(0)
let timers = []
function clear() { timers.forEach(clearTimeout); timers = [] }
function arm() {
  clear()
  phase.value = 0
  if (props.state !== 'loading') return
  timers = [setTimeout(() => { phase.value = 1 }, 400), setTimeout(() => { phase.value = 2 }, 1000)]
}
onMounted(arm)
watch(() => props.state, arm)
onBeforeUnmount(clear)
</script>

<template>
  <div class="tb-state" :role="state === 'error' ? 'alert' : 'status'" :data-state="state">
    <template v-if="state === 'loading'">
      <template v-if="phase > 0">
        <div class="tb-state-bars" aria-hidden="true"><span></span><span></span><span></span></div>
        <p :class="phase > 1 ? 'tb-state-title' : 'sr-only'">{{ heading }}</p>
      </template>
    </template>
    <template v-else>
      <!-- 처음 빈 상태의 눈금 모티프(15분 짧은 눈금, 정시 긴 눈금) -->
      <svg v-if="state === 'empty'" class="tb-state-art" viewBox="0 0 48 48" width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true" focusable="false">
        <path d="M6 32h36M6 18v14M16 27v5M24 23v9M32 27v5M42 18v14" />
      </svg>
      <AppIcon v-else :name="ICON[state]" :size="24" class="tb-state-icon" />
      <p class="tb-state-title">{{ heading }}</p>
      <p v-if="text" class="tb-state-body">{{ text }}</p>
      <div v-if="valid(action) || valid(secondaryAction)" class="tb-state-actions">
        <TbButton v-if="valid(action)" :variant="state === 'empty' ? 'primary' : 'secondary'" :to="action.to" @click="action.onClick">{{ action.label }}</TbButton>
        <TbButton v-if="valid(secondaryAction)" variant="secondary" :to="secondaryAction.to" @click="secondaryAction.onClick">{{ secondaryAction.label }}</TbButton>
      </div>
    </template>
  </div>
</template>

<style>
/* 반짝임·회전 없이 정적이라 동작 줄이기 설정에서도 그대로다(DESIGN.md Motion) */
.tb-state {
  display: grid;
  justify-items: center;
  gap: var(--sp-8);
  padding: var(--sp-48) var(--sp-16);
  color: var(--c-ink);
  text-align: center;
}
.tb-state[data-state="loading"] { justify-items: stretch; padding: var(--sp-16) 0; text-align: start; }
.tb-state-art, .tb-state-icon { color: var(--c-muted); }
.tb-state-title { margin: 0; max-width: 38em; font-size: var(--t-body-strong-size); line-height: var(--t-body-strong-line); font-weight: var(--t-body-strong-weight); overflow-wrap: anywhere; word-break: keep-all; }
.tb-state-body { margin: 0; max-width: 38em; color: var(--c-muted); font-size: var(--t-label-size); line-height: var(--t-label-line); overflow-wrap: anywhere; word-break: keep-all; }
.tb-state-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--sp-8); margin-top: var(--sp-8); }
.tb-state-bars { display: grid; gap: var(--sp-12); }
.tb-state-bars > span { display: block; height: var(--sp-16); border-radius: var(--r-4); background: var(--c-surface-sunken); }
.tb-state-bars > span:nth-child(2) { width: 80%; }
.tb-state-bars > span:nth-child(3) { width: 60%; }
[data-theme="contrast"] .tb-state-bars > span { border: 1px solid var(--c-line-strong); }
</style>
