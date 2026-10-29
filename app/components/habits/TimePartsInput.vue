<script setup lang="ts">
type TimePartsFormat = 'hh:mm' | 'hh:mm:ss' | 'mm:ss';
type TimePartsModel = { hh?: number; mm?: number; ss?: number };

const props = defineProps<{
  format: string | null | undefined;
  placeholder?: string;
  align?: 'left' | 'center' | 'right';
  block?: boolean;
}>();

const model = defineModel<TimePartsModel>({ default: () => ({}) });

const formatLower = computed<TimePartsFormat>(() => {
  const fmt = (props.format || '').toLowerCase();
  if (fmt === 'hh:mm' || fmt === 'hh:mm:ss' || fmt === 'mm:ss') {
    return fmt;
  }
  return 'hh:mm:ss';
});

const placeholder = computed(() => props.placeholder || formatLower.value);

const inputBaseClass = computed(() => {
  // Width is tuned to the maximum displayed string for each format:
  // - hh:mm => 999:59 (6 chars)
  // - mm:ss => 9999:59 (7 chars)
  // - hh:mm:ss => 999:59:59 (10 chars)
  const width = props.block
    ? 'w-full min-w-0'
    : formatLower.value === 'hh:mm:ss'
      ? 'w-[13ch]'
      : formatLower.value === 'mm:ss'
        ? 'w-[10ch]'
        : 'w-[9ch]';

  const alignment = props.align === 'center'
    ? 'text-center'
    : props.align === 'left'
      ? 'text-left'
      : 'text-right';

  return `${width} px-3 py-1.5 text-sm ${alignment} tabular-nums`;
});

const clampInt = (n: number, min: number, max: number) => {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.trunc(n)));
};

const maxDigitsFor = (fmt: TimePartsFormat) => (fmt === 'mm:ss' ? 6 : fmt === 'hh:mm' ? 5 : 7);

const formatFromModel = (value: TimePartsModel, fmt: TimePartsFormat) => {
  const hh = clampInt(value.hh ?? 0, 0, 999);
  const mm = clampInt(value.mm ?? 0, 0, fmt === 'mm:ss' ? 9999 : 59);
  const ss = clampInt(value.ss ?? 0, 0, 59);

  if (fmt === 'mm:ss') {
    return `${mm}:${String(ss).padStart(2, '0')}`;
  }
  if (fmt === 'hh:mm') {
    return `${hh}:${String(mm).padStart(2, '0')}`;
  }
  return `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
};

const digitsFromModel = (value: TimePartsModel, fmt: TimePartsFormat): string => {
  const hh = clampInt(value.hh ?? 0, 0, 999);
  const mm = clampInt(value.mm ?? 0, 0, fmt === 'mm:ss' ? 9999 : 59);
  const ss = clampInt(value.ss ?? 0, 0, 59);

  if (fmt === 'mm:ss') {
    const raw = `${mm}${String(ss).padStart(2, '0')}`;
    return raw.replace(/^0+/, '');
  }
  if (fmt === 'hh:mm') {
    const raw = `${hh}${String(mm).padStart(2, '0')}`;
    return raw.replace(/^0+/, '');
  }
  const raw = `${hh}${String(mm).padStart(2, '0')}${String(ss).padStart(2, '0')}`;
  return raw.replace(/^0+/, '');
};

const parseToParts = (raw: string, fmt: TimePartsFormat): TimePartsModel => {
  const digits = (raw || '').replace(/\D+/g, '');

  const maxDigits = maxDigitsFor(fmt);
  const clipped = digits.length > maxDigits ? digits.slice(0, maxDigits) : digits;

  const takeLast = (s: string, n: number) => s.slice(Math.max(0, s.length - n));
  const dropLast = (s: string, n: number) => s.slice(0, Math.max(0, s.length - n));

  if (fmt === 'mm:ss') {
    const ssRaw = takeLast(clipped, 2);
    const mmRaw = dropLast(clipped, 2);
    const ss = clampInt(Number(ssRaw || 0), 0, 59);
    const mm = clampInt(Number(mmRaw || 0), 0, 9999);
    return { mm, ss };
  }

  if (fmt === 'hh:mm') {
    const mmRaw = takeLast(clipped, 2);
    const hhRaw = dropLast(clipped, 2);
    const mm = clampInt(Number(mmRaw || 0), 0, 59);
    const hh = clampInt(Number(hhRaw || 0), 0, 999);
    return { hh, mm };
  }

  const ssRaw = takeLast(clipped, 2);
  const rest = dropLast(clipped, 2);
  const mmRaw = takeLast(rest, 2);
  const hhRaw = dropLast(rest, 2);
  const ss = clampInt(Number(ssRaw || 0), 0, 59);
  const mm = clampInt(Number(mmRaw || 0), 0, 59);
  const hh = clampInt(Number(hhRaw || 0), 0, 999);
  return { hh, mm, ss };
};

const digitsBuffer = ref('');

const setDigits = (next: string, fmt: TimePartsFormat) => {
  const onlyDigits = (next || '').replace(/\D+/g, '');
  const max = maxDigitsFor(fmt);
  const clipped = onlyDigits.length > max ? onlyDigits.slice(0, max) : onlyDigits;
  digitsBuffer.value = clipped;
  model.value = clipped ? parseToParts(clipped, fmt) : {};
};

const onFocus = () => {
  digitsBuffer.value = digitsFromModel(model.value, formatLower.value);
};

const onKeydown = (e: KeyboardEvent) => {
  // Allow shortcuts (copy/paste, undo, etc.)
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  const fmt = formatLower.value;
  const key = e.key;
  const target = e.target as HTMLInputElement | null;

  const isFullSelection = !!target
    && typeof target.selectionStart === 'number'
    && typeof target.selectionEnd === 'number'
    && target.selectionStart === 0
    && target.selectionEnd === target.value.length;

  if (key >= '0' && key <= '9') {
    e.preventDefault();
    const base = isFullSelection ? '' : digitsBuffer.value;
    setDigits(base + key, fmt);
    return;
  }

  if (key === 'Backspace') {
    e.preventDefault();
    if (isFullSelection) {
      setDigits('', fmt);
      return;
    }
    setDigits(digitsBuffer.value.slice(0, -1), fmt);
    return;
  }

  if (key === 'Delete') {
    e.preventDefault();
    setDigits('', fmt);
    return;
  }

  // Keep the input numeric-only; digits are handled above.
  if (key === ':' || key === ' ') {
    e.preventDefault();
  }
};

const onPaste = (e: ClipboardEvent) => {
  const text = e.clipboardData?.getData('text') ?? '';
  if (!text) return;
  const digits = text.replace(/\D+/g, '');
  if (!digits) return;
  e.preventDefault();
  setDigits(digits, formatLower.value);
};

const display = computed<string>({
  get() {
    return formatFromModel(model.value, formatLower.value);
  },
  set(next) {
    // Fallback for input methods that don't trigger keydown (e.g. some mobile keyboards).
    const parsed = parseToParts(next, formatLower.value);
    model.value = parsed;
    digitsBuffer.value = digitsFromModel(parsed, formatLower.value);
  }
});
</script>

<template>
  <UInput
    v-model="display"
    type="text"
    inputmode="numeric"
    pattern="[0-9:]*"
    :placeholder="placeholder"
    :class="block ? 'w-full' : undefined"
    :ui="{ root: block ? 'w-full' : undefined, base: inputBaseClass }"
    @focus="onFocus"
    @keydown="onKeydown"
    @paste="onPaste"
  />
</template>
