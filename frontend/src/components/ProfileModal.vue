<script setup>
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import TbModal from '../design-system/components/TbModal.vue'
import TbButton from '../design-system/components/TbButton.vue'
import { listFocus } from '../composables/useOverlayFocus.js'
import { tr, unit } from '../store/locale'
import { profileModal, profileOf, closeProfile, blockFromProfile } from '../store/people'
import { tbConfirm } from '../design-system/components/tbConfirm.js'

/** 어느 화면에서든 이름 옆 ⓘ를 누르면 뜨는 공통 프로필 모달 */
const router = useRouter()
const p = computed(() => profileOf(profileModal.name))
// 보기 전용 창이라 화면이 바뀌면(뒤로 가기 포함) 닫는다(IMP-025)
const route = useRoute()
watch(() => route.path, () => { if (profileModal.open) closeProfile() })

// 차단하면 일정 참석자 후보에서 그 사람 줄이 빠진다. 열 때 ⓘ의 자리를 잡아 두고 닫은 뒤 다음 ⓘ로 간다
let restoreFocus = () => {}
watch(() => profileModal.open, (open) => { if (open) restoreFocus = listFocus('.picker-row .person-info', '.tb-modal') })
function close() {
  closeProfile()
  restoreFocus()
}

async function onBlock() {
  if (!(await tbConfirm({
    tone: p.value.blocked ? 'default' : 'destructive',
    title: p.value.blocked ? tr('{name}님의 차단을 해제할까요?', { name: p.value.name }) : tr('{name}님을 차단할까요?', { name: p.value.name }),
    description: p.value.blocked ? tr('예시 주소록에서만 바뀌고 서버에는 저장되지 않아요. 이미 빠진 그룹에는 돌아오지 않아요.') : tr('이 화면의 예시 주소록에서만 바뀌고 서버에는 저장되지 않아요. 상대가 내가 만든 모든 그룹에서 빠지고, 나중에 차단을 풀어도 그룹에는 돌아오지 않아요. 새로고침하면 처음 상태로 돌아가요.'),
    confirmLabel: p.value.blocked ? tr('차단 해제') : tr('차단하기'),
  }))) return
  if (!blockFromProfile(p.value.name)) window.alert(tr('주소록에 없는 사용자는 차단할 수 없어요.'))
}
function onChat() {
  closeProfile()
  router.push('/chat')
}

</script>

<template>
  <TbModal v-if="profileModal.open" :title="tr('프로필')" size="sm" @close="close">
    <div class="profile-head">
      <i class="profile-avatar">{{ p.name[0] }}</i>
      <div style="min-width: 0">
        <b class="profile-name">{{ p.name }}</b>
        <p style="margin: 2px 0 0">{{ p.intro || tr('소개가 없어요') }}</p>
      </div>
      <span v-if="p.blocked" class="badge danger">{{ tr('차단됨') }}</span>
    </div>

    <div class="metrics" style="--metric-cols: 2; margin: 16px 0">
      <article><span>{{ tr('연속 기록') }}</span><b class="figure">{{ p.streak }}<small>{{ unit('일', p.streak) }}</small></b></article>
      <article><span>{{ tr('가입') }}</span><b class="figure" style="font-size: 1.0625rem">{{ p.joined }}</b></article>
    </div>

    <div class="profile-rows">
      <div><span>{{ tr('관계') }}</span><b>{{ tr(p.relation) }}</b></div>
      <div><span>{{ tr('메일') }}</span><b>{{ p.email }}</b></div>
      <div>
        <span>{{ tr('함께한 그룹') }}</span>
        <b>
          <template v-if="p.groups.length"><span v-for="g in p.groups" :key="g" class="tag">{{ g }}</span></template>
          <template v-else>{{ tr('없음') }}</template>
        </b>
      </div>
    </div>

    <p class="form-note">{{ tr('업무·경력 기록은 프로필에 표시되지 않아요. 본인만 볼 수 있습니다.') }}</p>

    <template #footer>
      <TbButton variant="secondary" @click="close">{{ tr('취소') }}</TbButton>
      <!-- 자기 자신은 차단할 수 없고 자기에게 메시지를 보내지 않는다 -->
      <template v-if="p.relation !== '나'">
        <TbButton variant="ghost" @click="onBlock">{{ p.blocked ? tr('차단 해제') : tr('차단') }}</TbButton>
        <TbButton variant="primary" @click="onChat">{{ tr('메시지 보내기') }}</TbButton>
      </template>
    </template>
  </TbModal>
</template>
