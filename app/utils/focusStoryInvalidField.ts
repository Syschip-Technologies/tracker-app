/**
 * Invariants:
 * Shared Story validation contract (EventModal, PhaseModal, MobileStoryEditor):
 * - Editors open without missing-field errors, including generated proposals. Use Date / Start / End wording on both platforms.
 * - Memory requires Date; Phase requires Start and either End or an explicit Ongoing choice.
 * - Done/Save validates without closing or saving an incomplete form, highlights missing controls and focuses the first; highlights clear as fields are completed.
 * - No repetitive visible required-field sentences, but keep accessible invalid/required semantics. Keep explanatory feedback for date conflicts and other non-obvious errors.
 */
import { nextTick } from 'vue';

export async function focusStoryInvalidField(root: HTMLElement | null) {
  await nextTick();
  const field = root?.querySelector<HTMLElement>('[data-story-invalid="true"]');
  const control = field?.querySelector<HTMLElement>('input:not([type="hidden"]), [role="combobox"], button');
  control?.focus({ preventScroll: true });
  field?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}
