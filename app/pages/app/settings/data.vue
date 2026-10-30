<script setup lang="ts">
definePageMeta({ appView: 'settings' })
const { useMobileShell } = useMobileShellRuntime()
const accountData = useAccountDataModal()
const route = useRoute()
const launched = ref(false)

onMounted(() => {
  // ?view=delete opens the deletion view (the Privacy Policy's #delete-account and /delete-account link here).
  accountData.launch('deep-link', route.query.view === 'delete' ? 'delete' : 'export')
  launched.value = true
})

watch(accountData.requested, (requested, wasRequested) => {
  if (!launched.value || !wasRequested || requested) return
  void navigateTo(useMobileShell.value ? '/app/settings' : '/app', { replace: true })
})
</script>

<template>
  <div class="min-h-[45dvh]" aria-hidden="true" />
</template>
