<script setup>
// 선배 글·답글의 작성자 표시: 이름(배지가 있으면 프로필 링크)과 인증 배지.
import { RouterLink } from 'vue-router'
import { authorLabel } from '../../features/mentor/mentorContent.mjs'
import { tr } from '../../store/locale'
import TbBadge from '../../design-system/components/TbBadge.vue'

defineProps({ author: { type: Object, required: true } })
</script>

<template>
  <span class="mnt-row">
    <RouterLink v-if="author.badge" class="mnt-link" :to="`/mentors/${author.userId}`">{{ authorLabel(author, tr) }}</RouterLink>
    <span v-else>{{ authorLabel(author, tr) }}</span>
    <TbBadge v-if="author.badge" variant="status" :tone="author.badge.state === 'verified' ? 'success' : 'neutral'" :label="author.badge.state === 'verified' ? tr('인증 선배') : tr('인증 만료')" />
  </span>
</template>
