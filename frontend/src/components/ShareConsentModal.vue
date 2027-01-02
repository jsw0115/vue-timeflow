<script setup>
import { tr } from '../store/locale'
import { ref } from 'vue'
import TbButton from '../design-system/components/TbButton.vue'
import TbModal from '../design-system/components/TbModal.vue'
import { radioKeys } from '../utils/radioKeys.mjs'
import { giveConsent, startShare, mediaState } from '../store/mediaShare'

const emit = defineEmits(['close', 'started'])
const agreeShare = ref(false)
const agreeRecord = ref(false)
const kind = ref('screen')

async function proceed() {
  if (!agreeShare.value) return
  giveConsent()
  const ok = await startShare(kind.value)
  if (ok) {
    emit('started', { kind: kind.value, allowRecording: agreeRecord.value })
    emit('close')
  }
}
</script>

<template>
  <TbModal :title="tr('내 화면 녹화 동의')" @close="$emit('close')">
    <p class="form-note" style="margin: 0 0 12px">
      {{ tr('내 화면이나 캠을 이 기기에서 미리 보고 녹화할 수 있어요. 동의한 뒤 브라우저 권한 창에서 대상을 직접 고릅니다.') }}
    </p>

    <div class="section-label">{{ tr('미리 볼 대상') }}</div>
    <div class="filter" role="radiogroup" :aria-label="tr('미리 볼 대상')" @keydown="radioKeys" style="width: fit-content; margin-top: 6px">
      <button type="button" role="radio" :class="{ selected: kind === 'screen' }" :aria-checked="kind === 'screen'" :tabindex="kind === 'screen' ? 0 : -1" @click="kind = 'screen'">{{ tr('화면') }}</button>
      <button type="button" role="radio" :class="{ selected: kind === 'camera' }" :aria-checked="kind === 'camera'" :tabindex="kind === 'camera' ? 0 : -1" @click="kind = 'camera'">{{ tr('캠') }}</button>
    </div>

    <div class="callout" style="margin-top: 16px">
      <b>{{ tr('녹화되는 범위를 확인해 주세요') }}</b>
      <p>{{ tr('영상은 이 기기 밖으로 보내지 않아요. 녹화에 알림 팝업이나 다른 창이 담길 수 있으니 민감한 창을 닫아 주세요.') }}</p>
    </div>

    <label class="task" style="border: 0"><input type="checkbox" v-model="agreeShare" /><span style="flex: 1"><b>{{ tr('화면·캠 사용에 동의합니다') }}</b><small>{{ tr('동의해야 미리 보기를 시작해요(필수)') }}</small></span></label>
    <label class="task" style="border: 0"><input type="checkbox" v-model="agreeRecord" /><span style="flex: 1"><b>{{ tr('녹화에 동의합니다') }}</b><small>{{ tr('녹화본은 내 기기에만 저장되고, 원할 때 파일로 내려받을 수 있어요 (선택)') }}</small></span></label>

    <p v-if="mediaState.error" style="color: var(--color-status-danger); font-weight: 600; margin-top: 8px">{{ tr(mediaState.error) }}</p>

    <template #footer>
      <TbButton variant="secondary" @click="$emit('close')">{{ tr('취소') }}</TbButton>
      <TbButton variant="primary" :disabled="!agreeShare" @click="proceed">{{ tr('동의하고 미리 보기 시작') }}</TbButton>
    </template>
  </TbModal>
</template>
