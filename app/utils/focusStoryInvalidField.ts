/**
 * Invariants:
 * Focuses the first input/combobox/button inside [data-story-invalid="true"] with preventScroll, then scrollIntoView({ block: 'nearest', behavior: 'instant' }).
 * Validation contract enforced by EventModal, PhaseModal and MobileStoryEditor: editors open without errors (including proposals); Title is always required, plus Date for a memory or Start and End-or-Ongoing for a phase; Done/Save never closes or saves an incomplete form, highlights missing fields, focuses the first and clears highlights as fields complete. Keep accessible required/invalid semantics; explain date conflicts and other non-obvious errors.
 */
import { nextTick } from 'vue';

export async function focusStoryInvalidField(root: HTMLElement | null) {
  await nextTick();
  const field = root?.querySelector<HTMLElement>('[data-story-invalid="true"]');
  const control = field?.querySelector<HTMLElement>('input:not([type="hidden"]), [role="combobox"], button');
  control?.focus({ preventScroll: true });
  field?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}
