<script setup>
import { computed, ref, watch } from 'vue'
import TbModal from '../design-system/components/TbModal.vue'
import TbButton from '../design-system/components/TbButton.vue'
import { tr, bodyLocale } from '../store/locale'
import { useRouter, useRoute } from 'vue-router'
import {
  sidePanel, closePanel, notifications, unreadNotifications, markRead, markAllRead, removeNotification, actOnNotification, notificationState,

} from '../store/people'
import { actionKind, canAct, handledLabel, isActionStale, relativeLabelIn, relativeTimeIn, staleLabel, titleText } from '../features/notifications/notificationClient.mjs'

/** 우측에서 슬라이드로 열리는 채팅·알림 패널 (화면 전환 없이 고정 영역에 표시) */
const router = useRouter()
const route = useRoute()
watch(() => route.fullPath, closePanel)
const NOTIF_FILTERS = ['전체', '안 읽음']
const notifFilter = ref('전체')
const visibleNotifs = computed(() =>
  notifFilter.value === '안 읽음' ? notifications.value.filter((n) => !n.read) : notifications.value,
)

function goNotif(n) {
  markRead(n)
  closePanel()
  router.push(n.link)
}
// 알림 시각: 한국어는 저장한 문구, 다른 언어는 서버 시각으로 다시 만들고 시연 알림은 저장한 문구를 바꾼다('{n}분 전'은 사전에서 다른 뜻이다)
const atText = (n) => (bodyLocale.value === 'ko' ? n.at : n.createdAt ? relativeTimeIn(n.createdAt, bodyLocale.value) : relativeLabelIn(n.at, bodyLocale.value))
</script>

<template>
  <TbModal v-if="sidePanel" :title="sidePanel === 'chat' ? tr('채팅') : tr('알림')" @close="closePanel">
  <div class="message-modal">
    <!-- 채팅 -->
    <template v-if="sidePanel === 'chat'">
      <p class="form-note">{{ tr('대화와 멘션, 태그를 채팅 화면에서 함께 확인할 수 있어요.') }}</p>
      <button @click="closePanel(); router.push('/mentions')">{{ tr('멘션함') }}</button>
      <button @click="closePanel(); router.push('/tags')">{{ tr('태그함') }}</button>
    </template>

    <!-- 알림 -->
    <template v-else>
      <div class="side-panel-head">
        <b>{{ tr('알림') }}<small v-if="unreadNotifications"> · {{ tr('안 읽음 {n}', { n: unreadNotifications }) }}</small></b>
        <button class="review" style="margin: 0" @click="markAllRead">{{ tr('모두 읽음') }}</button>
      </div>
      <div class="side-panel-subhead">
        <div class="filter" role="group" :aria-label="tr('알림 거르기')">
          <button v-for="f in NOTIF_FILTERS" :key="f" :class="{ selected: notifFilter === f }" :aria-pressed="notifFilter === f" @click="notifFilter = f">{{ tr(f) }}</button>
        </div>
      </div>
      <div class="side-panel-body">
        <div v-for="n in visibleNotifs" :key="n.id" class="notif-row" :class="{ unread: !n.read, 'notif-routine': canAct(n) && actionKind(n) === 'routine', 'notif-stale': isActionStale(n) && !n.handled }">
          <button class="notif-main" @click="goNotif(n)">
            <span class="tag">{{ tr(n.kind) }}</span>
            <span><b>{{ titleText(n, tr) }}</b><small>{{ atText(n) }}</small></span>
          </button>
          <!-- 알림에서 바로 처리(UF-126). 처리 결과는 서버 알림에 남아 다른 기기에서도 처리됨으로 보인다 -->
          <span v-if="canAct(n)" class="notif-actions">
            <template v-if="actionKind(n) === 'routine'">
              <button type="button" class="button-secondary" :aria-label="tr('{name} 루틴 완료', { name: n.title })" @click="actOnNotification(n, 'complete')">{{ tr('완료') }}</button>
              <button type="button" class="button-secondary" :aria-label="tr('{name} 오늘 건너뛰기', { name: n.title })" @click="actOnNotification(n, 'skip')">{{ tr('오늘 건너뛰기') }}</button>
              <button type="button" class="button-text" :aria-label="tr('{name} 10분 뒤 다시 알림', { name: n.title })" @click="actOnNotification(n, 'snooze')">{{ tr('10분 뒤') }}</button>
            </template>
            <template v-else>
              <button type="button" class="button-secondary" :aria-label="tr('{name} 할 일 완료', { name: n.title })" @click="actOnNotification(n, 'complete')">{{ tr('완료') }}</button>
              <button type="button" class="button-text" :aria-label="tr('{name} 10분 뒤 다시 알림', { name: n.title })" @click="actOnNotification(n, 'snooze')">{{ tr('10분 뒤') }}</button>
            </template>
          </span>
          <span v-else-if="handledLabel(n)" class="badge" :class="{ ok: n.handled !== 'skipped' }">{{ tr(handledLabel(n)) }}</span>
          <span v-else-if="isActionStale(n) && !n.handled" class="badge">{{ tr(staleLabel) }}</span>
          <button class="person-info" :title="tr('삭제')" :aria-label="tr('삭제')" @click="removeNotification(n.id)">×</button>
        </div>
        <p v-if="notificationState.message" class="input-field-help" role="status">{{ tr(notificationState.message) }}</p>
        <p v-if="!visibleNotifs.length" class="empty-state">{{ tr('표시할 알림이 없어요. 받을 알림 종류는 알림 설정에서 고를 수 있어요.') }}</p>
      </div>
    </template>
  </div>
    <template #footer>
      <TbButton variant="secondary" @click="closePanel">{{ tr('닫기') }}</TbButton>
      <TbButton v-if="sidePanel === 'chat'" variant="primary" @click="closePanel(); router.push('/chat')">{{ tr('채팅 열기') }}</TbButton>
    </template>
  </TbModal>
</template>

<style scoped>
/* 창 본문 한 곳만 스크롤한다. 옛 창 높이에 맞춘 목록 높이 제한(interaction.css)은 푼다 */
.message-modal .side-panel-body { max-height: none; }
.notif-actions { display: inline-flex; flex-wrap: wrap; gap: var(--space-xs); }
/* 버튼 셋이 든 루틴 행은 제목이 16rem보다 좁아질 때만 버튼이 아래로 내려간다(좁은 패널에서 제목이 세로로 무너지지 않게, 넓은 패널은 한 줄). 할 일·처리 불가 행은 그대로 */
.notif-row.notif-routine { flex-wrap: wrap; }
.notif-row.notif-routine .notif-main { flex: 1 1 16rem; }
/* 409로 처리 버튼이 사라진 행도 같다. 긴 글자 배지가 제목 옆에 끼어 제목이 세로로 무너지지 않게 좁은 폭에서는 배지가 제목 아래로 내려간다 */
.notif-row.notif-stale { flex-wrap: wrap; }
.notif-row.notif-stale .notif-main { flex: 1 1 16rem; padding-inline-start: var(--space-sm); }
/* 아래 줄로 내려간 배지도 제목 줄의 종류 글자와 같은 왼쪽 선에서 시작한다 */
.notif-row.notif-stale > .badge { margin-inline-start: var(--space-sm); }
</style>
