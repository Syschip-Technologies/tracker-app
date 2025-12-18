import { computed, onMounted, ref, toValue, watch } from 'vue';

type Option = { label?: string } | string | number;

type UseSelectAutoWidthOptions = {
  font?: string;       // canvas font string, e.g., "14px 'Outfit', sans-serif"
  paddingPx?: number;  // extra px to add for icons/padding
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
    font,
    paddingPx = 28, // allow for caret + internal padding
    minPx = 96,
    maxPx = 320
  } = opts;

  const width = ref<string | null>(null);

  const measure = () => {
    const options = toValue(optionsSource) || [];
    const longest = options.reduce((max, opt) => {
      const label = typeof opt === 'object' ? (opt?.label ?? '') : String(opt ?? '');
      return label.length > max.length ? label : max;
    }, '');

    if (typeof window === 'undefined') {
      // SSR fallback: rough width per character
      const est = Math.max(minPx, Math.min(maxPx, longest.length * 8 + paddingPx));
      width.value = `${est}px`;
      return;
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      width.value = `${minPx}px`;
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
        const root = getComputedStyle(document.documentElement).getPropertyValue('--font-size-base')?.trim();
        if (root) return root;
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
    width.value = `${total}px`;
  };

  // Initial measure on mount, and whenever options change
  onMounted(measure);
  watch(
    () => toValue(optionsSource),
    () => measure(),
    { deep: true }
  );

  return { width: computed(() => width.value) };
}
