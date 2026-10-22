<!--
  Invariants:
  T0049 first run: the target of middleware/first-run.ts after signup. The intro leads with the outcome, three steps (share, we draft, you review) and one primary "Start my story"; Skip for now stays visible but quiet in the header, with the brand mark and theme-aware wordmark. Then the same Share -> Review flow runs full page (LifeSetupFlow fullPage on web; the page itself on mobile), never as a modal over another page (useLifeSetupSession). The shell omits app navigation, the usage-data prompt and acquisition-offer checks here (default layout, MobileAppShell, AnalyticsConsentPrompt, pages/app.vue).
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

// The intro sells the outcome and removes doubt before the first tap: what to share, what happens, what stays in
// the user's control. Same three steps on web (cards) and phone (rows).
const introSteps = [
  { icon: 'i-lucide-mic', title: 'Share a few moments', body: 'Speak or type: a move, a school, a first job, a person who mattered.' },
  { icon: 'i-lucide-wand-sparkles', title: 'We draft your timeline', body: 'Your memories and life chapters, placed in time.' },
  { icon: 'i-lucide-list-checks', title: 'You review it', body: 'Edit or remove anything. Nothing is added until you save.' }
] as const;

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

  <div
    v-else-if="stage === 'intro' && useMobileShell"
    class="mobile-welcome-page relative flex min-h-0 flex-col overflow-hidden bg-[color:var(--mobile-ledger-page)]"
  >
    <div aria-hidden="true" class="pointer-events-none absolute -top-40 left-1/2 h-80 w-[36rem] -translate-x-1/2 rounded-full bg-primary/15 blur-3xl" />
    <header class="relative flex min-h-14 shrink-0 items-center justify-between gap-3 px-[var(--mobile-page-x)]">
      <div class="flex items-center gap-2">
        <Logo cut="small" class="h-6" />
        <BrandWordmark class="h-3.5 text-highlighted" />
      </div>
      <UButton color="neutral" variant="ghost" class="min-h-11 font-semibold text-muted" :disabled="starting" @click="leave">
        Skip for now
      </UButton>
    </header>
    <div class="relative min-h-0 flex-1 overflow-y-auto px-[var(--mobile-page-x)] pb-6 pt-5">
      <p class="text-eyebrow uppercase text-muted">Welcome to All My Days</p>
      <h1 class="mt-2 font-display text-3xl font-bold tracking-tight text-highlighted">Let's start your story</h1>
      <p class="mt-3 text-pretty text-base leading-6 text-muted">
        Share a few moments that shaped you and we'll turn them into your life timeline.
      </p>
      <ol class="mt-6 space-y-2.5">
        <li
          v-for="item in introSteps"
          :key="item.title"
          class="flex items-start gap-3.5 rounded-card bg-[color:var(--mobile-ledger-card)] p-4 shadow-[var(--mobile-ledger-shadow)]"
        >
          <span class="grid size-9 shrink-0 place-items-center rounded-full bg-primary/12 text-primary">
            <UIcon :name="item.icon" class="size-4.5" />
          </span>
          <div class="min-w-0">
            <h2 class="font-semibold text-highlighted">{{ item.title }}</h2>
            <p class="mt-0.5 text-sm leading-5 text-muted">{{ item.body }}</p>
          </div>
        </li>
      </ol>
    </div>
    <div class="mobile-surface-footer relative flex flex-col gap-2.5 bg-[color:var(--mobile-ledger-card)] px-[var(--mobile-page-x)] pb-4 pt-3">
      <UButton block size="lg" color="primary" class="min-h-11 rounded-full font-semibold" trailing-icon="i-lucide-arrow-right" :loading="starting" @click="startSetup">
        Start my story
      </UButton>
      <p class="text-center text-caption text-muted">You can also do this later from My Story.</p>
    </div>
  </div>

  <div v-else-if="stage === 'intro'" class="relative flex min-h-dvh flex-col overflow-hidden bg-default text-default">
    <div aria-hidden="true" class="pointer-events-none absolute -top-48 left-1/2 h-96 w-[56rem] max-w-[140vw] -translate-x-1/2 rounded-full bg-primary/15 blur-3xl" />
    <header class="relative flex h-16 shrink-0 items-center justify-between gap-4 px-6">
      <div class="flex items-center gap-2.5">
        <Logo cut="small" class="h-7" />
        <BrandWordmark class="h-4 text-highlighted" />
      </div>
      <UButton color="neutral" variant="ghost" class="text-muted" :disabled="starting" @click="leave">Skip for now</UButton>
    </header>
    <main class="relative flex flex-1 flex-col items-center justify-center px-6 pb-16 pt-4">
      <div class="w-full max-w-3xl text-center">
        <p class="text-eyebrow uppercase text-muted">Welcome to All My Days</p>
        <h1 class="mt-3 text-balance font-display text-4xl font-bold tracking-tight text-highlighted sm:text-5xl">Let's start your story</h1>
        <p class="mx-auto mt-4 max-w-xl text-pretty text-lg leading-8 text-muted">
          Share a few moments that shaped you and we'll turn them into your life timeline.
        </p>
        <ol class="mt-10 grid gap-3 text-left sm:grid-cols-3">
          <li
            v-for="(item, index) in introSteps"
            :key="item.title"
            class="rounded-card border border-default/60 bg-elevated/40 p-5"
          >
            <div class="flex items-center justify-between gap-3">
              <span class="grid size-9 place-items-center rounded-full bg-primary/12 text-primary">
                <UIcon :name="item.icon" class="size-4.5" />
              </span>
              <span class="text-caption font-semibold text-dimmed">{{ index + 1 }}</span>
            </div>
            <h2 class="mt-4 font-semibold text-highlighted">{{ item.title }}</h2>
            <p class="mt-1 text-sm leading-6 text-muted">{{ item.body }}</p>
          </li>
        </ol>
        <div class="mt-10 flex flex-col items-center gap-3">
          <UButton size="xl" color="primary" class="min-w-56 justify-center px-8 font-semibold" trailing-icon="i-lucide-arrow-right" :loading="starting" @click="startSetup">
            Start my story
          </UButton>
          <p class="text-sm text-muted">You can also do this later from My Story.</p>
        </div>
      </div>
    </main>
  </div>

  <div v-else-if="useMobileShell" class="mobile-welcome-page flex min-h-0 flex-col bg-[color:var(--mobile-ledger-page)]">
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
        :annual-price="session.annualPrice.value"
        :purchase-pending="session.purchasePending.value"
        title="Start your story"
        first-run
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
  </div>

  <div v-else class="h-dvh min-h-0">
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
      :annual-price="session.annualPrice.value"
      :purchase-pending="session.purchasePending.value"
      title="Start your story"
      first-run
      full-page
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
