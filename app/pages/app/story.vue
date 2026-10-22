<!--
  Invariants:
  Setup invitation shows only while there are no saved memories/phases (examples excluded) and (!birthDateReady || !lifeSetupDismissed); loading waits for capabilities while the user is a setup candidate to avoid flicker. openLifeSetup re-checks hasSavedStoryItems. Continue requires a valid active draft and an empty timeline.
  Both platforms' invitation card uses initialLifeSetupAvailable, so "Not now" stops it offering guided setup (Add manually remains). Deliberate entry points (web right panel, mobile Add sheet) use canStartLifeSetup and stay available.
  Example editors open read-only (isReadonlyExample); callers keep drafts when a plan limit rejects a save (useBillingPaywall).
  T0049: `?setup=first-run` (from middleware/first-run.ts) opens Life Setup once after capabilities settle and writes lifeSetupFirstRunOffered only after it opened; closing it without saving returns to Today, saving stays here. `?setup=resume` reopens the review a web checkout left from, only for the remembered account and draft. The next-step card shows once after the first save; its marker is written on mount.
-->
<script setup lang="ts">
import { useToast } from '@nuxt/ui/composables/useToast';
import { defineAsyncComponent } from 'vue';
import { buildStoryExampleEvent, buildStoryExamplePhase } from '~~/lib/domain/firstLoadExamples';
import type { StoryEvent, StoryEventCreateInput, StoryEventMediaItem, StoryEventUpdateInput, StoryPhase, StoryPhaseCreateInput, StoryPhaseUpdateInput } from '~~/lib/domain/story';
import type { StoryIngestionItem } from '~~/lib/domain/storyIngestion';
import type { StorySectionMode } from '~~/lib/domain/storySpineLayout';
import { billingMutationProblem } from '~~/lib/domain/billingErrors';
import { PLAN_LIMITS } from '~~/lib/domain/billing';
import { settleFirstRunLifeSetup, useFirstRunLifeSetupAttempted } from '~/utils/firstRunLifeSetup';
import { readLifeSetupCheckoutReturn, rememberLifeSetupCheckoutReturn } from '~/utils/lifeSetupCheckoutReturn';
import { todayKey } from '~/utils/dates';
import type { MobileStoryEditorSave, MobileStorySelection } from '~/types/mobileStory';
import type { MediaUploadProgress } from '~/types/mediaUpload';
import { buildMobileStoryMutation } from '~/utils/mobileStorySave';

type EventModalSavePayload = {
  id?: string;
  create?: StoryEventCreateInput;
  patch?: StoryEventUpdateInput;
  addMediaFiles?: Array<{ id: string; file: File }>;
  phoneDraftId?: string | null;
  close?: boolean;
};

type PhaseModalSavePayload = {
  id?: string;
  create?: StoryPhaseCreateInput;
  patch?: StoryPhaseUpdateInput;
  addMediaFiles?: Array<{ id: string; file: File }>;
  phoneDraftId?: string | null;
  close?: boolean;
};

type StoryDeleteTarget = {
  kind: 'phase' | 'event';
  id: string;
  title: string;
};

const StoryDeleteConfirmModal = defineAsyncComponent(() => import('~/components/story/StoryDeleteConfirmModal.vue'));

definePageMeta({
  middleware: 'auth',
  appView: 'story'
});

const {
  storyBirthDate,
  storyCategories,
  storyTimeZone,
  storyDescriptionDisplayMode,
  storyCardAccentMode,
  mobileStoryProgressMode,
  storyLifeExpectancyYears,
  storyShowStats,
  weekStartsOn,
  examplesDismissed,
  lifeSetupDismissed,
  lifeSetupNextStepShown,
  dismissExample,
  dismissLifeSetup,
  markLifeSetupShown,
  setStoryBirthDate,
  refresh: refreshPreferences,
  persistNow,
  loading: prefsLoading
} = useUserPreferences();
const { useMobileShell } = useMobileShellRuntime();
const toast = useToast();
const appApi = useAppApi();
const contextualReminderOffer = useContextualReminderOffer();
const billingPaywall = useBillingPaywall();
const billing = useBilling();
const lifeSetupStoryQuota = computed(() => ({
  used: billing.status.value?.usage.storyItems.used ?? null,
  limit: billing.status.value?.quotaEnforcementEnabled
    ? billing.status.value.usage.storyItems.limit
    : null
}));
// T0049: Free users see the combined Story limit before sharing; Pro users and unenforced plans do not.
const lifeSetupFreeStoryLimit = computed(() => (
  billing.status.value?.quotaEnforcementEnabled && billing.status.value.plan === 'free'
    ? PLAN_LIMITS.free.maxStoryItems
    : null
));
const lifeSetupAnnualPrice = computed(() => billing.offers.value.find((offer) => offer.cadence === 'annual')?.price ?? null);
// While a web checkout return is confirming, the review waits instead of re-showing the offer; an
// unconfirmed or cancelled return ends that wait and the offer comes back.
const lifeSetupPurchasePending = computed(() => billing.webReturnPending.value);

const {
  phases,
  events,
  loading: storyStoreLoading,
  dataReady,
  error: storyStoreError,
  load: loadStory,
  createPhase,
  updatePhase,
  deletePhase,
  createEvent,
  updateEvent,
  deleteEvent,
  attachEventMedia,
  attachPhaseMedia,
  detachEventMedia,
  detachPhaseMedia,
  reorderEventMedia,
  reorderPhaseMedia,
  clearCategoryReferences
} = useStoryData();
const { uploadAndAttachStoryMedia } = useStoryMediaUpload({ attachEventMedia, attachPhaseMedia });
const { refresh: refreshHome } = useHomeData();
const route = useRoute();
const router = useRouter();
const firstQueryValue = (value: unknown) => Array.isArray(value) ? value[0] : value;
const {
  memoryDetailsDraft,
  clearMemoryDetailsDraft
} = useHomeComposerDrafts();

const birthDateReady = computed(() => !!storyBirthDate.value);
const EXAMPLE_STORY_BIRTH_DATE = '1990-01-01';
const birthDateForCanvas = computed(() => storyBirthDate.value ?? EXAMPLE_STORY_BIRTH_DATE);
const storyPageData = useStoryPageData();
const storyLoading = computed(() => (
  (storyStoreLoading.value || storyPageData.pending.value)
  && !dataReady.value
));
const storyLoadError = computed(() => {
  if (dataReady.value) return null;
  const pageError = storyPageData.error.value;
  if (pageError) {
    return pageError instanceof Error
      ? pageError.message
      : String((pageError as { message?: string })?.message ?? pageError);
  }
  return storyStoreError.value;
});
const storyCanvasReady = computed(() => dataReady.value && !storyLoading.value);
const storyWaitingForData = computed(() => !dataReady.value && !storyLoadError.value);
const storyExample = computed(() => (
  dataReady.value
  && phases.value.length === 0
  && events.value.length === 0
  && !examplesDismissed.value.story
    ? {
        phase: buildStoryExamplePhase(),
        event: buildStoryExampleEvent()
      }
    : null
));
const storyCanvasPhases = computed(() => storyExample.value ? [storyExample.value.phase] : phases.value);
const storyCanvasEvents = computed(() => storyExample.value ? [storyExample.value.event] : events.value);

let storyViewOccurrenceId = '';
let storyViewSent = false;
const recordLoadedStoryView = () => {
  if (!import.meta.client || document.visibilityState !== 'visible' || !dataReady.value || storyViewSent) return;
  storyViewSent = true;
  storyViewOccurrenceId = storyViewOccurrenceId || crypto.randomUUID();
  void appApi.fetchApi('/api/analytics/session', {
    method: 'POST',
    body: { mode: 'story_view', source: 'story', occurrenceId: storyViewOccurrenceId }
  }).catch(() => undefined);
};
const handleStoryVisibility = () => {
  if (document.visibilityState === 'hidden') {
    storyViewSent = false;
    storyViewOccurrenceId = '';
    return;
  }
  recordLoadedStoryView();
};
watch(dataReady, recordLoadedStoryView, { flush: 'post' });
onMounted(() => {
  document.addEventListener('visibilitychange', handleStoryVisibility);
  recordLoadedStoryView();
});
onBeforeUnmount(() => document.removeEventListener('visibilitychange', handleStoryVisibility));

const lifeSetup = useStoryLifeSetup({
  onCommitted: async (canonicalIds) => {
    const [storyRefresh, homeRefresh] = await Promise.allSettled([
      loadStory({ force: true, throwOnError: true }),
      refreshHome({ force: true, silent: true })
    ]);
    // The first save shows the next-step card above the timeline, so the view stays at the top.
    const showNextStep = !lifeSetupNextStepShown.value;
    if (storyRefresh.status === 'fulfilled' && !showNextStep) {
      await nextTick();
      const dates = [
        ...events.value.filter((item) => canonicalIds.includes(item.id)).map((item) => item.eventDate),
        ...phases.value.filter((item) => canonicalIds.includes(item.id)).map((item) => item.startDate)
      ].sort();
      const newestDate = dates.at(-1);
      if (newestDate) storyCanvasRef.value?.scrollToDateKey(newestDate);
    }
    const refreshFailed = storyRefresh.status === 'rejected' || homeRefresh.status === 'rejected';
    toast.add({
      title: `${canonicalIds.length} ${canonicalIds.length === 1 ? 'item' : 'items'} added to My Story`,
      description: refreshFailed ? 'Saved successfully. Refresh if the new items are not visible yet.' : undefined,
      color: 'success'
    });
    if (showNextStep) nextStepVisible.value = true;
  }
});
// T0049: one dismissible next step after the first Life Setup save, once per account; the marker is
// written when the card actually mounts (handleNextStepShown).
const nextStepVisible = ref(false);
const handleNextStepShown = () => { void markLifeSetupShown('lifeSetupNextStepShown'); };
const lifeSetupBillingCommitProblem = computed(() => billingMutationProblem(lifeSetup.lastCommitError.value));
const {
  data: hydratedLifeSetupCapabilities,
  pending: lifeSetupCapabilitiesPending,
  status: lifeSetupCapabilitiesStatus
} = useAsyncData(
  'page:story:life-setup-capabilities',
  () => lifeSetup.loadCapabilities(),
  { lazy: true }
);
watch(hydratedLifeSetupCapabilities, (value) => {
  if (value) lifeSetup.applyCapabilities(value);
}, { immediate: true });
const lifeSetupHasDraft = computed(() => !!lifeSetup.capabilities.value?.activeDraft);
const hasSavedStoryItems = computed(() => phases.value.length > 0 || events.value.length > 0);
const canStartLifeSetup = computed(() => !hasSavedStoryItems.value && !!lifeSetup.capabilities.value?.available);
const canResumeLifeSetup = computed(() => canStartLifeSetup.value && lifeSetupHasDraft.value);
const initialLifeSetupAvailable = computed(() => (
  canResumeLifeSetup.value
  || (canStartLifeSetup.value && !lifeSetupDismissed.value)
));
const storySetupCandidate = computed(() => (
  !hasSavedStoryItems.value
  && (!birthDateReady.value || !lifeSetupDismissed.value)
));
const showLifeSetupInvitation = computed(() => dataReady.value && (storySetupCandidate.value || canResumeLifeSetup.value));
const storyPageLoading = computed(() => (
  prefsLoading.value
  || storyLoading.value
  || storyWaitingForData.value
  || (storySetupCandidate.value && lifeSetupCapabilitiesPending.value)
));
const dismissLifeSetupInvitation = async () => {
  dismissLifeSetup();
  await persistNow({ lifeSetupDismissed: true });
};
const { capture: captureAnalytics } = useAnalytics();
const lifeSetupPlatform = computed(() => useMobileShell.value ? getCapacitorNativePlatform() : 'web');
const trackedLifeSetupReviews = new Set<string>();
const trackedLifeSetupStarts = new Set<string>();
const openLifeSetup = async (surface: 'first_run' | 'story' = 'story'): Promise<boolean> => {
  if (!dataReady.value || hasSavedStoryItems.value) return false;
  const resume = canResumeLifeSetup.value;
  if (!(await lifeSetup.openFlow())) return false;
  if (!billing.status.value) void billing.fetchStatus().catch(() => undefined);
  const draftId = lifeSetup.draft.value?.id;
  if (draftId && !trackedLifeSetupStarts.has(draftId)) {
    trackedLifeSetupStarts.add(draftId);
    captureAnalytics('life_setup_started', { platform: lifeSetupPlatform.value, outcome_code: resume ? 'resumed' : 'new', surface });
  }
  return true;
};
const lifeSetupOpenError = () => hasSavedStoryItems.value
  ? 'Life Setup is only available before adding a memory or phase.'
  : lifeSetup.error.value ?? 'Please try again from Add to My Story.';
const openLifeSetupWithFeedback = async () => {
  if (await openLifeSetup()) return;
  toast.add({
    title: 'Could not open Life Setup',
    description: lifeSetupOpenError(),
    color: 'error'
  });
};
const openMobileLifeSetup = async () => {
  if (await openLifeSetup()) return;
  throw new Error(lifeSetupOpenError());
};
const handleLifeSetupProcess = async (take: Parameters<typeof lifeSetup.processSource>[0]) => {
  const openedReview = await lifeSetup.processSource(take);
  const draftId = lifeSetup.draft.value?.id;
  if (openedReview && draftId && !trackedLifeSetupReviews.has(draftId)) {
    trackedLifeSetupReviews.add(draftId);
    captureAnalytics('life_setup_review_opened', { platform: lifeSetupPlatform.value, source_kind: lifeSetup.sourceKind.value, proposal_count: lifeSetup.draft.value?.items.length ?? 0 });
  }
};
const handleLifeSetupSaveReview = (items: StoryIngestionItem[]) => lifeSetup.scheduleReviewSave(items);
// The commit closes the flow before its receipt is reconciled, so first-run routing reads this flag.
let lifeSetupCommitInFlight = false;
const handleLifeSetupCommit = async (items: StoryIngestionItem[]) => {
  lifeSetupCommitInFlight = true;
  let receipt: Awaited<ReturnType<typeof lifeSetup.commit>>;
  try {
    receipt = await lifeSetup.commit(items);
  } finally {
    lifeSetupCommitInFlight = false;
  }
  if (receipt) {
    void billing.fetchStatus().catch(() => undefined);
    return;
  }
  const commitError = lifeSetup.lastCommitError.value;
  if (!commitError) return;
  const quota = billingMutationProblem(commitError);
  if (quota?.code === 'quota_exceeded' && quota.resource === 'story_items') {
    // A plan-limit rejection refreshes usage and re-shows the reveal offer inline, not an error or a dialog.
    await billing.fetchStatus(true).catch(() => undefined);
    lifeSetup.clearCommitError();
    return;
  }
  const problem = billingPaywall.handleMutationError(commitError, {
    action: 'guided_story', requestedDelta: items.filter(item => item.included).length,
    onUnlocked: () => handleLifeSetupCommit(items)
  });
  if (problem) void billing.fetchStatus(true).catch(() => undefined);
};
const handleGuidedUpgrade = async (selectedCount: number, items: StoryIngestionItem[]) => {
  const request = {
    resource: 'story_items', action: 'guided_story', requestedDelta: Math.max(1, selectedCount)
  } as const;
  const draftId = lifeSetup.draft.value?.id;
  const userId = currentStoryUserId();
  if (!draftId || !userId) return;
  // A web checkout leaves the page and its return reopens this review from the server, so the
  // selection must be saved first; a failed save keeps the review and its error open instead.
  try {
    await lifeSetup.flushReview(items);
  } catch {
    return;
  }
  if (!lifeSetup.open.value || lifeSetup.draft.value?.id !== draftId) return;
  rememberLifeSetupCheckoutReturn(userId, draftId);
  if (!billingPaywall.showLimitDetails(request)) void billingPaywall.admit(request);
};
// The Pro screen closing without leaving for checkout forgets the remembered review.
watch(() => billingPaywall.isPresenting(), (presenting, wasPresenting) => {
  if (wasPresenting && !presenting) readLifeSetupCheckoutReturn();
});
watch(() => billing.status.value?.quotaEnforcementEnabled && lifeSetup.open.value && lifeSetup.draft.value?.state === 'review', (reviewing) => {
  if (reviewing && !billing.offers.value.length) void billing.loadOffers().catch(() => undefined);
}, { immediate: true });
watch([() => lifeSetupStoryQuota.value.used, () => lifeSetupStoryQuota.value.limit], ([used, limit], previous) => {
  if (used === previous?.[0] && limit === previous?.[1]) return;
  const problem = billingMutationProblem(lifeSetup.lastCommitError.value);
  if (problem?.code === 'billing_unavailable' || problem?.resource === 'story_items') lifeSetup.clearCommitError();
});
const handleLifeSetupSaveLater = async (items: StoryIngestionItem[] | null, onComplete?: (closed: boolean) => void) => {
  const draftId = lifeSetup.draft.value?.id;
  let closed = false;
  try {
    const saved = items ? (await lifeSetup.flushReview(items), true) : await lifeSetup.saveCapture();
    if (saved && draftId && lifeSetup.open.value && lifeSetup.draft.value?.id === draftId && !lifeSetup.conflict.value) {
      await lifeSetupFlowRef.value?.discardRecording();
      if (lifeSetup.open.value && lifeSetup.draft.value?.id === draftId) {
        lifeSetup.closeFlow();
        closed = true;
      }
    }
  } catch { /* the flow keeps local edits open and shows its save error */ }
  finally { onComplete?.(closed); }
};
const handleLifeSetupReplaceSource = async (
  items: StoryIngestionItem[],
  take: Parameters<typeof lifeSetup.processSource>[0]
) => {
  const draftId = lifeSetup.draft.value?.id;
  try {
    await lifeSetup.flushReview(items);
    if (!draftId || !lifeSetup.open.value || lifeSetup.draft.value?.id !== draftId) return;
    const replaced = await lifeSetup.replaceSource();
    if (replaced) await handleLifeSetupProcess(take);
  } catch { /* preserve review edits and show the existing save/conflict error */ }
};
const lifeSetupFlowRef = ref<{
  requestClose: () => Promise<void>;
  requestBack: () => Promise<void>;
  discardRecording: () => Promise<void>;
} | null>(null);
const requestLifeSetupClose = () => {
  if (billingPaywall.isPresenting()) return;
  void lifeSetupFlowRef.value?.requestClose();
};
const requestLifeSetupBack = () => {
  if (billingPaywall.isPresenting()) return;
  void lifeSetupFlowRef.value?.requestBack();
};
let lifeSetupOfferedTracked = false;
const lifeSetupFirstRun = ref(firstQueryValue(route.query.setup) === 'first-run');
const lifeSetupOfferVisible = computed(() => (
  showLifeSetupInvitation.value
  && initialLifeSetupAvailable.value
));
watch(lifeSetupOfferVisible, (offered) => {
  if (offered && !lifeSetupOfferedTracked && !lifeSetupFirstRun.value) {
    lifeSetupOfferedTracked = true;
    captureAnalytics('life_setup_offered', { platform: lifeSetupPlatform.value, surface: 'story' });
  }
}, { immediate: true });

// T0049 first run (`?setup=first-run`, from the Today middleware) and web checkout return
// (`?setup=resume`): open the flow once Story, preferences and capabilities are known.
const firstRunAttempted = useFirstRunLifeSetupAttempted();
const currentStoryUserId = () => {
  const current = useSupabaseUser().value as { id?: string; sub?: string } | null;
  return current?.id || current?.sub || null;
};
const clearSetupQuery = async () => {
  if (!route.query.setup) return;
  const query = { ...route.query };
  delete query.setup;
  await router.replace({ query });
};
const leaveFirstRun = async () => {
  lifeSetupFirstRun.value = false;
  await router.replace('/app');
};
// `pending` is false before a lazy fetch starts, so entry waits for the capabilities request to finish.
const setupEntryReady = computed(() => dataReady.value && !prefsLoading.value
  && (lifeSetupCapabilitiesStatus.value === 'success' || lifeSetupCapabilitiesStatus.value === 'error'));
watch(setupEntryReady, async (ready) => {
  if (!ready) return;
  const setup = firstQueryValue(route.query.setup);
  if (setup === 'resume') {
    await clearSetupQuery();
    const intended = readLifeSetupCheckoutReturn();
    if (intended && intended.userId === currentStoryUserId() && canResumeLifeSetup.value
      && lifeSetup.capabilities.value?.activeDraft?.id === intended.draftId && !lifeSetup.open.value) await openLifeSetup();
    return;
  }
  if (setup !== 'first-run' || !lifeSetupFirstRun.value) return;
  const userId = currentStoryUserId();
  if (userId) firstRunAttempted.value = userId;
  if (!initialLifeSetupAvailable.value || canResumeLifeSetup.value || !(await openLifeSetup('first_run'))) {
    await leaveFirstRun();
    return;
  }
  lifeSetupOfferedTracked = true;
  captureAnalytics('life_setup_offered', { platform: lifeSetupPlatform.value, surface: 'first_run' });
  void markLifeSetupShown('lifeSetupFirstRunOffered');
  if (userId) settleFirstRunLifeSetup(userId);
  await clearSetupQuery();
}, { immediate: true });
// Skip, save-for-later or discard during the first run land on Today; saving stays on Story.
watch(() => lifeSetup.open.value, async (open, wasOpen) => {
  if (open || !wasOpen || !lifeSetupFirstRun.value) return;
  if (lifeSetupCommitInFlight || lifeSetup.draft.value?.state === 'committed') {
    lifeSetupFirstRun.value = false;
    return;
  }
  await leaveFirstRun();
});
const mobileStoryViewRef = ref<{ openEditor: (kind: 'memory' | 'phase', item?: null, date?: string) => Promise<void> } | null>(null);
// Daily reminders are delivered as native push, so the reminder action is native-only.
const nextStepReminderAvailable = isCapacitorNativeRuntime();
const startNextStepMemory = async () => {
  nextStepVisible.value = false;
  if (useMobileShell.value) await mobileStoryViewRef.value?.openEditor('memory', null, todayKey());
  else openCreateEvent(todayKey());
};
const openNextStepReminder = async () => {
  nextStepVisible.value = false;
  await navigateTo('/app/settings/notifications');
};
const skipFirstRunLifeSetup = async () => {
  // Nothing was shared yet: remove the empty draft so Story offers a fresh start, not a resume.
  await lifeSetup.discard();
  if (lifeSetup.open.value) lifeSetup.closeFlow();
};
watch(() => lifeSetup.sourceKind.value, (sourceKind, previous) => {
  if (lifeSetup.open.value && sourceKind !== previous) captureAnalytics('life_setup_source_selected', { platform: lifeSetupPlatform.value, source_kind: sourceKind });
});

const hoveredPhaseId = ref<string | null>(null);
const hoveredMonthKey = ref<string | null>(null);
const storyViewportYear = ref<number | null>(null);
const storyViewportDateKey = ref<string | null>(null);
const storyCanvasRef = ref<{
  scrollToDateKey: (dateKey: string) => void;
  scrollToSectionKey: (sectionKey: string) => void;
} | null>(null);

const STORY_RIGHT_PANEL_DEFAULT_WIDTH = 260;
const rightPanelOpen = useState<boolean>('story.rightPanelOpen', () => true);
const rightPanelWidthPx = useState<number>('story.rightPanelWidthPx', () => STORY_RIGHT_PANEL_DEFAULT_WIDTH);
if (import.meta.client && rightPanelWidthPx.value !== STORY_RIGHT_PANEL_DEFAULT_WIDTH) {
  rightPanelWidthPx.value = STORY_RIGHT_PANEL_DEFAULT_WIDTH;
}
const rightPanelWidthClamped = computed(() => STORY_RIGHT_PANEL_DEFAULT_WIDTH);
const sectionMode = useState<StorySectionMode>('story.sectionMode', () => 'calendar');
const storyCanvasSectionMode = computed<StorySectionMode>(() => birthDateReady.value ? sectionMode.value : 'calendar');
const canvasReservedRight = computed(() => {
  if (!birthDateReady.value) return '0px';
  if (!rightPanelOpen.value) return '0px';
  // Reserve the full panel width so the story gutters never sit under the panel.
  return `${Math.max(0, rightPanelWidthClamped.value)}px`;
});
const scrollStoryToYear = (year: number) => {
  storyCanvasRef.value?.scrollToDateKey(`${year}-07-01`);
};
const scrollStoryToSection = (sectionKey: string) => {
  storyCanvasRef.value?.scrollToSectionKey(sectionKey);
};
const scrollStoryToDate = (dateKey: string) => {
  storyCanvasRef.value?.scrollToDateKey(dateKey);
};

const phaseModalOpen = ref(false);
const phaseModalMode = ref<'create' | 'edit'>('create');
const editingPhaseId = ref<string | null>(null);
const phaseModalDefaultStartDate = ref<string | null>(null);
const phaseModalSaving = ref(false);
const phaseModalSubmitError = ref<string | null>(null);
const phaseModalMediaProgress = ref<MediaUploadProgress | null>(null);

const eventModalOpen = ref(false);
// Editors mount (and download) on first open, then stay mounted for close animations.
const phaseModalMounted = ref(false);
const eventModalMounted = ref(false);
watch(phaseModalOpen, (open) => { if (open) phaseModalMounted.value = true; }, { immediate: true });
watch(eventModalOpen, (open) => { if (open) eventModalMounted.value = true; }, { immediate: true });
const eventModalMode = ref<'create' | 'edit'>('create');
const editingEventId = ref<string | null>(null);
const eventModalDefaultDate = ref<string | null>(null);
const eventModalDraft = ref<{ title?: string; eventDate?: string | null; description?: string | null } | null>(null);
const eventModalSaving = ref(false);
const eventModalMediaProgress = ref<MediaUploadProgress | null>(null);
const handledHomeComposeKey = ref<string | null>(null);
const handledResurfacingSourceKey = ref<string | null>(null);
const deleteConfirmOpen = ref(false);
const pendingDeleteTarget = ref<StoryDeleteTarget | null>(null);
const deleteConfirmLoading = ref(false);
const developmentResetOpen = ref(false);
const developmentResetLoading = ref(false);
const developmentResetError = ref<string | null>(null);
const showDevelopmentReset = import.meta.dev;

const editingPhase = computed(() => storyCanvasPhases.value.find((phase) => phase.id === editingPhaseId.value) ?? null);
const editingEvent = computed(() => storyCanvasEvents.value.find((event) => event.id === editingEventId.value) ?? null);
const phaseModalReadonlyExample = computed(() => editingPhaseId.value?.startsWith('example-') === true);
const eventModalReadonlyExample = computed(() => editingEventId.value?.startsWith('example-') === true);
const usedStoryCategoryIds = computed(() => {
  const ids = new Set<string>();
  for (const phase of phases.value) {
    if (phase.categoryId) ids.add(phase.categoryId);
  }
  for (const event of events.value) {
    if (event.categoryId) ids.add(event.categoryId);
  }
  return [...ids];
});
const developmentResetAvailable = computed(() => showDevelopmentReset
  && dataReady.value
  && (phases.value.length > 0 || events.value.length > 0 || lifeSetupDismissed.value || lifeSetupHasDraft.value));

const openDevelopmentReset = () => {
  developmentResetError.value = null;
  developmentResetOpen.value = true;
};

const confirmDevelopmentReset = async () => {
  if (!import.meta.dev || developmentResetLoading.value) return;
  developmentResetLoading.value = true;
  developmentResetError.value = null;

  try {
    await appApi.fetchApi('/api/dev/story-reset', { method: 'POST' });
    lifeSetup.closeFlow();
    const [storyRefresh] = await Promise.allSettled([
      loadStory({ force: true, throwOnError: true }),
      refreshPreferences(),
      lifeSetup.loadCapabilities(),
      refreshHome({ force: true, silent: true })
    ]);
    developmentResetOpen.value = false;
    const invitationReady = storyRefresh.status === 'fulfilled' && !lifeSetupDismissed.value;
    toast.add({
      title: 'My Story test data reset',
      description: invitationReady
        ? 'The Life Setup invitation is ready to test again.'
        : 'The reset succeeded. Refresh the page to reload the Life Setup invitation.',
      color: invitationReady ? 'success' : 'warning'
    });
  } catch (error: any) {
    developmentResetError.value = apiErrorMessage(error, 'Could not reset My Story test data.');
  } finally {
    developmentResetLoading.value = false;
  }
};

const openCreatePhase = async (startDate?: string | null, admitted = false) => {
  if (!admitted && !await billingPaywall.admit({
    resource: 'story_items', action: 'story_item',
    onUnlocked: () => openCreatePhase(startDate, true)
  })) return;
  editingPhaseId.value = null;
  phaseModalMode.value = 'create';
  phaseModalDefaultStartDate.value = startDate ?? todayKey();
  phaseModalSubmitError.value = null;
  phaseModalOpen.value = true;
};
const openEditPhase = (id: string) => {
  editingPhaseId.value = id;
  phaseModalMode.value = 'edit';
  phaseModalDefaultStartDate.value = null;
  phaseModalSubmitError.value = null;
  phaseModalOpen.value = true;
};
const dismissStoryExampleFromPhaseModal = () => {
  phaseModalOpen.value = false;
  editingPhaseId.value = null;
  dismissExample('story');
};

const handleSavePhase = async (payload: PhaseModalSavePayload) => {
  if (payload.id?.startsWith('example-')) return;
  phaseModalSaving.value = true;
  phaseModalSubmitError.value = null;
  phaseModalMediaProgress.value = null;

  let savedPhaseId: string | null = null;
  const creating = Boolean(payload.create);
  try {

    if (payload?.id && payload?.patch) {
      const updated = await updatePhase(payload.id, payload.patch);
      savedPhaseId = updated?.id ?? payload.id;
    } else if (payload?.create) {
      const created = await createPhase(payload.create);
      savedPhaseId = created?.id ?? null;
    }

    if (!savedPhaseId) {
      throw new Error('Could not save phase');
    }

    const files = (payload.addMediaFiles ?? []).filter((candidate) => candidate.file instanceof File);
    const mediaTasks = files.length + (payload.phoneDraftId ? 1 : 0);
    if (mediaTasks) phaseModalMediaProgress.value = { completed: 0, total: mediaTasks, percent: 0, stage: 'preparing' };
    await enqueueStoryMediaUploads({
      target: 'phase',
      targetId: savedPhaseId,
      files,
      replaceMedia: replacePhaseMediaInStoryState,
      progressTotal: mediaTasks,
      onProgress: progress => { phaseModalMediaProgress.value = progress; }
    });

    if (payload.phoneDraftId) {
      phaseModalMediaProgress.value = {
        completed: files.length,
        total: mediaTasks,
        percent: Math.round((files.length / mediaTasks) * 100),
        stage: 'attaching'
      };
      const res = await appApi.fetchApi<{ items: StoryEventMediaItem[] }>(`/api/story/event-media-drafts/${encodeURIComponent(payload.phoneDraftId)}/attach`, {
        method: 'POST',
        body: { phaseId: savedPhaseId }
      });
      replacePhaseMediaInStoryState(savedPhaseId, res.items ?? []);
    }
    phaseModalMediaProgress.value = null;

    if (payload.close !== false) {
      phaseModalOpen.value = false;
    }
    void contextualReminderOffer.checkAfterMeaningfulAction();
  } catch (error: any) {
    let rolledBack = false;
    if (creating && savedPhaseId) {
      try {
        await deletePhase(savedPhaseId);
        rolledBack = true;
      } catch { /* Preserve the partial item when rollback itself cannot be confirmed. */ }
    }
    const billingProblem = billingPaywall.handleMutationError(error, {
      action: billingMutationProblem(error)?.resource === 'storage_bytes' ? 'media' : 'story_item',
      onUnlocked: () => handleSavePhase(payload)
    });
    if (phaseModalMediaProgress.value) {
      phaseModalMediaProgress.value = { ...phaseModalMediaProgress.value, stage: 'failed' };
    }
    phaseModalSubmitError.value = rolledBack
      ? 'The phase was not created because its media could not be saved. Your draft is still here—try again.'
      : billingProblem?.message ?? apiErrorMessage(error, 'Could not save phase.');
  } finally {
    phaseModalSaving.value = false;
  }
};
const requestDeletePhase = (id: string) => {
  const phase = phases.value.find((item) => item.id === id);
  if (!phase) return;
  pendingDeleteTarget.value = { kind: 'phase', id, title: phase.title };
  deleteConfirmOpen.value = true;
};

const replacePhaseMediaInStoryState = (phaseId: string, items: StoryEventMediaItem[]) => {
  const idx = phases.value.findIndex((phase) => phase.id === phaseId);
  if (idx === -1) return;
  const next = [...phases.value];
  const existing = next[idx];
  if (existing) next.splice(idx, 1, { ...existing, media: items });
  phases.value = next;
};

const replaceEventMediaInStoryState = (eventId: string, items: StoryEventMediaItem[]) => {
  const idx = events.value.findIndex((event) => event.id === eventId);
  if (idx === -1) return;
  const next = [...events.value];
  const existing = next[idx];
  if (existing) next.splice(idx, 1, { ...existing, media: items });
  events.value = next;
};

const storyMediaUploadQueues = new Map<string, Promise<void>>();

const enqueueStoryMediaUploads = async (args: {
  target: 'event' | 'phase';
  targetId: string;
  files: Array<{ id: string; file: File }>;
  replaceMedia: (targetId: string, items: StoryEventMediaItem[]) => void;
  progressTotal?: number;
  onProgress?: (progress: MediaUploadProgress) => void;
}) => {
  const queueKey = `${args.target}:${args.targetId}`;
  const previous = storyMediaUploadQueues.get(queueKey);
  const base = previous ? previous.catch(() => {}) : Promise.resolve();
  const run = base.then(async () => {
    let completed = 0;
    const total = args.progressTotal ?? args.files.length;
    for (const { id, file } of args.files) {
      const current = args.target === 'event'
        ? events.value.find(item => item.id === args.targetId)
        : phases.value.find(item => item.id === args.targetId);
      if (current?.media.some(media => media.id === id)) {
        completed += 1;
        continue;
      }
      const items = await uploadAndAttachStoryMedia({
        target: args.target,
        targetId: args.targetId,
        file,
        mediaId: id,
        onProgress: progress => args.onProgress?.({
          completed,
          total,
          percent: total ? Math.round(((completed + progress.percent / 100) / total) * 100) : 100,
          stage: progress.stage
        })
      });
      args.replaceMedia(args.targetId, items);
      completed += 1;
    }
    if (total) args.onProgress?.({
      completed,
      total,
      percent: Math.round((completed / total) * 100),
      stage: completed >= total ? 'complete' : 'attaching'
    });
  });
  const tracked = run.finally(() => {
    if (storyMediaUploadQueues.get(queueKey) === tracked) {
      storyMediaUploadQueues.delete(queueKey);
    }
  });

  storyMediaUploadQueues.set(queueKey, tracked);
  await tracked;
};

const handleAttachPhaseMedia = async (
  phaseId: string,
  files: Array<{ id: string; file: File }>,
  completed: (success: boolean) => void
) => {
  const phaseExists = phases.value.some((phase) => phase.id === phaseId);
  if (!phaseExists) { completed(false); return; }

  try {
    phaseModalMediaProgress.value = { completed: 0, total: files.length, percent: 0, stage: 'preparing' };
    await enqueueStoryMediaUploads({
      target: 'phase',
      targetId: phaseId,
      files,
      replaceMedia: replacePhaseMediaInStoryState,
      onProgress: progress => { phaseModalMediaProgress.value = progress; }
    });
    phaseModalMediaProgress.value = null;
    completed(true);
  } catch (error: any) {
    if (phaseModalMediaProgress.value) phaseModalMediaProgress.value = { ...phaseModalMediaProgress.value, stage: 'failed' };
    const problem = billingPaywall.handleMutationError(error, {
      action: 'media', onUnlocked: () => handleAttachPhaseMedia(phaseId, files, completed)
    });
    if (problem?.code !== 'quota_exceeded') toast.add({
      title: 'Could not add phase media',
      description: problem?.message ?? apiErrorMessage(error, 'Please try again.'),
      color: 'error'
    });
    completed(false);
  }
};

const handleAttachEventMedia = async (
  eventId: string,
  files: Array<{ id: string; file: File }>,
  completed: (success: boolean) => void
) => {
  const eventExists = events.value.some((event) => event.id === eventId);
  if (!eventExists) { completed(false); return; }

  try {
    eventModalMediaProgress.value = { completed: 0, total: files.length, percent: 0, stage: 'preparing' };
    await enqueueStoryMediaUploads({
      target: 'event',
      targetId: eventId,
      files,
      replaceMedia: replaceEventMediaInStoryState,
      onProgress: progress => { eventModalMediaProgress.value = progress; }
    });
    eventModalMediaProgress.value = null;
    completed(true);
  } catch (error: any) {
    if (eventModalMediaProgress.value) eventModalMediaProgress.value = { ...eventModalMediaProgress.value, stage: 'failed' };
    const problem = billingPaywall.handleMutationError(error, {
      action: 'media', onUnlocked: () => handleAttachEventMedia(eventId, files, completed)
    });
    if (problem?.code !== 'quota_exceeded') toast.add({
      title: 'Could not add memory media',
      description: problem?.message ?? apiErrorMessage(error, 'Please try again.'),
      color: 'error'
    });
    completed(false);
  }
};

const handleStoryCategoryDeleted = async (categoryId: string) => {
  await clearCategoryReferences([categoryId]);
};

watch(phaseModalOpen, (isOpen) => {
  if (isOpen) return;
  phaseModalSaving.value = false;
  phaseModalSubmitError.value = null;
  phaseModalMediaProgress.value = null;
});

const openCreateEvent = async (dateKey?: string, admitted = false) => {
  if (!admitted && !await billingPaywall.admit({
    resource: 'story_items', action: 'story_item',
    onUnlocked: () => openCreateEvent(dateKey, true)
  })) return;
  editingEventId.value = null;
  eventModalMode.value = 'create';
  eventModalDefaultDate.value = dateKey ?? todayKey();
  eventModalOpen.value = true;
};
const openEditEvent = (id: string) => {
  editingEventId.value = id;
  eventModalMode.value = 'edit';
  eventModalDefaultDate.value = null;
  eventModalDraft.value = null;
  eventModalOpen.value = true;
};
const dismissStoryExampleFromEventModal = () => {
  eventModalOpen.value = false;
  editingEventId.value = null;
  dismissExample('story');
};

const clearHomeEventComposeQuery = async () => {
  const nextQuery = { ...route.query };
  delete nextQuery.compose;
  delete nextQuery.modal;
  await router.replace({ query: nextQuery });
};

const clearResurfacingSourceQuery = async () => {
  const nextQuery = { ...route.query };
  delete nextQuery.source;
  delete nextQuery.sourceId;
  await router.replace({ query: nextQuery });
};

watch(
  () => [route.query.compose, route.query.modal] as const,
  async ([compose, modal]) => {
    if (useMobileShell.value) return;
    if (compose !== 'home' || (modal !== 'event' && modal !== 'phase')) {
      handledHomeComposeKey.value = null;
      return;
    }

    const key = `${compose}:${modal}`;
    if (handledHomeComposeKey.value === key) return;
    handledHomeComposeKey.value = key;

    if (modal === 'event') {
      eventModalDraft.value = memoryDetailsDraft.value
        ? {
            title: memoryDetailsDraft.value.title,
            eventDate: memoryDetailsDraft.value.eventDate,
            description: memoryDetailsDraft.value.description ?? null
          }
        : {
            eventDate: todayKey()
          };
      openCreateEvent(eventModalDraft.value.eventDate ?? todayKey());
    } else {
      eventModalDraft.value = null;
      clearMemoryDetailsDraft();
      openCreatePhase(todayKey());
    }
    await clearHomeEventComposeQuery();
  },
  { immediate: true }
);

watch(
  () => [route.query.source, route.query.sourceId, dataReady.value] as const,
  async ([source, sourceId, ready]) => {
    if (useMobileShell.value) return;
    if (!ready || (source !== 'event' && source !== 'phase') || typeof sourceId !== 'string' || !sourceId) {
      if (!source || !sourceId) handledResurfacingSourceKey.value = null;
      return;
    }

    const key = `${source}:${sourceId}`;
    if (handledResurfacingSourceKey.value === key) return;

    const sourceExists = source === 'event'
      ? events.value.some((event) => event.id === sourceId)
      : phases.value.some((phase) => phase.id === sourceId);
    if (!sourceExists) {
      await clearResurfacingSourceQuery();
      return;
    }

    handledResurfacingSourceKey.value = key;
    if (source === 'event') openEditEvent(sourceId);
    else openEditPhase(sourceId);
    await clearResurfacingSourceQuery();
  },
  { immediate: true, flush: 'post' }
);

const handleSaveEvent = async (payload: EventModalSavePayload) => {
  if (payload.id?.startsWith('example-')) return;
  if (eventModalSaving.value) return;
  eventModalSaving.value = true;
  eventModalMediaProgress.value = null;
  let savedEventId: string | null = null;
  const creating = Boolean(payload.create);
  try {

    if (payload?.id && payload?.patch) {
      const updated = await updateEvent(payload.id, payload.patch);
      savedEventId = updated?.id ?? payload.id;
    } else if (payload?.create) {
      const created = await createEvent(payload.create);
      savedEventId = created?.id ?? null;
    }

    if (!savedEventId) {
      throw new Error('Could not save memory');
    }

    const files = (payload.addMediaFiles ?? []).filter((candidate) => candidate.file instanceof File);
    const mediaTasks = files.length + (payload.phoneDraftId ? 1 : 0);
    if (mediaTasks) eventModalMediaProgress.value = { completed: 0, total: mediaTasks, percent: 0, stage: 'preparing' };
    await enqueueStoryMediaUploads({
      target: 'event',
      targetId: savedEventId,
      files,
      replaceMedia: replaceEventMediaInStoryState,
      progressTotal: mediaTasks,
      onProgress: progress => { eventModalMediaProgress.value = progress; }
    });

    if (payload.phoneDraftId) {
      eventModalMediaProgress.value = {
        completed: files.length,
        total: mediaTasks,
        percent: Math.round((files.length / mediaTasks) * 100),
        stage: 'attaching'
      };
      const res = await appApi.fetchApi<{ items: StoryEventMediaItem[] }>(`/api/story/event-media-drafts/${encodeURIComponent(payload.phoneDraftId)}/attach`, {
        method: 'POST',
        body: { eventId: savedEventId }
      });
      replaceEventMediaInStoryState(savedEventId, res.items ?? []);
    }
    eventModalMediaProgress.value = null;

    clearMemoryDetailsDraft();
    eventModalDraft.value = null;
    if (payload.close !== false) {
      eventModalOpen.value = false;
    }
    void contextualReminderOffer.checkAfterMeaningfulAction();
  } catch (error: any) {
    let rolledBack = false;
    if (creating && savedEventId) {
      try {
        await deleteEvent(savedEventId);
        rolledBack = true;
      } catch { /* Preserve the partial item when rollback itself cannot be confirmed. */ }
    }
    const billingProblem = billingPaywall.handleMutationError(error, {
      action: billingMutationProblem(error)?.resource === 'storage_bytes' ? 'media' : 'story_item',
      onUnlocked: () => handleSaveEvent(payload)
    });
    if (eventModalMediaProgress.value) {
      eventModalMediaProgress.value = { ...eventModalMediaProgress.value, stage: 'failed' };
    }
    if (billingProblem?.code !== 'quota_exceeded') toast.add({
      title: 'Could not save memory',
      description: rolledBack
        ? 'The memory was not created because its media could not be saved. Your draft is still here—try again.'
        : billingProblem?.message ?? apiErrorMessage(error, 'Please try again.'),
      color: 'error'
    });
  } finally {
    eventModalSaving.value = false;
  }
};

const requestDeleteEvent = (id: string) => {
  const event = events.value.find((item) => item.id === id);
  if (!event) return;
  pendingDeleteTarget.value = { kind: 'event', id, title: event.title };
  deleteConfirmOpen.value = true;
};

const confirmStoryDelete = async (target: StoryDeleteTarget) => {
  if (deleteConfirmLoading.value) return;
  deleteConfirmLoading.value = true;

  try {
    if (target.kind === 'phase') {
      await deletePhase(target.id);
      if (editingPhaseId.value === target.id) {
        phaseModalOpen.value = false;
        editingPhaseId.value = null;
      }
    } else {
      await deleteEvent(target.id);
      if (editingEventId.value === target.id) {
        eventModalOpen.value = false;
        editingEventId.value = null;
      }
    }
    deleteConfirmOpen.value = false;
    pendingDeleteTarget.value = null;
  } catch (error: any) {
    toast.add({
      title: target.kind === 'phase' ? 'Could not delete phase' : 'Could not delete memory',
      description: apiErrorMessage(error, 'Please try again.'),
      color: 'error'
    });
  } finally {
    deleteConfirmLoading.value = false;
  }
};

watch(deleteConfirmOpen, (isOpen) => {
  if (isOpen) return;
  if (deleteConfirmLoading.value) return;
  pendingDeleteTarget.value = null;
});

watch(eventModalOpen, (isOpen) => {
  if (isOpen) return;
  eventModalSaving.value = false;
  eventModalMediaProgress.value = null;
  eventModalDraft.value = null;
  clearMemoryDetailsDraft();
});

const mobileInitialKind = computed<'memory' | 'phase' | null>(() => {
  const source = firstQueryValue(route.query.source);
  return source === 'event' ? 'memory' : source === 'phase' ? 'phase' : null;
});
const mobileInitialId = computed(() => {
  const sourceId = firstQueryValue(route.query.sourceId);
  return typeof sourceId === 'string' && sourceId ? sourceId : null;
});
const mobileInitialCompose = computed<'memory' | 'phase' | null>(() => {
  if (firstQueryValue(route.query.compose) !== 'home') return null;
  const modal = firstQueryValue(route.query.modal);
  return modal === 'event' ? 'memory' : modal === 'phase' ? 'phase' : null;
});
const clearMobileStoryQuery = async () => {
  const query = { ...route.query };
  delete query.source;
  delete query.sourceId;
  delete query.compose;
  delete query.modal;
  clearMemoryDetailsDraft();
  await router.replace({ query });
};
const returnFromMobileStoryExternal = () => {
  router.back();
};
const uploadedMobileStoryMedia = new Map<string, Set<string>>();

const saveMobileStoryItem = async (
  payload: MobileStoryEditorSave,
  onProgress: (progress: MediaUploadProgress, failedMediaIds?: string[]) => void
): Promise<StoryEvent | StoryPhase> => {
  const mutation = buildMobileStoryMutation(payload);
  let saved: StoryEvent | StoryPhase;
  const previouslyUploaded = uploadedMobileStoryMedia.get(payload.clientId) ?? new Set<string>();
  let uploadedFiles = payload.files.filter(file => previouslyUploaded.has(file.id)).length;
  const failedMediaIds: string[] = [];
  let mediaQuotaError: unknown = null;

  if (mutation.kind === 'memory') {
    saved = payload.id
      ? await updateEvent(payload.id, mutation.values) as StoryEvent
      : await createEvent({
          id: payload.clientId,
          ...mutation.values
        });
  } else {
    saved = payload.id
      ? await updatePhase(payload.id, mutation.values) as StoryPhase
      : await createPhase({
          id: payload.clientId,
          ...mutation.values
        });
  }
  const reportProgress = (
    fileProgress: Omit<MediaUploadProgress, 'completed' | 'total'>,
    failedIds = failedMediaIds
  ) => onProgress({
    completed: uploadedFiles,
    total: payload.files.length,
    percent: payload.files.length
      ? Math.round(((uploadedFiles + fileProgress.percent / 100) / payload.files.length) * 100)
      : 100,
    stage: fileProgress.stage
  }, failedIds);
  if (payload.files.length) reportProgress({ percent: 0, stage: 'preparing' });

  const targetId = saved.id;
  try {
    const removedMediaIds = [...new Set([
      ...payload.removedMediaIds,
      ...[...previouslyUploaded].filter(mediaId => !payload.mediaOrderIds.includes(mediaId))
    ])];
    for (const mediaId of removedMediaIds) {
      if (payload.kind === 'memory') await detachEventMedia(targetId, mediaId);
      else await detachPhaseMedia(targetId, mediaId);
      previouslyUploaded.delete(mediaId);
    }
    for (const staged of payload.files) {
      if (previouslyUploaded.has(staged.id)) continue;
      try {
        await uploadAndAttachStoryMedia({
          target: payload.kind === 'memory' ? 'event' : 'phase',
          targetId,
          file: staged.file,
          mediaId: staged.id,
          onProgress: progress => reportProgress(progress)
        });
        previouslyUploaded.add(staged.id);
        uploadedFiles += 1;
      } catch (error) {
        if (!mediaQuotaError && billingMutationProblem(error)?.resource === 'storage_bytes') mediaQuotaError = error;
        failedMediaIds.push(staged.id);
      }
      reportProgress({
        percent: 0,
        stage: failedMediaIds.length
          ? 'failed'
          : uploadedFiles >= payload.files.length
            ? 'complete'
            : 'attaching'
      });
    }

    if (payload.mediaOrderIds.length) {
      if (payload.kind === 'memory') await reorderEventMedia(targetId, payload.mediaOrderIds);
      else await reorderPhaseMedia(targetId, payload.mediaOrderIds);
    }
    if (failedMediaIds.length) throw new Error(`${failedMediaIds.length} media item${failedMediaIds.length === 1 ? '' : 's'} still need to be uploaded.`, { cause: mediaQuotaError });
  } catch (error: any) {
    if (!payload.id) {
      let rolledBack = false;
      try {
        if (payload.kind === 'memory') await deleteEvent(targetId);
        else await deletePhase(targetId);
        rolledBack = true;
      } catch { /* Preserve the partial item when rollback itself cannot be confirmed. */ }
      if (rolledBack) {
        uploadedMobileStoryMedia.delete(payload.clientId);
        throw new Error(`Your ${payload.kind} was not created because its media could not be saved. Your draft is still here—try again.`, { cause: error });
      }
    }
    uploadedMobileStoryMedia.set(payload.clientId, previouslyUploaded);
    throw new Error(`Your ${payload.kind} was saved, but some media changes did not finish. Retry to continue safely. ${error?.message ?? ''}`.trim(), { cause: error });
  }

  uploadedMobileStoryMedia.delete(payload.clientId);
  void contextualReminderOffer.checkAfterMeaningfulAction();

  return payload.kind === 'memory'
    ? events.value.find(item => item.id === targetId) ?? saved
    : phases.value.find(item => item.id === targetId) ?? saved;
};

const deleteMobileStoryItem = async (selection: Exclude<MobileStorySelection, null>) => {
  if (selection.kind === 'memory') await deleteEvent(selection.item.id);
  else await deletePhase(selection.item.id);
};

const dismissMobileStoryDetailPrompt = async (selection: Exclude<MobileStorySelection, null>) => {
  const updated = selection.kind === 'memory'
    ? await updateEvent(selection.item.id, { detailPromptDismissed: true })
    : await updatePhase(selection.item.id, { detailPromptDismissed: true });
  if (!updated) throw new Error(`${selection.kind === 'memory' ? 'Memory' : 'Phase'} is no longer available.`);
  return updated;
};

const saveInitialBirthDate = async (date: string) => {
  if (storyBirthDate.value === date) return;
  const saved = await persistNow({ storyBirthDate: date });
  if (!saved) {
    throw new Error('Could not save your birth date. Check your connection and try again.');
  }
  setStoryBirthDate(date);
};
const completeWebInitialSetup = async (path: 'guided' | 'manual' | 'dismiss') => {
  if (path === 'dismiss') {
    await dismissLifeSetupInvitation();
    return;
  }
  if (path === 'manual') {
    openCreateEvent(todayKey());
    return;
  }
  await openLifeSetupWithFeedback();
};
const clearMobileStoryCategoryReferences = async (categoryIds: string[]) => {
  await clearCategoryReferences(categoryIds);
};
</script>

<template>
  <section class="min-w-0 overflow-x-clip">
    <ClientOnly v-if="useMobileShell">
      <MobileStoryView
        ref="mobileStoryViewRef"
        :phases="storyCanvasPhases"
        :events="storyCanvasEvents"
        :categories="storyCategories"
        :birth-date="storyBirthDate"
        :lifespan-years="storyLifeExpectancyYears"
        :show-stats="storyShowStats"
        :progress-mode="mobileStoryProgressMode"
        :card-accent-mode="storyCardAccentMode"
        :timeline-birth-date="birthDateForCanvas"
        :life-setup-available="canStartLifeSetup"
        :invitation-life-setup-available="initialLifeSetupAvailable"
        :life-setup-resume="canResumeLifeSetup"
        :show-life-setup-invitation="showLifeSetupInvitation"
        :development-reset-available="developmentResetAvailable"
        :week-starts-on="weekStartsOn"
        :loading="storyPageLoading"
        :error="storyLoadError"
        :example="!!storyExample"
        :initial-kind="mobileInitialKind"
        :initial-id="mobileInitialId"
        :initial-compose="mobileInitialCompose"
        :compose-draft="memoryDetailsDraft"
        :save-item="saveMobileStoryItem"
        :delete-item="deleteMobileStoryItem"
        :dismiss-detail-prompt="dismissMobileStoryDetailPrompt"
        :open-life-setup="openMobileLifeSetup"
        :save-birth-date="saveInitialBirthDate"
        :retry="() => loadStory({ force: true })"
        :clear-category-references="clearMobileStoryCategoryReferences"
        @dismiss-example="dismissExample('story')"
        @dismiss-life-setup-invitation="dismissLifeSetupInvitation"
        @reset-story-development="openDevelopmentReset"
        @clear-entry="clearMobileStoryQuery"
        @return-external="returnFromMobileStoryExternal"
      >
        <template v-if="nextStepVisible && !showLifeSetupInvitation" #top>
          <StoryNextStepCard
            mobile
            :reminder-available="nextStepReminderAvailable"
            @add-memory="startNextStepMemory"
            @reminder="openNextStepReminder"
            @dismiss="nextStepVisible = false"
              @shown="handleNextStepShown"
          />
        </template>
      </MobileStoryView>

      <MobileFullscreenSurface
        v-model:open="lifeSetup.open.value"
        title="Story view setup"
        :footer-visible="false"
        content-class="!overflow-hidden !pb-0"
        :native-back="requestLifeSetupBack"
      >
        <template #header>
          <MobileFullscreenHeader title="Story view setup" layout="centered-actions">
            <template #actions>
              <UButton
                class="mobile-icon-button mobile-icon-button--close"
                color="error"
                variant="soft"
                square
                icon="i-lucide-x"
                aria-label="Close Story view setup"
                :disabled="lifeSetup.committing.value"
                @click="lifeSetupFlowRef?.requestClose()"
              />
            </template>
          </MobileFullscreenHeader>
        </template>
        <LifeSetupFlow
          v-if="lifeSetup.draft.value"
          ref="lifeSetupFlowRef"
          v-model:source-kind="lifeSetup.sourceKind.value"
          v-model:typed-text="lifeSetup.typedText.value"
          :draft="lifeSetup.draft.value"
          :categories="storyCategories"
          :phases="phases"
          :events="events"
          :processing="lifeSetup.processing.value"
          :committing="lifeSetup.committing.value"
          :adding-kind="lifeSetup.addingKind.value"
          :status-check-available="lifeSetup.statusCheckAvailable.value"
          :conflict="lifeSetup.conflict.value"
          :error="lifeSetup.error.value"
          :problem-item-ids="lifeSetup.problemItemIds.value"
          :commit-retry-available="!!lifeSetupBillingCommitProblem"
          :story-usage="lifeSetupStoryQuota.used"
          :story-limit="lifeSetupStoryQuota.limit"
          :plan-dialog-active="billingPaywall.isPresenting()"
          :free-story-limit="lifeSetupFreeStoryLimit"
          :annual-price="lifeSetupAnnualPrice"
          :purchase-pending="lifeSetupPurchasePending"
          :first-run="lifeSetupFirstRun"
          mobile
          @close="lifeSetup.closeFlow"
          @skip="skipFirstRunLifeSetup"
          @save-capture="lifeSetup.saveCapture"
          @save-later="handleLifeSetupSaveLater"
          @process="handleLifeSetupProcess"
          @save-review="handleLifeSetupSaveReview"
          @commit="handleLifeSetupCommit"
          @discard="lifeSetup.discard"
          @reload="lifeSetup.reloadLatest"
          @replace-source="handleLifeSetupReplaceSource"
          @add-item="lifeSetup.addItem"
          @check-status="lifeSetup.checkStatus"
          @upgrade="handleGuidedUpgrade"
        />
      </MobileFullscreenSurface>

      <template #fallback>
        <div class="mobile-page space-y-3 py-4">
          <USkeleton v-for="index in 4" :key="index" class="app-skeleton h-20 rounded-md" />
        </div>
      </template>
    </ClientOnly>

    <ClientOnly v-else>
      <template #fallback>
        <div class="px-4 sm:px-6 lg:px-8 py-8">
          <div class="space-y-4">
            <div class="flex items-center gap-3">
              <USkeleton class="app-skeleton h-6 w-36" />
              <USkeleton class="app-skeleton h-6 w-20" />
            </div>
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-full rounded-card" />
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-full rounded-card" />
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-2/3 rounded-card" />
          </div>
        </div>
      </template>

      <div>
        <div v-if="storyPageLoading" class="px-4 sm:px-6 lg:px-8 py-8">
          <div class="space-y-4">
            <USkeleton class="app-skeleton h-6 w-44" />
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-full rounded-card" />
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-full rounded-card" />
            <USkeleton class="app-skeleton app-skeleton-card h-24 w-2/3 rounded-card" />
          </div>
        </div>

        <div
          v-else-if="storyLoadError"
          class="px-4 sm:px-6 lg:px-8 py-8"
        >
          <UAlert
            color="error"
            variant="soft"
            title="Could not load My Story"
            :description="storyLoadError"
          />
        </div>

        <div
          v-else-if="storyCanvasReady"
          class="relative transition-[margin-right] duration-300 ease"
          :style="{ marginRight: canvasReservedRight }"
        >
          <template v-if="showLifeSetupInvitation">
            <div class="mx-auto mt-4 w-full max-w-lg px-4">
              <StoryInitialSetup
                :life-setup-available="initialLifeSetupAvailable"
                :life-setup-resume="canResumeLifeSetup"
                :example-visible="!!storyExample"
                :complete="completeWebInitialSetup"
              />
            </div>
            <div class="my-8 w-full px-0">
              <div class="h-px w-full bg-[color:var(--story-right-panel-divider,var(--ui-border))]" />
            </div>
          </template>
          <div v-if="nextStepVisible && !showLifeSetupInvitation" class="mx-auto mt-4 w-full max-w-lg px-4">
            <StoryNextStepCard
              :reminder-available="nextStepReminderAvailable"
              @add-memory="startNextStepMemory"
              @reminder="openNextStepReminder"
              @dismiss="nextStepVisible = false"
              @shown="handleNextStepShown"
            />
          </div>
          <StoryCanvas
            ref="storyCanvasRef"
            :birth-date="birthDateForCanvas"
            :time-zone="storyTimeZone"
            :phases="storyCanvasPhases"
            :events="storyCanvasEvents"
            :description-display-mode="storyDescriptionDisplayMode"
            :card-accent-mode="storyCardAccentMode"
            :hovered-phase-id="hoveredPhaseId"
            :hovered-month-key="hoveredMonthKey"
            :section-mode="storyCanvasSectionMode"
            :example-mode="!!storyExample"
            :show-birth-marker="birthDateReady"
            class="min-h-[calc(100dvh-var(--app-header-h,56px)-5.5rem)]"
            :class="showLifeSetupInvitation ? '!mt-0' : ''"
            @hover-phase="hoveredPhaseId = $event"
            @hover-month="hoveredMonthKey = $event"
            @viewport-year-change="storyViewportYear = $event"
            @viewport-date-change="storyViewportDateKey = $event"
            @create-phase="openCreatePhase($event)"
            @create-event="openCreateEvent($event)"
            @hide-example="dismissExample('story')"
            @edit-phase="openEditPhase"
            @edit-event="openEditEvent"
          />
        </div>
      </div>

      <!-- Right-side My Story panel (sidebar-like) -->
      <Transition name="sidebar-slide-right">
        <div v-if="storyCanvasReady && birthDateReady" v-show="rightPanelOpen" class="fixed right-0 top-[var(--app-header-h,56px)] bottom-0 z-40">
          <div
            class="h-full border-l border-default shadow-sm backdrop-blur-md overflow-hidden rounded-tl-lg rounded-tr-none rounded-br-none rounded-bl-none"
            :style="{
              width: rightPanelWidthClamped + 'px',
              backgroundColor: 'var(--story-right-panel-bg)'
            }"
          >
            <div class="h-full flex flex-col">
              <div class="flex-1 overflow-y-auto [scrollbar-gutter:stable_both-edges]">
                <StoryRightPanel
                  :phases="phases"
                  :events="events"
                  :hovered-phase-id="hoveredPhaseId"
                  :hovered-month-key="hoveredMonthKey"
                  :viewport-year="storyViewportYear"
                  :viewport-date-key="storyViewportDateKey"
                  :section-mode="sectionMode"
                  :life-setup-available="canStartLifeSetup"
                  :life-setup-resume="canResumeLifeSetup"
                  :development-reset-available="developmentResetAvailable"
                  @hover-phase="hoveredPhaseId = $event"
                  @hover-month="hoveredMonthKey = $event"
                  @update:section-mode="sectionMode = $event"
                  @jump-year="scrollStoryToYear"
                  @jump-section="scrollStoryToSection"
                  @jump-date="scrollStoryToDate"
                  @create-phase="openCreatePhase"
                  @edit-phase="openEditPhase"
                  @create-event="openCreateEvent"
                  @edit-event="openEditEvent"
                  @open-life-setup="openLifeSetupWithFeedback"
                  @reset-story-development="openDevelopmentReset"
                />
              </div>
            </div>
          </div>
        </div>
      </Transition>

      <LazyPhaseModal
        v-if="phaseModalMounted"
        v-model:open="phaseModalOpen"
        :mode="phaseModalMode"
        :phase="editingPhase"
        :phases="phases"
        :used-category-ids="usedStoryCategoryIds"
        :default-start-date="phaseModalDefaultStartDate"
        :saving="phaseModalSaving"
        :submit-error="phaseModalSubmitError"
        :media-progress="phaseModalMediaProgress"
        :readonly-example="phaseModalReadonlyExample"
        @create-from-example="openCreatePhase(todayKey())"
        @dismiss-example="dismissStoryExampleFromPhaseModal"
        @save="handleSavePhase"
        @attach-media="handleAttachPhaseMedia"
        @delete="requestDeletePhase"
        @phone-media-attached="replacePhaseMediaInStoryState"
        @category-deleted="handleStoryCategoryDeleted"
        @clear-media-progress="phaseModalMediaProgress = null"
      />

      <LazyEventModal
        v-if="eventModalMounted"
        v-model:open="eventModalOpen"
        :mode="eventModalMode"
        :event="editingEvent"
        :default-date="eventModalDefaultDate"
        :default-draft="eventModalDraft"
        :used-category-ids="usedStoryCategoryIds"
        :saving="eventModalSaving"
        :media-progress="eventModalMediaProgress"
        :readonly-example="eventModalReadonlyExample"
        @create-from-example="openCreateEvent(todayKey())"
        @dismiss-example="dismissStoryExampleFromEventModal"
        @save="handleSaveEvent"
        @attach-media="handleAttachEventMedia"
        @delete="requestDeleteEvent"
        @phone-media-attached="replaceEventMediaInStoryState"
        @category-deleted="handleStoryCategoryDeleted"
        @clear-media-progress="eventModalMediaProgress = null"
      />

      <UModal
        :open="lifeSetup.open.value"
        title="Story view setup"
        description="Share key moments and chapters to draft your story timeline."
        :close="false"
        :dismissible="false"
        :fullscreen="lifeSetupFirstRun"
        :ui="{ header: 'sr-only', content: lifeSetupFirstRun
          ? 'app-modal-content overflow-hidden p-0 ring-0'
          : 'app-modal-content max-h-[min(54rem,calc(100dvh-2.5rem))] w-[calc(100vw-2rem)] max-w-2xl overflow-hidden rounded-xl p-0 ring-0' }"
        @close:prevent="requestLifeSetupClose"
        @update:open="(val) => { if (!val) requestLifeSetupClose(); }"
      >
        <template #content>
          <LifeSetupFlow
            v-if="lifeSetup.draft.value"
            ref="lifeSetupFlowRef"
            v-model:source-kind="lifeSetup.sourceKind.value"
            v-model:typed-text="lifeSetup.typedText.value"
            :draft="lifeSetup.draft.value"
            :categories="storyCategories"
            :phases="phases"
            :events="events"
            :processing="lifeSetup.processing.value"
            :committing="lifeSetup.committing.value"
            :adding-kind="lifeSetup.addingKind.value"
            :status-check-available="lifeSetup.statusCheckAvailable.value"
            :conflict="lifeSetup.conflict.value"
            :error="lifeSetup.error.value"
            :problem-item-ids="lifeSetup.problemItemIds.value"
            :commit-retry-available="!!lifeSetupBillingCommitProblem"
            :story-usage="lifeSetupStoryQuota.used"
            :story-limit="lifeSetupStoryQuota.limit"
            :plan-dialog-active="billingPaywall.isPresenting()"
            :free-story-limit="lifeSetupFreeStoryLimit"
            :annual-price="lifeSetupAnnualPrice"
            :purchase-pending="lifeSetupPurchasePending"
            :first-run="lifeSetupFirstRun"
            @close="lifeSetup.closeFlow"
            @skip="skipFirstRunLifeSetup"
            @save-capture="lifeSetup.saveCapture"
            @save-later="handleLifeSetupSaveLater"
            @process="handleLifeSetupProcess"
            @save-review="handleLifeSetupSaveReview"
            @commit="handleLifeSetupCommit"
            @discard="lifeSetup.discard"
            @reload="lifeSetup.reloadLatest"
            @replace-source="handleLifeSetupReplaceSource"
            @add-item="lifeSetup.addItem"
            @check-status="lifeSetup.checkStatus"
            @upgrade="handleGuidedUpgrade"
          />
        </template>
      </UModal>

      <StoryDeleteConfirmModal
        v-if="deleteConfirmOpen || !!pendingDeleteTarget"
        v-model:open="deleteConfirmOpen"
        :target="pendingDeleteTarget"
        :loading="deleteConfirmLoading"
        @confirm="confirmStoryDelete"
      />

      <UModal
        v-if="showDevelopmentReset"
        v-model:open="developmentResetOpen"
        title="Reset My Story test data?"
        description="This development-only action cannot be undone."
        :dismissible="!developmentResetLoading"
        :ui="{
          content: 'w-[calc(100vw-2rem)] max-w-sm',
          header: 'p-4',
          body: 'p-4',
          footer: 'p-4'
        }"
      >
        <template #body>
          <div class="space-y-3">
            <p class="text-sm leading-6 text-muted">
              This deletes all phases and memories for this account, clears unfinished Life Setup drafts and test quota, and restores the Life Setup invitation. Uploaded media files are not deleted.
            </p>
            <UAlert v-if="developmentResetError" color="error" variant="soft" :title="developmentResetError" />
          </div>
        </template>

        <template #footer>
          <div class="flex w-full justify-end gap-2">
            <AppButton tone="secondary" :disabled="developmentResetLoading" @click="developmentResetOpen = false">
              Cancel
            </AppButton>
            <AppButton tone="danger" icon="i-lucide-trash-2" :loading="developmentResetLoading" @click="confirmDevelopmentReset">
              Reset My Story
            </AppButton>
          </div>
        </template>
      </UModal>
    </ClientOnly>
  </section>
</template>

<style scoped>
/* Sidebar-like panel slide (right) */
.sidebar-slide-right-enter-active,
.sidebar-slide-right-leave-active {
  transition: opacity 320ms ease, transform 320ms ease;
}
.sidebar-slide-right-enter-from,
.sidebar-slide-right-leave-to {
  opacity: 0;
  transform: translateX(8px);
}
</style>
