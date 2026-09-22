import { nextTick } from 'vue';

export async function focusStoryInvalidField(root: HTMLElement | null) {
  await nextTick();
  const field = root?.querySelector<HTMLElement>('[data-story-invalid="true"]');
  const control = field?.querySelector<HTMLElement>('input:not([type="hidden"]), [role="combobox"], button');
  control?.focus({ preventScroll: true });
  field?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}
