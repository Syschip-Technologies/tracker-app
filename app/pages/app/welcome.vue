<!--
  Invariants:
  T0049 first run: the target of middleware/first-run.ts after signup. A short intro says what Life Setup does (Start / Skip for now), then the same Share -> Review flow runs inline on this page (useLifeSetupSession), never as a modal over another page. The shell omits app navigation on this route (default layout on web, MobileAppShell tabs on mobile); acquisition offers are not checked here or on the hop out (pages/app.vue).
  Admission: any account whose story is empty while Life Setup is available; an active draft (refresh, web checkout return) skips the intro and resumes. Anything else, or a failed load, goes to Today. The intro writes lifeSetupFirstRunOffered once it shows, not before.
  Exits: Skip and every close without saving go to Today; route changes while the flow is open run its close first. A reconciled save (including a recovered one) goes to Story, which shows the next-step card once (useLifeSetupCompletedHandoff); the draft being closed by the commit is never read as an exit.
-->
<script setup lang="ts">
import { useToast } from '@nuxt/ui/composables/useToast';
import {
  settleFirstRunLifeSetup,
  useFirstRunLifeSetupAttempted,
  useLifeSetupCompletedHandoff
} from '~/utils/firstRunLifeSetup';
import { readLifeSetupCheckoutReturn } from '~/utils/lifeSetupCheckoutReturn';
import { firstRunWelcomeEntry } from '~~/lib/domain/storyIngestion';

definePageMeta({
  middleware: 'auth'
});

const route = useRoute();
const router = useRouter();
const toast = useToast();
const { useMobileShell } = useMobileShellRuntime();
const { capture: captureAnalytics } = useAnalytics();
const {
  storyCategories,
  lifeSetupFirstRunOffered,
  markLifeSetupShown,
  loading: prefsLoading
} = useUserPreferences();
const { phases, events, load: loadStory } = useStoryData();
const { refresh: refreshHome } = useHomeData();
const attempted = useFirstRunLifeSetupAttempted();
const completedHandoff = useLifeSetupCompletedHandoff();
const currentUserId = () => {
  const current = useSupabaseUser().value as { id?: string; sub?: string } | null;
  return current?.id || current?.sub || null;
};

// Set synchronously when a save reconciles, before the flow's close is observed, so it is never read as an exit.
const completing = ref(false);
let leaving = false;
const leave = async () => {
  leaving = true;
  await navigateTo('/app', { replace: true });
};

const session = useLifeSetupSession({
  surface: 'first_run',
  onCommitted: async (canonicalIds) => {
    completing.value = true;
    const userId = currentUserId();
    if (userId) completedHandoff.value = userId;
    // Story reuses the store, so it must hold the new items before the route changes.
    const [storyRefresh] = await Promise.allSettled([
      loadStory({ force: true, throwOnError: true }),
      refreshHome({ force: true, silent: true })
    ]);
    toast.add({
      title: `${canonicalIds.length} ${canonicalIds.length === 1 ? 'item' : 'items'} added to My Story`,
      description: storyRefresh.status === 'rejected' ? 'Saved successfully. Refresh if the new items are not visible yet.' : undefined,
      color: 'success'
    });
    leaving = true;
    await navigateTo('/app/story', { replace: true });
  }
});
const { lifeSetup, flowRef } = session;

type WelcomeStage = 'loading' | 'intro' | 'flow';
const stage = ref<WelcomeStage>('loading');
const storyLoaded = ref(false);
const capabilitiesLoaded = ref(false);
const loadFailed = ref(false);
onMounted(async () => {
  const [story, capabilities] = await Promise.allSettled([
    loadStory({ throwOnError: true }),
    lifeSetup.loadCapabilities()
  ]);
  loadFailed.value = story.status === 'rejected' || capabilities.status === 'rejected' || !lifeSetup.capabilities.value;
  storyLoaded.value = true;
  capabilitiesLoaded.value = true;
});

const entryReady = computed(() => storyLoaded.value && capabilitiesLoaded.value && !prefsLoading.value);
watch(entryReady, async (ready) => {
  if (!ready || stage.value !== 'loading' || completing.value) return;
  const userId = currentUserId();
  if (userId) attempted.value = userId;
  if (route.query.setup) {
    // A web checkout return lands here; the draft it left from is the active draft resumed below.
    readLifeSetupCheckoutReturn();
    const query = { ...route.query };
    delete query.setup;
    await router.replace({ query });
  }
  const entry = firstRunWelcomeEntry({
    available: !loadFailed.value && !!lifeSetup.capabilities.value?.available,
    hasStoryItems: phases.value.length > 0 || events.value.length > 0,
    hasActiveDraft: !!lifeSetup.capabilities.value?.activeDraft
  });
  if (entry === 'leave') {
    await leave();
    return;
  }
  if (entry === 'resume') {
    if (await session.start()) stage.value = 'flow';
    else await leave();
    return;
  }
  stage.value = 'intro';
  if (!lifeSetupFirstRunOffered.value) {
    captureAnalytics('life_setup_offered', { platform: session.platform.value, surface: 'first_run' });
    void markLifeSetupShown('lifeSetupFirstRunOffered');
  }
  if (userId) settleFirstRunLifeSetup(userId);
}, { immediate: true });

const starting = ref(false);
const startSetup = async () => {
  if (starting.value) return;
  starting.value = true;
  try {
    if (await session.start()) {
      stage.value = 'flow';
      return;
    }
    toast.add({
      title: 'Could not start your story',
      description: lifeSetup.error.value ?? 'Please try again.',
      color: 'error'
    });
  } finally {
    starting.value = false;
  }
};

// Nothing was shared yet: remove the empty draft so Story later offers a fresh start, not a resume.
const skipFlow = async () => {
  await lifeSetup.discard();
  if (lifeSetup.open.value) lifeSetup.closeFlow();
};
watch(() => lifeSetup.open.value, (open, wasOpen) => {
  if (open || !wasOpen || completing.value || session.commitInFlight() || lifeSetup.draft.value?.state === 'committed') return;
  void leave();
});

// Leaving the page while the flow is open runs the flow's own close (save for later or discard) first;
// sign-out leaves without asking because its session is ending.
onBeforeRouteLeave((to) => {
  if (leaving || completing.value || !lifeSetup.open.value || to.path === '/login' || to.path === '/native-launch') return true;
  session.requestClose();
  return false;
});

// Android Back: the flow's own back (editor, then close) while it is open, otherwise Skip.
useMobileOverlayBack(computed(() => useMobileShell.value && stage.value !== 'loading'), () => {
  if (stage.value === 'flow') session.requestBack();
  else void leave();
});
</script>

<template>
  <AuthSplash v-if="stage === 'loading'" loading />

  <div
    v-else-if="completing"
    class="flex min-h-0 flex-col items-center justify-center gap-3 text-muted"
    :class="useMobileShell ? 'mobile-welcome-page bg-[color:var(--mobile-ledger-page)]' : 'h-dvh bg-default'"
    role="status"
  >
    <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin" />
    <p class="text-sm">Adding to your story…</p>
  </div>

  <div v-else-if="useMobileShell" class="mobile-welcome-page flex min-h-0 flex-col bg-[color:var(--mobile-ledger-page)]">
    <template v-if="stage === 'intro'">
      <div class="flex min-h-0 flex-1 flex-col justify-center gap-6 overflow-y-auto px-[var(--mobile-page-x)] py-8">
        <div class="flex justify-center">
          <span class="sr-only">All My Days</span>
          <BrandLockup class="h-9" />
        </div>
        <div class="space-y-3 text-center">
          <h1 class="font-display text-2xl font-bold tracking-tight text-highlighted">Let's start your story</h1>
          <p class="text-pretty text-base leading-6 text-muted">
            Share a few moments that shaped you, by speaking or typing. We'll draft them into a timeline, and you review everything before it's added to your story.
          </p>
        </div>
      </div>
      <div class="mobile-surface-footer flex flex-col gap-2 px-[var(--mobile-page-x)] pb-4 pt-3">
        <UButton block color="primary" class="min-h-11 rounded-full font-semibold" :loading="starting" @click="startSetup">
          Start
        </UButton>
        <UButton block color="neutral" variant="ghost" class="min-h-11 rounded-full font-semibold" :disabled="starting" @click="leave">
          Skip for now
        </UButton>
        <p class="text-center text-caption text-muted">You can set this up later from My Story.</p>
      </div>
    </template>
    <template v-else>
      <MobileFullscreenHeader title="Start your story" layout="centered-actions">
        <template #actions>
          <UButton
            class="mobile-icon-button mobile-icon-button--close"
            color="error"
            variant="soft"
            square
            icon="i-lucide-x"
            aria-label="Close story setup"
            :disabled="lifeSetup.committing.value"
            @click="session.requestClose"
          />
        </template>
      </MobileFullscreenHeader>
      <div class="min-h-0 flex-1 overflow-hidden">
        <LifeSetupFlow
          v-if="lifeSetup.draft.value"
          ref="flowRef"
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
          :commit-retry-available="!!session.billingCommitProblem.value"
          :story-usage="session.storyQuota.value.used"
          :story-limit="session.storyQuota.value.limit"
          :plan-dialog-active="session.planDialogActive.value"
          :free-story-limit="session.freeStoryLimit.value"
          :annual-price="session.annualPrice.value"
          :purchase-pending="session.purchasePending.value"
          first-run
          welcome-step
          mobile
          @close="lifeSetup.closeFlow"
          @skip="skipFlow"
          @save-capture="lifeSetup.saveCapture"
          @save-later="session.saveLater"
          @process="session.process"
          @save-review="session.saveReview"
          @commit="session.commit"
          @discard="lifeSetup.discard"
          @reload="lifeSetup.reloadLatest"
          @replace-source="session.replaceSource"
          @add-item="lifeSetup.addItem"
          @check-status="lifeSetup.checkStatus"
          @upgrade="session.upgrade"
        />
      </div>
    </template>
  </div>

  <div v-else class="flex h-dvh min-h-0 flex-col bg-default text-default">
    <div v-if="stage === 'intro'" class="flex flex-1 items-center justify-center overflow-y-auto px-4 py-10">
      <div class="w-full max-w-md space-y-8 text-center">
        <div class="flex justify-center">
          <span class="sr-only">All My Days</span>
          <BrandLockup class="h-10" />
        </div>
        <div class="space-y-3">
          <h1 class="font-display text-3xl font-bold tracking-tight text-highlighted">Let's start your story</h1>
          <p class="text-pretty text-base leading-7 text-muted">
            Share a few moments that shaped you, by speaking or typing. We'll draft them into a timeline, and you review everything before it's added to your story.
          </p>
        </div>
        <div class="flex flex-col items-center gap-3">
          <div class="flex flex-wrap justify-center gap-2">
            <AppButton tone="secondary" class="justify-center" :disabled="starting" @click="leave">Skip for now</AppButton>
            <AppButton tone="primary" class="justify-center" :loading="starting" @click="startSetup">Start</AppButton>
          </div>
          <p class="text-xs text-muted">You can set this up later from My Story.</p>
        </div>
      </div>
    </div>
    <div v-else class="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col sm:py-6">
      <div class="app-modal-content min-h-0 flex-1 overflow-hidden sm:rounded-xl sm:border sm:border-default">
        <LifeSetupFlow
          v-if="lifeSetup.draft.value"
          ref="flowRef"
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
          :commit-retry-available="!!session.billingCommitProblem.value"
          :story-usage="session.storyQuota.value.used"
          :story-limit="session.storyQuota.value.limit"
          :plan-dialog-active="session.planDialogActive.value"
          :free-story-limit="session.freeStoryLimit.value"
          :annual-price="session.annualPrice.value"
          :purchase-pending="session.purchasePending.value"
          title="Start your story"
          first-run
          welcome-step
          @close="lifeSetup.closeFlow"
          @skip="skipFlow"
          @save-capture="lifeSetup.saveCapture"
          @save-later="session.saveLater"
          @process="session.process"
          @save-review="session.saveReview"
          @commit="session.commit"
          @discard="lifeSetup.discard"
          @reload="lifeSetup.reloadLatest"
          @replace-source="session.replaceSource"
          @add-item="lifeSetup.addItem"
          @check-status="lifeSetup.checkStatus"
          @upgrade="session.upgrade"
        />
      </div>
    </div>
  </div>
</template>
