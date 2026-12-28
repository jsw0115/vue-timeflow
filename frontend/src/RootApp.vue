<script setup>
import App from './App.vue'
import TbConfirmHost from './design-system/components/TbConfirmHost.vue'
</script>

<template>
  <App />
  <!-- tbConfirm() 확인 대화상자. 셸 화면과 셸 밖(로그인 등) 화면에서 쓰도록 셸 바깥에 한 번 둔다 -->
  <TbConfirmHost />
</template>
