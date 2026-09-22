import { computed, watch } from 'vue';
import { billingMutationProblem, type BillingMutationProblem } from '~~/lib/domain/billingErrors';
import type { BillingStatusResponse, QuotaResource } from '~~/lib/domain/billing';

export type LimitAction = 'create_habit' | 'restore_habit' | 'story_item' | 'guided_story'
  | 'media' | 'reminder_account' | 'reminder_habit' | 'advanced_reminder';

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
  watching?: boolean;
};

function usageFor(status: BillingStatusResponse, resource: QuotaResource, action: LimitAction) {
  const usage = status.usage;
  if (resource === 'active_habits') return { used: usage.activeHabits.used, limit: usage.activeHabits.limit };
  if (resource === 'story_items') return { used: usage.storyItems.used, limit: usage.storyItems.limit };
  if (resource === 'storage_bytes') return { used: usage.storageBytes.totalChargedBytes, limit: usage.storageBytes.limitBytes };
  if (action === 'reminder_habit') return {
    used: usage.reminderSchedules.habitSchedulesUsed,
    limit: usage.reminderSchedules.habitSchedulesLimit
  };
  return {
    used: usage.reminderSchedules.accountSchedulesUsed,
    limit: usage.reminderSchedules.accountSchedulesLimit
  };
}

function defaultAction(resource: QuotaResource): LimitAction {
  if (resource === 'active_habits') return 'create_habit';
  if (resource === 'story_items') return 'story_item';
  if (resource === 'storage_bytes') return 'media';
  return 'reminder_account';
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
  const currentUserId = () => {
    const value = user.value as { id?: string; sub?: string } | null;
    return value?.id ?? value?.sub ?? null;
  };

  function dismiss() {
    stage.value = null;
    context.value = null;
    runtime.onFree = undefined;
    runtime.onUnlocked = undefined;
    runtime.request = undefined;
    runtime.routePath = undefined;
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

  function present(request: LimitRequest, billingStatus: BillingStatusResponse, numbers?: Partial<LimitContext>) {
    const values = usageFor(billingStatus, request.resource, request.action);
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
    stage.value = billingStatus.accessStatus === 'confirmed_free' || billingStatus.accessStatus === 'confirmed_pro'
      ? 'limit' : 'unavailable';
  }

  async function admit(request: LimitRequest): Promise<boolean> {
    if (stage.value) return false;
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
    const { used, limit } = usageFor(latest, request.resource, request.action);
    const constrained = (request.requiresPro && !latest.isPro)
      || (latest.quotaEnforcementEnabled && used + (request.requestedDelta ?? 1) > limit);
    if (!constrained) return true;
    present(request, latest);
    return false;
  }

  function handleMutationError(error: unknown, options: Partial<LimitRequest> = {}): BillingMutationProblem | null {
    const problem = billingMutationProblem(error);
    if (!problem || problem.code !== 'quota_exceeded' || !problem.resource) return problem;
    if (stage.value) {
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
      if (currentUserId() === owner && runtime.request === request) present(request, latest);
    }).catch(() => undefined);
    return problem;
  }

  async function retry() {
    if (!runtime.request || !runtime.ownerId || currentUserId() !== runtime.ownerId) return;
    const request = runtime.request;
    const continuation = runtime.onUnlocked;
    stage.value = null;
    if (await admit(request)) {
      dismiss();
      await continuation?.();
    }
  }

  function showDetails() { stage.value = 'details'; }
  function returnToLimit() { stage.value = context.value ? 'limit' : null; }
  async function useFreeOption() {
    const owner = runtime.ownerId;
    const action = runtime.onFree;
    dismiss();
    if (owner && owner === currentUserId()) await action?.();
  }
  async function completeUpgrade() {
    const owner = runtime.ownerId;
    const request = runtime.request;
    const continuation = runtime.onUnlocked;
    if (!owner || owner !== currentUserId()) { dismiss(); return; }
    let latest: BillingStatusResponse;
    try { latest = await fetchStatus(); } catch { stage.value = 'unavailable'; return; }
    if (owner !== currentUserId()) { dismiss(); return; }
    if (!latest.isPro) { stage.value = 'unavailable'; return; }
    if (request) {
      const { used, limit } = usageFor(latest, request.resource, request.action);
      if (latest.quotaEnforcementEnabled && used + (request.requestedDelta ?? 1) > limit) {
        present(request, latest);
        return;
      }
    }
    dismiss();
    await continuation?.();
  }

  return { open, reason, stage, context, admit, handleMutationError, showDetails, returnToLimit,
    useFreeOption, completeUpgrade, dismiss, retry };
}
