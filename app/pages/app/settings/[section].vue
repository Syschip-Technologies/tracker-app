<script setup lang="ts">
import type {
  BodyFont,
  JournalFont,
  JournalFontSize,
  MobileStoryProgressMode,
  NeutralPalette,
  StoryCardAccentMode,
  StoryDescriptionDisplayMode,
  ThemePreference,
  TitleFont,
  WeekStartsOn
} from '~~/lib/domain/userPreferences'
import { dateKeySchema } from '~~/lib/domain/appData'
import type { JournalStatusSeries } from '~~/lib/domain/journal'
import { getEnabledJournalStatusSeries } from '~~/lib/domain/journal'

import PlanUsageCard from '~/components/billing/PlanUsageCard.vue'
import RemindersSettingsCard from '~/components/reminders/RemindersSettingsCard.vue'
import { detectBrowserTimeZone } from '~/utils/timeZone'
import { normalizeOptionsSectionId, settingsSectionLabel } from '~/utils/optionsModal'
import { LEGAL_DOCUMENTS } from '~/utils/legalDocuments'
import {
  APP_FONT_OPTIONS,
  MOBILE_JOURNAL_STATUS_COLORING_OPTIONS,
  MOBILE_STORY_PROGRESS_OPTIONS,
  STORY_ACCENT_OPTIONS,
  STORY_DESCRIPTION_OPTIONS,
  THEME_OPTIONS,
  WEEK_START_OPTIONS,
  neutralPaletteOptionsForTheme,
  neutralPaletteSelectionForTheme,
  resolveJournalTintSeriesId
} from '~/utils/settingsOptions'

type SettingsSection = 'appearance' | 'journal' | 'habits' | 'story' | 'profile' | 'billing' | 'reminders' | 'notifications' | 'privacy'

definePageMeta({
  appView: 'settings',
  middleware: ['mobile-only', 'unified-notifications'],
  validate: route => ['appearance', 'journal', 'habits', 'story', 'profile', 'billing', 'reminders', 'notifications', 'privacy'].includes(String(route.params.section))
})

const route = useRoute()
const section = computed(() => String(route.params.section) as SettingsSection)
const title = computed(() => settingsSectionLabel(normalizeOptionsSectionId(section.value)))

const preferences = useUserPreferences()
const colorMode = import.meta.client ? useColorMode() : ({ value: 'light' } as { value: string })
const effectiveTheme = computed<'light' | 'dark'>(() => (
  preferences.theme.value === 'system'
    ? (colorMode.value === 'dark' ? 'dark' : 'light')
    : preferences.theme.value
))
const { commit } = useSettingsPersistence()
const statusSettings = useJournalStatusSettings()
const haptics = useNativeHaptics()
const user = useSupabaseUser()
const { signingOut } = useSignOut()
const { isLoading: billingLoading, fetchStatus: fetchBillingStatus } = useBilling()
const accountData = useAccountDataModal()
const legalLink = useLegalLink()
const { isNative, isPreview, useMobileShell } = useMobileShellRuntime()
const { content: mobileSelectContent } = useMobileFloatingContent({ sideOffset: 6, mobile: useMobileShell })
const todayKey = useTodayKeyState()

const backTo = '/app/settings'
const destination = (path: string) => route.query.mobileShell === '1'
  ? { path, query: { mobileShell: '1' } }
  : path

const themeItems = THEME_OPTIONS
const weekItems = WEEK_START_OPTIONS
const paletteItems = computed(() => neutralPaletteOptionsForTheme(effectiveTheme.value))
const neutralPaletteModel = computed(() => neutralPaletteSelectionForTheme(
  preferences.neutralPalette.value,
  effectiveTheme.value
))
const fontItems = APP_FONT_OPTIONS
const coloringItems = MOBILE_JOURNAL_STATUS_COLORING_OPTIONS
const journalCardUsesTint = computed(() => preferences.mobileJournalCardStatusColoringMode.value === 'tint')
const descriptionItems = STORY_DESCRIPTION_OPTIONS
const storyProgressItems = MOBILE_STORY_PROGRESS_OPTIONS
const enabledStatusSeries = computed(() => getEnabledJournalStatusSeries(preferences.journalStatusSeries.value))
const tintSourceItems = computed(() => enabledStatusSeries.value.map(series => ({ label: series.label, value: series.id })))
const tintSourceModel = computed(() => resolveJournalTintSeriesId(
  preferences.journalCardTintStatusSeriesId.value,
  enabledStatusSeries.value
))
const updateTheme = (value: string | number) => void commit(() => preferences.setTheme(value as ThemePreference))
const updateWeek = (value: string | number) => void commit(() => preferences.setWeekStartsOn(value as WeekStartsOn))
const updatePalette = (value: unknown) => {
  if (effectiveTheme.value === 'light' && value === 'neutral') return
  void commit(() => preferences.setNeutralPalette(value as NeutralPalette))
}
const updateBodyFont = (value: unknown) => void commit(() => preferences.setBodyFont(value as BodyFont))
const updateTitleFont = (value: unknown) => void commit(() => preferences.setTitleFont(value as TitleFont))
const updateJournalFont = (value: unknown) => void commit(() => preferences.setJournalFont(value as JournalFont))
const updateJournalFontSize = (value: unknown) => void commit(() => preferences.setJournalFontSizeMobile(value as JournalFontSize))
const updateColoring = (value: unknown) => void commit(() => preferences.setMobileJournalCardStatusColoringMode(value as 'dots' | 'tint' | 'none'))
const updateTintSource = (value: unknown) => void commit(() => preferences.setJournalCardTintStatusSeriesId(String(value)))
const updateDescriptions = (value: unknown) => void commit(() => preferences.setStoryDescriptionDisplayMode(value as StoryDescriptionDisplayMode))
const updateStoryAccent = (value: unknown) => void commit(() => preferences.setStoryCardAccentMode(value as StoryCardAccentMode))
const updateStoryProgressMode = (value: string | number) => void commit(() => preferences.setMobileStoryProgressMode(value as MobileStoryProgressMode))
const email = computed(() => String(user.value?.email || ''))
const profileName = computed(() => preferences.displayName.value || resolveAccountDisplayName(user.value, 'Your profile'))
const profileInitial = computed(() => profileName.value.trim().charAt(0).toLocaleUpperCase() || 'A')
const profileDraft = reactive({
  displayName: '',
  birthDate: '',
  lifespan: 80
})
const profileBaseline = ref('')
const profileError = ref<string | null>(null)
const profileSaving = ref(false)
const birthDateConfirmOpen = ref(false)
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

const allowProfileNavigation = () => {
  if (profileSaving.value) return false
  if (signingOut.value) return true
  if (!profileDirty.value || !import.meta.client) return true
  return window.confirm('Discard your unsaved account changes?')
}
onBeforeRouteLeave(allowProfileNavigation)
onBeforeRouteUpdate((to, from) => to.params.section === from.params.section || allowProfileNavigation())

const saveProfile = async (birthDateChangeConfirmed = false) => {
  if (profileSaving.value) return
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
  if (birthDateChanged.value && preferences.storyBirthDate.value && !birthDateChangeConfirmed) {
    birthDateConfirmOpen.value = true
    return
  }
  birthDateConfirmOpen.value = false
  profileSaving.value = true
  profileError.value = null
  profileDraft.displayName = name
  profileDraft.lifespan = lifespan
  const submittedSnapshot = profileSnapshot.value
  preferences.setDisplayName(name)
  preferences.setStoryBirthDate(profileDraft.birthDate || null)
  preferences.setStoryLifeExpectancyYears(lifespan)
  if (!preferences.storyTimeZone.value && import.meta.client) {
    preferences.setStoryTimeZone(detectBrowserTimeZone())
  }
  const saved = await preferences.persistNow({
    displayName: name,
    storyBirthDate: profileDraft.birthDate || null,
    storyLifeExpectancyYears: lifespan,
    storyTimeZone: preferences.storyTimeZone.value
  })
  profileSaving.value = false
  if (saved) profileBaseline.value = submittedSnapshot
  else profileError.value = 'Could not save your profile. Try again.'
}

const resetConfirmOpen = ref(false)
const deleteConfirmOpen = computed({
  get: () => !!statusSettings.pendingDelete.value,
  set: value => { if (!value) statusSettings.pendingDelete.value = null }
})
const statusDeleteDescription = computed(() => {
  const target = statusSettings.pendingDelete.value
  if (!target) return 'This cannot be undone.'
  const subject = target.kind === 'group' ? `the ${target.label} status group` : `the ${target.label} option`
  return target.used
    ? `Delete ${subject}? It will also be removed from previous journal entries.`
    : `Delete ${subject}? This cannot be undone.`
})
useMobileOverlayBack(resetConfirmOpen, () => { resetConfirmOpen.value = false })
useMobileOverlayBack(deleteConfirmOpen, () => { deleteConfirmOpen.value = false })
useMobileOverlayBack(birthDateConfirmOpen, () => { birthDateConfirmOpen.value = false })

const statusSeriesOrder = ref<JournalStatusSeries[]>([])
const statusListEl = ref<HTMLElement | null>(null)
const statusReorder = useMobileListReorder<JournalStatusSeries>({
  items: () => statusSeriesOrder.value,
  setItems: items => { statusSeriesOrder.value = items },
  itemKey: series => series.id,
  listElement: statusListEl,
  onCommit: async (items) => {
    if (!await statusSettings.reorderGroups(items)) throw new Error('Status order was not saved.')
  }
})

watch(statusSettings.series, (items) => {
  if (!statusReorder.dragging.value && !statusReorder.committing.value) statusSeriesOrder.value = items.slice()
}, { immediate: true, deep: true })

const push = usePushRegistration()
const nativeCapabilities = useNativeCapabilities()
const nativeLifecycle = useNativeLifecycle()
const reminders = useReminders()
const pushAvailable = ref<boolean | null>(null)
const pushPermission = ref<'prompt' | 'granted' | 'denied' | 'unknown'>('unknown')
const pushPermissionReady = ref(false)
const pushEnabling = ref(false)
const pushSetupFailed = ref(false)
const pushMessage = ref<string | null>(null)
const confirmToast = useConfirmationToast()
const pushAccountId = computed(() => {
  const current = user.value as { id?: string; sub?: string } | null
  return current?.id || current?.sub || null
})
// Also shown while account delivery is off, so turning it on is always this explicit tap (never a side effect).
const pushDeliveryOff = computed(() => reminders.settings.value?.deliveryOptIn === false)
const showPushSetup = computed(() => (isNative.value || isPreview.value) && pushPermissionReady.value
  && (pushPermission.value !== 'granted' || pushSetupFailed.value || pushDeliveryOff.value))
let pushPermissionRequest = 0
let pushDisposed = false
let removePushResume: (() => void) | undefined

const refreshPushPermission = async () => {
  if (pushEnabling.value || pushDisposed) return
  const request = ++pushPermissionRequest
  if (!isNative.value) {
    pushAvailable.value = isPreview.value ? true : null
    pushPermission.value = isPreview.value ? 'prompt' : 'unknown'
    pushPermissionReady.value = true
    return
  }
  try {
    const available = await nativeCapabilities.isPushNotificationsConfigured()
    const result = available ? await push.refreshPermission() : null
    if (request !== pushPermissionRequest || pushDisposed) return
    pushAvailable.value = available
    pushPermission.value = result?.receive === 'granted' || result?.receive === 'denied' || result?.receive === 'prompt'
      ? result.receive
      : 'unknown'
  } catch {
    if (request !== pushPermissionRequest || pushDisposed) return
    pushPermission.value = 'unknown'
  } finally {
    if (request === pushPermissionRequest && !pushDisposed) pushPermissionReady.value = true
  }
}

const registerPush = async () => {
  if (pushEnabling.value) return
  const accountId = pushAccountId.value
  pushEnabling.value = true
  pushPermissionRequest += 1
  pushMessage.value = null
  try {
    const result = await push.register()
    if (pushDisposed || accountId !== pushAccountId.value) return
    if (!result?.ok) {
      if (result?.reason === 'permission-denied') pushPermission.value = 'denied'
      // Keep the row (message and retry) visible when a granted device fails to register.
      else if (result?.reason !== 'not-native' && result?.reason !== 'not-configured') pushSetupFailed.value = true
      pushMessage.value = result?.reason === 'not-native'
        ? 'Push registration is available in the installed mobile app.'
        : result?.reason === 'permission-denied'
          ? 'Notifications are blocked in system settings.'
          : (result?.message || 'Could not register this device.')
      void haptics.error()
      return
    }
    pushSetupFailed.value = true
    await reminders.updateSettings({ deliveryOptIn: true })
    if (pushDisposed || accountId !== pushAccountId.value) return
    pushSetupFailed.value = false
    pushPermission.value = 'granted'
    // Account consent advances schedule revisions; refresh before the next edit.
    void reminders.fetchSchedules().catch(() => undefined)
    confirmToast({ title: 'Notifications enabled' })
    void haptics.success()
  } catch {
    if (pushDisposed || accountId !== pushAccountId.value) return
    pushSetupFailed.value = true
    pushMessage.value = 'Could not enable notifications. Try again.'
    void haptics.error()
  } finally {
    pushEnabling.value = false
  }
}

// Turning a reminder on (its switch or a new one) asks for this device's permission when it isn't granted (owner,
// 2026-11-27): the system prompt is the consent, as with Enable, and a denial shows on the device row. With permission
// granted it never turns on account delivery silently; the device row's Enable stays the explicit way.
const ensurePushForReminder = async () => {
  if (!isNative.value || pushEnabling.value || pushDisposed) return
  const accountId = pushAccountId.value
  try {
    if (!(await nativeCapabilities.isPushNotificationsConfigured())) return
    const permission = await push.refreshPermission()
    if (pushDisposed || pushEnabling.value || accountId !== pushAccountId.value) return
    if (permission?.receive === 'granted') return
  } catch {
    return
  }
  await registerPush()
}

watch(pushAccountId, () => {
  pushMessage.value = null
  pushSetupFailed.value = false
})
watch(section, value => {
  if (value === 'notifications') void refreshPushPermission()
}, { immediate: import.meta.client })
onMounted(async () => {
  const remove = await nativeLifecycle.onResume(() => {
    if (section.value === 'notifications') void refreshPushPermission()
  })
  if (pushDisposed) remove()
  else removePushResume = remove
})
onBeforeUnmount(() => {
  pushDisposed = true
  pushPermissionRequest += 1
  removePushResume?.()
})
</script>

<template>
  <div class="mobile-settings-page flex min-h-0 flex-col">
    <MobileSettingsHeader :title="title" :back-to="backTo">
      <template #actions>
        <UButton v-if="section === 'profile'" color="primary" variant="ghost" class="min-h-11 font-bold" :loading="profileSaving" :disabled="!profileDirty" @click="saveProfile()">Save</UButton>
        <UButton
          v-else-if="section === 'billing'"
          color="neutral"
          variant="soft"
          size="sm"
          square
          icon="i-lucide-refresh-cw"
          aria-label="Refresh purchases and usage"
          class="mobile-icon-button mobile-icon-button--page-header mobile-icon-button--header"
          :loading="billingLoading"
          @click="fetchBillingStatus(true).catch(() => undefined)"
        />
      </template>
    </MobileSettingsHeader>
    <MobileScrollSurface :padded="false" class="min-h-0 flex-1">
      <div class="flex min-h-full flex-col gap-[22px] px-[var(--mobile-page-x)] pb-7 pt-4 [&_.mobile-section-label]:text-center">

      <template v-if="section === 'appearance'">
        <MobileRowGroup label="Theme">
          <MobileSettingsControlRow title="Theme">
            <MobileSegmentedControl :model-value="preferences.theme.value" :items="themeItems" aria-label="Theme mode" @update:model-value="updateTheme" />
          </MobileSettingsControlRow>
          <MobileSettingsControlRow title="Base palette" description="Neutral shade used across light and dark surfaces.">
            <USelect :model-value="neutralPaletteModel" :items="paletteItems" value-key="value" label-key="label" size="sm" :content="mobileSelectContent" class="w-36 max-w-full" aria-label="Base palette" @update:model-value="updatePalette" />
          </MobileSettingsControlRow>
        </MobileRowGroup>
        <MobileRowGroup label="Typography">
          <MobileSettingsControlRow title="Title font">
            <USelect :model-value="preferences.titleFont.value" :items="fontItems" value-key="value" label-key="label" size="sm" :content="mobileSelectContent" class="w-36 max-w-full" aria-label="Title font" @update:model-value="updateTitleFont" />
          </MobileSettingsControlRow>
          <MobileSettingsControlRow title="Body font">
            <USelect :model-value="preferences.bodyFont.value" :items="fontItems" value-key="value" label-key="label" size="sm" :content="mobileSelectContent" class="w-36 max-w-full" aria-label="Body font" @update:model-value="updateBodyFont" />
          </MobileSettingsControlRow>
        </MobileRowGroup>
      </template>

      <template v-else-if="section === 'journal'">
        <MobileRowGroup label="Writing">
          <MobileSettingsControlRow title="Writing font" description="Sets the font used while reading and writing long-form journal entries.">
            <JournalFontSelect :model-value="preferences.journalFont.value" size="sm" :content="mobileSelectContent" aria-label="Journal writing font" @update:model-value="updateJournalFont" />
          </MobileSettingsControlRow>
          <MobileSettingsControlRow title="Writing size" description="Sets long-form journal text on mobile from 10 to 24 px.">
            <JournalFontSizeSelect :model-value="preferences.journalFontSizeMobile.value" size="sm" :content="mobileSelectContent" aria-label="Mobile journal writing font size" @update:model-value="updateJournalFontSize" />
          </MobileSettingsControlRow>
        </MobileRowGroup>
        <MobileRowGroup label="Reading">
          <MobileSettingsControlRow title="Week starts on">
            <MobileSegmentedControl :model-value="preferences.weekStartsOn.value" :items="weekItems" aria-label="First day of the week" @update:model-value="updateWeek" />
          </MobileSettingsControlRow>
        </MobileRowGroup>
        <MobileRowGroup label="Status coloring">
          <MobileSettingsControlRow title="Status coloring" description="Choose whether saved statuses appear in Journal as dots, a tinted day, or neither.">
            <USelect :model-value="preferences.mobileJournalCardStatusColoringMode.value" :items="coloringItems" value-key="value" label-key="label" size="sm" :content="mobileSelectContent" class="w-36 max-w-full" aria-label="Journal status display" @update:model-value="updateColoring" />
          </MobileSettingsControlRow>
          <MobileSettingsControlRow v-if="journalCardUsesTint" title="Tint source" description="Choose which status group colors tinted days in Journal and the journal card on Today.">
            <USelect v-if="tintSourceItems.length" :model-value="tintSourceModel" :items="tintSourceItems" value-key="value" label-key="label" size="sm" :content="mobileSelectContent" class="w-36 max-w-full" aria-label="Journal tint source" @update:model-value="updateTintSource" />
            <span v-else class="max-w-[145px] text-right text-caption leading-snug text-[var(--mobile-ledger-muted)]">Enable a status group first.</span>
          </MobileSettingsControlRow>
        </MobileRowGroup>
        <section class="space-y-1.5">
          <div class="flex min-h-7 justify-center">
            <MobileSettingsLabelWithInfo>
              <p class="mobile-settings-label-with-info__text mobile-section-label !mb-0"><span>Status groups</span></p>
              <MobileSettingsInfoButton plain text="Enable, reorder, and edit the statuses available when logging a day in Journal or Today." label="About status groups" />
            </MobileSettingsLabelWithInfo>
          </div>
          <div ref="statusListEl" class="mobile-group">
            <div v-for="series in statusSeriesOrder" :key="series.id" class="mobile-reorder-row flex min-h-[62px] items-center gap-2 border-b border-[var(--mobile-ledger-divider)] px-2.5 py-2 last:border-b-0" :data-mobile-reorder-id="series.id" :data-dragging="statusReorder.activeId.value === series.id">
              <div class="shrink-0" aria-label="Reorder status group">
                <button type="button" data-reorder-handle class="inline-flex min-h-11 w-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-full text-[color:var(--mobile-ledger-muted)] active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[color-mix(in_srgb,var(--ui-primary)_45%,transparent)]" :aria-label="`Drag ${series.label} to reorder. Use the up and down arrow keys when focused.`" @pointerdown="statusReorder.start($event, series.id)" @keydown.up.prevent="statusReorder.move(series.id, -1)" @keydown.down.prevent="statusReorder.move(series.id, 1)">
                  <UIcon name="i-lucide-grip-vertical" class="size-4" aria-hidden="true" />
                </button>
              </div>
              <USwitch :model-value="series.enabled" :aria-label="`${series.enabled ? 'Disable' : 'Enable'} ${series.label}`" @update:model-value="statusSettings.setEnabled(series.id, Boolean($event))" />
              <UButton :to="destination(`/app/settings/journal/status/${series.id}`)" color="neutral" variant="ghost" class="min-h-11 min-w-0 flex-1 justify-start px-1.5">
                <span class="min-w-0 text-left">
                  <strong class="line-clamp-2 text-sm leading-tight">{{ series.label }}</strong>
                  <span class="mt-0.5 block text-xs text-muted">{{ series.options.length }} options</span>
                </span>
              </UButton>
              <UButton color="error" variant="soft" square icon="i-lucide-trash-2" class="mobile-icon-button mobile-icon-button--danger shrink-0" :aria-label="`Delete ${series.label}`" @click="statusSettings.requestGroupDelete(series.id)" />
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
          <MobileErrorState v-if="statusSettings.error.value" title="Status groups not saved" :message="statusSettings.error.value" />
        </section>
      </template>

      <template v-else-if="section === 'habits'">
        <MobileRowGroup label="Habit rows">
          <MobileSettingsControlRow title="Streak pill" description="Show continuous streaks for habits.">
            <USwitch :model-value="preferences.habitsShowStreakPill.value" aria-label="Show streak pill" @update:model-value="commit(() => preferences.setHabitsShowStreakPill(Boolean($event)))" />
          </MobileSettingsControlRow>
          <MobileSettingsControlRow title="Divide into sections" description="Group the Habits list into Due today, In progress, Done, and Behind sections.">
            <USwitch :model-value="preferences.mobileHabitsDivideIntoSections.value" aria-label="Divide habits into sections" @update:model-value="commit(() => preferences.setMobileHabitsDivideIntoSections(Boolean($event)))" />
          </MobileSettingsControlRow>
        </MobileRowGroup>
      </template>

      <template v-else-if="section === 'story'">
        <MobileRowGroup label="Display">
          <MobileSettingsControlRow title="Card accents" description="Show category color as a dot, a soft card tint, or not at all.">
            <USelect :model-value="preferences.storyCardAccentMode.value" :items="STORY_ACCENT_OPTIONS" value-key="value" label-key="label" size="sm" :content="mobileSelectContent" class="w-28 max-w-full" aria-label="Story card accents" @update:model-value="updateStoryAccent" />
          </MobileSettingsControlRow>
          <MobileSettingsControlRow title="Header progress" description="Choose what the thin line under the My Story header tracks. Select None to hide the line.">
            <USelect :model-value="preferences.mobileStoryProgressMode.value" :items="storyProgressItems" value-key="value" label-key="label" size="sm" :content="mobileSelectContent" class="w-36 max-w-full" aria-label="My Story header progress" @update:model-value="updateStoryProgressMode" />
          </MobileSettingsControlRow>
          <MobileSettingsControlRow title="Show descriptions" description="Choose which event and phase cards show description previews in My Story.">
            <USelect :model-value="preferences.storyDescriptionDisplayMode.value" :items="descriptionItems" value-key="value" label-key="label" size="sm" :content="mobileSelectContent" class="w-36 max-w-full" aria-label="Story descriptions" @update:model-value="updateDescriptions" />
          </MobileSettingsControlRow>
        </MobileRowGroup>
      </template>

      <template v-else-if="section === 'profile'">
        <div class="grid place-items-center gap-[9px] px-0 pb-0.5 pt-1 text-center">
          <span class="inline-flex size-16 shrink-0 items-center justify-center rounded-full bg-[var(--ui-primary)] font-display text-2xl font-extrabold text-[var(--ui-primary-foreground)] shadow-[0_8px_18px_-12px_color-mix(in_srgb,var(--ui-primary)_70%,transparent)]">{{ profileInitial }}</span>
        </div>
        <MobileRowGroup label="Identity">
          <MobileSettingsField label="Display name" for-id="settings-display-name">
            <UInput id="settings-display-name" v-model="profileDraft.displayName" maxlength="80" autocomplete="name" size="lg" />
          </MobileSettingsField>
          <MobileSettingsField label="Birth date" for-id="settings-birth-date">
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
          <MobileSettingsField label="Life span estimate" for-id="settings-lifespan" description="Used only to estimate the optional life progress bar in My Story.">
            <div class="flex items-center gap-2">
              <UInput id="settings-lifespan" v-model.number="profileDraft.lifespan" type="number" min="40" max="130" inputmode="numeric" class="w-28" size="lg" />
              <span class="text-sm text-muted">years</span>
            </div>
          </MobileSettingsField>
          <MobileSettingsControlRow v-if="user" title="Email">
            <span class="min-w-0 break-all text-sm text-highlighted">{{ email }}</span>
          </MobileSettingsControlRow>
        </MobileRowGroup>
        <MobileRowGroup label="Local time">
          <MobileSettingsControlRow title="Time zone">
            <ReminderTimeZoneControl />
          </MobileSettingsControlRow>
        </MobileRowGroup>
        <MobileErrorState v-if="profileError" title="Profile not saved" :message="profileError" />
        <MobileRowGroup label="Your data">
          <MobileListRow title="Export data" icon="i-lucide-download" icon-style="plain" :disabled="profileSaving" @click="accountData.launch('mobile-settings', 'export')" />
          <MobileListRow title="Delete account" icon="i-lucide-trash-2" icon-style="plain" destructive :disabled="profileSaving" @click="accountData.launch('mobile-settings', 'delete')" />
        </MobileRowGroup>
      </template>

      <template v-else-if="section === 'billing'">
        <PlanUsageCard mobile />
      </template>

      <template v-else-if="section === 'privacy'">
        <MobileRowGroup label="Privacy">
          <AnalyticsConsentControl mobile />
        </MobileRowGroup>
        <MobileRowGroup label="Policies">
          <MobileListRow v-for="doc in LEGAL_DOCUMENTS" :key="doc.id" :title="doc.label" :to="legalLink(doc.to).to" trailing-icon="i-lucide-arrow-up-right" />
        </MobileRowGroup>
      </template>

      <template v-else-if="section === 'notifications'">
        <RemindersSettingsCard :device-ready="pushPermissionReady" @reminder-enabled="ensurePushForReminder">
          <template #device>
            <MobileRowGroup v-if="showPushSetup" label="This device">
              <MobileSettingsControlRow
                title="Push notifications"
                :detail="pushSetupFailed
                  ? 'Reminder setup needs retrying'
                  : pushAvailable === false
                  ? 'Unavailable in this build'
                  : pushPermission === 'denied'
                    ? 'Blocked in system settings'
                    : pushPermission === 'granted'
                      ? 'Off for this account'
                      : 'Permission needed'"
              >
                <UButton
                  color="primary"
                  variant="solid"
                  :loading="pushEnabling"
                  :disabled="pushAvailable === false"
                  @click="registerPush"
                >
                  Enable
                </UButton>
              </MobileSettingsControlRow>
            </MobileRowGroup>
            <UAlert v-if="showPushSetup && pushMessage" color="error" variant="soft" :title="pushMessage" />
          </template>
        </RemindersSettingsCard>
      </template>
      </div>
    </MobileScrollSurface>
    <MobileConfirmDialog v-model:open="resetConfirmOpen" title="Reset status groups?" description="Preset status groups will be restored. Custom statuses are removed from existing journal entries." confirm-label="Reset" confirm-icon="i-lucide-rotate-ccw" @confirm="statusSettings.reset().then(() => { resetConfirmOpen = false })" />
    <MobileConfirmDialog v-model:open="deleteConfirmOpen" :title="statusSettings.pendingDelete.value?.kind === 'group' ? 'Delete status group?' : 'Delete status option?'" :description="statusDeleteDescription" @confirm="statusSettings.confirmDelete()" />
    <MobileConfirmDialog v-model:open="birthDateConfirmOpen" title="Change birth date?" description="This re-anchors your My Story timeline without deleting existing memories." confirm-label="Save changes" confirm-icon="i-lucide-check" confirm-color="primary" :loading="profileSaving" @confirm="saveProfile(true)" />
  </div>
</template>
