<script setup>
import ToastHost from './components/ToastHost.vue'
import ConflictModal from './components/ConflictModal.vue'
</script>

<template>
  <router-view />
  <ToastHost />
  <ConflictModal />
</template>
