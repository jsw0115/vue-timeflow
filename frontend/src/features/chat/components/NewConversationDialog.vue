<script setup>
import { tr } from '../../../store/locale'
import { computed, ref } from 'vue'
import TbModal from '../../../design-system/components/TbModal.vue'
import TbButton from '../../../design-system/components/TbButton.vue'
import { chatApi } from '../api/chatApi'
import { isChatPreview } from '../model/chatIdentity'
const emit = defineEmits(['close', 'created'])
const email = ref(''), people = ref([]), kind = ref('DM'), name = ref(''), busy = ref(''), error = ref('')
// 만드는 중에만 닫기와 입력을 막는다. 찾기는 읽기라 닫아도 남는 것이 없다
const locked = computed(() => busy.value === 'create')
function close() {
  if (busy.value !== 'create') emit('close')
}
async function find() {
  if (!email.value.trim() || busy.value) return
  busy.value = 'find'; error.value = ''
  try {
    const person = await chatApi.person(email.value.trim())
    if (people.value.some(item => item.id === person.id)) { error.value = tr('이미 선택한 참여자예요.'); return }
    if (kind.value === 'DM') people.value = [person]
    else if (people.value.length < 19) people.value.push(person)
    else { error.value = tr('그룹은 나를 포함해 20명까지 참여할 수 있어요.'); return }
    email.value = ''
  } catch (err) { error.value = err.message }
  finally { busy.value = '' }
}
async function create() {
  if (!people.value.length || busy.value) return
  busy.value = 'create'; error.value = ''
  try { emit('created', await chatApi.create({ kind: kind.value, name: name.value.trim() || null, memberIds: people.value.map(person => person.id) })) }
  catch (err) { error.value = err.message }
  finally { busy.value = '' }
}
</script>
<template>
  <TbModal :title="tr('새 대화')" size="sm" :locked="locked" :dirty="!locked && !!(people.length || email.trim() || (kind === 'GROUP' && name.trim()))" @close="close">
    <div class="chat-new">
      <p>{{ tr('함께 계획을 나누고, 서로의 하루를 응원해요.') }}</p>
      <label class="input-field">{{ tr('대화 유형') }}<select v-model="kind" @change="people = []"><option value="DM">{{ tr('개인 대화') }}</option><option value="GROUP">{{ tr('그룹 대화') }}</option></select></label>
      <label v-if="kind === 'GROUP'" class="input-field">{{ tr('그룹 이름') }}<input v-model="name" maxlength="80" :placeholder="tr('예: 목요일 회고 모임')" /></label>
      <form @submit.prevent="find">
        <label class="input-field" for="chat-person-email">{{ tr('상대의 가입 이메일') }}</label>
        <div class="chat-person-search"><input id="chat-person-email" v-model="email" type="email" autocomplete="off" placeholder="name@example.com" required /><button :disabled="!!busy">{{ tr('찾기') }}</button></div>
      </form>
      <ul class="chat-picked" :aria-label="tr('선택한 참여자')"><li v-for="person in people" :key="person.id"><span>{{ person.nickname }}</span><button :aria-label="tr('{name} 선택 취소', { name: person.nickname })" @click="people = people.filter(item => item.id !== person.id)">×</button></li></ul>
      <p v-if="isChatPreview" class="chat-note">{{ tr('샘플 참여자: seoyeon@example.test · minjun@example.test. 미리보기에서 나눈 대화는 새로고침하면 초기화돼요.') }}</p>
      <p v-else class="chat-note">{{ tr('정확한 가입 이메일로 찾을 수 있어요. 선택한 사용자가 바로 대화에 참여합니다.') }}</p>
      <p v-if="error" role="alert">{{ tr(error) }}</p>
    </div>

    <template #footer>
      <TbButton variant="secondary" :disabled="locked" @click="close">{{ tr('취소') }}</TbButton>
      <TbButton variant="primary" :disabled="busy === 'find' || !people.length || (kind === 'GROUP' && !name.trim())" :loading="locked" @click="create">{{ busy ? tr('확인하는 중…') : tr('대화 시작하기') }}</TbButton>
    </template>
  </TbModal>
</template>
<style scoped>
.chat-new .input-field + .input-field { margin-top: 0; }
</style>
