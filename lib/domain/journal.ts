import { z } from 'zod';

export function semanticJournalPlainText(value: string | null | undefined) {
  return String(value ?? '')
    .replace(/<\s*br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:nbsp|#160);/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export const dayColorSchema = z.enum(['red', 'yellow', 'green', 'neutral']);

export const JOURNAL_PRESET_SWATCH_VALUES = [
  'emerald',
  'green',
  'amber',
  'yellow',
  'rose',
  'blue',
  'violet',
  'cyan',
  'lime',
  'orange',
  'pink',
  'red',
  'teal',
  'indigo',
  'purple'
] as const;

export const JOURNAL_STATUS_MAX_OPTIONS = 10;
export const JOURNAL_STATUS_MAX_SERIES = 5;

export const journalPresetSwatchSchema = z.enum(JOURNAL_PRESET_SWATCH_VALUES);
const journalCustomSwatchSchema = z.string().regex(/^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);
export const journalSwatchSchema = z.union([journalPresetSwatchSchema, journalCustomSwatchSchema]);

const HEX_COLOR_PATTERN = /^#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const PRESET_HEX_SWATCH_ALIASES: Record<string, JournalPresetSwatch> = {
  '#10b981': 'emerald',
  '#22c55e': 'green',
  '#f59e0b': 'amber',
  '#eab308': 'yellow',
  '#f43f5e': 'rose',
  '#3b82f6': 'blue',
  '#8b5cf6': 'violet',
  '#06b6d4': 'cyan',
  '#84cc16': 'lime',
  '#f97316': 'orange',
  '#ec4899': 'pink',
  '#ef4444': 'red',
  '#14b8a6': 'teal',
  '#6366f1': 'indigo',
  '#a855f7': 'purple'
};
const LEGACY_SWATCH_ALIASES: Record<string, JournalPresetSwatch> = {
  aqua: 'cyan',
  cobalt: 'blue',
  fuchsia: 'pink',
  green: 'green',
  indigo: 'violet',
  lavender: 'violet',
  leaf: 'lime',
  purple: 'violet',
  red: 'rose',
  sky: 'blue',
  tangerine: 'orange',
  teal: 'cyan',
  yellow: 'amber'
};

export const coerceJournalSwatch = (
  value: unknown,
  fallback: JournalSwatch = 'blue'
): JournalSwatch => {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  if (HEX_COLOR_PATTERN.test(trimmed)) {
    const normalizedHex = trimmed.slice(0, 7).toLocaleLowerCase();
    return PRESET_HEX_SWATCH_ALIASES[normalizedHex] ?? `#${trimmed.slice(1).toUpperCase()}`;
  }

  const normalized = trimmed.toLocaleLowerCase();
  if (JOURNAL_PRESET_SWATCH_VALUES.includes(normalized as JournalPresetSwatch)) {
    return normalized as JournalPresetSwatch;
  }

  return LEGACY_SWATCH_ALIASES[normalized] ?? fallback;
};

export const journalStatusSeriesSourceSchema = z.enum(['preset', 'custom']);

export const journalStatusOptionSchema = z.object({
  id: z.string().min(1).max(48),
  label: z.string().min(1).max(40),
  swatch: journalSwatchSchema,
  sortOrder: z.number().int().min(0)
});

export const journalStatusSeriesSchema = z.object({
  id: z.string().min(1).max(48),
  label: z.string().min(1).max(40),
  source: journalStatusSeriesSourceSchema,
  enabled: z.boolean(),
  options: z.array(journalStatusOptionSchema).min(2).max(JOURNAL_STATUS_MAX_OPTIONS)
});

export const journalTagSchema = z.object({
  id: z.string().min(1).max(48),
  label: z.string().min(1).max(40),
  swatch: journalSwatchSchema,
  enabled: z.boolean(),
  sortOrder: z.number().int().min(0)
});

export const journalStatusSelectionsSchema = z.record(z.string().min(1), z.string().min(1));
export const journalTagIdsSchema = z.array(z.string().min(1));

export const JOURNAL_MOOD_SERIES_ID = 'mood';

export const JOURNAL_SWATCH_OPTIONS: Array<{ value: JournalPresetSwatch; label: string }> = [
  { value: 'emerald', label: 'Emerald' },
  { value: 'green', label: 'Green' },
  { value: 'amber', label: 'Amber' },
  { value: 'yellow', label: 'Yellow' },
  { value: 'rose', label: 'Rose' },
  { value: 'blue', label: 'Blue' },
  { value: 'violet', label: 'Violet' },
  { value: 'cyan', label: 'Cyan' },
  { value: 'lime', label: 'Lime' },
  { value: 'orange', label: 'Orange' },
  { value: 'pink', label: 'Pink' },
  { value: 'red', label: 'Red' },
  { value: 'teal', label: 'Teal' },
  { value: 'indigo', label: 'Indigo' },
  { value: 'purple', label: 'Purple' }
];

const cloneStatusOption = (option: JournalStatusOption): JournalStatusOption => ({
  ...option
});

export const cloneJournalStatusOptions = (options: JournalStatusOption[]): JournalStatusOption[] =>
  [...options]
    .map(cloneStatusOption)
    .sort((left, right) => left.sortOrder - right.sortOrder || left.label.localeCompare(right.label));

export const cloneJournalStatusSeries = (series: JournalStatusSeries[]): JournalStatusSeries[] =>
  [...series].map((item) => ({
    ...item,
    options: cloneJournalStatusOptions(item.options)
  }));

export const cloneJournalTags = (tags: JournalTag[]): JournalTag[] =>
  [...tags]
    .map((tag) => ({ ...tag }))
    .sort((left, right) => left.sortOrder - right.sortOrder || left.label.localeCompare(right.label));

const defaultStatusSeries = (): JournalStatusSeries[] => ([
  {
    id: 'mood',
    label: 'Mood',
    source: 'preset',
    enabled: true,
    options: [
      { id: 'great', label: 'Great', swatch: 'green', sortOrder: 0 },
      { id: 'okay', label: 'Okay', swatch: 'yellow', sortOrder: 1 },
      { id: 'challenging', label: 'Challenging', swatch: 'rose', sortOrder: 2 }
    ]
  },
  {
    id: 'energy',
    label: 'Energy',
    source: 'preset',
    enabled: false,
    options: [
      { id: 'high', label: 'High', swatch: 'cyan', sortOrder: 0 },
      { id: 'medium', label: 'Medium', swatch: 'blue', sortOrder: 1 },
      { id: 'low', label: 'Low', swatch: 'violet', sortOrder: 2 }
    ]
  },
  {
    id: 'focus',
    label: 'Focus',
    source: 'preset',
    enabled: false,
    options: [
      { id: 'deep', label: 'Deep', swatch: 'cyan', sortOrder: 0 },
      { id: 'normal', label: 'Normal', swatch: 'blue', sortOrder: 1 },
      { id: 'diffuse', label: 'Diffuse', swatch: 'amber', sortOrder: 2 }
    ]
  },
  {
    id: 'social',
    label: 'Social',
    source: 'preset',
    enabled: false,
    options: [
      { id: 'alone', label: 'Alone', swatch: 'violet', sortOrder: 0 },
      { id: 'mixed', label: 'Mixed', swatch: 'blue', sortOrder: 1 },
      { id: 'social', label: 'Social', swatch: 'emerald', sortOrder: 2 }
    ]
  }
]);

const defaultTags = (): JournalTag[] => ([
  { id: 'work', label: 'Work', swatch: 'blue', enabled: true, sortOrder: 0 },
  { id: 'health', label: 'Health', swatch: 'emerald', enabled: true, sortOrder: 1 },
  { id: 'family', label: 'Family', swatch: 'rose', enabled: true, sortOrder: 2 },
  { id: 'friends', label: 'Friends', swatch: 'violet', enabled: true, sortOrder: 3 },
  { id: 'travel', label: 'Travel', swatch: 'cyan', enabled: true, sortOrder: 4 },
  { id: 'personal', label: 'Personal', swatch: 'amber', enabled: true, sortOrder: 5 }
]);

export const createDefaultJournalStatusSeries = () => cloneJournalStatusSeries(defaultStatusSeries());
export const createDefaultJournalTags = () => cloneJournalTags(defaultTags());

export const isJournalPresetSwatch = (swatch: JournalSwatch): swatch is JournalPresetSwatch =>
  JOURNAL_PRESET_SWATCH_VALUES.includes(swatch as JournalPresetSwatch);

export const AUTO_TAG_SWATCH_ORDER = [
  'blue',
  'emerald',
  'green',
  'rose',
  'violet',
  'cyan',
  'amber',
  'orange',
  'lime',
  'pink',
  'red',
  'yellow',
  'teal',
  'indigo',
  'purple'
] as const;

const titleCaseJournalTagLabel = (value: string) => value
  .split(' ')
  .filter(Boolean)
  .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
  .join(' ');

export const fallbackJournalTagLabel = (tagId: string) => {
  const normalized = tagId.replace(/[-_]+/g, ' ').trim();
  return titleCaseJournalTagLabel(normalized) || tagId;
};

const fallbackJournalTagSwatch = (tagId: string): JournalPresetSwatch => {
  const hash = Array.from(tagId).reduce((sum, char, index) => sum + char.charCodeAt(0) * (index + 1), 0);
  return JOURNAL_PRESET_SWATCH_VALUES[hash % JOURNAL_PRESET_SWATCH_VALUES.length] ?? 'blue';
};

export const buildFallbackJournalTag = (tagId: string): JournalTag => ({
  id: tagId,
  label: fallbackJournalTagLabel(tagId),
  swatch: fallbackJournalTagSwatch(tagId),
  enabled: true,
  sortOrder: Number.MAX_SAFE_INTEGER
});

export const pickAutoJournalTagSwatch = (
  tags: Array<Pick<JournalTag, 'id' | 'swatch'>>,
  seed = ''
): JournalSwatch => {
  const usage = new Map<JournalSwatch, number>(
    JOURNAL_PRESET_SWATCH_VALUES.map((swatch) => [swatch, 0])
  );

  for (const tag of tags) {
    if (!usage.has(tag.swatch)) continue;
    usage.set(tag.swatch, (usage.get(tag.swatch) ?? 0) + 1);
  }

  const unused = AUTO_TAG_SWATCH_ORDER.find((swatch) => (usage.get(swatch) ?? 0) === 0);
  if (unused) return unused;

  const lowestUsage = Math.min(...AUTO_TAG_SWATCH_ORDER.map((swatch) => usage.get(swatch) ?? 0));
  const candidates = AUTO_TAG_SWATCH_ORDER.filter((swatch) => (usage.get(swatch) ?? 0) === lowestUsage);
  const hash = Array.from(seed).reduce((sum, char, index) => sum + char.charCodeAt(0) * (index + 1), 0);
  return candidates[hash % candidates.length] ?? 'blue';
};

export const normalizeJournalStatusSelections = (value: unknown): JournalStatusSelections => {
  const parsed = journalStatusSelectionsSchema.safeParse(value ?? {});
  if (!parsed.success) {
    return {};
  }

  return Object.entries(parsed.data).reduce<JournalStatusSelections>((acc, [seriesId, optionId]) => {
    const safeSeriesId = seriesId.trim();
    const safeOptionId = optionId.trim();
    if (!safeSeriesId || !safeOptionId) {
      return acc;
    }
    acc[safeSeriesId] = safeOptionId;
    return acc;
  }, {});
};

export const normalizeJournalTagIds = (value: unknown): string[] => {
  const parsed = journalTagIdsSchema.safeParse(value ?? []);
  if (!parsed.success) {
    return [];
  }

  return Array.from(new Set(parsed.data.map((item) => item.trim()).filter(Boolean)));
};

export const legacyColorToMoodOptionId = (color: DayColor | null | undefined): string | null => {
  if (color === 'green') return 'great';
  if (color === 'yellow') return 'okay';
  if (color === 'red') return 'challenging';
  return null;
};

export const deriveLegacyColorFromStatusSelections = (statusSelections: unknown): DayColor => {
  const normalized = normalizeJournalStatusSelections(statusSelections);
  const moodOptionId = normalized[JOURNAL_MOOD_SERIES_ID];

  if (moodOptionId === 'great') return 'green';
  if (moodOptionId === 'okay') return 'yellow';
  if (moodOptionId === 'challenging') return 'red';
  return 'neutral';
};

const applyLegacyMoodToSelections = (
  selections: JournalStatusSelections,
  color: DayColor | null | undefined
): JournalStatusSelections => {
  const moodOptionId = legacyColorToMoodOptionId(color);
  if (moodOptionId) {
    return {
      ...selections,
      [JOURNAL_MOOD_SERIES_ID]: moodOptionId
    };
  }
  const { [JOURNAL_MOOD_SERIES_ID]: _removed, ...rest } = selections;
  return rest;
};

export const normalizeJournalDayMetadata = (value: {
  color?: DayColor | null;
  statusSelections?: unknown;
  tagIds?: unknown;
}): {
  color: DayColor;
  statusSelections: JournalStatusSelections;
  tagIds: string[];
} => {
  let statusSelections = normalizeJournalStatusSelections(value.statusSelections);
  if (!statusSelections[JOURNAL_MOOD_SERIES_ID]) {
    statusSelections = applyLegacyMoodToSelections(statusSelections, value.color ?? 'neutral');
  }

  return {
    color: deriveLegacyColorFromStatusSelections(statusSelections),
    statusSelections,
    tagIds: normalizeJournalTagIds(value.tagIds)
  };
};

export const mergeJournalDayMetadata = (
  base: {
    color?: DayColor | null;
    statusSelections?: unknown;
    tagIds?: unknown;
  },
  patch: {
    color?: DayColor | null;
    statusSelections?: unknown;
    tagIds?: unknown;
  }
): {
  color: DayColor;
  statusSelections: JournalStatusSelections;
  tagIds: string[];
} => {
  const normalizedBase = normalizeJournalDayMetadata(base);

  let statusSelections = normalizedBase.statusSelections;
  if (patch.statusSelections !== undefined) {
    statusSelections = normalizeJournalStatusSelections(patch.statusSelections);
  } else if (patch.color !== undefined) {
    statusSelections = applyLegacyMoodToSelections(statusSelections, patch.color ?? 'neutral');
  }

  return {
    color: deriveLegacyColorFromStatusSelections(statusSelections),
    statusSelections,
    tagIds: patch.tagIds !== undefined ? normalizeJournalTagIds(patch.tagIds) : normalizedBase.tagIds
  };
};

export const getEnabledJournalStatusSeries = (series: JournalStatusSeries[]): JournalStatusSeries[] =>
  cloneJournalStatusSeries(series).filter((item) => item.enabled);

export const resolveJournalTags = (tags: JournalTag[], selectedTagIdsLike?: unknown): JournalTag[] => {
  const resolved = cloneJournalTags(tags);
  const existingIds = new Set(resolved.map((tag) => tag.id));

  for (const tagId of normalizeJournalTagIds(selectedTagIdsLike)) {
    if (existingIds.has(tagId)) continue;
    resolved.push(buildFallbackJournalTag(tagId));
    existingIds.add(tagId);
  }

  return resolved;
};

export const findJournalStatusOption = (
  series: JournalStatusSeries[],
  seriesId: string,
  optionId: string | null | undefined
): JournalStatusOption | null => {
  if (!optionId) return null;
  const source = series.find((item) => item.id === seriesId);
  if (!source) return null;
  return source.options.find((item) => item.id === optionId) ?? null;
};

export const resolveJournalStatusTint = (value: {
  color?: DayColor | null;
  statusSeries: JournalStatusSeries[];
  statusSelections?: unknown;
  preferredSeriesId?: string | null;
}): {
  seriesId: string;
  seriesLabel: string;
  optionId: string;
  optionLabel: string;
  swatch: JournalSwatch;
} | null => {
  const enabledSeries = getEnabledJournalStatusSeries(value.statusSeries);
  if (enabledSeries.length === 0) {
    return null;
  }

  const metadata = normalizeJournalDayMetadata({
    color: value.color,
    statusSelections: value.statusSelections
  });

  const resolveFromSeries = (series: JournalStatusSeries) => {
    const selectedOptionId = metadata.statusSelections[series.id];
    if (!selectedOptionId) {
      return null;
    }

    const option = series.options.find((item) => item.id === selectedOptionId);
    if (!option) {
      return null;
    }

    return {
      seriesId: series.id,
      seriesLabel: series.label,
      optionId: option.id,
      optionLabel: option.label,
      swatch: option.swatch
    };
  };

  const preferredSeries = value.preferredSeriesId
    ? enabledSeries.find((series) => series.id === value.preferredSeriesId)
    : null;

  const sourceSeries = preferredSeries ?? enabledSeries[0];
  return sourceSeries ? resolveFromSeries(sourceSeries) : null;
};

export type JournalMetadataItem = {
  id: string;
  kind: 'status' | 'tag';
  label: string;
  swatch: JournalSwatch;
  seriesId?: string;
  optionId?: string;
  tagId?: string;
};

export const getJournalMetadataItems = (value: {
  color?: DayColor | null;
  statusSeries: JournalStatusSeries[];
  tags: JournalTag[];
  statusSelections?: unknown;
  tagIds?: unknown;
}): JournalMetadataItem[] => {
  const metadata = normalizeJournalDayMetadata({
    color: value.color,
    statusSelections: value.statusSelections,
    tagIds: value.tagIds
  });
  const selectedTagIds = new Set(metadata.tagIds);
  const resolvedTags = resolveJournalTags(value.tags, metadata.tagIds);

  const statusItems = getEnabledJournalStatusSeries(value.statusSeries)
    .map((series) => {
      const selectedOptionId = metadata.statusSelections[series.id];
      const selectedOption = series.options.find((item) => item.id === selectedOptionId);
      if (!selectedOption) return null;
      return {
        id: `status:${series.id}:${selectedOption.id}`,
        kind: 'status' as const,
        label: `${series.label}: ${selectedOption.label}`,
        swatch: selectedOption.swatch,
        seriesId: series.id,
        optionId: selectedOption.id
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  const tagItems = resolvedTags
    .filter((tag) => selectedTagIds.has(tag.id))
    .map((tag) => ({
      id: `tag:${tag.id}`,
      kind: 'tag' as const,
      label: tag.label,
      swatch: tag.swatch,
      tagId: tag.id
    }));

  return [...statusItems, ...tagItems];
};

export type DayColor = z.infer<typeof dayColorSchema>;
export type JournalSwatch = z.infer<typeof journalSwatchSchema>;
export type JournalPresetSwatch = z.infer<typeof journalPresetSwatchSchema>;
export type JournalStatusSeriesSource = z.infer<typeof journalStatusSeriesSourceSchema>;
export type JournalStatusOption = z.infer<typeof journalStatusOptionSchema>;
export type JournalStatusSeries = z.infer<typeof journalStatusSeriesSchema>;
export type JournalTag = z.infer<typeof journalTagSchema>;
export type JournalStatusSelections = z.infer<typeof journalStatusSelectionsSchema>;

/**
 * Invariants (T0056): a day save sends only the fields the user changed since the editor's confirmed baseline,
 * so a device holding an older copy of a day never overwrites what another device saved in other fields.
 * The baseline is set from confirmed data when a draft loads, and moves forward only by the values a successful
 * save submitted. Comparison is on normalised values; an explicit clear is a change like any other.
 */
export type JournalDayFields = {
  text: string;
  journalEntry: string;
  statusSelections: JournalStatusSelections;
  tagIds: string[];
};
export type JournalDayFieldPatch = Partial<JournalDayFields>;

const JOURNAL_DAY_FIELD_KEYS = ['text', 'journalEntry', 'statusSelections', 'tagIds'] as const;

/** The four editable fields of a day, normalised as the server stores them; a legacy colour-only mood becomes its status selection. */
export function journalDayFields(value: {
  text?: string | null;
  journalEntry?: string | null;
  color?: DayColor | null;
  statusSelections?: unknown;
  tagIds?: unknown;
} | null | undefined): JournalDayFields {
  const metadata = normalizeJournalDayMetadata(value ?? {});
  // The server stores both texts trimmed (appData.ts upsertDayEntryWithOutcome): compare in that form, so a saved value
  // and what the server returns for it are never mistaken for two different versions.
  return {
    text: (value?.text ?? '').trim(),
    journalEntry: (value?.journalEntry ?? '').trim(),
    statusSelections: { ...metadata.statusSelections },
    tagIds: [...metadata.tagIds]
  };
}

const statusSignature = (value: JournalStatusSelections) => JSON.stringify(
  Object.keys(value).sort().map((key) => [key, value[key]])
);

function sameJournalDayField(key: keyof JournalDayFields, left: JournalDayFields, right: JournalDayFields) {
  if (key === 'statusSelections') return statusSignature(left.statusSelections) === statusSignature(right.statusSelections);
  if (key === 'tagIds') return JSON.stringify(left.tagIds) === JSON.stringify(right.tagIds);
  return left[key] === right[key];
}

/** The fields of `draft` that differ from `baseline`, restricted to `keys` (all four by default). */
export function changedJournalDayFields(
  baseline: JournalDayFields,
  draft: JournalDayFields,
  keys: readonly (keyof JournalDayFields)[] = JOURNAL_DAY_FIELD_KEYS
): JournalDayFieldPatch {
  const patch: JournalDayFieldPatch = {};
  for (const key of keys) {
    if (sameJournalDayField(key, baseline, draft)) continue;
    if (key === 'statusSelections') patch.statusSelections = { ...draft.statusSelections };
    else if (key === 'tagIds') patch.tagIds = [...draft.tagIds];
    else patch[key] = draft[key];
  }
  return patch;
}

/** The baseline after a save of `patch` succeeded. */
export function applyJournalDayFieldPatch(baseline: JournalDayFields, patch: JournalDayFieldPatch): JournalDayFields {
  return {
    text: patch.text ?? baseline.text,
    journalEntry: patch.journalEntry ?? baseline.journalEntry,
    statusSelections: patch.statusSelections ? { ...patch.statusSelections } : { ...baseline.statusSelections },
    tagIds: patch.tagIds ? [...patch.tagIds] : [...baseline.tagIds]
  };
}
