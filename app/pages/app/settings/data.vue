<script setup lang="ts">
definePageMeta({ appView: 'settings' })
const { useMobileShell } = useMobileShellRuntime()
const accountData = useAccountDataModal()
const launched = ref(false)

onMounted(() => {
  accountData.launch('deep-link')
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
