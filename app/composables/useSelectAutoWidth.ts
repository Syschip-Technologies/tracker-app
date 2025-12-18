import { computed, nextTick, onBeforeUnmount, onMounted, ref, toValue, watch, type MaybeRefOrGetter } from 'vue';

type Option = { label?: string } | string | number;

type UseSelectAutoWidthOptions = {
  /**
   * Reference element to clone for measurement.
   * If provided, this is the most accurate (respects actual padding/icons/font/size).
   */
  element?: MaybeRefOrGetter<HTMLElement | null>;
  /**
   * Optional selector to locate the node that contains the displayed label.
   * Defaults to first <span> with non-empty text.
   */
  valueNodeSelector?: string;
  minPx?: number;      // minimum width in px
  maxPx?: number;      // maximum width in px
};

/**
 * Compute a stable select width based on the longest option label.
 * Uses DOM clone measurement so it stays correct across font/size/theme changes.
 */
export function useSelectAutoWidth(
  optionsSource: MaybeRefOrGetter<Option[]>,
  opts: UseSelectAutoWidthOptions = {}
) {
  const {
    element,
    valueNodeSelector,
    minPx = 96,
    maxPx = 320
  } = opts;

  const widthPx = ref<number | null>(null);
  const width = computed(() => (widthPx.value == null ? null : `${widthPx.value}px`));
  let fontsHandler: (() => void) | null = null;

  const getLabels = () => {
    const options = toValue(optionsSource) || [];
    return options.map((opt) => (typeof opt === 'object' ? String(opt?.label ?? '') : String(opt ?? ''))).filter(Boolean);
  };

  const findValueNode = (root: HTMLElement): HTMLElement => {
    if (valueNodeSelector) {
      const el = root.querySelector(valueNodeSelector);
      if (el instanceof HTMLElement) return el;
    }
    const spans = Array.from(root.querySelectorAll('span'));
    const textSpan = spans.find((el) => (el.textContent ?? '').trim().length > 0);
    return textSpan ?? root;
  };

  const measureFromElementClone = async (trigger: HTMLElement) => {
    const labels = getLabels();
    if (!labels.length) {
      widthPx.value = minPx;
      return;
    }

    // Ensure DOM is stable (especially when toggling show/hide)
    await nextTick();

    const container = document.createElement('div');
    container.style.position = 'fixed';
    container.style.left = '-10000px';
    container.style.top = '-10000px';
    container.style.visibility = 'hidden';
    container.style.pointerEvents = 'none';
    container.style.whiteSpace = 'nowrap';
    document.body.appendChild(container);

    try {
      const clone = trigger.cloneNode(true) as HTMLElement;
      // Remove any inline width constraints so it can size naturally
      clone.style.width = 'auto';
      clone.style.minWidth = '0';
      clone.style.maxWidth = 'none';

      // Avoid duplicate ids if any
      clone.removeAttribute('id');

      container.appendChild(clone);
      const valueNode = findValueNode(clone);

      let max = 0;
      for (const label of labels) {
        valueNode.textContent = label;
        // force layout read
        const w = clone.getBoundingClientRect().width;
        if (w > max) max = w;
      }

      const clamped = Math.max(minPx, Math.min(maxPx, Math.ceil(max)));
      widthPx.value = clamped;
    } finally {
      container.remove();
    }
  };

  const measure = async () => {
    if (typeof window === 'undefined') return;
    const trigger = element ? toValue(element) : null;
    if (!trigger) return;
    await measureFromElementClone(trigger);
  };

  // Initial measure on mount, and whenever options change
  onMounted(() => {
    void measure();

    // Fonts can load asynchronously; re-measure when they finish loading.
    if (typeof document !== 'undefined' && (document as any).fonts) {
      const fonts = (document as any).fonts as FontFaceSet;
      fonts.ready?.then(() => measure());
      fontsHandler = () => void measure();
      try {
        fonts.addEventListener('loadingdone', fontsHandler);
      } catch {
        // ignore
      }
    }
  });
  onBeforeUnmount(() => {
    if (typeof document !== 'undefined' && (document as any).fonts && fontsHandler) {
      try {
        ((document as any).fonts as FontFaceSet).removeEventListener('loadingdone', fontsHandler);
      } catch {
        // ignore
      }
    }
    fontsHandler = null;
  });
  watch(
    () => toValue(optionsSource),
    () => void measure(),
    { deep: true }
  );
  if (element) {
    watch(
      () => toValue(element),
      () => void measure()
    );
  }

  return { width, widthPx };
}
