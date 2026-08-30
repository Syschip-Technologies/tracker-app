<script setup lang="ts">
const props = withDefaults(defineProps<{
  title: string
  description?: string
  backLabel?: string
  showBrand?: boolean
  compact?: boolean
}>(), {
  description: '',
  backLabel: '',
  showBrand: true,
  compact: false
})

const emit = defineEmits<{
  back: []
}>()
const native = useNativeCapabilities()

onMounted(async () => {
  if (!isCapacitorNativeRuntime()) return
  const { StatusBar, Style } = await import('@capacitor/status-bar')
  await StatusBar.setStyle({ style: Style.Dark }).catch(() => undefined)
})

onBeforeUnmount(() => {
  if (!isCapacitorNativeRuntime()) return
  void native.configureStatusBar()
})
</script>

<template>
  <div class="auth-light auth-page native-safe-area-inset">
    <header v-if="props.backLabel" class="auth-route-header">
      <UButton
        color="neutral"
        variant="ghost"
        icon="i-lucide-chevron-left"
        :aria-label="`Back to ${props.backLabel}`"
        class="auth-back-button directional-chevron-button"
        @click="emit('back')"
      />
      <span>{{ props.backLabel }}</span>
    </header>

    <main class="auth-shell" :class="{ 'auth-shell--compact': props.compact }">
      <div class="auth-heading">
        <Logo v-if="props.showBrand" class="auth-heading-logo" />
        <slot name="leading" />
        <h1 class="auth-title">{{ props.title }}</h1>
        <p v-if="props.description" class="auth-description">{{ props.description }}</p>
      </div>

      <slot />
    </main>
  </div>
</template>

<style src="./auth.css"></style>
