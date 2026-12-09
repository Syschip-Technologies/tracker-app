import { computed } from 'vue';
import { isPaidSubscription, isPurchasableAccess, TRIAL_DURATION_DAYS } from '~~/lib/domain/billing';

/**
 * Invariants:
 * T0051 access as the UI shows it: paid Pro, the 7-day free trial (with days left) or the archive.
 * `archived` is true only while quota enforcement is on and the server confirmed it, never during a
 * verification outage, so a failed status check never locks someone out. The server enforces writes.
 * `trialNoticeVisible`: the trial's "days left" reminder, persistent on web (header pill, no close).
 * `mobileTrialNoticeVisible`: the mobile Today row, which can be closed for good (`trialNoticeDismissed`, per
 * account) and stays hidden until preferences load. Trial-ended notices never close, on either platform, because
 * they explain why adding and editing are blocked.
 */
export function useAccessState() {
  const { status, pendingPurchase, isLoading } = useBilling();
  const preferences = useUserPreferences();
  const inTrial = computed(() => status.value?.accessStatus === 'trial');
  const archived = computed(() => Boolean(status.value?.quotaEnforcementEnabled) && status.value?.accessStatus === 'archived');
  const canWrite = computed(() => status.value?.capabilities.canWrite ?? true);
  const canBuy = computed(() => isPurchasableAccess(status.value?.accessStatus));
  const trialEndsAt = computed(() => status.value?.trial?.endsAt ?? null);
  // A shared minute clock (ticked by pages/app.vue) keeps the countdown current without per-component timers.
  const clock = useState<number>('access-clock', () => Date.now());
  const trialDaysLeft = computed(() => {
    if (!inTrial.value || !trialEndsAt.value) return null;
    // Clamped: the clock can trail the trial's server start (it ticks each minute, and device clocks drift), which
    // would otherwise round a fresh 7-day trial up to "8 days left".
    return Math.min(TRIAL_DURATION_DAYS, Math.max(1, Math.ceil((Date.parse(trialEndsAt.value) - clock.value) / 86_400_000)));
  });
  const trialLabel = computed(() => trialDaysLeft.value === null ? null
    : trialDaysLeft.value === 1 ? 'Last day of your free trial' : `${trialDaysLeft.value} days left in your free trial`);
  // A purchase uses up the trial, so an account whose paid subscription ended is in the archive too; its copy names
  // Pro rather than the trial. Grants and unpaid store trials are not purchases.
  const paidBefore = computed(() => Boolean(status.value?.subscriptions.some(isPaidSubscription)));
  /** The archive's short name ("Pro" or "Free trial", followed by "ended") and its read-only notice title. */
  const archiveSubject = computed(() => paidBefore.value ? 'Pro' : 'Free trial');
  const archiveTitle = computed(() => paidBefore.value ? 'Your Pro subscription has ended' : 'Your free trial has ended');
  const planLabel = computed(() => {
    const value = status.value;
    // Never loaded (offline on open): say so instead of "Loading" forever; Plan offers its retry.
    if (!value) return isLoading.value ? 'Loading' : 'Unavailable';
    if (value.accessStatus === 'verification_unavailable') return 'Unverified';
    // A store payment still pending on this device shows as syncing before the server hears of it.
    if (value.accessStatus === 'purchase_pending' || (pendingPurchase.value && !value.isPro)) return 'Syncing';
    if (value.isPro) return 'Pro';
    return inTrial.value ? 'Free trial' : paidBefore.value ? 'Pro ended' : 'Trial ended';
  });
  const trialNoticeVisible = computed(() => Boolean(status.value?.quotaEnforcementEnabled) && trialLabel.value !== null);
  const mobileTrialNoticeVisible = computed(() => trialNoticeVisible.value
    && preferences.hydrated.value && !preferences.trialNoticeDismissed.value);
  return {
    inTrial, archived, canWrite, canBuy, trialEndsAt, trialDaysLeft, trialLabel, planLabel, archiveSubject, archiveTitle,
    trialNoticeVisible, mobileTrialNoticeVisible, dismissTrialNotice: preferences.dismissTrialNotice
  };
}
