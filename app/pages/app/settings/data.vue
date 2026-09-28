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
  <div class="flex min-h-[45dvh] items-center justify-center" role="status" aria-label="Opening your data and account">
    <span class="flex items-center gap-2 rounded-full bg-elevated px-4 py-2 text-sm text-muted shadow-sm">
      <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
      Opening your data and account…
    </span>
  </div>
</template>
