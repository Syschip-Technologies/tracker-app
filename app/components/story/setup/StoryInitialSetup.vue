<script setup lang="ts">
type InitialSetupPath = 'guided' | 'manual' | 'dismiss'

const props = withDefaults(defineProps<{
  lifeSetupAvailable?: boolean
  lifeSetupResume?: boolean
  exampleVisible?: boolean
  mobile?: boolean
  complete: (path: InitialSetupPath) => Promise<void>
}>(), {
  lifeSetupAvailable: false,
  lifeSetupResume: false,
  exampleVisible: false,
  mobile: false
})

const activePath = ref<InitialSetupPath | null>(null)
const error = ref<string | null>(null)
const guidedAvailable = computed(() => props.lifeSetupAvailable || props.lifeSetupResume)

async function submitSetup(path: InitialSetupPath) {
  if (activePath.value) return
  error.value = null
  activePath.value = path
  try {
    await props.complete(path)
  } catch (reason: any) {
    error.value = reason?.message ?? 'Could not continue setup. Please try again.'
  } finally {
    activePath.value = null
  }
}
</script>

<template>
  <UCard
    class="w-full"
    :style="{ '--home-card-accent': 'var(--ui-primary)' }"
    :ui="{
      root: `home-dashboard-card overflow-hidden border border-transparent ring-0 shadow-none ${props.mobile ? 'rounded-[var(--mobile-surface-radius)]' : 'rounded-md'}`,
      body: 'p-6 sm:p-7'
    }"
    aria-labelledby="story-initial-setup-title"
  >
    <div class="flex flex-col gap-6">
      <div class="min-w-0 space-y-3">
        <h1 id="story-initial-setup-title" class="text-balance text-center font-display text-2xl font-bold tracking-tight text-highlighted">
          Visualize your life story
        </h1>
        <p class="text-pretty text-base leading-relaxed text-highlighted">
          Share a few important moments and chapters from your life. We'll organize it and add it to the timeline. Your data doesn't leave this app.
        </p>
        <p v-if="exampleVisible" class="text-pretty text-right text-sm leading-relaxed text-muted">
          The timeline below shows an illustrative example.
        </p>
        <p v-if="error" class="text-xs text-error">
          {{ error }}
        </p>
      </div>

      <div class="flex flex-col-reverse gap-3 border-t border-[color:var(--home-panel-divider)] pt-5 sm:flex-row sm:items-center sm:justify-between">
        <AppButton
          tone="secondary"
          class="justify-center text-sm font-medium"
          :disabled="!!activePath"
          :loading="activePath === 'dismiss'"
          @click="submitSetup('dismiss')"
        >
          Not now
        </AppButton>

        <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
          <AppButton
            v-if="guidedAvailable"
            tone="primary"
            class="justify-center text-sm font-semibold"
            :disabled="!!activePath"
            :loading="activePath === 'guided'"
            @click="submitSetup('guided')"
          >
            <UIcon name="i-lucide-sparkles" class="size-4" />
            <span>{{ lifeSetupResume ? 'Continue Life Setup' : 'Start Life Setup' }}</span>
          </AppButton>
          <AppButton
            v-else
            tone="primary"
            class="justify-center text-sm font-semibold"
            :disabled="!!activePath"
            :loading="activePath === 'manual'"
            @click="submitSetup('manual')"
          >
            <span>Add manually</span>
          </AppButton>
        </div>
      </div>
    </div>
  </UCard>
</template>
