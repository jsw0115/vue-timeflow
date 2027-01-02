<script setup>
// 계정 포트폴리오의 공개 링크 관리(Q-22). 고른 항목만 열고, 링크 공개 주소는 만든 직후 한 번만 보인다.
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { apiRequest } from '../features/auth/apiRequest.js'
import { inApp, onDesktop } from '../features/auth/session.js'
import { tr } from '../store/locale'
import { DEFAULT_LINK_DAYS, LINK_DAYS, PASSWORD_MAX, PASSWORD_MIN, SCOPES, appPublicUrl, createPortfolioLinkClient, expiryText, linkErrorText, liveItemIds, publicPagePath, scopeLabel } from '../features/career/portfolioLinks.mjs'
import { bundleItems, createBundlePick } from '../features/career/portfolioBundles.mjs'
import { publishable, teamStatusText } from '../features/career/portfolioItems.mjs'
import { portfolioStore } from '../store/career'

const props = defineProps({ items: { type: Array, default: () => [] }, bundles: { type: Array, default: () => [] } })
const router = useRouter()
const client = createPortfolioLinkClient(apiRequest)
const selected = ref([])
const scope = ref('link')
// 링크 공개의 선택 비밀번호(Q-39). 비우면 비밀번호 없이 만든다
const password = ref('')
const passwordOk = computed(() => !password.value || (password.value.length >= PASSWORD_MIN && password.value.length <= PASSWORD_MAX))
const days = ref(DEFAULT_LINK_DAYS)
const links = ref([])
const status = ref('loading')
const message = ref('')
const created = ref(null)
const busy = ref(false)
function titleOf(id) {
  const item = props.items.find((x) => x.id === id)
  if (!item) return tr('지운 항목')
  // 승인이 취소된 팀 결과물 항목은 링크에 남아 있어도 받는 사람에게 보이지 않는다
  return publishable(item) ? item.title : tr('{name} (승인이 없어 링크에서 빠짐)', { name: item.title })
}
// 앱에서는 빌드에 넣은 공개 웹 주소만 쓴다. 없으면 null이고 주소를 보이지 않는다(IMP-080 ⑧)
const app = inApp || onDesktop
const webUrl = import.meta.env.VITE_PUBLIC_WEB_URL
const absoluteUrl = (token) => app ? appPublicUrl(webUrl, token) : new URL(router.resolve(publicPagePath(token)).href, window.location.href).href
// 링크 공개 주소는 만든 직후 한 번만 보이므로, 보일 수 없으면 만들기 전에 막는다
const noAddress = app && !appPublicUrl(webUrl, '')
// 체크한 뒤 지웠거나 승인이 취소된 항목은 서버가 거절하므로 지금 있고 공개할 수 있는 항목만 체크·전송한다
const liveSelected = computed(() => liveItemIds(selected.value, props.items))
// 목록이 새로 오면 선택에서도 뺀다. 남기면 다시 승인될 때 말없이 체크된다
watch(() => props.items, (items) => { selected.value = liveItemIds(selected.value, items) })
const canCreate = computed(() => liveSelected.value.length > 0 && !noAddress && !busy.value && (scope.value !== 'link' || passwordOk.value))

async function load() {
  status.value = 'loading'
  try { links.value = (await client.list()) ?? []; status.value = 'ready' } catch (error) { message.value = linkErrorText(error); status.value = 'error' }
}
onMounted(load)
function toggle(id) { bundleNotice.value = ''; selected.value = selected.value.includes(id) ? selected.value.filter((x) => x !== id) : [...selected.value, id] }
const { id: bundleId, bundle: pickedBundle } = createBundlePick(() => props.bundles)
const bundleNotice = ref('')
watch(bundleId, () => { bundleNotice.value = '' })
// 닫힌 상자에서 방향키마다 값이 바뀌는 브라우저가 있어 "적용"을 눌러야 체크를 바꾼다(DEC-142). 더하지 않고, 공개할 수 있는 항목만 고른다
function applyBundle() {
  if (!pickedBundle.value) return
  const picked = bundleItems(pickedBundle.value, props.items).map((item) => item.id)
  const ids = liveItemIds(picked, props.items)
  if (!ids.length) { bundleNotice.value = picked.length ? tr('이 묶음에는 지금 공개할 수 있는 항목이 없어요.') : tr('이 묶음에 남아 있는 항목이 없어요.'); return }
  selected.value = ids
  bundleNotice.value = tr('묶음의 항목 {n}개로 체크를 바꿨어요.', { n: ids.length })
  if (ids.length < picked.length) bundleNotice.value += ' ' + tr('공개 승인이 안 된 팀 결과물 항목은 빼고 골랐어요.')
}
async function create() {
  if (!canCreate.value) return
  busy.value = true; message.value = ''; created.value = null
  try {
    const row = await client.create({ itemIds: liveSelected.value, scope: scope.value, expiresInDays: days.value, password: scope.value === 'link' ? password.value : '' })
    created.value = { ...row, href: absoluteUrl(row.token) }
    selected.value = []; password.value = ''; bundleNotice.value = ''
    await load()
  } catch (error) {
    message.value = linkErrorText(error, tr)
    // 409는 목록이 낡았을 수 있다(승인 취소)
    if (error?.status === 409) await portfolioStore.reload()
  } finally { busy.value = false }
}
async function revoke(link) {
  busy.value = true; message.value = ''
  try { await client.revoke(link.id); if (created.value?.id === link.id) created.value = null; await load() } catch (error) { message.value = linkErrorText(error) } finally { busy.value = false }
}
const copied = ref('')
async function copy(text) {
  try { await navigator.clipboard.writeText(text); copied.value = tr('주소를 복사했어요.') } catch { copied.value = tr('복사하지 못했어요. 주소를 직접 선택해 복사해 주세요.') }
}
</script>

<template>
  <section class="card portfolio-links" aria-labelledby="portfolio-links-title">
    <h3 id="portfolio-links-title">{{ tr('공개 링크') }}</h3>
    <p class="form-note">{{ tr('아래에서 고른 항목만 링크로 열려요. 고르지 않은 항목과 경력·이력서는 공개되지 않아요.') }}</p>

    <fieldset class="portfolio-pick">
      <legend>{{ tr('공개할 항목') }}</legend>
      <div v-if="bundles.length" class="portfolio-from-bundle">
        <label class="input-field">{{ tr('묶음에서 고르기') }}
          <select v-model="bundleId">
            <option value="">{{ tr('선택 안 함') }}</option>
            <option v-for="b in bundles" :key="b.id" :value="b.id">{{ b.title }}</option>
          </select>
        </label>
        <button type="button" class="button-secondary" :disabled="!pickedBundle" @click="applyBundle">{{ tr('적용') }}</button>
      </div>
      <p v-if="bundles.length" class="input-field-help" role="status">{{ bundleNotice }}</p>
      <label v-for="item in items" :key="item.id" class="portfolio-check"><input type="checkbox" :checked="liveSelected.includes(item.id)" :disabled="!publishable(item)" @change="toggle(item.id)" /><span>{{ item.title }}<small v-if="!publishable(item)">{{ tr(teamStatusText(item)) }}</small></span></label>
      <p v-if="!items.length" class="input-field-help">{{ tr('먼저 포트폴리오 항목을 추가해 주세요.') }}</p>
    </fieldset>

    <fieldset class="portfolio-scope">
      <legend>{{ tr('공개 범위') }}</legend>
      <label v-for="s in SCOPES" :key="s.id" class="portfolio-check"><input v-model="scope" type="radio" name="portfolio-scope" :value="s.id" /><span><b>{{ tr(s.label) }}</b><small>{{ tr(s.desc) }}</small></span></label>
      <label v-if="scope === 'link'" class="input-field portfolio-days">{{ tr('열어 둘 기간') }}<select v-model.number="days"><option v-for="d in LINK_DAYS" :key="d" :value="d">{{ d === 1 ? tr('1일') : tr('{n}일', { n: d }) }}</option></select></label>
      <label v-if="scope === 'link'" class="input-field portfolio-days">{{ tr('비밀번호(선택)') }}<input v-model="password" type="password" autocomplete="new-password" :maxlength="PASSWORD_MAX" :aria-invalid="passwordOk ? undefined : 'true'" aria-describedby="portfolio-password-help" /></label>
      <p v-if="scope === 'link'" id="portfolio-password-help" class="input-field-help" :data-state="passwordOk ? undefined : 'error'">{{ tr('넣으면 받는 사람이 이 비밀번호를 알아야 볼 수 있어요. {min}~{max}자이고, 열 번 틀리면 링크가 잠겨요. 비밀번호는 링크와 다른 길로 알려 주세요.', { min: PASSWORD_MIN, max: PASSWORD_MAX }) }}</p>
    </fieldset>
    <p v-if="noAddress" id="portfolio-no-address" class="input-field-help">{{ tr('이 앱에서는 열 수 있는 공개 링크 주소를 만들 수 없어요. 웹에서 만들어 주세요.') }}</p>
    <button type="button" class="button-secondary" :aria-describedby="noAddress ? 'portfolio-no-address' : undefined" :aria-disabled="noAddress ? 'true' : undefined" :disabled="!noAddress && !canCreate" :aria-busy="busy ? 'true' : undefined" @click="create">{{ busy ? tr('만드는 중') : tr('링크 만들기') }}</button>

    <div v-if="created" class="portfolio-created" role="status">
      <p><b>{{ created.scope === 'link' ? tr('공개 링크를 만들었어요.') : tr('전체 공개 링크를 만들었어요.') }}</b><template v-if="created.scope === 'link'"> {{ tr('이 주소는 지금만 보여요. 복사해 두세요.') }}</template></p>
      <span class="input-field"><input :value="created.href" readonly :aria-label="tr('공개 링크 주소')" @focus="$event.target.select()" /></span>
      <button type="button" class="button-text" @click="copy(created.href)">{{ tr('주소 복사') }}</button>
      <span v-if="copied" class="input-field-help">{{ copied }}</span>
    </div>
    <p v-if="message" class="input-field-help" data-state="error" role="alert">{{ tr(message) }}</p>

    <h4>{{ tr('열려 있는 링크') }}</h4>
    <p v-if="status === 'loading'" class="input-field-help" role="status">{{ tr('링크를 불러오는 중이에요.') }}</p>
    <ul v-else-if="links.length" class="portfolio-link-list">
      <li v-for="link in links" :key="link.id">
        <span class="portfolio-link-info"><b>{{ tr(scopeLabel(link.scope)) }}</b> · {{ link.itemIds.map(titleOf).join(', ') }}<small>{{ expiryText(link, Date.now(), tr) }}<template v-if="link.protected">{{ ' ' + tr('· 비밀번호 있음') }}</template><template v-if="link.token && absoluteUrl(link.token)"> · <a :href="absoluteUrl(link.token)" target="_blank" rel="noopener noreferrer">{{ tr('공개 화면 열기') }}</a></template></small></span>
        <button type="button" class="button-secondary" :disabled="busy" :aria-label="tr('{scope} 링크 닫기', { scope: tr(scopeLabel(link.scope)) })" @click="revoke(link)">{{ tr('닫기') }}</button>
      </li>
    </ul>
    <p v-else-if="status === 'ready'" class="empty-state">{{ noAddress ? tr('열려 있는 링크가 없어요.') : tr('열려 있는 링크가 없어요. 위에서 항목과 공개 범위를 고르고 \'링크 만들기\'를 눌러 보세요.') }}</p>
  </section>
</template>

<style scoped>
.portfolio-links { display: grid; gap: var(--space-md); margin-bottom: var(--space-xl); }
.portfolio-links h3, .portfolio-links h4, .portfolio-links p { margin: 0; }
.portfolio-pick, .portfolio-scope { display: grid; gap: var(--space-xs); margin: 0; padding: 0; border: 0; }
.portfolio-pick legend, .portfolio-scope legend { margin-bottom: var(--space-xs); font-weight: 600; }
/* 공용 보조 버튼(42px)과 기본 선택 상자·글 입력(22~29px)은 누르는 높이가 모자라 이 패널에서 44px로 받친다 */
.portfolio-links :is(button, select, input:not([type='checkbox'], [type='radio'])) { min-height: var(--input-height); }
.portfolio-check { display: flex; align-items: flex-start; gap: var(--space-sm); min-height: var(--input-height); margin: 0; font-weight: 400; }
.portfolio-check span { display: grid; gap: var(--space-xs); }
.portfolio-check small { color: var(--color-muted); }
.portfolio-from-bundle { display: flex; align-items: flex-end; gap: var(--space-sm); }
.portfolio-from-bundle label { display: grid; flex: 1; grid-template-columns: minmax(0, 1fr); gap: var(--space-xs); min-width: 0; margin: 0; }
.portfolio-from-bundle button { flex: none; }
.portfolio-from-bundle select { text-overflow: ellipsis; }
/* 입력 글자는 16px(DESIGN.md 입력 규칙). .input-field의 --type-body-size는 15px이다 */
.portfolio-links .input-field :is(input, select) { font-size: var(--t-body-size); }
.portfolio-days { display: inline-grid; gap: var(--space-xs); margin: 0; }
.portfolio-created { display: grid; gap: var(--space-sm); padding: var(--space-md); border: 1px solid var(--color-hairline); border-radius: var(--radius-md); }
.portfolio-created .button-text { justify-self: start; }
.portfolio-link-list { display: grid; gap: var(--space-sm); margin: 0; padding: 0; list-style: none; }
.portfolio-link-list li { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-sm); padding: var(--space-sm) 0; border-bottom: 1px solid var(--color-hairline); }
.portfolio-link-info { display: grid; gap: var(--space-xs); min-width: 0; overflow-wrap: anywhere; }
.portfolio-link-info small { color: var(--color-muted); }
</style>
