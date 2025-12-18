import { computed, nextTick, onBeforeUnmount, onMounted, ref, toValue, watch } from 'vue';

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
  font?: string;       // canvas font string, e.g., "14px 'Outfit', sans-serif" (fallback mode only)
  paddingPx?: number;  // extra px to add for icons/padding (fallback mode only)
  /**
   * Extra width to add on top of the measured trigger width (in rem).
   * Useful when you want a little breathing room without tying to px.
   */
  extraRem?: number;
  minPx?: number;      // minimum width in px
  maxPx?: number;      // maximum width in px
};

/**
 * Compute a stable select width based on the longest option label.
 * Uses canvas text measurement on the client; falls back to a simple
 * character-based heuristic during SSR.
 */
export function useSelectAutoWidth(
  optionsSource: MaybeRefOrGetter<Option[]>,
  opts: UseSelectAutoWidthOptions = {}
) {
  const {
    element,
    valueNodeSelector,
    font,
    paddingPx = 28, // allow for caret + internal padding
    extraRem = 0,
    minPx = 96,
    maxPx = 320
  } = opts;

  const measuredPx = ref<number | null>(null);
  const width = computed(() => {
    const px = measuredPx.value;
    if (px == null) return null;
    if (!extraRem) return `${px}px`;
    return `calc(${px}px + ${extraRem}rem)`;
  });
  let rootObserver: MutationObserver | null = null;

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
      measuredPx.value = minPx;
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
      measuredPx.value = clamped;
    } finally {
      container.remove();
    }
  };

  const measure = () => {
    if (typeof window === 'undefined') {
      const labels = getLabels();
      const longest = labels.reduce((max, s) => (s.length > max.length ? s : max), '');
      const est = Math.max(minPx, Math.min(maxPx, longest.length * 8 + paddingPx));
      measuredPx.value = est;
      return;
    }

    const trigger = element ? toValue(element) : null;
    if (trigger) {
      // schedule async measurement (clone-based)
      void measureFromElementClone(trigger);
      return;
    }

    // Fallback: canvas measurement using derived font
    const labels = getLabels();
    const longest = labels.reduce((max, s) => (s.length > max.length ? s : max), '');

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      measuredPx.value = minPx;
      return;
    }
    const fontFamily = (() => {
      try {
        const css = getComputedStyle(document.documentElement).getPropertyValue('--font-sans')?.trim();
        if (css) return css;
      } catch {
        // ignore
      }
      return 'sans-serif';
    })();
    const fontSize = (() => {
      try {
        const bodySize = getComputedStyle(document.body).fontSize;
        if (bodySize) return bodySize;
      } catch {
        // ignore
      }
      return '14px';
    })();
    const fontSpec = font ?? `${fontSize} ${fontFamily}`;

    ctx.font = fontSpec;
    const textWidth = ctx.measureText(longest || '0').width;
    const total = Math.max(minPx, Math.min(maxPx, Math.ceil(textWidth + paddingPx)));
    measuredPx.value = total;
  };

  // Initial measure on mount, and whenever options change
  onMounted(() => {
    measure();

    if (typeof window !== 'undefined') {
      // If the app switches fonts by updating root classes or CSS variables,
      // re-measure to keep the computed width correct.
      try {
        rootObserver = new MutationObserver(() => measure());
        rootObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style'] });
      } catch {
        // ignore
      }
    }
  });
  onBeforeUnmount(() => {
    rootObserver?.disconnect();
    rootObserver = null;
  });
  watch(
    () => toValue(optionsSource),
    () => measure(),
    { deep: true }
  );
  if (element) {
    watch(
      () => toValue(element),
      () => measure()
    );
  }

  return { width };
}
