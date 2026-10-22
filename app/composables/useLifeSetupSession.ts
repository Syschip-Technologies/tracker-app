import { PLAN_LIMITS } from '~~/lib/domain/billing';
import { billingMutationProblem } from '~~/lib/domain/billingErrors';
import type { StoryIngestionItem } from '~~/lib/domain/storyIngestion';
import { readLifeSetupCheckoutReturn, rememberLifeSetupCheckoutReturn } from '~/utils/lifeSetupCheckoutReturn';

export type LifeSetupSurface = 'story' | 'first_run';

type LifeSetupFlowHandle = {
  requestClose: () => Promise<void>;
  requestBack: () => Promise<void>;
  discardRecording: () => Promise<void>;
};

/**
 * One Life Setup session as a page hosts it (T0049): the Story modal and the /app/welcome first run share
 * commit, plan-limit, checkout, save-later and analytics handling. Presentation, entry and where the page
 * goes afterwards stay with the host; persistence and recovery stay in useStoryLifeSetup.
 */
export function useLifeSetupSession(options: {
  surface: LifeSetupSurface;
  onCommitted: (canonicalIds: string[]) => Promise<void> | void;
}) {
  const billing = useBilling();
  const billingPaywall = useBillingPaywall();
  const lifeSetup = useStoryLifeSetup({
    onCommitted: (canonicalIds) => {
      void billing.fetchStatus().catch(() => undefined);
      return options.onCommitted(canonicalIds);
    }
  });
  const { useMobileShell } = useMobileShellRuntime();
  const { capture: captureAnalytics } = useAnalytics();
  const flowRef = ref<LifeSetupFlowHandle | null>(null);
  const platform = computed(() => useMobileShell.value ? getCapacitorNativePlatform() : 'web');
  const currentUserId = () => {
    const current = useSupabaseUser().value as { id?: string; sub?: string } | null;
    return current?.id || current?.sub || null;
  };

  const storyQuota = computed(() => ({
    used: billing.status.value?.usage.storyItems.used ?? null,
    limit: billing.status.value?.quotaEnforcementEnabled
      ? billing.status.value.usage.storyItems.limit
      : null
  }));
  // Free users see the combined Story limit before sharing; Pro users and unenforced plans do not.
  const freeStoryLimit = computed(() => (
    billing.status.value?.quotaEnforcementEnabled && billing.status.value.plan === 'free'
      ? PLAN_LIMITS.free.maxStoryItems
      : null
  ));
  const annualPrice = computed(() => billing.offers.value.find((offer) => offer.cadence === 'annual')?.price ?? null);
  // While a web checkout return is confirming, the review waits instead of re-showing the offer; an
  // unconfirmed or cancelled return ends that wait and the offer comes back.
  const purchasePending = computed(() => billing.webReturnPending.value);
  const billingCommitProblem = computed(() => billingMutationProblem(lifeSetup.lastCommitError.value));

  const trackedReviews = new Set<string>();
  const trackedStarts = new Set<string>();
  /** Opens (or resumes) the flow; the host checks whether this surface may offer it. */
  const start = async (): Promise<boolean> => {
    const resume = !!lifeSetup.capabilities.value?.activeDraft;
    if (!(await lifeSetup.openFlow())) return false;
    if (!billing.status.value) void billing.fetchStatus().catch(() => undefined);
    const draftId = lifeSetup.draft.value?.id;
    if (draftId && !trackedStarts.has(draftId)) {
      trackedStarts.add(draftId);
      captureAnalytics('life_setup_started', { platform: platform.value, outcome_code: resume ? 'resumed' : 'new', surface: options.surface });
    }
    return true;
  };

  const process = async (take: Parameters<typeof lifeSetup.processSource>[0]) => {
    const openedReview = await lifeSetup.processSource(take);
    const draftId = lifeSetup.draft.value?.id;
    if (openedReview && draftId && !trackedReviews.has(draftId)) {
      trackedReviews.add(draftId);
      captureAnalytics('life_setup_review_opened', { platform: platform.value, source_kind: lifeSetup.sourceKind.value, proposal_count: lifeSetup.draft.value?.items.length ?? 0 });
    }
  };
  const saveReview = (items: StoryIngestionItem[]) => lifeSetup.scheduleReviewSave(items);

  // The commit closes the flow before its receipt is reconciled, so hosts that route on close read this.
  let commitInFlight = false;
  const commit = async (items: StoryIngestionItem[]) => {
    commitInFlight = true;
    let receipt: Awaited<ReturnType<typeof lifeSetup.commit>>;
    try {
      receipt = await lifeSetup.commit(items);
    } finally {
      commitInFlight = false;
    }
    if (receipt) return;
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
      onUnlocked: () => commit(items)
    });
    if (problem) void billing.fetchStatus(true).catch(() => undefined);
  };

  const upgrade = async (selectedCount: number, items: StoryIngestionItem[]) => {
    const request = {
      resource: 'story_items', action: 'guided_story', requestedDelta: Math.max(1, selectedCount)
    } as const;
    const draftId = lifeSetup.draft.value?.id;
    const userId = currentUserId();
    if (!draftId || !userId) return;
    // A web checkout leaves the page and its return reopens this review from the server, so the
    // selection must be saved first; a failed save keeps the review and its error open instead.
    try {
      await lifeSetup.flushReview(items);
    } catch {
      return;
    }
    if (!lifeSetup.open.value || lifeSetup.draft.value?.id !== draftId) return;
    rememberLifeSetupCheckoutReturn(userId, draftId, options.surface === 'first_run' ? 'welcome' : 'story');
    if (!billingPaywall.showLimitDetails(request)) void billingPaywall.admit(request);
  };

  const saveLater = async (items: StoryIngestionItem[] | null, onComplete?: (closed: boolean) => void) => {
    const draftId = lifeSetup.draft.value?.id;
    let closed = false;
    try {
      const saved = items ? (await lifeSetup.flushReview(items), true) : await lifeSetup.saveCapture();
      if (saved && draftId && lifeSetup.open.value && lifeSetup.draft.value?.id === draftId && !lifeSetup.conflict.value) {
        await flowRef.value?.discardRecording();
        if (lifeSetup.open.value && lifeSetup.draft.value?.id === draftId) {
          lifeSetup.closeFlow();
          closed = true;
        }
      }
    } catch { /* the flow keeps local edits open and shows its save error */ }
    finally { onComplete?.(closed); }
  };

  const replaceSource = async (
    items: StoryIngestionItem[],
    take: Parameters<typeof lifeSetup.processSource>[0]
  ) => {
    const draftId = lifeSetup.draft.value?.id;
    try {
      await lifeSetup.flushReview(items);
      if (!draftId || !lifeSetup.open.value || lifeSetup.draft.value?.id !== draftId) return;
      const replaced = await lifeSetup.replaceSource();
      if (replaced) await process(take);
    } catch { /* preserve review edits and show the existing save/conflict error */ }
  };

  const requestClose = () => {
    if (billingPaywall.isPresenting()) return;
    void flowRef.value?.requestClose();
  };
  const requestBack = () => {
    if (billingPaywall.isPresenting()) return;
    void flowRef.value?.requestBack();
  };

  // The Pro screen closing without leaving for checkout forgets the remembered review.
  watch(() => billingPaywall.isPresenting(), (presenting, wasPresenting) => {
    if (wasPresenting && !presenting) readLifeSetupCheckoutReturn();
  });
  watch(() => billing.status.value?.quotaEnforcementEnabled && lifeSetup.open.value && lifeSetup.draft.value?.state === 'review', (reviewing) => {
    if (reviewing && !billing.offers.value.length) void billing.loadOffers().catch(() => undefined);
  }, { immediate: true });
  watch([() => storyQuota.value.used, () => storyQuota.value.limit], ([used, limit], previous) => {
    if (used === previous?.[0] && limit === previous?.[1]) return;
    const problem = billingMutationProblem(lifeSetup.lastCommitError.value);
    if (problem?.code === 'billing_unavailable' || problem?.resource === 'story_items') lifeSetup.clearCommitError();
  });
  watch(() => lifeSetup.sourceKind.value, (sourceKind, previous) => {
    if (lifeSetup.open.value && sourceKind !== previous) captureAnalytics('life_setup_source_selected', { platform: platform.value, source_kind: sourceKind });
  });

  return {
    lifeSetup,
    flowRef,
    platform,
    storyQuota,
    freeStoryLimit,
    annualPrice,
    purchasePending,
    billingCommitProblem,
    planDialogActive: computed(() => billingPaywall.isPresenting()),
    commitInFlight: () => commitInFlight,
    start,
    process,
    saveReview,
    commit,
    upgrade,
    saveLater,
    replaceSource,
    requestClose,
    requestBack
  };
}
