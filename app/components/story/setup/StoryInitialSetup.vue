<script setup lang="ts">
import { isValidStoryDateValue } from '~~/lib/domain/storyDates'
import { todayKey } from '~/utils/dates'

type InitialSetupPath = 'guided' | 'manual' | 'dismiss'

const props = withDefaults(defineProps<{
  initialBirthDate?: string | null
  weekStartsOn: number
  lifeSetupAvailable?: boolean
  lifeSetupResume?: boolean
  exampleVisible?: boolean
  mobile?: boolean
  complete: (birthDate: string, path: InitialSetupPath) => Promise<void>
}>(), {
  lifeSetupAvailable: false,
  lifeSetupResume: false,
  exampleVisible: false,
  mobile: false
})

const birthDate = ref(props.initialBirthDate ?? '')
const attempted = ref(false)
const error = ref<string | null>(null)
const activePath = ref<InitialSetupPath | null>(null)
const currentDate = computed(() => todayKey())
const guidedAvailable = computed(() => props.lifeSetupAvailable || props.lifeSetupResume)
const birthDateValid = computed(() => (
  isValidStoryDateValue(birthDate.value, 'day')
  && birthDate.value >= '1900-01-01'
  && birthDate.value <= currentDate.value
))
const birthDateInvalid = computed(() => attempted.value && (
  !birthDateValid.value
))

watch(() => props.initialBirthDate, (value) => {
  if (!activePath.value) birthDate.value = value ?? ''
})

async function submitSetup(path: InitialSetupPath) {
  if (activePath.value) return
  attempted.value = true
  error.value = null

  if (!birthDateValid.value) {
    error.value = 'Choose a valid birth date that is not in the future.'
    return
  }

  activePath.value = path
  try {
    await props.complete(birthDate.value, path)
  } catch (reason: any) {
    error.value = reason?.message ?? 'Could not save your birth date. Please try again.'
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
      body: 'p-5 sm:p-6'
    }"
    aria-labelledby="story-initial-setup-title"
  >
    <div class="grid min-w-0 gap-5 sm:grid-cols-[minmax(0,1fr)_13rem] sm:items-start">
      <div class="min-w-0 max-w-2xl">
        <h1 id="story-initial-setup-title" class="text-balance font-display text-2xl font-semibold tracking-tight text-highlighted">
          Make this story yours
        </h1>
        <p class="mt-2 max-w-lg text-pretty text-sm leading-relaxed text-muted">
          {{ guidedAvailable
            ? 'Share a few memories or periods of your life. We’ll arrange a draft for you to check, and nothing is added until you confirm.'
            : 'Add a memory from one day or a phase that spans part of your life.' }}
        </p>
        <p v-if="exampleVisible" class="mt-2 max-w-lg text-pretty text-xs leading-relaxed text-toned">
          The example timeline below shows how memories and phases come together.
        </p>
      </div>
      <UFormField label="Birth date" hint="Private · editable later" :error="error || undefined" class="w-full">
        <DatePopoverPicker
          v-model="birthDate"
          min="1900-01-01"
          :max="currentDate"
          :week-starts-on="weekStartsOn"
          :invalid="birthDateInvalid"
          input-class="w-full"
          aria-label="Select your birth date"
        />
      </UFormField>
    </div>

    <div class="mt-5 flex flex-col gap-2 border-t border-default pt-4 sm:flex-row sm:flex-wrap sm:items-center">
      <UButton
        v-if="guidedAvailable"
        class="min-h-11 justify-center"
        :disabled="!!activePath"
        :loading="activePath === 'guided'"
        @click="submitSetup('guided')"
      >
        {{ lifeSetupResume ? 'Continue Life Setup' : 'Start Life Setup' }}
      </UButton>
      <UButton
        v-if="guidedAvailable"
        color="neutral"
        variant="outline"
        class="min-h-11 justify-center"
        :disabled="!!activePath"
        :loading="activePath === 'manual'"
        @click="submitSetup('manual')"
      >
        Add manually
      </UButton>
      <UButton
        v-else
        class="min-h-11 justify-center"
        :disabled="!!activePath"
        :loading="activePath === 'manual'"
        @click="submitSetup('manual')"
      >
        Add manually
      </UButton>
      <UButton
        color="neutral"
        variant="ghost"
        class="min-h-11 justify-center"
        :disabled="!!activePath"
        :loading="activePath === 'dismiss'"
        @click="submitSetup('dismiss')"
      >
        Not now
      </UButton>
    </div>
  </UCard>
</template>
