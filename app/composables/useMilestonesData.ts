import type { MilestoneEvent, MilestonePhase } from '~~/lib/domain/milestones';
import { milestonesPayloadSchema } from '~~/lib/domain/milestones';

type LoadOptions = { silent?: boolean };

export function useMilestonesData() {
  const phases = useState<MilestonePhase[]>('milestones.phases', () => []);
  const events = useState<MilestoneEvent[]>('milestones.events', () => []);
  const isLoading = useState<boolean>('milestones.loading', () => false);
  const isReady = useState<boolean>('milestones.ready', () => false);
  const error = useState<string | null>('milestones.error', () => null);

  const load = async (options: LoadOptions = {}) => {
    const silent = !!options.silent;
    if (!silent) {
      isLoading.value = true;
    }
    error.value = null;

    try {
      const payload = await $fetch('/api/milestones');
      const parsed = milestonesPayloadSchema.parse(payload ?? {});
      phases.value = parsed.phases;
      events.value = parsed.events;
      isReady.value = true;
    } catch (err: any) {
      error.value = err?.message ? String(err.message) : 'Failed to load milestones';
      throw err;
    } finally {
      isLoading.value = false;
    }
  };

  return {
    phases,
    events,
    loading: computed(() => isLoading.value),
    dataReady: computed(() => isReady.value),
    error: computed(() => error.value),
    load
  };
}

