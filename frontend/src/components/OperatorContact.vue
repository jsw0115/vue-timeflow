<script setup>
// 운영자 이름과 연락처. 약관·처리방침·고객지원·계정 삭제 안내가 함께 쓰며 로그인하지 않아도 보인다. 값이 없으면 지어내지 않고 정하지 않았다고 알린다.
import { tr } from '../store/locale'
import { operator } from '../features/legal/operator.mjs'

defineProps({ privacy: { type: Boolean, default: false } })
</script>

<template>
  <dl v-if="operator.ready" class="operator-contact">
    <div><dt>{{ tr('운영자') }}</dt><dd>{{ operator.name }}</dd></div>
    <div v-if="privacy"><dt>{{ tr('개인정보 보호책임자') }}</dt><dd>{{ operator.privacyOfficer || operator.name }}</dd></div>
    <div><dt>{{ tr('이메일') }}</dt><dd><a class="inline-link" :href="`mailto:${operator.email}`">{{ operator.email }}</a></dd></div>
    <div v-if="operator.phone"><dt>{{ tr('전화') }}</dt><dd><a class="inline-link" :href="`tel:${operator.phone.replace(/[^+\d]/g, '')}`">{{ operator.phone }}</a></dd></div>
  </dl>
  <p v-else class="sample-label">{{ tr('운영자 이름과 연락처를 아직 정하지 않았어요. 정식으로 서비스를 열기 전에 여기에 적어요.') }}</p>
</template>

<style scoped>
.operator-contact { display: grid; gap: var(--sp-4); margin: 0; }
.operator-contact div { display: flex; flex-wrap: wrap; gap: var(--sp-4) var(--sp-12); }
.operator-contact dt { min-width: 9em; color: var(--c-muted); }
.operator-contact dd { margin: 0; overflow-wrap: anywhere; }
</style>
