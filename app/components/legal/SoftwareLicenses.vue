<script setup lang="ts">
import { applicationLicensePath, thirdPartyLicensePaths, thirdPartyNoticePath } from '~~/lib/domain/softwareLicenses'

const open = ref(false)
const selected = ref(thirdPartyNoticePath)
const notice = ref('')
const documents = computed(() => [
  { label: 'All My Days license (AGPL v3)', value: applicationLicensePath },
  { label: 'Third-party notices', value: thirdPartyNoticePath },
  ...thirdPartyLicensePaths(notice.value).map(path => ({
    label: path.slice('/third-party-licenses/'.length, -4),
    value: path
  }))
])

async function readText(path: string) {
  if (import.meta.dev && path === applicationLicensePath) return (await import('~~/LICENSE?raw')).default
  const { _data, headers } = await $fetch.raw<string>(path, { responseType: 'text' })
  if (!_data || /^text\/html\b/i.test(headers.get('content-type') || '')) {
    throw new Error('License text is unavailable')
  }
  return _data
}

const { data: content, status, error, refresh } = useAsyncData(`software-licenses-${useId()}`, async () => {
  const path = selected.value
  if (path !== thirdPartyNoticePath) return readText(path)
  if (!notice.value) notice.value = await readText(path)
  return notice.value
}, { immediate: false, server: false })

watch([open, selected], ([isOpen]) => {
  if (isOpen) void refresh()
})
</script>

<template>
  <UModal v-model:open="open" title="Software licenses">
    <slot />
    <template #body>
      <UFormField label="Document">
        <USelect v-model="selected" :items="documents" class="w-full" />
      </UFormField>
      <p v-if="status === 'pending'" class="mt-4" role="status">Loading license text…</p>
      <div v-else-if="error" class="mt-4">
        <p role="alert">The license text could not be loaded.</p>
        <UButton class="mt-2" label="Retry" @click="refresh()" />
      </div>
      <pre v-else class="mt-4 whitespace-pre-wrap break-words text-sm">{{ content }}</pre>
    </template>
  </UModal>
</template>
