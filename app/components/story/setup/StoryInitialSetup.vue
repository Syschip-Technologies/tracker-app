<script setup lang="ts">
import { isValidStoryDateValue } from '~~/lib/domain/storyDates'
import { todayKey } from '~/utils/dates'

type InitialSetupPath = 'guided' | 'manual'

const props = withDefaults(defineProps<{
  weekStartsOn: number
  lifeSetupAvailable?: boolean
  lifeSetupResume?: boolean
  mobile?: boolean
  complete: (birthDate: string, path: InitialSetupPath) => Promise<void>
}>(), {
  lifeSetupAvailable: false,
  lifeSetupResume: false,
  mobile: false
})

const birthDate = ref('')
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
  <section
    class="w-full max-w-xl"
    :class="props.mobile
      ? 'mobile-group px-5 py-6 text-left'
      : 'rounded-xl border border-default bg-default px-6 py-7 sm:px-8 sm:py-9'"
    aria-labelledby="story-initial-setup-title"
  >
    <div class="flex items-start gap-4">
      <span class="grid size-11 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary" aria-hidden="true">
        <UIcon name="i-lucide-waypoints" class="size-5" />
      </span>
      <div class="min-w-0">
        <h1 id="story-initial-setup-title" class="text-balance font-display text-2xl font-semibold tracking-tight text-highlighted">
          Make this story yours
        </h1>
        <p class="mt-2 max-w-lg text-pretty text-sm leading-relaxed text-muted">
          Start with your birth date so memories and life phases have a place on your timeline. It stays private and can be changed later.
        </p>
      </div>
    </div>

    <div class="mt-7 border-t border-default pt-6">
      <UFormField label="Birth date" :error="error || undefined" class="max-w-sm">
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

      <p class="mt-5 max-w-lg text-sm leading-relaxed text-muted">
        {{ guidedAvailable
          ? 'Next, share a few memories by writing or recording. We’ll arrange them into an editable draft, and nothing is added until you confirm.'
          : 'Then add your first memory or life phase yourself. You can continue building your story at any time.' }}
      </p>

      <div class="mt-6 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <UButton
          v-if="guidedAvailable"
          size="lg"
          class="min-h-11 justify-center sm:min-w-48"
          :disabled="!!activePath"
          :loading="activePath === 'guided'"
          trailing-icon="i-lucide-arrow-right"
          @click="submitSetup('guided')"
        >
          {{ lifeSetupResume ? 'Continue Life Setup' : 'Continue to Life Setup' }}
        </UButton>
        <UButton
          v-if="guidedAvailable"
          color="neutral"
          variant="outline"
          size="lg"
          class="min-h-11 justify-center sm:min-w-36"
          :disabled="!!activePath"
          :loading="activePath === 'manual'"
          icon="i-lucide-plus"
          @click="submitSetup('manual')"
        >
          Add manually
        </UButton>
        <UButton
          v-else
          size="lg"
          class="min-h-11 justify-center sm:min-w-36"
          :disabled="!!activePath"
          :loading="activePath === 'manual'"
          trailing-icon="i-lucide-arrow-right"
          @click="submitSetup('manual')"
        >
          Add manually
        </UButton>
      </div>
    </div>
  </section>
</template>
