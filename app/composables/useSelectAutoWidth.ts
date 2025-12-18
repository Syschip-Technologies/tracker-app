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
   * Defaults to a best-effort value span in the trigger.
   */
  valueNodeSelector?: string;
  minPx?: number; // minimum width in px
  maxPx?: number; // maximum width in px
};

/**
 * Compute a stable select width based on the longest option label.
 * Uses DOM clone measurement so it stays correct across font/size/theme changes.
 */
export function useSelectAutoWidth(
  optionsSource: MaybeRefOrGetter<Option[]>,
  opts: UseSelectAutoWidthOptions = {}
) {
  const { element, valueNodeSelector, minPx = 96, maxPx = 320 } = opts;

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
    const childSpans = Array.from(root.children).filter((el) => el instanceof HTMLElement && el.tagName === 'SPAN') as HTMLElement[];
    const textSpan = childSpans.find((el) => (el.textContent ?? '').trim().length > 0);
    // Common USelect structure: [leading?, value, trailing?]
    if (textSpan) return textSpan;
    if (childSpans[1]) return childSpans[1];
    if (childSpans[0]) return childSpans[0];

    const anySpan = root.querySelector('span');
    return (anySpan instanceof HTMLElement ? anySpan : root);
  };

  const measure = async () => {
    if (typeof window === 'undefined') return;
    const trigger = element ? toValue(element) : null;
    if (!trigger) return;

    const labels = getLabels();
    if (!labels.length) return;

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
      // Ensure the clone sizes to content (ignore any injected/fixed widths).
      clone.style.width = 'max-content';
      clone.style.minWidth = '0';
      clone.style.maxWidth = 'none';
      clone.style.display = 'inline-flex';
      container.appendChild(clone);

      const valueNode = findValueNode(clone);
      // Some Select trigger implementations put the value in a flex item that
      // shrinks/truncates. For measurement we force it to contribute its full
      // content width.
      valueNode.style.flex = '0 0 auto';
      valueNode.style.minWidth = 'auto';
      valueNode.style.maxWidth = 'none';
      valueNode.style.whiteSpace = 'nowrap';
      valueNode.style.overflow = 'visible';
      valueNode.style.textOverflow = 'clip';
      valueNode.classList.remove('truncate');

      let max = 0;
      for (const label of labels) {
        valueNode.textContent = label;
        const w = clone.getBoundingClientRect().width;
        if (w > max) max = w;
      }

      const clamped = Math.max(minPx, Math.min(maxPx, Math.ceil(max)));
      widthPx.value = clamped;
    } finally {
      container.remove();
    }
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
