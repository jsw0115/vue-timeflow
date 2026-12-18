<script setup>
// 화면 전체에 걸린 사실을 본문 맨 위에 알리는 띠(COMPONENT_SPECIFICATION 11-2). local·demo·offline·unconnected는 데이터 출처·저장 위치를 사실대로 알리는 기본 문구를 갖는다(P7).
import { computed } from 'vue'
import AppIcon from '../../components/icons/AppIcon.vue'
import TbIconButton from './TbIconButton.vue'
import { tr } from '../../store/locale'

const props = defineProps({
  tone: { type: String, required: true, validator: v => ['info', 'success', 'warning', 'danger', 'local', 'demo', 'offline', 'unconnected'].includes(v) },
  title: { type: String, default: undefined },
  dismissible: { type: Boolean, default: false },
})
const emit = defineEmits(['dismiss'])
// 톤마다 모양이 다른 아이콘. 오류는 원 + 느낌표(alert)다
const ICON = { info: 'info', success: 'success', warning: 'warning', danger: 'alert', local: 'device', demo: 'info', offline: 'cloudOff', unconnected: 'info' }
// 명세 11-2 표에서 닫을 수 있는 톤만 닫기를 보인다. 시연·연결 전·오류 안내는 사용자가 지워 사실을 가리지 못하게 한다
const canDismiss = computed(() => props.dismissible && ['info', 'success', 'local'].includes(props.tone))
const dismiss = () => emit('dismiss')
// 처음 그려질 때 낭독하지 않는 페이지 내용이다(COMPONENT_SPECIFICATION 11-2). role="status"는 앱 셸 공용 알림 영역 하나뿐이라(DESIGN.md 4장) 오류(danger)만 alert다
</script>

<template>
  <div class="tb-banner" :data-tone="tone" :role="tone === 'danger' ? 'alert' : undefined">
    <AppIcon :name="ICON[tone]" class="tb-banner-icon" />
    <div class="tb-banner-body">
      <p v-if="title" class="tb-banner-title">{{ title }}</p>
      <p class="tb-banner-text">
        <slot>
          <template v-if="tone === 'demo'">{{ tr('예시 데이터예요. 실제 기록이 아니에요') }}</template>
          <template v-else-if="tone === 'local'">{{ tr('이 브라우저에만 저장돼요. 로그인하면 계정에 저장해 다른 기기에서도 볼 수 있어요.') }}</template>
          <template v-else-if="tone === 'unconnected'">{{ tr('아직 연결되지 않은 기능이에요. 화면은 볼 수 있지만 실행하면 결과가 나오지 않아요') }}</template>
          <template v-else-if="tone === 'offline'">{{ tr('연결이 끊겼어요') }}</template>
        </slot>
      </p>
      <div v-if="$slots.action" class="tb-banner-action"><slot name="action" /></div>
    </div>
    <TbIconButton v-if="canDismiss" class="tb-banner-close" icon="close" :label="tr('닫기')" @click="dismiss" />
  </div>
</template>

<style>
.tb-banner {
  display: flex;
  align-items: flex-start;
  gap: var(--sp-12);
  padding: var(--sp-12) var(--sp-16);
  border: 1px solid var(--c-line-strong);
  border-radius: var(--r-10);
  background: var(--c-surface);
  color: var(--c-ink);
  font-size: var(--t-body-size);
  line-height: var(--t-body-line);
}
.tb-banner-icon { flex: none; margin-top: var(--sp-2); color: var(--c-muted); }
.tb-banner-body { flex: 1 1 auto; min-width: 0; display: grid; gap: var(--sp-4); }
.tb-banner-title { margin: 0; font-weight: var(--t-body-strong-weight); }
.tb-banner-text { margin: 0; overflow-wrap: anywhere; word-break: keep-all; }
.tb-banner-text:empty { display: none; }
.tb-banner-action { display: flex; flex-wrap: wrap; gap: var(--sp-8); }
/* ghost 행동은 안쪽 여백만큼 당겨 글자 시작선에 맞춘다(눌림 영역은 그대로) */
.tb-banner-action > .tb-button[data-variant="ghost"]:first-child { margin-left: calc(var(--sp-16) * -1); }
/* 닫기는 44px 눌림 영역 그대로 두고 띠 안쪽 여백만큼 바깥으로 당겨 높이를 늘리지 않는다 */
.tb-banner-close { margin: calc(var(--sp-12) * -1) calc(var(--sp-12) * -1) calc(var(--sp-12) * -1) 0; }
/* 테두리와 아이콘만 의미 색이다. 글자는 늘 ink. local·unconnected는 저장 위치·연결 상태라 중립 선(line-strong) */
.tb-banner[data-tone="info"], .tb-banner[data-tone="demo"] { border-color: var(--c-info); }
.tb-banner[data-tone="info"] .tb-banner-icon, .tb-banner[data-tone="demo"] .tb-banner-icon { color: var(--c-info); }
.tb-banner[data-tone="success"] { border-color: var(--c-success); }
.tb-banner[data-tone="success"] .tb-banner-icon { color: var(--c-success); }
.tb-banner[data-tone="warning"], .tb-banner[data-tone="offline"] { border-color: var(--c-warning); }
.tb-banner[data-tone="warning"] .tb-banner-icon, .tb-banner[data-tone="offline"] .tb-banner-icon { color: var(--c-warning); }
.tb-banner[data-tone="danger"] { border-color: var(--c-danger); }
.tb-banner[data-tone="danger"] .tb-banner-icon { color: var(--c-danger); }
</style>
