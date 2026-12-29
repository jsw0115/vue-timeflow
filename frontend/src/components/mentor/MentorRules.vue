<script setup>
// 처음 글을 쓰기 전에 금지 행위에 동의받는다. 동의가 저장된 뒤에만 agreed를 알린다.
import { ref } from 'vue'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { createMentorClient, mentorErrorText } from '../../features/mentor/mentorClient.mjs'
import { RULES } from '../../features/mentor/mentorContent.mjs'
import { tr } from '../../store/locale'
import TbButton from '../../design-system/components/TbButton.vue'

const emit = defineEmits(['agreed'])
const client = createMentorClient({ request: apiRequest })
const sending = ref(false)
const failure = ref('')

async function agree() {
  if (sending.value) return
  sending.value = true
  failure.value = ''
  try {
    await client.agreeRules()
    emit('agreed')
  } catch (error) {
    failure.value = mentorErrorText(error)
  } finally {
    sending.value = false
  }
}
</script>

<template>
  <section class="card mnt-card">
    <h2>{{ tr('글쓰기 규칙') }}</h2>
    <p>{{ tr('아래 행동은 할 수 없어요. 동의하면 글을 쓸 수 있어요.') }}</p>
    <ul>
      <li v-for="rule in RULES" :key="rule">{{ tr(rule) }}</li>
    </ul>
    <p v-if="failure" class="mnt-error" role="alert">{{ tr(failure) }}</p>
    <TbButton :loading="sending" @click="agree">{{ tr('동의하고 글쓰기') }}</TbButton>
  </section>
</template>
