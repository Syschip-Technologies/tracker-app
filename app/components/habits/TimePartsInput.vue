<script setup lang="ts">
type TimePartsFormat = 'hh:mm' | 'hh:mm:ss' | 'mm:ss';
type TimePartsModel = { hh?: number; mm?: number; ss?: number };

const props = defineProps<{
  format: string | null | undefined;
  placeholder?: string;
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
  const width =
    formatLower.value === 'hh:mm:ss'
      ? 'w-[13ch]'
      : formatLower.value === 'mm:ss'
        ? 'w-[10ch]'
        : 'w-[9ch]';

  return `${width} px-3 py-1.5 text-sm text-right tabular-nums`;
});

const clampInt = (n: number, min: number, max: number) => {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.trunc(n)));
};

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

const parseToParts = (raw: string, fmt: TimePartsFormat): TimePartsModel => {
  const digits = (raw || '').replace(/\D+/g, '');

  const maxDigits = fmt === 'mm:ss' ? 6 : fmt === 'hh:mm' ? 5 : 7;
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

const display = computed<string>({
  get() {
    return formatFromModel(model.value, formatLower.value);
  },
  set(next) {
    const parsed = parseToParts(next, formatLower.value);
    model.value = parsed;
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
    :ui="{ base: inputBaseClass }"
  />
</template>
