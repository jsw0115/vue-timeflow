<script setup>
// 내 계정의 2단계 인증이 켜졌는지 보이고, 켜기·앱 바꾸기·복구 코드 다시 받기·끄기 창을 연다(DEC-270). 읽지 못했으면 꺼짐이라고 하지 않는다. 계정이 바뀌면 부모가 :key로 새로 만든다. 창은 로그인이 끝나도 안내를 남길 수 있게 구역 밖에 둔다.
import { computed, nextTick, ref, watch } from 'vue'
import { session } from '../../features/auth/session.js'
import { accountTwoFactor, loadAccountTwoFactor } from '../../features/account/accountTwoFactor.mjs'
import { LOW_RECOVERY } from '../../features/auth/twoFactor.mjs'
import TwoFactorDialog from './TwoFactorDialog.vue'
import TbBadge from '../../design-system/components/TbBadge.vue'
import TbButton from '../../design-system/components/TbButton.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { tr } from '../../store/locale'

const emit = defineEmits(['hold'])
const mode = ref('')
const note = ref('')
const titleEl = ref(null)
// 키가 없는 서버에서는 앱 코드를 확인할 수 없어 켜기·바꾸기·복구 코드 다시 받기가 되지 않는다. 끄기는 복구 코드로 할 수 있다
const noKey = computed(() => !accountTwoFactor.available)
const reason = computed(() => (noKey.value ? 'two-factor-no-key' : undefined))
void loadAccountTwoFactor()
// 안내를 남긴 채 같은 계정이 다시 로그인하면 이 구역이 그대로라 여기서 새로 읽는다
watch(() => session.userId, (id) => { if (id) void loadAccountTwoFactor() })

function open(next) {
  note.value = ''
  mode.value = next
}
async function closed(text) {
  mode.value = ''
  note.value = text
  await nextTick()
  // 창이 연 단추로 포커스를 돌려준다. 켜기·끄기로 그 단추가 사라졌으면 제목이 받는다
  if (document.activeElement === document.body) (titleEl.value ?? document.getElementById('main-content'))?.focus()
  emit('hold', '')
}
</script>

<template>
  <section v-if="session.userId" class="two-factor" aria-labelledby="two-factor-title">
    <div class="two-factor-head">
      <div id="two-factor-title" ref="titleEl" class="section-label" tabindex="-1">{{ tr('2단계 인증') }}</div>
      <TbBadge v-if="accountTwoFactor.status === 'ready' && !accountTwoFactor.managedByAdmin" variant="status" :tone="accountTwoFactor.enrolled ? 'success' : 'neutral'" :label="accountTwoFactor.enrolled ? tr('켜짐') : tr('꺼짐')" />
    </div>
    <TbStateView v-if="accountTwoFactor.status === 'error'" state="error" :title="tr('2단계 인증 상태를 불러오지 못했어요')" :action="{ label: tr('다시 시도'), onClick: loadAccountTwoFactor }" />
    <TbStateView v-else-if="accountTwoFactor.status !== 'ready'" state="loading" :title="tr('2단계 인증 상태를 불러오는 중이에요')" />
    <p v-else-if="accountTwoFactor.managedByAdmin">{{ tr('관리자 계정은 관리자 화면에서 관리해요.') }}</p>
    <template v-else>
      <p>{{ tr('로그인할 때 인증 앱의 코드를 한 번 더 확인해요.') }}</p>
      <p v-if="accountTwoFactor.enrolled && accountTwoFactor.recoveryLeft > LOW_RECOVERY">{{ tr('남은 복구 코드') }} <b class="num">{{ tr('{n}개', { n: accountTwoFactor.recoveryLeft }) }}</b></p>
      <p v-else-if="accountTwoFactor.enrolled" class="two-factor-warning">{{ tr('복구 코드가 {n}개 남았어요. 새로 받아 두세요.', { n: accountTwoFactor.recoveryLeft }) }}</p>
      <p v-if="accountTwoFactor.locked" class="two-factor-warning">{{ tr('코드를 여러 번 틀려 15분 동안 막았어요. 복구 코드는 쓸 수 있어요') }}</p>
      <p v-if="noKey" id="two-factor-no-key">{{ tr('이 서버에서는 인증 앱을 등록할 수 없어요.') }}</p>
      <div v-if="accountTwoFactor.enrolled" class="two-factor-actions">
        <TbButton :disabled="noKey || accountTwoFactor.busy" :aria-describedby="reason" @click="open('app')">{{ tr('인증 앱 바꾸기') }}</TbButton>
        <TbButton :disabled="noKey || accountTwoFactor.busy" :aria-describedby="reason" @click="open('codes')">{{ tr('복구 코드 다시 받기') }}</TbButton>
        <TbButton variant="ghost" :disabled="accountTwoFactor.busy" @click="open('off')">{{ tr('2단계 인증 끄기') }}</TbButton>
      </div>
      <div v-else class="two-factor-actions">
        <TbButton variant="primary" :disabled="noKey || accountTwoFactor.busy" :aria-describedby="reason" @click="open('on')">{{ tr('켜기') }}</TbButton>
      </div>
    </template>
    <p class="two-factor-result" role="status">{{ tr(note) }}</p>
  </section>
  <TwoFactorDialog v-if="mode" :mode="mode" @close="closed" @hold="emit('hold', $event)" />
</template>

<style scoped>
.two-factor { margin-bottom: var(--sp-24); }
.two-factor-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--sp-4) var(--sp-8); }
.two-factor p { margin: 0 0 var(--sp-8); color: var(--c-muted); font-size: var(--t-label-size); line-height: var(--t-label-line); }
.two-factor p.two-factor-warning { color: var(--c-ink); font-weight: var(--t-body-strong-weight); }
.two-factor-actions { display: flex; flex-wrap: wrap; gap: var(--sp-8); margin-top: var(--sp-12); }
.two-factor p.two-factor-result { margin: 0; }
.two-factor p.two-factor-result:not(:empty) { margin-top: var(--sp-8); }
@media (max-width: 599.98px) { .two-factor-actions { flex-direction: column; } .two-factor-actions .tb-button { width: 100%; } }
</style>
