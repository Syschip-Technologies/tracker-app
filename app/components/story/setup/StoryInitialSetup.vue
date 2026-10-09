<!--
  Invariants:
  Radial setup card (.home-dashboard-card) above the example timeline. Offers Start/Continue Setup when guided setup is available, otherwise Add manually, plus Not now; each delegates to complete(path). Birth date is collected and saved inside LifeSetupFlow, not here.
  A single-flight activePath guard disables all actions and shows errors inline.
-->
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
      body: props.mobile ? 'p-4 sm:p-5' : 'p-4 sm:p-5'
    }"
    aria-labelledby="story-initial-setup-title"
  >
    <div class="flex flex-col" :class="props.mobile ? 'gap-4' : 'gap-4'">
      <div class="min-w-0" :class="props.mobile ? 'space-y-2' : 'space-y-3'">
        <h1
          id="story-initial-setup-title"
          class="text-balance text-center font-display font-bold tracking-tight text-highlighted"
          :class="props.mobile ? 'text-xl sm:text-2xl' : 'text-xl sm:text-2xl'"
        >
          Visualize your life story
        </h1>
        <p
          class="text-pretty leading-relaxed text-highlighted"
          :class="props.mobile ? 'text-sm sm:text-base' : 'text-sm sm:text-base'"
        >
          Share a few important moments and chapters from your life. We'll organize it and add it to the timeline. Your data stays private.
        </p>
        <p
          v-if="exampleVisible"
          class="inline-flex w-fit max-w-full items-center gap-1.5 rounded-md border border-[color:var(--app-soft-primary-border)] bg-[color:var(--app-soft-primary-bg)] px-2.5 py-1.5 text-left leading-relaxed text-[color:var(--app-soft-primary-text)]"
          :class="props.mobile ? 'text-xs sm:text-sm' : 'text-xs'"
        >
          <UIcon name="i-lucide-info" class="size-3.5 shrink-0" aria-hidden="true" />
          <span>The timeline below shows an illustrative example.</span>
        </p>
        <p v-if="error" class="text-xs text-error">
          {{ error }}
        </p>
      </div>

      <div
        class="flex border-t border-[color:var(--home-panel-divider)] sm:flex-row sm:items-center sm:justify-between"
        :class="props.mobile ? 'flex-col-reverse gap-2 pt-3.5 pb-1' : 'flex-col-reverse gap-3 pt-3.5'"
      >
        <AppButton
          tone="secondary"
          class="justify-center font-medium"
          :class="props.mobile ? 'text-sm py-2' : 'text-sm'"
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
            class="justify-center font-semibold"
            :class="props.mobile ? 'text-sm py-2' : 'text-sm'"
            :disabled="!!activePath"
            :loading="activePath === 'guided'"
            @click="submitSetup('guided')"
          >
            <span>{{ lifeSetupResume ? 'Continue Setup' : 'Start Setup' }}</span>
          </AppButton>
          <AppButton
            v-else
            tone="primary"
            class="justify-center font-semibold"
            :class="props.mobile ? 'text-sm py-2' : 'text-sm'"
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
