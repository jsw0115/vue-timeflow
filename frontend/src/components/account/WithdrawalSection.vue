<script setup>
// 회원 탈퇴를 신청하고 유예 30일 안에 취소한다(탈퇴 설계 4절). 비밀번호와 코드는 이 칸에만 있다가 보낸 뒤 비우고, 계정이 바뀌면 부모가 :key로 새로 만든다.
import { computed, nextTick, ref } from 'vue'
import { session } from '../../features/auth/session.js'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { createMentorClient } from '../../features/mentor/mentorClient.mjs'
import { accountTwoFactor, loadAccountTwoFactor } from '../../features/account/accountTwoFactor.mjs'
import { CODE_REFUSALS, codeBody, emptyCodeText } from '../../features/auth/twoFactor.mjs'
import TwoFactorField from '../../features/auth/TwoFactorField.vue'
import { cancelWithdrawal, closesText, loadWithdrawal, requestWithdrawal, withdrawal } from '../../features/account/withdrawal.mjs'
import { tbConfirm } from '../../design-system/components/tbConfirm.js'
import TbButton from '../../design-system/components/TbButton.vue'
import TbStateView from '../../design-system/components/TbStateView.vue'
import { tr } from '../../store/locale'

const password = ref('')
const failure = ref(null)
const cancelled = ref(false)
// 2단계 인증을 쓰는 계정만 코드를 받는다. 읽지 못했으면 칸 없이 보내고, 서버가 코드를 물으면 연다
const entry = ref({ recovery: false, text: '' })
const codeError = ref('')
const codeAsked = ref(false)
const codeEl = ref(null)
const needsCode = computed(() => codeAsked.value || accountTwoFactor.required)
const noteEl = ref(null)
const note = computed(() => {
  if (withdrawal.closesAt) return tr('탈퇴를 신청했어요. {date}에 계정이 닫혀요. 그 전까지 언제든 취소할 수 있어요.', { date: closesText({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) })
  return cancelled.value ? tr('탈퇴 신청을 취소했어요. 계정을 계속 쓸 수 있어요.') : ''
})
// 다른 기기에서 신청하거나 취소했을 수 있어 열 때마다 다시 읽는다
void loadWithdrawal()
void loadAccountTwoFactor()
// 선배 인증 중이거나 심사 중인 사람에게만 탈퇴가 선배 자격에 미치는 영향을 알린다. 읽지 못하면 알리지 않고 탈퇴는 그대로 할 수 있다
const verified = ref(false)
const pending = ref(false)
async function loadMentor() {
  if (!session.userId) return
  try {
    const me = await createMentorClient({ request: apiRequest }).me()
    verified.value = me?.state === 'verified'
    pending.value = !!me?.pending
  } catch { /* 앞에서 읽은 값을 둔다 */ }
}
void loadMentor()

async function request() {
  const typed = password.value
  const proof = needsCode.value ? codeBody(entry.value) : {}
  const owner = session.userId
  cancelled.value = false
  failure.value = typed ? null : { status: 400, message: '현재 비밀번호를 입력해주세요.' }
  codeError.value = proof ? '' : emptyCodeText(entry.value)
  if (!typed) return
  if (!proof) return focusCode()
  const agreed = await tbConfirm({ tone: 'destructive', title: tr('탈퇴를 신청할까요?'), description: tr('30일 뒤에 계정이 닫혀요. 그 전에는 이 화면에서 취소할 수 있어요.'), confirmLabel: tr('탈퇴 신청') })
  password.value = ''
  entry.value = { ...entry.value, text: '' }
  // 확인 창이 떠 있는 사이 계정이 바뀌었으면 앞 계정의 비밀번호와 코드를 보내지 않는다
  if (!agreed || session.userId !== owner) return
  const refused = await requestWithdrawal(typed, proof)
  if (refused && CODE_REFUSALS.includes(refused.message)) {
    codeAsked.value = true
    codeError.value = refused.message
    return focusCode()
  }
  failure.value = refused
  await focusNote()
}
async function focusCode() {
  await nextTick()
  codeEl.value?.focus()
}
async function cancel() {
  failure.value = await cancelWithdrawal()
  void loadMentor()
  cancelled.value = !failure.value && !withdrawal.closesAt
  await focusNote()
}
// 누른 단추가 사라지므로 포커스를 결과로 옮긴다. 실패하면 단추가 남아 있어 옮기지 않는다
async function focusNote() {
  await nextTick()
  if (!failure.value) noteEl.value?.focus()
}
</script>

<template>
  <section v-if="session.userId" class="withdrawal" aria-labelledby="withdrawal-title">
    <div id="withdrawal-title" class="section-label">{{ tr('회원 탈퇴') }}</div>
    <TbStateView v-if="withdrawal.status === 'error'" state="error" :title="tr('탈퇴 신청 상태를 불러오지 못했어요')" :action="{ label: tr('다시 시도'), onClick: loadWithdrawal }" />
    <TbStateView v-else-if="withdrawal.status !== 'ready'" state="loading" :title="tr('탈퇴 신청 상태를 불러오는 중이에요')" />
    <template v-else>
      <p v-if="note" ref="noteEl" class="withdrawal-note" role="status" tabindex="-1">{{ note }}</p>
      <template v-if="withdrawal.closesAt">
        <p v-if="failure" class="input-field-help withdrawal-error" data-state="error" role="alert">{{ tr(failure.message) }}</p>
        <p class="withdrawal-mentor">{{ tr('선배 메뉴에서는 유예 동안 내 선배 프로필과 팁이 다른 사람에게 바로 안 보이고, 이름을 밝힌 질문·답변·댓글은 이름 대신 (이용하지 않는 계정)으로 보여요. 새 팁과 답변은 쓸 수 없고, 탈퇴를 취소하면 돌아와요.') }}</p>
        <TbButton :loading="withdrawal.busy" @click="cancel">{{ withdrawal.busy ? tr('취소하는 중') : tr('탈퇴 취소') }}</TbButton>
      </template>
      <form v-else novalidate @submit.prevent="request">
        <ul class="withdrawal-facts">
          <li>{{ tr('신청하고 30일 동안은 계정을 계속 쓸 수 있고 언제든 취소할 수 있어요.') }}</li>
          <li>{{ tr('선배 메뉴에서는 유예 동안 내 선배 프로필과 팁이 다른 사람에게 바로 안 보이고, 이름을 밝힌 질문·답변·댓글은 이름 대신 (이용하지 않는 계정)으로 보여요. 새 팁과 답변은 쓸 수 없고, 탈퇴를 취소하면 돌아와요.') }}</li>
          <li v-if="verified">{{ tr('탈퇴를 취소하면 선배 자격도 돌아와요.') }}</li>
          <li v-if="pending">{{ tr('심사 중인 선배 신청은 취소되고 증빙은 지워져요. 탈퇴를 취소해도 신청은 돌아오지 않아요.') }}</li>
          <li>{{ tr('30일이 지나면 계정이 닫혀 로그인할 수 없고, 공개 링크도 닫혀요.') }}</li>
          <li>{{ tr('계정이 닫히면 5일 안에 계정과 기록, 파일, 커뮤니티에 쓴 글과 댓글을 지워요. 지운 자료는 되살릴 수 없어요.') }}</li>
          <li>{{ tr('자료를 지울 때 선배 프로필과 선배 메뉴에 쓴 글·답변·댓글도 지워요. 다른 사람의 답변이 달린 내 질문은 내용과 작성자를 비운 자리만 남아 답변이 계속 보여요. 내 팁과 답변 없는 질문에 다른 사람이 단 댓글도 함께 지워요.') }}</li>
          <li>{{ tr('보낸 채팅 메시지는 내용을 지우고 탈퇴한 사용자의 메시지로 바꿔요.') }}</li>
          <li>{{ tr('내가 만든 그룹·커뮤니티에 다른 사람이 있으면 그중 한 명이 새 방장이 돼요. 아무도 없으면 함께 지워요.') }}</li>
          <li>{{ tr('자료를 지우기 전에는 같은 이메일로 다시 가입할 수 없어요.') }}</li>
        </ul>
        <label class="input-field">{{ tr('현재 비밀번호') }}<input v-model="password" type="password" autocomplete="current-password" :aria-invalid="failure?.status === 400 ? 'true' : undefined" :aria-describedby="failure ? 'withdrawal-error' : undefined" /></label>
        <p v-if="failure" id="withdrawal-error" class="input-field-help withdrawal-error" data-state="error" role="alert">{{ tr(failure.message) }}</p>
        <div v-if="needsCode" class="withdrawal-code"><TwoFactorField ref="codeEl" v-model="entry" v-model:error="codeError" :busy="withdrawal.busy" @update:model-value="codeError = ''" /></div>
        <TbButton class="withdrawal-submit" type="submit" :loading="withdrawal.busy">{{ withdrawal.busy ? tr('신청하는 중') : tr('탈퇴 신청') }}</TbButton>
      </form>
    </template>
  </section>
</template>

<style scoped>
.withdrawal { margin-bottom: var(--sp-24); }
.withdrawal-note { margin: 0 0 var(--sp-12); }
.withdrawal-facts { display: grid; gap: var(--sp-4); margin: 0; padding-left: var(--sp-20); list-style: disc; color: var(--c-ink-2); font-size: var(--t-label-size); line-height: var(--t-label-line); }
/* 옛 설정 폼 규칙(.setting-content input)의 작은 글자·옅은 테두리를 이긴다. 본문 크기보다 작으면 iOS가 화면을 확대한다 */
.withdrawal .input-field input[type='password'] { padding: 0 var(--sp-16); border-color: var(--c-line-strong); border-radius: var(--r-6); font-size: var(--t-body-size); }
.withdrawal-mentor { margin: 0 0 var(--sp-12); color: var(--c-ink-2); font-size: var(--t-label-size); line-height: var(--t-label-line); }
.withdrawal-error { margin: var(--sp-8) 0; }
.withdrawal-code, .withdrawal-submit { margin-top: var(--sp-16); }
</style>
