<script setup lang="ts">
import type {
  BodyFont,
  JournalCardStatusColoringMode,
  NeutralPalette,
  StoryDescriptionDisplayMode,
  ThemePreference,
  TitleFont,
  WeekStartsOn
} from '~~/lib/domain/userPreferences'
import { dateKeySchema } from '~~/lib/domain/appData'
import { getEnabledJournalStatusSeries } from '~~/lib/domain/journal'

const sectionNames = ['appearance', 'journal', 'habits', 'story', 'profile', 'notifications'] as const
type SettingsSection = typeof sectionNames[number]

definePageMeta({
  appView: 'settings',
  validate: route => ['appearance', 'journal', 'habits', 'story', 'profile', 'notifications'].includes(String(route.params.section))
})

const route = useRoute()
const section = computed(() => String(route.params.section) as SettingsSection)
const title = computed(() => ({
  appearance: 'Appearance',
  journal: 'Journal',
  habits: 'Habits',
  story: 'My Story',
  profile: 'Profile',
  notifications: 'Notifications'
})[section.value])

const preferences = useUserPreferences()
const colorMode = import.meta.client ? useColorMode() : ({ value: 'light' } as { value: string })
const effectiveTheme = computed<'light' | 'dark'>(() => (
  preferences.theme.value === 'system'
    ? (colorMode.value === 'dark' ? 'dark' : 'light')
    : preferences.theme.value
))
const { saveState, commit, persist } = useSettingsPersistence()
const statusSettings = useJournalStatusSettings()
const haptics = useNativeHaptics()
const user = useSupabaseUser()
const { isDemoMode } = useDemoMode()
const { isNative, isPreview } = useMobileShellRuntime()
const todayKey = useTodayKeyState()

const backTo = '/app/settings'
const destination = (path: string) => route.query.mobileShell === '1'
  ? { path, query: { mobileShell: '1' } }
  : path

const themeItems = [
  { label: 'System', value: 'system' },
  { label: 'Light', value: 'light' },
  { label: 'Dark', value: 'dark' }
]
const weekItems = [
  { label: 'Monday', value: 1 },
  { label: 'Sunday', value: 0 }
]
const basePaletteItems = [
  { label: 'Neutral', value: 'neutral' },
  { label: 'Slate', value: 'slate' },
  { label: 'Gray', value: 'gray' },
  { label: 'Zinc', value: 'zinc' },
  { label: 'Stone', value: 'stone' }
]
const paletteItems = computed(() => basePaletteItems.map(item => ({
  ...item,
  disabled: effectiveTheme.value === 'light' && item.value === 'neutral'
})))
const neutralPaletteModel = computed(() => (
  effectiveTheme.value === 'light' && preferences.neutralPalette.value === 'neutral'
    ? 'slate'
    : preferences.neutralPalette.value
))
const fontItems = [
  { label: 'IBM Plex Sans', value: 'ibm-plex-sans' },
  { label: 'Outfit', value: 'outfit' },
  { label: 'Source Sans 3', value: 'source-sans-3' },
  { label: 'Figtree', value: 'figtree' },
  { label: 'Inter', value: 'inter' },
  { label: 'Geist', value: 'geist' }
]
const coloringItems = [
  { label: 'Dots', value: 'dots' },
  { label: 'Tint', value: 'tint' },
  { label: 'Dots + Tint', value: 'both' },
  { label: 'Neither', value: 'none' }
]
const descriptionItems = [
  { label: 'Events + Phases', value: 'both' },
  { label: 'Events only', value: 'events' },
  { label: 'Phases only', value: 'phases' },
  { label: 'Neither', value: 'neither' }
]

const enabledStatusSeries = computed(() => getEnabledJournalStatusSeries(preferences.journalStatusSeries.value))
const tintSourceItems = computed(() => enabledStatusSeries.value.map(series => ({ label: series.label, value: series.id })))
const tintSourceModel = computed(() => {
  const selected = preferences.journalCardTintStatusSeriesId.value
  return enabledStatusSeries.value.some(series => series.id === selected)
    ? selected
    : enabledStatusSeries.value[0]?.id
})

const updateTheme = (value: string | number) => void commit(() => preferences.setTheme(value as ThemePreference))
const updateWeek = (value: string | number) => void commit(() => preferences.setWeekStartsOn(value as WeekStartsOn))
const updatePalette = (value: unknown) => {
  if (effectiveTheme.value === 'light' && value === 'neutral') return
  void commit(() => preferences.setNeutralPalette(value as NeutralPalette))
}
const updateBodyFont = (value: unknown) => void commit(() => preferences.setBodyFont(value as BodyFont))
const updateTitleFont = (value: unknown) => void commit(() => preferences.setTitleFont(value as TitleFont))
const updateColoring = (value: unknown) => void commit(() => preferences.setJournalCardStatusColoringMode(value as JournalCardStatusColoringMode))
const updateTintSource = (value: unknown) => void commit(() => preferences.setJournalCardTintStatusSeriesId(String(value)))
const updateDescriptions = (value: unknown) => void commit(() => preferences.setStoryDescriptionDisplayMode(value as StoryDescriptionDisplayMode))

const lifeProgress = computed(() => {
  if (!preferences.storyBirthDate.value) return null
  const birth = new Date(`${preferences.storyBirthDate.value}T00:00:00Z`).getTime()
  const today = new Date(`${todayKey.value}T00:00:00Z`).getTime()
  const expectedDays = preferences.storyLifeExpectancyYears.value * 365.2425
  const livedDays = Math.max(0, (today - birth) / 86_400_000)
  return Math.min(100, Math.max(0, (livedDays / expectedDays) * 100))
})

const email = computed(() => String(user.value?.email || (isDemoMode.value ? 'Demo account' : '')))
const profileName = computed(() => preferences.displayName.value || resolveAccountDisplayName(user.value, isDemoMode.value ? 'Demo profile' : 'Your profile'))
const profileInitial = computed(() => profileName.value.trim().charAt(0).toLocaleUpperCase() || 'A')
const profileDraft = reactive({
  displayName: '',
  birthDate: '',
  lifespan: 80
})
const profileBaseline = ref('')
const profileError = ref<string | null>(null)
const profileSaving = ref(false)
const birthDateChanged = computed(() => profileDraft.birthDate !== (preferences.storyBirthDate.value ?? ''))
const profileSnapshot = computed(() => JSON.stringify({
  displayName: profileDraft.displayName.replace(/\s+/g, ' ').trim(),
  birthDate: profileDraft.birthDate,
  lifespan: Number(profileDraft.lifespan)
}))
const profileDirty = computed(() => section.value === 'profile' && profileSnapshot.value !== profileBaseline.value)
const minBirthDateIso = '1900-01-01'
const profileBirthDateInvalid = computed(() => (
  Boolean(profileDraft.birthDate)
  && (!dateKeySchema.safeParse(profileDraft.birthDate).success || profileDraft.birthDate > todayKey.value)
))

const resetProfileDraft = () => {
  profileDraft.displayName = preferences.displayName.value ?? profileName.value
  profileDraft.birthDate = preferences.storyBirthDate.value ?? ''
  profileDraft.lifespan = preferences.storyLifeExpectancyYears.value
  profileBaseline.value = profileSnapshot.value
  profileError.value = null
}

watch(section, value => {
  if (value === 'profile') resetProfileDraft()
}, { immediate: true })

watch(
  () => [preferences.displayName.value, preferences.storyBirthDate.value, preferences.storyLifeExpectancyYears.value] as const,
  () => {
    if (section.value === 'profile' && !profileDirty.value) resetProfileDraft()
  }
)

onMounted(async () => {
  const profileSnapshotBeforeRefresh = profileSnapshot.value
  await preferences.refresh()
  if (section.value === 'profile' && profileSnapshot.value === profileSnapshotBeforeRefresh) resetProfileDraft()
})

onBeforeRouteLeave(() => {
  if (!profileDirty.value || !import.meta.client) return true
  return window.confirm('Discard your unsaved profile changes?')
})

const saveProfile = async () => {
  const name = profileDraft.displayName.replace(/\s+/g, ' ').trim()
  const lifespan = Math.round(Number(profileDraft.lifespan))
  if (!name || name.length > 80) {
    profileError.value = 'Enter a display name between 1 and 80 characters.'
    return
  }
  if (profileDraft.birthDate && (!dateKeySchema.safeParse(profileDraft.birthDate).success || profileDraft.birthDate > todayKey.value)) {
    profileError.value = 'Choose a valid birth date that is not in the future.'
    return
  }
  if (!Number.isFinite(lifespan) || lifespan < 40 || lifespan > 130) {
    profileError.value = 'Life span must be between 40 and 130 years.'
    return
  }
  if (birthDateChanged.value && preferences.storyBirthDate.value && import.meta.client) {
    const confirmed = window.confirm('Change birth date? This re-anchors your My Story timeline without deleting existing memories.')
    if (!confirmed) return
  }
  profileSaving.value = true
  profileError.value = null
  preferences.setDisplayName(name)
  preferences.setStoryBirthDate(profileDraft.birthDate || null)
  preferences.setStoryLifeExpectancyYears(lifespan)
  if (!preferences.storyTimeZone.value && import.meta.client) {
    preferences.setStoryTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || null)
  }
  const saved = await preferences.persistNow({
    displayName: name,
    storyBirthDate: profileDraft.birthDate || null,
    storyLifeExpectancyYears: lifespan,
    storyTimeZone: preferences.storyTimeZone.value
  })
  profileSaving.value = false
  if (saved) profileBaseline.value = profileSnapshot.value
  else profileError.value = 'Could not save your profile. Try again.'
}

const resetConfirmOpen = ref(false)
const deleteConfirmOpen = computed({
  get: () => !!statusSettings.pendingDelete.value,
  set: value => { if (!value) statusSettings.pendingDelete.value = null }
})
useMobileOverlayBack(resetConfirmOpen, () => { resetConfirmOpen.value = false })
useMobileOverlayBack(deleteConfirmOpen, () => { deleteConfirmOpen.value = false })

const moveStatus = async (index: number, direction: -1 | 1) => {
  const target = index + direction
  if (target < 0 || target >= statusSettings.series.value.length) return
  await statusSettings.moveGroup(index, target)
  void haptics.selection()
}

const statusDragFrom = ref<number | null>(null)
const beginStatusPointerReorder = (index: number, event: PointerEvent) => {
  statusDragFrom.value = index
  ;(event.currentTarget as HTMLElement | null)?.setPointerCapture?.(event.pointerId)
}
const finishStatusPointerReorder = async (event: PointerEvent) => {
  const from = statusDragFrom.value
  statusDragFrom.value = null
  if (from === null || !import.meta.client) return
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-status-index]')
  const to = Number(target?.dataset.statusIndex)
  if (Number.isInteger(to) && to !== from) {
    await statusSettings.moveGroup(from, to)
    void haptics.selection()
  }
}

// Native push controls are intentionally isolated from the unused daily reminder fields.
const push = usePushRegistration()
const appApi = useAppApi()
const pushPermission = ref<'prompt' | 'granted' | 'denied' | 'unknown'>('unknown')
const pushMessage = ref<string | null>(null)
const pushTone = ref<'neutral' | 'success' | 'error'>('neutral')
const testingPush = ref(false)

const refreshPushPermission = async () => {
  if (!isNative.value) {
    pushPermission.value = isPreview.value ? 'prompt' : 'unknown'
    return
  }
  const result = await push.refreshPermission()
  pushPermission.value = result.receive === 'granted' || result.receive === 'denied' || result.receive === 'prompt'
    ? result.receive
    : 'unknown'
}

const registerPush = async () => {
  pushMessage.value = null
  const result = await push.register()
  if (result?.ok) {
    preferences.setNotificationsEnabled(true)
    await preferences.persistNow()
    pushPermission.value = 'granted'
    pushTone.value = 'success'
    pushMessage.value = 'This device is ready for push notifications.'
    void haptics.success()
  } else {
    pushTone.value = 'error'
    pushMessage.value = result?.reason === 'not-native'
      ? 'Push registration is available in the installed mobile app.'
      : result?.reason === 'permission-denied'
        ? 'Notifications are blocked in system settings.'
        : (result?.message || 'Could not register this device.')
    void haptics.error()
  }
}

const testPush = async () => {
  testingPush.value = true
  pushMessage.value = null
  try {
    const result = await appApi.fetchApi<{ ok: boolean; sent: number; attempted: number; disabled?: boolean }>('/api/native/push-test', {
      method: 'POST',
      body: { title: 'All My Days test', body: 'Push notifications are connected.' }
    })
    pushTone.value = result.ok ? 'success' : 'error'
    pushMessage.value = result.ok ? 'Test notification sent.' : (result.disabled ? 'Push delivery is not configured for this environment.' : 'No registered device accepted the test.')
    void (result.ok ? haptics.success() : haptics.error())
  } catch {
    pushTone.value = 'error'
    pushMessage.value = 'Could not send a test notification.'
    void haptics.error()
  } finally {
    testingPush.value = false
  }
}

onMounted(() => {
  if (section.value === 'notifications') void refreshPushPermission()
})
</script>

<template>
  <MobileScrollSurface :padded="false" class="mobile-settings-scroll-viewport">
    <MobileSettingsHeader :title="title" :back-to="backTo">
      <template #actions>
        <MobileSavingState v-if="saveState !== 'idle' && section !== 'profile'" :state="saveState === 'idle' ? 'saving' : saveState" inline retryable @retry="persist" />
        <UButton v-if="section === 'profile'" color="primary" variant="ghost" :loading="profileSaving" :disabled="!profileDirty" @click="saveProfile">Save</UButton>
      </template>
    </MobileSettingsHeader>
    <div class="min-h-full flex flex-col gap-[22px] px-[var(--mobile-page-x)] pb-7 pt-4 [&_.mobile-section-label]:text-center">

      <template v-if="section === 'appearance'">
        <MobileRowGroup label="Theme">
          <MobileSettingsControlRow title="Mode">
            <MobileSegmentedControl :model-value="preferences.theme.value" :items="themeItems" aria-label="Theme mode" @update:model-value="updateTheme" />
          </MobileSettingsControlRow>
          <MobileSettingsControlRow title="Base palette">
            <USelect :model-value="neutralPaletteModel" :items="paletteItems" value-key="value" label-key="label" size="sm" class="w-36 max-w-full" aria-label="Base palette" @update:model-value="updatePalette" />
          </MobileSettingsControlRow>
        </MobileRowGroup>
        <MobileRowGroup label="Typography">
          <MobileSettingsControlRow title="Body font" description="Used for everyday reading">
            <USelect :model-value="preferences.bodyFont.value" :items="fontItems" value-key="value" label-key="label" size="sm" class="w-36 max-w-full" aria-label="Body font" @update:model-value="updateBodyFont" />
          </MobileSettingsControlRow>
          <MobileSettingsControlRow title="Title font" description="Used for headings and dates">
            <USelect :model-value="preferences.titleFont.value" :items="fontItems" value-key="value" label-key="label" size="sm" class="w-36 max-w-full" aria-label="Title font" @update:model-value="updateTitleFont" />
          </MobileSettingsControlRow>
        </MobileRowGroup>
      </template>

      <template v-else-if="section === 'journal'">
        <MobileRowGroup label="Reading">
          <MobileSettingsControlRow title="Week starts on">
            <MobileSegmentedControl :model-value="preferences.weekStartsOn.value" :items="weekItems" aria-label="First day of the week" @update:model-value="updateWeek" />
          </MobileSettingsControlRow>
        </MobileRowGroup>
        <MobileRowGroup label="Status colouring">
          <MobileSettingsControlRow title="Display" description="How status appears on journal cards">
            <USelect :model-value="preferences.journalCardStatusColoringMode.value" :items="coloringItems" value-key="value" label-key="label" size="sm" class="w-36 max-w-full" aria-label="Journal status display" @update:model-value="updateColoring" />
          </MobileSettingsControlRow>
          <MobileSettingsControlRow title="Tint source" description="Status used to colour Today and tinted journal cards">
            <USelect v-if="tintSourceItems.length" :model-value="tintSourceModel" :items="tintSourceItems" value-key="value" label-key="label" size="sm" class="w-36 max-w-full" aria-label="Journal tint source" @update:model-value="updateTintSource" />
            <span v-else class="max-w-[145px] text-right text-[11px] leading-snug text-[var(--mobile-ledger-muted)]">Enable a status group first.</span>
          </MobileSettingsControlRow>
        </MobileRowGroup>
        <section class="space-y-1.5">
          <p class="mobile-section-label">Status groups</p>
          <div class="mobile-group">
            <div v-for="(series, index) in statusSettings.series.value" :key="series.id" class="mobile-status-series-row flex min-h-[62px] items-center gap-[7px] border-b border-[var(--mobile-ledger-divider)] px-[9px] py-[7px] transition-[background,opacity] duration-150 last:border-b-0 data-[dragging=true]:bg-[color-mix(in_srgb,var(--ui-primary)_9%,var(--mobile-ledger-card))] data-[dragging=true]:opacity-80" :data-status-index="index" :data-dragging="statusDragFrom === index">
              <div class="mobile-status-series-reorder grid shrink-0 grid-cols-[repeat(3,24px)] grid-rows-[40px] items-center" aria-label="Reorder status group">
                <button type="button" class="inline-flex min-h-10 w-6 touch-none items-center justify-center rounded-[7px] text-[var(--mobile-ledger-muted)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[color-mix(in_srgb,var(--ui-primary)_45%,transparent)]" :aria-label="`Drag ${series.label} to reorder`" @pointerdown="beginStatusPointerReorder(index, $event)" @pointerup="finishStatusPointerReorder" @pointercancel="statusDragFrom = null">
                  <UIcon name="i-lucide-grip-vertical" class="size-4" aria-hidden="true" />
                </button>
                <UButton class="mobile-status-series-keyboard-button" color="neutral" variant="ghost" icon="i-lucide-chevron-up" size="xs" :disabled="index === 0" :aria-label="`Move ${series.label} up`" @click="moveStatus(index, -1)" />
                <UButton class="mobile-status-series-keyboard-button" color="neutral" variant="ghost" icon="i-lucide-chevron-down" size="xs" :disabled="index === statusSettings.series.value.length - 1" :aria-label="`Move ${series.label} down`" @click="moveStatus(index, 1)" />
              </div>
              <USwitch :model-value="series.enabled" :aria-label="`${series.enabled ? 'Disable' : 'Enable'} ${series.label}`" @update:model-value="statusSettings.setEnabled(series.id, Boolean($event))" />
              <UButton :to="destination(`/app/settings/journal/status/${series.id}`)" color="neutral" variant="ghost" class="min-w-0 flex-1 justify-start px-1">
                <span class="min-w-0 text-left">
                  <strong class="line-clamp-2 text-sm leading-tight">{{ series.label }}</strong>
                  <span class="block text-[11px] text-muted">{{ series.options.length }} options</span>
                </span>
              </UButton>
              <UButton color="error" variant="ghost" icon="i-lucide-trash-2" :aria-label="`Delete ${series.label}`" @click="statusSettings.requestGroupDelete(series.id)" />
            </div>
          </div>
          <div class="!mt-3 grid grid-cols-2 gap-2">
            <UButton
              :to="statusSettings.series.value.length < statusSettings.maxSeries ? destination('/app/settings/journal/status/new') : undefined"
              color="primary"
              variant="solid"
              icon="i-lucide-plus"
              size="sm"
              block
              class="min-h-11 justify-center rounded-full text-xs font-semibold"
              :disabled="statusSettings.series.value.length >= statusSettings.maxSeries"
            >
              Add status group
            </UButton>
            <UButton
              color="neutral"
              variant="outline"
              icon="i-lucide-rotate-ccw"
              size="sm"
              block
              class="min-h-11 justify-center rounded-full text-xs font-semibold"
              @click="resetConfirmOpen = true"
            >
              Reset defaults
            </UButton>
          </div>
          <UAlert v-if="statusSettings.error.value" color="error" variant="soft" :title="statusSettings.error.value" />
        </section>
      </template>

      <template v-else-if="section === 'habits'">
        <MobileRowGroup label="Habit rows">
          <MobileSettingsControlRow title="Divide into sections" description="Group habits by progress status">
            <USwitch :model-value="preferences.mobileHabitsDivideIntoSections.value" aria-label="Divide habits into sections" @update:model-value="commit(() => preferences.setMobileHabitsDivideIntoSections(Boolean($event)))" />
          </MobileSettingsControlRow>
          <MobileSettingsControlRow title="Streak pill" description="Show the current streak on habit cards">
            <USwitch :model-value="preferences.habitsShowStreakPill.value" aria-label="Show streak pill" @update:model-value="commit(() => preferences.setHabitsShowStreakPill(Boolean($event)))" />
          </MobileSettingsControlRow>
        </MobileRowGroup>
      </template>

      <template v-else-if="section === 'story'">
        <MobileRowGroup label="Display">
          <MobileSettingsControlRow title="Life progress" description="Show progress beneath Life So Far">
            <USwitch :model-value="preferences.storyShowStats.value" aria-label="Show life progress" @update:model-value="commit(() => preferences.setStoryShowStats(Boolean($event)))" />
          </MobileSettingsControlRow>
          <MobileSettingsControlRow title="Descriptions" description="Choose which cards show a preview">
            <USelect :model-value="preferences.storyDescriptionDisplayMode.value" :items="descriptionItems" value-key="value" label-key="label" size="sm" class="w-36 max-w-full" aria-label="Story descriptions" @update:model-value="updateDescriptions" />
          </MobileSettingsControlRow>
        </MobileRowGroup>
        <section class="space-y-1.5">
          <p class="mobile-section-label">Your life at a glance</p>
          <div v-if="lifeProgress !== null" class="rounded-[var(--mobile-surface-radius)] border border-[var(--mobile-ledger-border)] bg-[color-mix(in_srgb,var(--mobile-ledger-card)_86%,var(--ui-primary)_14%)] p-3.5 shadow-[var(--mobile-ledger-shadow)]">
            <div class="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-[10.5px] text-[var(--mobile-ledger-muted)]"><span>Born {{ preferences.storyBirthDate.value?.slice(0, 4) }}</span><strong class="text-[var(--ui-primary)]">{{ lifeProgress.toFixed(1) }}%</strong><span class="text-right">Est. {{ Number(preferences.storyBirthDate.value?.slice(0, 4)) + preferences.storyLifeExpectancyYears.value }}</span></div>
            <div class="mt-[11px] h-[7px] overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--mobile-ledger-border)_74%,transparent)]"><span class="block h-full rounded-[inherit] bg-[var(--ui-primary)]" :style="{ width: `${lifeProgress}%` }" /></div>
            <p class="mt-[9px] text-center text-[11px] text-[var(--mobile-ledger-muted)]">Based on a {{ preferences.storyLifeExpectancyYears.value }} year estimate</p>
          </div>
          <MobileEmptyState v-else icon="i-lucide-calendar-heart" title="Add your birth date" description="Set it in Profile to preview life progress here.">
            <UButton :to="destination('/app/settings/profile')" color="primary" variant="soft">Open Profile</UButton>
          </MobileEmptyState>
        </section>
      </template>

      <template v-else-if="section === 'profile'">
        <div class="grid place-items-center gap-[9px] px-0 pb-0.5 pt-1 text-center">
          <span class="inline-flex size-16 shrink-0 items-center justify-center rounded-full bg-[var(--ui-primary)] font-display text-[23px] font-extrabold text-[var(--ui-primary-foreground)] shadow-[0_8px_18px_-12px_color-mix(in_srgb,var(--ui-primary)_70%,transparent)]">{{ profileInitial }}</span>
          <p class="max-w-full truncate text-xs text-[var(--mobile-ledger-muted)]">{{ email }}</p>
        </div>
        <MobileRowGroup label="Identity">
          <MobileSettingsField label="Display name" for-id="settings-display-name">
            <UInput id="settings-display-name" v-model="profileDraft.displayName" maxlength="80" autocomplete="name" size="lg" />
          </MobileSettingsField>
          <MobileSettingsField label="Birth date" for-id="settings-birth-date" description="Changing this re-anchors My Story without deleting memories.">
            <DatePopoverPicker
              id="settings-birth-date"
              v-model="profileDraft.birthDate"
              :week-starts-on="preferences.weekStartsOn.value"
              size="md"
              :min="minBirthDateIso"
              :max="todayKey"
              :invalid="profileBirthDateInvalid"
              aria-label="Select birth date"
            />
          </MobileSettingsField>
        </MobileRowGroup>
        <MobileRowGroup label="My Story">
          <MobileSettingsField label="Life span estimate" for-id="settings-lifespan" description="Used only for the optional life progress display.">
            <div class="flex items-center gap-2">
              <UInput id="settings-lifespan" v-model.number="profileDraft.lifespan" type="number" min="40" max="130" inputmode="numeric" class="w-28" size="lg" />
              <span class="text-sm text-muted">years</span>
            </div>
          </MobileSettingsField>
        </MobileRowGroup>
        <UAlert v-if="profileError" color="error" variant="soft" :title="profileError" />
      </template>

      <template v-else-if="section === 'notifications'">
        <div v-if="!isNative && !isPreview" class="grid justify-items-center gap-2 rounded-[var(--mobile-surface-radius)] border border-[var(--mobile-ledger-border)] bg-[color-mix(in_srgb,var(--mobile-ledger-card)_86%,var(--ui-primary)_14%)] px-[18px] py-6 text-center text-[var(--ui-primary)] shadow-[var(--mobile-ledger-shadow)] [&>strong]:font-display [&>strong]:text-lg [&>strong]:text-[var(--mobile-ledger-heading)] [&>p]:max-w-[275px] [&>p]:text-[12.5px] [&>p]:leading-[1.45] [&>p]:text-[var(--mobile-ledger-muted)]">
          <UIcon name="i-lucide-smartphone" class="size-8" />
          <strong>Available in the mobile app</strong>
          <p>Push notifications are registered per installed device.</p>
        </div>
        <template v-else>
          <div class="grid justify-items-center gap-2 rounded-[var(--mobile-surface-radius)] border border-[var(--mobile-ledger-border)] bg-[color-mix(in_srgb,var(--mobile-ledger-card)_86%,var(--ui-primary)_14%)] px-[18px] py-6 text-center text-[var(--ui-primary)] shadow-[var(--mobile-ledger-shadow)] [&>strong]:font-display [&>strong]:text-lg [&>strong]:text-[var(--mobile-ledger-heading)] [&>p]:max-w-[275px] [&>p]:text-[12.5px] [&>p]:leading-[1.45] [&>p]:text-[var(--mobile-ledger-muted)]" :data-permission="pushPermission">
            <UIcon :name="pushPermission === 'granted' ? 'i-lucide-bell-ring' : pushPermission === 'denied' ? 'i-lucide-bell-off' : 'i-lucide-bell'" class="size-8" />
            <strong>{{ pushPermission === 'granted' ? 'Notifications enabled' : pushPermission === 'denied' ? 'Permission blocked' : 'Stay connected' }}</strong>
            <p>{{ pushPermission === 'granted' ? 'This device can receive All My Days notifications.' : pushPermission === 'denied' ? 'Allow notifications in your device settings, then return here.' : 'Allow this device to receive occasional All My Days notifications.' }}</p>
          </div>
          <MobileRowGroup label="This device">
            <MobileSettingsControlRow title="Push permission" :description="pushPermission === 'granted' ? 'Granted by the system' : 'Not granted'">
              <UButton color="primary" :variant="pushPermission === 'granted' ? 'soft' : 'solid'" :loading="push.registering.value" @click="registerPush">
                {{ pushPermission === 'granted' ? 'Refresh' : 'Enable' }}
              </UButton>
            </MobileSettingsControlRow>
            <MobileSettingsControlRow title="Delivery test" description="Send one notification to registered devices">
              <UButton color="neutral" variant="soft" :loading="testingPush" :disabled="pushPermission !== 'granted'" @click="testPush">Send test</UButton>
            </MobileSettingsControlRow>
          </MobileRowGroup>
          <UAlert v-if="pushMessage" :color="pushTone === 'success' ? 'success' : pushTone === 'error' ? 'error' : 'neutral'" variant="soft" :title="pushMessage" />
        </template>
      </template>
    </div>
  </MobileScrollSurface>

  <UModal v-model:open="resetConfirmOpen" title="Reset status groups?" description="Preset status groups will be restored. Custom statuses are removed from existing journal entries." :ui="{ content: 'w-[calc(100vw-2rem)] max-w-sm rounded-lg' }">
    <template #footer><div class="flex w-full justify-end gap-2"><UButton color="neutral" variant="ghost" @click="resetConfirmOpen = false">Cancel</UButton><UButton color="error" variant="solid" @click="statusSettings.reset().then(() => { resetConfirmOpen = false })">Reset</UButton></div></template>
  </UModal>
  <UModal v-model:open="deleteConfirmOpen" :title="statusSettings.pendingDelete.value?.kind === 'group' ? 'Delete status group?' : 'Delete status option?'" description="This is already used in journal entries. Deleting it also removes those references." :ui="{ content: 'w-[calc(100vw-2rem)] max-w-sm rounded-lg' }">
    <template #footer><div class="flex w-full justify-end gap-2"><UButton color="neutral" variant="ghost" @click="statusSettings.pendingDelete.value = null">Cancel</UButton><UButton color="error" variant="solid" @click="statusSettings.confirmDelete()">Delete</UButton></div></template>
  </UModal>
</template>

<style scoped>
@media (max-width: 370px) {
  .mobile-status-series-reorder { grid-template-columns: 24px; }
  .mobile-status-series-keyboard-button { display: none; }
}
</style>
