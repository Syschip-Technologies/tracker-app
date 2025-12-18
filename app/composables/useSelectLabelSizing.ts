import { computed, toValue, type MaybeRefOrGetter } from 'vue';

type DefaultSelectItem = { label?: string; value?: unknown } | string | number | boolean;

type UseSelectLabelSizingOptions<T> = {
  labelOf?: (item: T) => string;
  valueOf?: (item: T) => unknown;
};

const defaultLabelOf = (item: DefaultSelectItem) => {
  if (typeof item === 'string') return item;
  if (typeof item === 'number' || typeof item === 'boolean') return String(item);
  return (item?.label ?? String(item?.value ?? '')) as string;
};

const defaultValueOf = (item: DefaultSelectItem) => {
  if (typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean') return item;
  return item?.value;
};

/**
 * Helpers for "auto width select" trigger sizers.
 * - `widestLabel`: pick a “good enough” widest label (by label length).
 * - `labelForValue`: map modelValue to a label.
 *
 * Use alongside a trigger template that overlays an invisible sizer label.
 */
export function useSelectLabelSizing<T = DefaultSelectItem>(
  itemsSource: MaybeRefOrGetter<T[]>,
  opts: UseSelectLabelSizingOptions<T> = {}
) {
  const labelOf = opts.labelOf ?? ((it: T) => defaultLabelOf(it as unknown as DefaultSelectItem));
  const valueOf = opts.valueOf ?? ((it: T) => defaultValueOf(it as unknown as DefaultSelectItem));

  const safeToValue = (): unknown => {
    try {
      return toValue(itemsSource);
    } catch {
      return [];
    }
  };

  const normalizeItems = (raw: unknown): T[] => {
    if (!Array.isArray(raw)) return [];
    // USelect supports grouped items (array of arrays). Avoid .flat/.some on
    // unknown values to keep this safe under all build targets.
    const out: T[] = [];
    for (const item of raw as unknown[]) {
      if (Array.isArray(item)) {
        for (const sub of item) {
          if (sub) out.push(sub as T);
        }
      } else if (item) {
        out.push(item as T);
      }
    }
    return out;
  };

  const safeLabelOf = (item: T): string => {
    try {
      return String(labelOf(item) ?? '');
    } catch {
      return '';
    }
  };

  const safeValueOf = (item: T): unknown => {
    try {
      return valueOf(item);
    } catch {
      return undefined;
    }
  };

  const equalsValue = (a: unknown, b: unknown) => {
    if (a === b) return true;
    if (a == null || b == null) return false;
    return String(a) === String(b);
  };

  const widestLabel = computed(() => {
    const items = normalizeItems(safeToValue());
    let best = '';
    for (const it of items) {
      const label = safeLabelOf(it);
      if (label.length > best.length) best = label;
    }
    return best;
  });

  const labelForValue = (value: unknown) => {
    if (value == null) return '';
    const items = normalizeItems(safeToValue());
    const found = items.find((it) => equalsValue(safeValueOf(it), value));
    return found ? safeLabelOf(found) : '';
  };

  return { widestLabel, labelForValue, labelOf, valueOf };
}
