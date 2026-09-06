<script setup lang="ts">
definePageMeta({
  layout: false
})

useHead({
  title: 'First Load Preview · All My Days'
})

const route = useRoute()
const loading = computed(() => route.query.loading === '1')

function openAuth(tab: 'signin' | 'signup') {
  void navigateTo({
    path: '/login',
    query: tab === 'signup' ? { tab: 'signup' } : undefined
  })
}
</script>

<template>
  <AuthSplash
    :loading="loading"
    @start="openAuth('signup')"
    @sign-in="openAuth('signin')"
  />
</template>
