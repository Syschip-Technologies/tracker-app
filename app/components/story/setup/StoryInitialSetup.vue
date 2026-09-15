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
      body: props.mobile ? 'p-4 sm:p-5' : 'p-6 sm:p-7'
    }"
    aria-labelledby="story-initial-setup-title"
  >
    <div class="flex flex-col" :class="props.mobile ? 'gap-4' : 'gap-6'">
      <div class="min-w-0" :class="props.mobile ? 'space-y-2' : 'space-y-3'">
        <h1
          id="story-initial-setup-title"
          class="text-balance text-center font-display font-bold tracking-tight text-highlighted"
          :class="props.mobile ? 'text-lg sm:text-xl' : 'text-2xl'"
        >
          Visualize your life story
        </h1>
        <p
          class="text-pretty leading-relaxed text-highlighted"
          :class="props.mobile ? 'text-xs sm:text-sm' : 'text-base'"
        >
          Share a few important moments and chapters from your life. We'll organize it and add it to the timeline. Your data doesn't leave this app.
        </p>
        <p
          v-if="exampleVisible"
          class="text-pretty text-right leading-relaxed text-muted"
          :class="props.mobile ? 'text-xs' : 'text-sm'"
        >
          The timeline below shows an illustrative example.
        </p>
        <p v-if="error" class="text-xs text-error">
          {{ error }}
        </p>
      </div>

      <div
        class="flex border-t border-[color:var(--home-panel-divider)] sm:flex-row sm:items-center sm:justify-between"
        :class="props.mobile ? 'flex-col-reverse gap-2 pt-3.5' : 'flex-col-reverse gap-3 pt-5'"
      >
        <AppButton
          tone="secondary"
          class="justify-center font-medium"
          :class="props.mobile ? 'text-xs py-1.5' : 'text-sm'"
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
            :class="props.mobile ? 'text-xs py-1.5' : 'text-sm'"
            :disabled="!!activePath"
            :loading="activePath === 'guided'"
            @click="submitSetup('guided')"
          >
            <UIcon name="i-lucide-sparkles" :class="props.mobile ? 'size-3.5' : 'size-4'" />
            <span>{{ lifeSetupResume ? 'Continue Life Setup' : 'Start Life Setup' }}</span>
          </AppButton>
          <AppButton
            v-else
            tone="primary"
            class="justify-center font-semibold"
            :class="props.mobile ? 'text-xs py-1.5' : 'text-sm'"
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
