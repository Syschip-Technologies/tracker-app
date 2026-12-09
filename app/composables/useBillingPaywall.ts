/**
 * Invariants:
 * Expanding actions are admitted at their entry point; callers (story.vue, AddHabitModal, ...) keep the user's draft when a concurrent server-side quota check rejects the save.
 * Everything is dismissed when the user or route changes; admit/retry/upgrade re-check owner and path after each await. A failed status fetch goes to 'unavailable' with retry. completeUpgrade re-checks the quota even after becoming Pro.
 * T0051: in the archive (trial ended, no purchase) every write opens Pro details directly ("Your trial has ended"); there is no Free alternative.
 * One contextual limit surface comes first (LimitReachedModal: centered, mobile body scrolls on short screens); Pro details follow (PaywallModal, fullscreen on mobile). Finish one surface's exit before opening the next.
 */
import { computed, watch } from 'vue';
import { billingMutationProblem, type BillingMutationProblem } from '~~/lib/domain/billingErrors';
import { isPurchasableAccess, type BillingStatusResponse, type QuotaResource } from '~~/lib/domain/billing';

export type LimitAction = 'create_habit' | 'restore_habit' | 'story_item' | 'guided_story' | 'media';

export type LimitContext = {
  resource: QuotaResource;
  action: LimitAction;
  used: number;
  limit: number;
  requestedDelta: number;
  isPro: boolean;
};

type LimitRequest = {
  resource: QuotaResource;
  action: LimitAction;
  requestedDelta?: number;
  requiresPro?: boolean;
  onFree?: () => void | Promise<void>;
  onUnlocked?: () => void | Promise<void>;
};

type LimitRuntime = {
  ownerId: string | null;
  onFree?: LimitRequest['onFree'];
  onUnlocked?: LimitRequest['onUnlocked'];
  request?: LimitRequest;
  routePath?: string;
  /** Pro details opened straight from an offer that already explained the limit: Back closes. */
  directDetails?: boolean;
  handoff?: {
    from: 'limit' | 'details';
    to: 'limit' | 'details' | 'unavailable' | 'free' | 'retry' | 'unlocked';
    ownerId: string | null;
    routePath: string;
    action?: () => void | Promise<void>;
  };
  watching?: boolean;
};

function usageFor(status: BillingStatusResponse, resource: QuotaResource) {
  const usage = status.usage;
  if (resource === 'active_habits') return { used: usage.activeHabits.used, limit: usage.activeHabits.limit };
  if (resource === 'story_items') return { used: usage.storyItems.used, limit: usage.storyItems.limit };
  return { used: usage.storageBytes.totalChargedBytes, limit: usage.storageBytes.limitBytes };
}

function defaultAction(resource: QuotaResource): LimitAction {
  if (resource === 'active_habits') return 'create_habit';
  if (resource === 'story_items') return 'story_item';
  return 'media';
}

export function useBillingPaywall() {
  const { status, fetchStatus } = useBilling();
  const user = useSupabaseUser();
  const route = useRoute();
  const app = useNuxtApp() as ReturnType<typeof useNuxtApp> & { limitRuntime?: LimitRuntime };
  const runtime = app.limitRuntime ??= { ownerId: null };
  const stage = useState<'limit' | 'details' | 'unavailable' | null>('billing_limit_stage', () => null);
  const context = useState<LimitContext | null>('billing_limit_context', () => null);
  const open = computed({
    get: () => stage.value === 'limit' || stage.value === 'unavailable',
    set: (value: boolean) => { if (!value) dismiss(); }
  });
  const reason = computed(() => context.value?.resource ?? null);
  // Pro details reached from the limit sheet can go back to it; offers that open it directly cannot. directDetails
  // is set before stage becomes 'details' and cleared with it, so stage and context are the reactive inputs.
  const canReturnToLimit = computed(() => stage.value === 'details' && Boolean(context.value) && !runtime.directDetails);
  const currentUserId = () => {
    const value = user.value as { id?: string; sub?: string } | null;
    return value?.id ?? value?.sub ?? null;
  };
  const isPresenting = () => Boolean(stage.value || runtime.handoff);

  function dismiss() {
    stage.value = null;
    context.value = null;
    runtime.handoff = undefined;
    runtime.onFree = undefined;
    runtime.onUnlocked = undefined;
    runtime.request = undefined;
    runtime.routePath = undefined;
    runtime.directDetails = undefined;
  }

  if (import.meta.client && !runtime.watching) {
    runtime.watching = true;
    app.runWithContext(() => {
      watch(currentUserId, () => dismiss(), { flush: 'sync' });
      watch(() => route.path, (next) => {
        if (runtime.routePath && next !== runtime.routePath) dismiss();
      });
    });
  }

  function present(request: LimitRequest, billingStatus: BillingStatusResponse, numbers?: Partial<LimitContext>, show = true) {
    runtime.handoff = undefined;
    const values = usageFor(billingStatus, request.resource);
    runtime.ownerId = currentUserId();
    runtime.onFree = request.onFree;
    runtime.onUnlocked = request.onUnlocked;
    runtime.request = request;
    runtime.routePath = route.path;
    context.value = {
      resource: request.resource,
      action: request.action,
      used: numbers?.used ?? values.used,
      limit: numbers?.limit ?? values.limit,
      requestedDelta: numbers?.requestedDelta ?? request.requestedDelta ?? 1,
      isPro: billingStatus.isPro
    };
    if (show) stage.value = isPurchasableAccess(billingStatus.accessStatus) || billingStatus.accessStatus === 'confirmed_pro'
      ? 'limit' : 'unavailable';
  }

  async function admit(request: LimitRequest): Promise<boolean> {
    if (stage.value || runtime.handoff) return false;
    const owner = currentUserId();
    if (!owner) return true;
    const originPath = route.path;
    let latest: BillingStatusResponse;
    try {
      latest = await fetchStatus();
    } catch {
      if (currentUserId() !== owner || route.path !== originPath) return false;
      runtime.ownerId = owner;
      runtime.request = request;
      runtime.onFree = request.onFree;
      runtime.onUnlocked = request.onUnlocked;
      runtime.routePath = route.path;
      stage.value = 'unavailable';
      return false;
    }
    if (currentUserId() !== owner || route.path !== originPath) return false;
    if (latest.quotaEnforcementEnabled && latest.accessStatus === 'archived') {
      showArchivedOffer(request.onUnlocked);
      return false;
    }
    const { used, limit } = usageFor(latest, request.resource);
    const constrained = (request.requiresPro && !latest.isPro)
      || (latest.quotaEnforcementEnabled && used + (request.requestedDelta ?? 1) > limit);
    if (!constrained) return true;
    present(request, latest);
    return false;
  }

  // An informational limit CTA can use the quota already shown on screen.
  // Mutation admission still fetches fresh status and the server enforces the quota.
  function showKnownLimit(request: LimitRequest): boolean {
    if (isPresenting() || !currentUserId() || !status.value?.quotaEnforcementEnabled) return false;
    if (status.value.accessStatus === 'archived') return showArchivedOffer(request.onUnlocked);
    const { used, limit } = usageFor(status.value, request.resource);
    if (used + (request.requestedDelta ?? 1) <= limit) return false;
    present(request, status.value);
    return true;
  }

  /** An inline offer that already showed the limit (Life Setup's reveal, T0049) opens Pro details
   * directly, keeping the limit context for the upgrade continuation. */
  function showLimitDetails(request: LimitRequest): boolean {
    if (isPresenting() || !currentUserId() || !status.value) return false;
    present(request, status.value, undefined, false);
    runtime.directDetails = true;
    stage.value = 'details';
    return true;
  }

  /** The archive's one surface: Pro details with the trial-ended header; a purchase resumes `onUnlocked`. */
  function showArchivedOffer(onUnlocked?: () => void | Promise<void>): boolean {
    const owner = currentUserId();
    if (isPresenting() || !owner) return false;
    dismiss();
    runtime.ownerId = owner;
    runtime.onUnlocked = onUnlocked;
    runtime.routePath = route.path;
    runtime.directDetails = true;
    stage.value = 'details';
    return true;
  }

  function handleMutationError(error: unknown, options: Partial<LimitRequest> = {}): BillingMutationProblem | null {
    const problem = billingMutationProblem(error);
    if (problem?.code === 'access_archived') {
      showArchivedOffer(options.onUnlocked);
      void fetchStatus(true).catch(() => undefined);
      return problem;
    }
    if (!problem || problem.code !== 'quota_exceeded' || !problem.resource) return problem;
    if (stage.value || runtime.handoff) {
      if (context.value?.resource === problem.resource) {
        if (options.action) context.value = { ...context.value, action: options.action };
        if (options.onFree) runtime.onFree = options.onFree;
        if (options.onUnlocked) runtime.onUnlocked = options.onUnlocked;
      }
      return problem;
    }
    const owner = currentUserId();
    if (!owner) return problem;
    const request: LimitRequest = {
      resource: problem.resource,
      action: options.action ?? defaultAction(problem.resource),
      requestedDelta: problem.requestedDelta ?? options.requestedDelta ?? 1,
      onFree: options.onFree,
      onUnlocked: options.onUnlocked
    };
    if (status.value) {
      present(request, status.value, {
        used: problem.used ?? undefined,
        limit: problem.limit ?? undefined,
        requestedDelta: problem.requestedDelta ?? undefined
      });
    } else {
      runtime.ownerId = owner;
      runtime.request = request;
      runtime.onFree = request.onFree;
      runtime.onUnlocked = request.onUnlocked;
      runtime.routePath = route.path;
      stage.value = 'unavailable';
    }
    void fetchStatus().then(latest => {
      if (currentUserId() === owner && runtime.request === request
        && !runtime.handoff && (stage.value === 'limit' || stage.value === 'unavailable')) present(request, latest);
    }).catch(() => undefined);
    return problem;
  }

  async function retry() {
    if (stage.value !== 'unavailable') return;
    if (!runtime.request || !runtime.ownerId || currentUserId() !== runtime.ownerId) return;
    const request = runtime.request;
    const continuation = runtime.onUnlocked;
    stage.value = null;
    runtime.handoff = {
      from: 'limit', to: 'retry', ownerId: currentUserId(), routePath: route.path,
      action: async () => {
        if (await admit(request)) {
          dismiss();
          await continuation?.();
        }
      }
    };
  }

  /** Settings → Plan entry: open Pro details directly, with no limit context (trigger 'settings').
   * `showDetails` is only the limit modal's hand-off and does nothing without an open limit. */
  function showPlanDetails() {
    const owner = currentUserId();
    if (isPresenting() || !owner) return;
    dismiss();
    runtime.ownerId = owner;
    runtime.routePath = route.path;
    stage.value = 'details';
  }

  function showDetails() {
    if (stage.value !== 'limit' || !context.value) return;
    runtime.handoff = { from: 'limit', to: 'details', ownerId: currentUserId(), routePath: route.path };
    stage.value = null;
  }
  function returnToLimit() {
    if (stage.value !== 'details') return;
    if (!context.value || runtime.directDetails) { dismiss(); return; }
    runtime.handoff = { from: 'details', to: 'limit', ownerId: currentUserId(), routePath: route.path };
    stage.value = null;
  }
  function returnToUnavailable() {
    if (stage.value !== 'details') return;
    runtime.handoff = { from: 'details', to: 'unavailable', ownerId: currentUserId(), routePath: route.path };
    stage.value = null;
  }
  function useFreeOption() {
    if (stage.value !== 'limit') return;
    const owner = runtime.ownerId;
    const action = runtime.onFree;
    const originPath = route.path;
    dismiss();
    if (owner && owner === currentUserId()) {
      runtime.handoff = { from: 'limit', to: 'free', ownerId: owner, routePath: originPath, action };
    }
  }
  async function afterLeave(from: 'limit' | 'details') {
    const handoff = runtime.handoff;
    if (!handoff || handoff.from !== from) return;
    runtime.handoff = undefined;
    if (handoff.ownerId !== currentUserId() || handoff.routePath !== route.path || stage.value) return;
    if (handoff.to === 'free' || handoff.to === 'retry' || handoff.to === 'unlocked') await handoff.action?.();
    else if (context.value) stage.value = handoff.to;
  }
  async function completeUpgrade() {
    const owner = runtime.ownerId;
    const request = runtime.request;
    const continuation = runtime.onUnlocked;
    const originPath = route.path;
    if (!owner || owner !== currentUserId()) { dismiss(); return; }
    let latest: BillingStatusResponse;
    try { latest = await fetchStatus(); } catch { returnToUnavailable(); return; }
    if (owner !== currentUserId() || originPath !== route.path) { dismiss(); return; }
    if (!latest.isPro) { returnToUnavailable(); return; }
    if (request) {
      const { used, limit } = usageFor(latest, request.resource);
      if (latest.quotaEnforcementEnabled && used + (request.requestedDelta ?? 1) > limit) {
        present(request, latest, undefined, false);
        returnToLimit();
        return;
      }
    }
    const routePath = route.path;
    dismiss();
    runtime.handoff = { from: 'details', to: 'unlocked', ownerId: owner, routePath, action: continuation };
  }

  return { open, reason, stage, context, admit, showKnownLimit, showLimitDetails, showArchivedOffer, isPresenting, handleMutationError, showDetails, showPlanDetails, returnToLimit, canReturnToLimit,
    useFreeOption, afterLeave, completeUpgrade, dismiss, retry };
}
