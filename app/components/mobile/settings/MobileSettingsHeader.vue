<script setup lang="ts">
const props = defineProps<{
  title: string
  backTo?: string
}>()

const route = useRoute()

const resolvedBackTo = computed(() => {
  if (!props.backTo) return undefined
  return route.query.mobileShell === '1'
    ? { path: props.backTo, query: { mobileShell: '1' } }
    : props.backTo
})
</script>

<template>
  <header
    class="mobile-settings-header mobile-root-tab-header"
    :class="resolvedBackTo ? 'mobile-settings-header-with-back' : 'mobile-settings-header-root'"
  >
    <div class="mobile-root-tab-header-inner mobile-settings-header-inner">
      <div v-if="resolvedBackTo" class="mobile-settings-header-side">
        <UButton
          :to="resolvedBackTo"
          color="neutral"
          variant="soft"
          icon="i-lucide-chevron-left"
          aria-label="Back"
          class="mobile-settings-back mobile-icon-button mobile-icon-button--header directional-chevron-button"
        />
      </div>
      <h1>{{ title }}</h1>
      <div class="mobile-settings-header-side mobile-settings-header-actions">
        <slot name="actions" />
      </div>
    </div>
  </header>
</template>

<style src="./mobile-settings.css"></style>
