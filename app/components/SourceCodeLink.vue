<script setup lang="ts">
import { isCapacitorNativeRuntime } from '~/utils/capacitorRuntime'

defineOptions({ inheritAttrs: false })

const href = useSourceArchiveUrl()
const fallbackOpen = ref(false)

async function open(event: MouseEvent) {
  if (!href || !isCapacitorNativeRuntime()) return
  event.preventDefault()
  try {
    const { Browser } = await import('@capacitor/browser')
    await Browser.open({ url: href })
  } catch {
    fallbackOpen.value = true
  }
}

function selectAddress(event: FocusEvent) {
  if (event.target instanceof HTMLTextAreaElement) event.target.select()
}
</script>

<template>
  <template v-if="href">
    <slot :href="href" :open="open">
      <a v-bind="$attrs" :href="href" target="_blank" rel="noopener noreferrer" @click="open">Source code for this version</a>
    </slot>
    <UModal v-model:open="fallbackOpen" title="Could not open the source archive">
      <template #body>
        <UFormField label="Copy this address into your browser">
          <UTextarea :model-value="href" readonly :rows="3" class="w-full" @focus="selectAddress" />
        </UFormField>
      </template>
    </UModal>
  </template>
</template>
