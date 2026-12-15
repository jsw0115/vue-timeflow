<script setup>
// 링크로 여는 공개 포트폴리오(Q-22). 로그인 없이 보이고, 고른 항목만 글자로 보인다. 링크 공개는 검색 수집을 막는다.
import { tr } from '../../store/locale'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { apiRequest } from '../../features/auth/apiRequest.js'
import { filledSections, safeLinks } from '../../features/career/portfolioItems.mjs'
import { unlockErrorText, unlockPublic } from '../../features/career/portfolioLinks.mjs'
import { attachmentLabel, publicDownloadErrorText } from '../../features/career/portfolioAttachments.mjs'
import { portfolioAttachmentClient } from '../../features/career/portfolioAttachmentClient'
import { formatBytes } from '../../features/attachments/attachmentClient.mjs'

const route = useRoute()
const items = ref([])
const status = ref('loading')
// 비밀번호가 걸린 링크(Q-39)는 항목 없이 protected만 온다. 비밀번호를 넣어 연다
const locked = ref(false)
const password = ref('')
const unlocking = ref(false)
const unlockMessage = ref('')
// 비밀번호 링크의 파일은 열 때 넣은 비밀번호를 POST 본문으로 보내야 받는다. 메모리에만 두고 주소·저장소·화면에는 쓰지 않는다
const isProtected = ref(false)
const unlockedPassword = ref('')
const busy = ref({})
const errors = ref({})
let alive = true
let robots = null

function setNoIndex(on) {
  if (on && !robots) { robots = document.createElement('meta'); robots.name = 'robots'; robots.content = 'noindex, nofollow'; document.head.appendChild(robots) }
  if (!on && robots) { robots.remove(); robots = null }
}
async function load() {
  const token = String(route.params.token ?? '')
  // 링크 공개인지 모르는 동안에는 먼저 검색 수집을 막아 둔다
  setNoIndex(true)
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) { status.value = 'missing'; return }
  try {
    const data = await apiRequest(`/api/public/portfolios/${token}`)
    items.value = data?.items ?? []
    isProtected.value = data?.protected === true
    locked.value = isProtected.value && !items.value.length
    setNoIndex(data?.scope !== 'public')
    status.value = 'ready'
  } catch (error) { status.value = error?.status === 404 ? 'missing' : 'error' }
}
async function unlock() {
  if (!password.value) return
  unlocking.value = true; unlockMessage.value = ''
  try {
    const data = await unlockPublic(apiRequest, String(route.params.token ?? ''), password.value)
    items.value = data?.items ?? []; locked.value = false; isProtected.value = true
    unlockedPassword.value = password.value; password.value = ''
  } catch (error) { unlockMessage.value = unlockErrorText(error) } finally { unlocking.value = false }
}
// 파일마다 한 번에 하나씩 받고, 실패는 그 줄 아래에 보인다
async function download(file) {
  if (busy.value[file.id]) return
  busy.value = { ...busy.value, [file.id]: true }
  errors.value = { ...errors.value, [file.id]: '' }
  try {
    const token = String(route.params.token ?? '')
    const blob = await portfolioAttachmentClient.downloadPublic(token, file.id, isProtected.value ? unlockedPassword.value : '')
    if (!alive) return
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = file.name
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (error) { if (alive) errors.value = { ...errors.value, [file.id]: publicDownloadErrorText(error, tr) } } finally { if (alive) busy.value = { ...busy.value, [file.id]: false } }
}
onMounted(load)
onBeforeUnmount(() => { alive = false; unlockedPassword.value = ''; setNoIndex(false) })
</script>

<template>
  <div class="public-portfolio">
    <h1>{{ tr('공개 포트폴리오') }}</h1>
    <p v-if="status === 'loading'" class="input-field-help" role="status">{{ tr('포트폴리오를 불러오는 중이에요.') }}</p>
    <div v-else-if="status === 'missing'" class="empty-state" role="status"><p>{{ tr('이 링크는 닫혔거나 기간이 지났어요. 링크를 보낸 사람에게 새 링크를 받아 주세요.') }}</p></div>
    <div v-else-if="status === 'error'" class="empty-state" role="alert"><p>{{ tr('포트폴리오를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요.') }}</p><button type="button" class="button-secondary" @click="load">{{ tr('다시 시도') }}</button></div>
    <form v-else-if="locked" class="card public-portfolio-lock" @submit.prevent="unlock">
      <p>{{ tr('이 포트폴리오는 비밀번호로 보호돼 있어요. 링크를 보낸 사람에게 받은 비밀번호를 넣어 주세요.') }}</p>
      <label>{{ tr('비밀번호') }}<input v-model="password" type="password" autocomplete="current-password" maxlength="100" :aria-invalid="unlockMessage ? 'true' : undefined" aria-describedby="public-portfolio-lock-help" /></label>
      <p id="public-portfolio-lock-help" class="input-field-help" :data-state="unlockMessage ? 'error' : undefined" :role="unlockMessage ? 'alert' : undefined">{{ unlockMessage ? tr(unlockMessage) : tr('열 번 틀리면 이 링크가 잠겨요.') }}</p>
      <button type="submit" class="primary" :disabled="!password || unlocking" :aria-busy="unlocking ? 'true' : undefined">{{ unlocking ? tr('확인하는 중') : tr('열기') }}</button>
    </form>
    <template v-else>
      <article v-for="(item, index) in items" :key="index" class="card public-portfolio-item">
        <h2>{{ item.title }}</h2>
        <p v-if="item.kind" class="tag">{{ tr(item.kind) }}</p>
        <!-- 구성 칸과 결과물 링크(PR-26). 서버가 공개 필드만 보낸다 -->
        <dl v-if="filledSections(item).length" class="public-portfolio-sections">
          <template v-for="sec in filledSections(item)" :key="sec.key"><dt>{{ tr(sec.label) }}</dt><dd class="public-portfolio-body">{{ sec.value }}</dd></template>
        </dl>
        <div v-if="safeLinks(item).length" class="public-portfolio-links">
          <h3>{{ tr('결과물') }}</h3>
          <ul><li v-for="link in safeLinks(item)" :key="link"><a :href="link" target="_blank" rel="noopener noreferrer nofollow">{{ link }}</a></li></ul>
        </div>
        <!-- 주인이 '공개 링크에 포함'으로 켠 파일만 서버가 보낸다 -->
        <div v-if="item.attachments?.length" class="public-portfolio-files">
          <h3>{{ tr('첨부 파일') }}</h3>
          <ul>
            <li v-for="file in item.attachments" :key="file.id">
              <div class="public-portfolio-file">
                <div class="public-portfolio-file-info">
                  <b>{{ file.name }}</b>
                  <span class="input-field-help">{{ attachmentLabel(file.mediaType, tr) }} · <span class="figure">{{ formatBytes(file.sizeBytes) }}</span></span>
                </div>
                <button type="button" class="button-secondary" :aria-label="tr('{name} 내려받기', { name: file.name })" :disabled="busy[file.id] ? true : undefined" :aria-busy="busy[file.id] ? 'true' : undefined" @click="download(file)">{{ busy[file.id] ? tr('받는 중…') : tr('내려받기') }}</button>
              </div>
              <p v-if="errors[file.id]" class="input-field-help" data-state="error" role="alert">{{ errors[file.id] }}</p>
            </li>
          </ul>
        </div>
      </article>
      <p v-if="!items.length" class="empty-state">{{ tr('공개된 항목이 없어요. 링크를 보낸 사람에게 다시 확인해 주세요.') }}</p>
    </template>
  </div>
</template>

<style scoped>
.public-portfolio { display: grid; align-content: start; gap: var(--space-xl); width: min(760px, 100%); margin: 0 auto; padding: var(--space-block) var(--space-xl); }
/* 전역 main > * 의 좌우 auto 여백이 격자 안에서 카드를 내용 폭으로 줄이므로 이 화면에서는 폭을 다 쓴다 */
.public-portfolio > * { width: 100%; }
.public-portfolio h1 { margin: 0; }
.public-portfolio-item { display: grid; align-content: start; gap: var(--space-sm); padding: var(--space-xxl); }
.public-portfolio-item h2, .public-portfolio-item p { margin: 0; }
.public-portfolio-item .tag { justify-self: start; }
.public-portfolio-body { white-space: pre-wrap; overflow-wrap: anywhere; }
.public-portfolio-sections { display: grid; gap: var(--space-xs); margin: 0; }
.public-portfolio-sections dt { margin-top: var(--space-md); color: var(--color-muted); font-size: var(--type-caption-size); font-weight: 600; }
.public-portfolio-sections dd { margin: 0; }
.public-portfolio-links h3 { margin: var(--space-md) 0 var(--space-xs); font-size: var(--type-body-sm-size); }
.public-portfolio-links ul { margin: 0; padding-left: var(--space-xl); }
.public-portfolio-links a { overflow-wrap: anywhere; }
.public-portfolio-files h3 { margin: var(--space-md) 0 var(--space-xs); font-size: var(--type-body-sm-size); }
.public-portfolio-files ul { display: grid; margin: 0; padding: 0; list-style: none; }
.public-portfolio-files li { display: grid; gap: var(--space-xs); padding: var(--space-sm) 0; border-top: 1px solid var(--color-hairline); }
.public-portfolio-file { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-sm) var(--space-md); }
.public-portfolio-file-info { display: grid; flex: 1 1 200px; gap: var(--space-xs); min-width: 0; overflow-wrap: anywhere; }
.public-portfolio-files :is(b, p) { overflow-wrap: anywhere; }
/* 공용 보조 버튼(42px)로는 모자라 누르는 높이를 44px로 받친다 */
.public-portfolio-files button.button-secondary { min-height: var(--input-height); }
.figure { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
.public-portfolio-lock { display: grid; gap: var(--space-md); padding: var(--space-xxl); }
.public-portfolio-lock p { margin: 0; }
.public-portfolio-lock label { display: grid; gap: var(--space-xs); font-weight: 600; }
.public-portfolio-lock button { justify-self: start; }
/* 좁은 화면에서는 본문 폭을 넓히려고 바깥·안쪽 여백을 줄인다 */
@media (max-width: 480px) { .public-portfolio { padding: var(--space-xl) var(--space-lg); } .public-portfolio-item { padding: var(--space-lg); } }
</style>
