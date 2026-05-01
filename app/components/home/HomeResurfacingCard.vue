<script setup lang="ts">
import type { ResurfacingCardPayload, ResurfacingMedia } from '~~/lib/domain/home';

const props = defineProps<{
  card: ResurfacingCardPayload;
}>();

const emit = defineEmits<{
  openSource: [card: ResurfacingCardPayload];
  seen: [card: ResurfacingCardPayload];
  layoutWidthChange: [widthPx: number | null];
}>();

const cardShell = ref<HTMLElement | null>(null);
const mediaFrame = ref<HTMLElement | null>(null);
const maxCardWidthPx = ref<number | null>(null);
const mediaWidthPx = ref<number | null>(null);
const mediaRatios = ref<Record<string, number>>({});
const renderedMediaLoadState = ref<Record<string, boolean>>({});
const loadedMediaCache = useState<Record<string, true>>('home.resurfacing.loadedMedia.v1', () => ({}));
const mediaRatioCache = useState<Record<string, number>>('home.resurfacing.mediaRatios.v1', () => ({}));
const lockedShellTopPx = ref<number | null>(null);
const lockedViewportHeightPx = ref<number | null>(null);
const lockedCandidateKey = ref<string | null>(null);
const lockedPhotoPresentation = ref<PhotoPresentation | null>(null);
const slideshowOpen = ref(false);
const slideshowIndex = ref(0);
useFullscreenViewportLock(slideshowOpen);
const resurfacingContentHidden = ref(false);
const exportingCard = ref(false);
let exportFontEmbedCss: string | null = null;
const supabaseUser = useSupabaseUser();
const toast = useToast();

const LAYOUT_SNAPSHOT_VERSION = 2;
const VIEWPORT_BOTTOM_GUTTER_PX = 20;
const MIN_MEDIA_HEIGHT_PX = 288;
const MIN_DESKTOP_CARD_WIDTH_PX = 440;
const MAX_TARGET_FRAME_RATIO = 1.36;
const MIN_TARGET_FRAME_RATIO = 0.64;
const ACCEPTABLE_SINGLE_CROP_RATIO = 0.86;
const ACCEPTABLE_DUO_CROP_RATIO = 0.82;
const RESURFACING_SEEN_THRESHOLD = 0.5;
const RESURFACING_SEEN_DWELL_MS = 750;

const mediaItems = computed(() => props.card.media ?? []);
const hasMedia = computed(() => mediaItems.value.length > 0);
const isTextFeature = computed(() => props.card.layout === 'text-feature');
const isStoryFeature = computed(() => props.card.layout === 'story-feature');
const isHabitMetric = computed(() => props.card.layout === 'habit-metric');

const resurfacingVisibilityStorageKey = computed(() => {
  const user = supabaseUser.value as { id?: string | null; sub?: string | null } | null;
  const userId = String(user?.id || user?.sub || '').trim() || 'anon';
  return `tracker.home.resurfacing.visibility.${userId}`;
});

const contentBlurClass = computed(() => (
  resurfacingContentHidden.value
    ? 'pointer-events-none select-none blur-md'
    : 'blur-0'
));

type PhotoLayoutMode = 'single' | 'duo-columns' | 'duo-stack' | 'duo-feature-left' | 'duo-feature-right';
type PhotoPresentation = {
  mode: PhotoLayoutMode;
  items: ResurfacingMedia[];
};
type PhotoLayoutCell = {
  widthFraction: number;
  heightFraction: number;
};
type PhotoLayoutCandidate = {
  mode: PhotoLayoutMode;
  cells: PhotoLayoutCell[];
};
type ResurfacingLayoutSnapshot = {
  version: number;
  candidateKey: string;
  mediaHeightPx: number;
};

const layoutSnapshotCookie = useCookie<string | null>('tracker-home-resurfacing-layout', {
  default: () => null,
  watch: false,
  sameSite: 'lax',
  maxAge: 60 * 60 * 24 * 30
});

const parseLayoutSnapshot = (raw: unknown): ResurfacingLayoutSnapshot | null => {
  if (!raw) return null;
  try {
    const parsed = (typeof raw === 'string' ? JSON.parse(raw) : raw) as Partial<ResurfacingLayoutSnapshot>;
    if (parsed.version !== LAYOUT_SNAPSHOT_VERSION) return null;
    if (typeof parsed.candidateKey !== 'string') return null;
    if (!Number.isFinite(parsed.mediaHeightPx) || (parsed.mediaHeightPx ?? 0) <= 0) return null;
    return {
      version: LAYOUT_SNAPSHOT_VERSION,
      candidateKey: parsed.candidateKey,
      mediaHeightPx: Math.round(parsed.mediaHeightPx as number)
    };
  } catch {
    return null;
  }
};

const initialLayoutSnapshot = parseLayoutSnapshot(layoutSnapshotCookie.value);
const hasPersistedLayoutSeed = ref(
  initialLayoutSnapshot?.candidateKey === props.card.candidateKey
  && initialLayoutSnapshot.mediaHeightPx > 0
);
const mediaHeightPx = ref<number | null>(
  initialLayoutSnapshot?.candidateKey === props.card.candidateKey
    ? initialLayoutSnapshot.mediaHeightPx
    : null
);

const bodyText = computed(() => {
  const text = props.card.snippet || props.card.longText || '';
  const normalised = text.trim().toLowerCase();
  if (!normalised || normalised === props.card.headline.trim().toLowerCase()) return '';
  return text;
});

const supportingText = computed(() => {
  const value = props.card.supportingText || '';
  if (!value) return '';
  const normalised = value.trim().toLowerCase();
  if (normalised === props.card.headline.trim().toLowerCase()) return '';
  if (bodyText.value && normalised === bodyText.value.trim().toLowerCase()) return '';
  return value;
});

const shortDateLabel = computed(() => {
  const [year, month, day] = props.card.sourceDate.split('-').map((value) => Number.parseInt(value, 10));
  const date = new Date(year || 1970, (month || 1) - 1, day || 1);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).format(date);
});

type ResurfacingTheme = {
  label: string;
  detailLabel: string;
  icon: string;
  accent: string;
  supportingLabel: string;
};

const sourceTheme = computed<ResurfacingTheme>(() => {
  switch (props.card.sourceKind) {
    case 'journal-day':
      return {
        label: 'Journal Entry',
        detailLabel: 'From your journal',
        icon: 'i-lucide-notebook-pen',
        accent: 'var(--ui-primary)',
        supportingLabel: 'Journal memory'
      };
    case 'media-day':
      return {
        label: 'Photo Memory',
        detailLabel: 'Captured that day',
        icon: 'i-lucide-image',
        accent: 'var(--ui-primary)',
        supportingLabel: 'Saved memory'
      };
    case 'story-event':
      return {
        label: 'Story Event',
        detailLabel: 'Saved in My Story',
        icon: 'i-lucide-flag',
        accent: 'var(--journal-amber-bg)',
        supportingLabel: 'Story event'
      };
    case 'phase-start':
      return {
        label: 'Phase Start',
        detailLabel: 'A new phase began',
        icon: 'i-lucide-milestone',
        accent: 'var(--journal-amber-bg)',
        supportingLabel: 'Story marker'
      };
    case 'phase-end':
      return {
        label: 'Phase End',
        detailLabel: 'A phase came to a close',
        icon: 'i-lucide-milestone',
        accent: 'var(--journal-amber-bg)',
        supportingLabel: 'Story marker'
      };
    case 'habit-milestone':
      return {
        label: 'Habit Achievement',
        detailLabel: 'A consistency milestone',
        icon: 'i-lucide-sparkles',
        accent: 'var(--journal-green-bg)',
        supportingLabel: 'Achievement'
      };
    default:
      return {
        label: 'Memory',
        detailLabel: 'From your history',
        icon: 'i-lucide-history',
        accent: 'var(--ui-primary)',
        supportingLabel: 'Saved memory'
      };
  }
});

const cardToneStyle = computed<Record<string, string>>(() => ({
  '--resurface-accent': sourceTheme.value.accent,
  '--home-card-accent': props.card.sourceKind === 'habit-milestone'
    ? 'var(--resurface-habit-accent)'
    : sourceTheme.value.accent,
  '--home-card-accent-top-strength': '30%',
  '--home-card-accent-bottom-strength': '21%'
}));

const captionHeadline = computed(() => {
  const headline = props.card.headline.trim();
  if (!headline) return '';

  const normalisedHeadline = headline.toLowerCase();
  const sourceDateLabels = [props.card.dateLabel, shortDateLabel.value]
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  if (sourceDateLabels.includes(normalisedHeadline)) return '';
  return headline;
});

const photoCaptionKicker = computed(() => {
  if (!hasMedia.value || !captionHeadline.value || captionHeadline.value === bodyText.value) return '';
  return captionHeadline.value;
});

const photoCaptionText = computed(() => {
  if (!hasMedia.value) return '';
  return bodyText.value || captionHeadline.value;
});

const metaLine = computed(() => `${sourceTheme.value.detailLabel} · ${props.card.badge}`);
const bodySectionLabelClass = 'text-[0.8rem] font-semibold uppercase tracking-[0.16em] text-[color:var(--resurface-section-label)]';
const bodySectionLabelRowClass = 'flex items-center justify-center gap-2 text-center';
const bodySectionLabelOrnamentClass = 'inline-flex items-center text-[color:color-mix(in_srgb,var(--resurface-accent)_42%,var(--ui-text-muted))]';
const bodySectionLabelLineClass = 'h-px w-3 bg-current/75';
const resurfacingTextSectionClass = 'space-y-2.5 pt-2 text-center';
const resurfacingBodyTextClass = 'line-clamp-4 text-[0.98rem] leading-relaxed text-toned';
const resurfacingSupportingTextClass = 'line-clamp-2 text-xs text-muted';

const mediaFrameStyle = computed(() => {
  if (!hasMedia.value) return undefined;
  if (mediaHeightPx.value == null) {
    return {
      minHeight: 'clamp(18rem, 44vh, 32rem)'
    };
  }
  return {
    height: `${Math.max(MIN_MEDIA_HEIGHT_PX, Math.floor(mediaHeightPx.value))}px`
  };
});

const clampNumber = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const estimateRatio = (item: ResurfacingMedia): number => {
  const measured = mediaRatios.value[item.mediaId];
  if (measured && Number.isFinite(measured)) return measured;
  const cached = getCachedMediaRatio(item);
  if (cached) return cached;
  if (item.aspect === 'portrait') return 0.74;
  if (item.aspect === 'square') return 1;
  return 1.42;
};

const visibleCoverFraction = (imageRatio: number, cellRatio: number): number => {
  if (imageRatio <= 0 || cellRatio <= 0) return 0;
  return Math.max(0, Math.min(1, imageRatio > cellRatio ? cellRatio / imageRatio : imageRatio / cellRatio));
};

const preferredCellRatio = (item: ResurfacingMedia, acceptableCropRatio: number): number => {
  const ratio = estimateRatio(item);
  return clampNumber(
    ratio,
    ratio * acceptableCropRatio,
    ratio / acceptableCropRatio
  );
};

const coverPenalty = (imageRatio: number, containerRatio: number): number => {
  if (imageRatio <= 0 || containerRatio <= 0) return 1;
  const visibleFraction = imageRatio > containerRatio
    ? containerRatio / imageRatio
    : imageRatio / containerRatio;
  return 1 - Math.max(0, Math.min(1, visibleFraction));
};

const mediaFrameRatio = computed(() => {
  if (mediaWidthPx.value && mediaHeightPx.value && mediaHeightPx.value > 0) {
    return mediaWidthPx.value / mediaHeightPx.value;
  }
  return 1;
});

const bestSinglePhoto = computed(() => {
  const items = mediaItems.value;
  if (!items.length) return null;

  let best = {
    item: items[0],
    penalty: coverPenalty(estimateRatio(items[0]), mediaFrameRatio.value)
  };

  for (const item of items.slice(1)) {
    const penalty = coverPenalty(estimateRatio(item), mediaFrameRatio.value);
    if (penalty < best.penalty) {
      best = { item, penalty };
    }
  }

  return best;
});

const duoLayoutCandidates: PhotoLayoutCandidate[] = [
  {
    mode: 'duo-columns',
    cells: [
      { widthFraction: 0.5, heightFraction: 1 },
      { widthFraction: 0.5, heightFraction: 1 }
    ]
  },
  {
    mode: 'duo-stack',
    cells: [
      { widthFraction: 1, heightFraction: 0.5 },
      { widthFraction: 1, heightFraction: 0.5 }
    ]
  },
  {
    mode: 'duo-feature-left',
    cells: [
      { widthFraction: 0.62, heightFraction: 1 },
      { widthFraction: 0.38, heightFraction: 1 }
    ]
  },
  {
    mode: 'duo-feature-right',
    cells: [
      { widthFraction: 0.38, heightFraction: 1 },
      { widthFraction: 0.62, heightFraction: 1 }
    ]
  }
];

const availableFrameRatioCap = computed(() => {
  if (!maxCardWidthPx.value || !mediaHeightPx.value || mediaHeightPx.value <= 0) {
    return MAX_TARGET_FRAME_RATIO;
  }
  return clampNumber(maxCardWidthPx.value / mediaHeightPx.value, MIN_TARGET_FRAME_RATIO, MAX_TARGET_FRAME_RATIO);
});

const singlePhotoTargetFrameRatio = computed(() => {
  const item = bestSinglePhoto.value?.item ?? mediaItems.value[0] ?? null;
  if (!item) return 1;
  const ratio = estimateRatio(item);
  const upper = Math.min(
    MAX_TARGET_FRAME_RATIO,
    availableFrameRatioCap.value,
    ratio / ACCEPTABLE_SINGLE_CROP_RATIO
  );
  const lower = Math.min(
    upper,
    Math.max(MIN_TARGET_FRAME_RATIO, ratio * ACCEPTABLE_SINGLE_CROP_RATIO)
  );
  return clampNumber(
    ratio,
    lower,
    upper
  );
});

const scoreLayoutCandidate = (items: ResurfacingMedia[], candidate: PhotoLayoutCandidate) => {
  const idealFrameRatios = items.map((item, index) => {
    const cell = candidate.cells[index] ?? candidate.cells[0];
    const preferred = preferredCellRatio(item, ACCEPTABLE_DUO_CROP_RATIO);
    return preferred * cell.heightFraction / cell.widthFraction;
  });
  const idealFrameRatio = idealFrameRatios.reduce((sum, ratio) => sum + ratio, 0) / idealFrameRatios.length;
  const frameRatio = clampNumber(
    idealFrameRatio,
    MIN_TARGET_FRAME_RATIO,
    Math.min(MAX_TARGET_FRAME_RATIO, availableFrameRatioCap.value)
  );

  const visibleScore = items.reduce((sum, item, index) => {
    const cell = candidate.cells[index] ?? candidate.cells[0];
    const cellRatio = frameRatio * cell.widthFraction / cell.heightFraction;
    const visibleFraction = visibleCoverFraction(estimateRatio(item), cellRatio);
    const cropPenalty = Math.max(0, ACCEPTABLE_DUO_CROP_RATIO - visibleFraction) * 0.5;
    return sum + visibleFraction - cropPenalty;
  }, 0) / items.length;
  const widthPenalty = frameRatio >= availableFrameRatioCap.value ? 0.025 : 0;
  const complexityPenalty = candidate.mode.includes('feature') ? 0.015 : 0;

  return {
    mode: candidate.mode,
    frameRatio,
    score: visibleScore - widthPenalty - complexityPenalty
  };
};

const bestDuoLayout = computed(() => {
  const items = mediaItems.value.slice(0, 2);
  if (items.length < 2) {
    return { mode: 'duo-columns' as PhotoLayoutMode, frameRatio: 1 };
  }

  return duoLayoutCandidates
    .map((candidate) => scoreLayoutCandidate(items, candidate))
    .sort((a, b) => b.score - a.score)[0] ?? { mode: 'duo-columns' as PhotoLayoutMode, frameRatio: 1 };
});

const targetFrameRatio = computed(() => (
  props.card.layout === 'photo-duo' && mediaItems.value.length >= 2
    ? bestDuoLayout.value.frameRatio
    : singlePhotoTargetFrameRatio.value
));

const targetCardWidthPx = computed(() => {
  if (!hasMedia.value || !mediaHeightPx.value || mediaHeightPx.value <= 0 || !maxCardWidthPx.value) return null;
  const desiredWidth = mediaHeightPx.value * targetFrameRatio.value;
  return Math.min(maxCardWidthPx.value, Math.max(MIN_DESKTOP_CARD_WIDTH_PX, desiredWidth));
});

const cardShellStyle = computed<Record<string, string>>(() => ({
  '--home-resurfacing-card-width': targetCardWidthPx.value ? `${Math.round(targetCardWidthPx.value)}px` : '100%'
}));

const computedPhotoPresentation = computed<PhotoPresentation>(() => {
  if (!hasMedia.value) return { mode: 'single', items: [] };
  const items = mediaItems.value;
  const primary = items[0] ?? null;
  if (!primary) return { mode: 'single', items: [] };

  const prefersDuo = props.card.layout === 'photo-duo' && mediaItems.value.length >= 2;
  if (!prefersDuo) {
    return { mode: 'single', items: [primary] };
  }

  return {
    mode: bestDuoLayout.value.mode,
    items: items.slice(0, 2)
  };
});

const activePhotoPresentation = computed<PhotoPresentation>(() => lockedPhotoPresentation.value ?? computedPhotoPresentation.value);
const isRenderedPhotoDuo = computed(() => activePhotoPresentation.value.mode !== 'single' && activePhotoPresentation.value.items.length >= 2);
const primaryMediaItem = computed(() => activePhotoPresentation.value.items[0] ?? bestSinglePhoto.value?.item ?? mediaItems.value[0] ?? null);
const renderedMediaItems = computed(() => {
  if (isRenderedPhotoDuo.value) return activePhotoPresentation.value.items.slice(0, 2);
  return primaryMediaItem.value ? [primaryMediaItem.value] : [];
});
const isRenderedMediaLoaded = (item: ResurfacingMedia) => (
  !!renderedMediaLoadState.value[item.mediaId] || isMediaKnownLoaded(item)
);
const renderedMediaReady = computed(() => {
  if (!renderedMediaItems.value.length) return true;
  return renderedMediaItems.value.every((item) => isRenderedMediaLoaded(item));
});

const slideshowActiveItem = computed(() => renderedMediaItems.value[slideshowIndex.value] ?? null);
const habitAchievementLabel = computed(() => isHabitMetric.value ? (props.card.snippet || '').trim() : '');

function sentenceCaseLabel(value: string) {
  const normalised = value.trim().replace(/\s+/g, ' ');
  if (!normalised) return '';
  return `${normalised.charAt(0).toUpperCase()}${normalised.slice(1)}`;
}

const habitAchievementDisplayLabel = computed(() => {
  if (!isHabitMetric.value) return '';
  const label = habitAchievementLabel.value.trim().replace(/\s+/g, ' ');
  if (/^(?:limit|within[-\s]limit(?:\s+day)?)\s+streak$/i.test(label)) return 'Days on target in a row';
  if (/^goal\s+met\s+in\s+a\s+row$/i.test(label)) return 'Days on target in a row';
  if (/^avoidance\s+goal\s+met\s+in\s+a\s+row$/i.test(label)) return 'Clear days in a row';
  if (/^(?:days?|weeks?|months?|periods?)\s+within\s+limit\s+in\s+a\s+row$/i.test(label)) {
    return label.replace(/\s+within\s+limit\s+/i, ' on target ');
  }
  if (/^clear[-\s]day\s+streak$/i.test(label)) return 'Clear days in a row';
  if (/^day\s+streak$/i.test(label)) return 'Completed days in a row';
  if (/^completion\s+streak$/i.test(label)) return 'Completed days in a row';
  if (/^check-?in$/i.test(label)) return 'Check-in logged';
  if (/^check-?ins$/i.test(label)) return 'Check-ins logged';
  return sentenceCaseLabel(label);
});
const habitAchievementMessage = computed(() => isHabitMetric.value ? (props.card.longText || '').trim() : '');
const habitAchievementContext = computed(() => isHabitMetric.value ? (props.card.supportingText || '').trim() : '');
const exportFileName = computed(() => {
  const datePart = props.card.sourceDate || 'on-this-day';
  const sourcePart = props.card.sourceKind.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  return `from-your-journey-${sourcePart}-${datePart}.png`;
});
const duoGridClass = computed(() => {
  if (activePhotoPresentation.value.mode === 'duo-stack') return 'grid-rows-2';
  if (activePhotoPresentation.value.mode === 'duo-feature-left') return 'grid-cols-[1.24fr_0.76fr]';
  if (activePhotoPresentation.value.mode === 'duo-feature-right') return 'grid-cols-[0.76fr_1.24fr]';
  return 'grid-cols-2';
});

const clonePresentation = (presentation: PhotoPresentation): PhotoPresentation => ({
  mode: presentation.mode,
  items: [...presentation.items]
});

const mediaCacheKeys = (item: ResurfacingMedia) => [
  `id:${item.mediaId}`,
  `url:${item.originalUrl}`
];

const isMediaKnownLoaded = (item: ResurfacingMedia) => (
  mediaCacheKeys(item).some((key) => loadedMediaCache.value[key])
);

const markMediaKnownLoaded = (item: ResurfacingMedia) => {
  const next = { ...loadedMediaCache.value };
  for (const key of mediaCacheKeys(item)) {
    next[key] = true;
  }
  loadedMediaCache.value = next;
};

const getCachedMediaRatio = (item: ResurfacingMedia) => {
  for (const key of mediaCacheKeys(item)) {
    const ratio = mediaRatioCache.value[key];
    if (ratio && Number.isFinite(ratio)) return ratio;
  }
  return null;
};

const rememberMediaRatio = (item: ResurfacingMedia, ratio: number) => {
  if (!Number.isFinite(ratio) || ratio <= 0) return;
  const next = { ...mediaRatioCache.value };
  for (const key of mediaCacheKeys(item)) {
    next[key] = ratio;
  }
  mediaRatioCache.value = next;
};

const seedRenderedMediaStateFromCache = (items = renderedMediaItems.value) => {
  const nextLoadState: Record<string, boolean> = {};
  const nextRatios = { ...mediaRatios.value };

  for (const item of items) {
    if (renderedMediaLoadState.value[item.mediaId] || isMediaKnownLoaded(item)) {
      nextLoadState[item.mediaId] = true;
    }

    const cachedRatio = getCachedMediaRatio(item);
    if (cachedRatio) {
      nextRatios[item.mediaId] = cachedRatio;
    }
  }

  renderedMediaLoadState.value = nextLoadState;
  mediaRatios.value = nextRatios;
};

watch(
  targetCardWidthPx,
  (width) => {
    emit('layoutWidthChange', width ? Math.round(width) : null);
  },
  { immediate: true }
);

const lockPhotoPresentation = () => {
  if (lockedPhotoPresentation.value || !hasMedia.value || mediaHeightPx.value == null || mediaHeightPx.value <= 0) return;
  lockedPhotoPresentation.value = clonePresentation(computedPhotoPresentation.value);
};

const isShellVisibleForMeasurement = () => {
  if (!import.meta.client) return false;
  const shell = cardShell.value;
  if (!shell) return false;

  const rect = shell.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;

  return window.getComputedStyle(shell).display !== 'none';
};

const persistLayoutSnapshot = () => {
  if (!import.meta.client || mediaHeightPx.value == null || mediaHeightPx.value <= 0 || !isShellVisibleForMeasurement()) return;
  layoutSnapshotCookie.value = JSON.stringify({
    version: LAYOUT_SNAPSHOT_VERSION,
    candidateKey: props.card.candidateKey,
    mediaHeightPx: Math.round(mediaHeightPx.value)
  } satisfies ResurfacingLayoutSnapshot);
};

const syncMediaHeight = () => {
  if (!import.meta.client || !hasMedia.value) return;

  const shell = cardShell.value;
  const media = mediaFrame.value;
  if (!shell || !media) {
    mediaHeightPx.value = null;
    return;
  }
  if (!isShellVisibleForMeasurement()) return;

  const shellRect = shell.getBoundingClientRect();
  const mediaRect = media.getBoundingClientRect();
  const parentRect = shell.parentElement?.getBoundingClientRect();
  maxCardWidthPx.value = Math.max(0, parentRect?.width || shellRect.width);
  if (lockedCandidateKey.value !== props.card.candidateKey) {
    lockedCandidateKey.value = props.card.candidateKey;
    lockedShellTopPx.value = null;
    lockedViewportHeightPx.value = null;
  }
  if (lockedShellTopPx.value == null) {
    lockedShellTopPx.value = shellRect.top;
  }
  if (lockedViewportHeightPx.value == null) {
    lockedViewportHeightPx.value = window.innerHeight;
  }
  mediaWidthPx.value = mediaRect.width;
  const nonMediaHeight = Math.max(0, shellRect.height - mediaRect.height);
  const remainingHeight = lockedViewportHeightPx.value - lockedShellTopPx.value - VIEWPORT_BOTTOM_GUTTER_PX - nonMediaHeight;
  mediaHeightPx.value = Math.max(MIN_MEDIA_HEIGHT_PX, remainingHeight);
  lockPhotoPresentation();
  persistLayoutSnapshot();
};

const syncRenderedMediaLoadStateFromDom = () => {
  if (!import.meta.client || !mediaFrame.value) return;

  const nextLoadState = { ...renderedMediaLoadState.value };
  const nextRatios = { ...mediaRatios.value };
  const renderedById = new Map(renderedMediaItems.value.map((item) => [item.mediaId, item]));
  const images = mediaFrame.value.querySelectorAll<HTMLImageElement>('img[data-resurfacing-media-id]');
  for (const image of images) {
    const mediaId = image.dataset.resurfacingMediaId;
    if (!mediaId) continue;
    if (image.complete && image.naturalWidth > 0 && image.naturalHeight > 0) {
      const item = renderedById.get(mediaId);
      if (item) {
        markMediaKnownLoaded(item);
        rememberMediaRatio(item, image.naturalWidth / image.naturalHeight);
      }
      nextLoadState[mediaId] = true;
      nextRatios[mediaId] = image.naturalWidth / image.naturalHeight;
    }
  }
  renderedMediaLoadState.value = nextLoadState;
  mediaRatios.value = nextRatios;
};

const resetMediaViewportLock = () => {
  lockedShellTopPx.value = null;
  lockedViewportHeightPx.value = null;
  lockedCandidateKey.value = props.card.candidateKey;
};

const handleMediaLoad = (mediaId: string, event: Event) => {
  const loadedItem = renderedMediaItems.value.find((item) => item.mediaId === mediaId)
    ?? mediaItems.value.find((item) => item.mediaId === mediaId)
    ?? null;
  if (loadedItem) {
    markMediaKnownLoaded(loadedItem);
  }

  renderedMediaLoadState.value = {
    ...renderedMediaLoadState.value,
    [mediaId]: true
  };

  if (hasPersistedLayoutSeed.value) {
    return;
  }

  const target = event.target as HTMLImageElement | null;
  if (!target?.naturalWidth || !target?.naturalHeight) {
    syncMediaHeight();
    return;
  }

  mediaRatios.value = {
    ...mediaRatios.value,
    [mediaId]: target.naturalWidth / target.naturalHeight
  };
  if (loadedItem) {
    rememberMediaRatio(loadedItem, target.naturalWidth / target.naturalHeight);
  }
  syncMediaHeight();
};

const openSlideshow = (index: number) => {
  if (!renderedMediaItems.value.length) return;
  const maxIndex = renderedMediaItems.value.length - 1;
  slideshowIndex.value = Math.min(maxIndex, Math.max(0, index));
  slideshowOpen.value = true;
};

const closeSlideshow = () => {
  slideshowOpen.value = false;
};

const slideshowPrev = () => {
  const total = renderedMediaItems.value.length;
  if (total <= 1) return;
  slideshowIndex.value = (slideshowIndex.value - 1 + total) % total;
};

const slideshowNext = () => {
  const total = renderedMediaItems.value.length;
  if (total <= 1) return;
  slideshowIndex.value = (slideshowIndex.value + 1) % total;
};

let resizeObserver: ResizeObserver | null = null;
let visibilityObserver: IntersectionObserver | null = null;
let visibilitySeenTimer: ReturnType<typeof setTimeout> | null = null;
let seenCandidateKey: string | null = null;

function clearSeenTimer() {
  if (visibilitySeenTimer) {
    clearTimeout(visibilitySeenTimer);
    visibilitySeenTimer = null;
  }
}

function emitSeenOnce() {
  if (seenCandidateKey === props.card.candidateKey) return;
  seenCandidateKey = props.card.candidateKey;
  clearSeenTimer();
  emit('seen', props.card);
}

function observeSeenState() {
  if (!import.meta.client || !cardShell.value) return;

  visibilityObserver?.disconnect();
  clearSeenTimer();

  if (typeof IntersectionObserver === 'undefined') {
    visibilitySeenTimer = setTimeout(() => {
      emitSeenOnce();
    }, RESURFACING_SEEN_DWELL_MS);
    return;
  }

  visibilityObserver = new IntersectionObserver(
    (entries) => {
      const entry = entries[0];
      if (!entry) return;

      if (entry.isIntersecting && entry.intersectionRatio >= RESURFACING_SEEN_THRESHOLD) {
        if (!visibilitySeenTimer && seenCandidateKey !== props.card.candidateKey) {
          visibilitySeenTimer = setTimeout(() => {
            emitSeenOnce();
          }, RESURFACING_SEEN_DWELL_MS);
        }
        return;
      }

      clearSeenTimer();
    },
    { threshold: [0, RESURFACING_SEEN_THRESHOLD, 1] }
  );

  visibilityObserver.observe(cardShell.value);
}

onMounted(() => {
  resetMediaViewportLock();
  if (!hasPersistedLayoutSeed.value) {
    syncMediaHeight();
  }
  observeSeenState();
  nextTick(() => {
    syncRenderedMediaLoadStateFromDom();
  });

  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      if (hasPersistedLayoutSeed.value) return;
      syncMediaHeight();
    });

    if (cardShell.value) resizeObserver.observe(cardShell.value);
    if (mediaFrame.value) resizeObserver.observe(mediaFrame.value);
  }

  window.addEventListener('resize', handleViewportResize);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleViewportResize);
  resizeObserver?.disconnect();
  visibilityObserver?.disconnect();
  clearSeenTimer();
});

function handleViewportResize() {
  hasPersistedLayoutSeed.value = false;
  lockedPhotoPresentation.value = null;
  resetMediaViewportLock();
  syncMediaHeight();
}

watch(
  () => [
    props.card.candidateKey,
    props.card.layout,
    mediaItems.value.map((item) => item.mediaId).join('|')
  ] as const,
  () => {
    seenCandidateKey = null;
    lockedPhotoPresentation.value = null;
    seedRenderedMediaStateFromCache();
    const snapshot = parseLayoutSnapshot(layoutSnapshotCookie.value);
    hasPersistedLayoutSeed.value = snapshot?.candidateKey === props.card.candidateKey && (snapshot.mediaHeightPx ?? 0) > 0;
    mediaHeightPx.value = snapshot?.candidateKey === props.card.candidateKey ? snapshot.mediaHeightPx : null;
    resetMediaViewportLock();
    nextTick(() => {
      if (!hasPersistedLayoutSeed.value) {
        syncMediaHeight();
      }
      observeSeenState();
    });
  },
  { immediate: true }
);

watch(renderedMediaItems, (items) => {
  seedRenderedMediaStateFromCache(items);

  if (!items.length) {
    slideshowOpen.value = false;
    slideshowIndex.value = 0;
    return;
  }

  if (slideshowIndex.value >= items.length) {
    slideshowIndex.value = items.length - 1;
  }

  nextTick(() => {
    syncRenderedMediaLoadStateFromDom();
  });
});

type ResurfacingVisibilityPreference = {
  candidateKey: string;
  hidden: boolean;
};

function readResurfacingVisibilityPreference(): ResurfacingVisibilityPreference | null {
  if (!import.meta.client) return null;
  try {
    const raw = localStorage.getItem(resurfacingVisibilityStorageKey.value);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ResurfacingVisibilityPreference>;
    if (typeof parsed.candidateKey !== 'string' || typeof parsed.hidden !== 'boolean') return null;
    return {
      candidateKey: parsed.candidateKey,
      hidden: parsed.hidden
    };
  } catch {
    return null;
  }
}

function writeResurfacingVisibilityPreference(hidden: boolean) {
  if (!import.meta.client) return;
  try {
    localStorage.setItem(
      resurfacingVisibilityStorageKey.value,
      JSON.stringify({
        candidateKey: props.card.candidateKey,
        hidden
      } satisfies ResurfacingVisibilityPreference)
    );
  } catch {
    // ignore local storage failures
  }
}

function syncResurfacingVisibilityPreference() {
  const persisted = readResurfacingVisibilityPreference();
  if (persisted?.candidateKey === props.card.candidateKey) {
    resurfacingContentHidden.value = persisted.hidden;
    return;
  }
  resurfacingContentHidden.value = false;
  writeResurfacingVisibilityPreference(false);
}

function toggleResurfacingContentVisibility() {
  resurfacingContentHidden.value = !resurfacingContentHidden.value;
  writeResurfacingVisibilityPreference(resurfacingContentHidden.value);
}

async function downloadCardImage() {
  if (!import.meta.client || exportingCard.value) return;

  const exportRoot = cardShell.value?.querySelector('[data-resurface-export-root="true"]') as HTMLElement | null;
  if (!exportRoot) return;

  exportingCard.value = true;

  try {
    await document.fonts?.ready;
    const { getFontEmbedCSS, toBlob } = await import('html-to-image');
    const pixelRatio = Math.max(2, Math.min(3, window.devicePixelRatio || 1));
    const rect = exportRoot.getBoundingClientRect();
    if (!exportFontEmbedCss) {
      exportFontEmbedCss = await getFontEmbedCSS(exportRoot);
    }
    const blob = await toBlob(exportRoot, {
      cacheBust: true,
      pixelRatio,
      width: Math.ceil(rect.width),
      height: Math.ceil(rect.height),
      canvasWidth: Math.ceil(rect.width * pixelRatio),
      canvasHeight: Math.ceil(rect.height * pixelRatio),
      skipFonts: false,
      preferredFontFormat: 'woff2',
      fontEmbedCSS: exportFontEmbedCss,
      fetchRequestInit: { credentials: 'include' },
      filter: (node) => !(node instanceof HTMLElement && node.dataset.exportIgnore === 'true')
    });

    if (!blob) throw new Error('Failed to render card image');

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = exportFileName.value;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    toast.add({
      title: 'Download failed',
      description: error instanceof Error ? error.message : 'Could not export this card.',
      color: 'error'
    });
  } finally {
    exportingCard.value = false;
  }
}

watch(
  [() => props.card.candidateKey, () => resurfacingVisibilityStorageKey.value],
  () => {
    syncResurfacingVisibilityPreference();
  },
  { immediate: true }
);
</script>

<template>
  <div
    ref="cardShell"
    class="home-resurfacing-card-shell w-full"
    :style="cardShellStyle"
  >
    <UCard
      :style="cardToneStyle"
      :ui="{
        root: 'home-dashboard-card group overflow-hidden rounded-md border border-transparent ring-0 shadow-none',
        header: 'relative px-5 py-4 sm:px-6',
        body: 'px-5 pb-5 pt-4 sm:px-6',
      }"
      data-resurface-export-root="true"
    >
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-3 lg:flex-nowrap">
          <div class="min-w-0 lg:min-w-fit lg:shrink-0">
            <div class="flex min-h-6 items-center gap-1.5 self-center">
              <button
                type="button"
                class="home-section-link min-w-0 py-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                aria-label="Open resurfacing source"
                @click="emit('openSource', card)"
              >
                <UIcon name="game-icons:journey" class="mr-1 size-5" />
                <h2 class="text-xs font-semibold pt-0.5 uppercase tracking-[0.12em] text-default">From Your Journey</h2>
              </button>
              <div class="ml-1 flex items-center gap-0.5">
                <UButton
                  :icon="resurfacingContentHidden ? 'i-lucide-eye-off' : 'i-lucide-eye'"
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  class="rounded-full"
                  :aria-label="resurfacingContentHidden ? 'Show From Your Journey content' : 'Hide From Your Journey content'"
                  @click="toggleResurfacingContentVisibility"
                />
                <UButton
                  :icon="exportingCard ? 'i-lucide-loader-circle' : 'i-lucide-download'"
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  class="rounded-full"
                  :class="exportingCard ? 'animate-spin' : ''"
                  :disabled="exportingCard"
                  aria-label="Download From Your Journey card"
                  data-export-ignore="true"
                  @click="downloadCardImage"
                />
              </div>
            </div>
          </div>

          <div class="flex min-w-[8.75rem] shrink-0 flex-col items-end justify-center gap-1 text-right">
            <span class="text-sm italic tracking-[0.03em] text-toned">{{ card.badge }}</span>
            <span class="text-base font-semibold leading-tight text-highlighted md:text-lg">{{ shortDateLabel }}</span>
          </div>
        </div>
      </template>

      <article class="space-y-4 transition-[filter] duration-200 ease-out" :class="contentBlurClass">
        <div v-if="hasMedia" class="space-y-1.5 text-center">
          <div :class="bodySectionLabelRowClass">
            <span :class="bodySectionLabelOrnamentClass"><span :class="bodySectionLabelLineClass" /></span>
            <div :class="bodySectionLabelClass">{{ sourceTheme.label }}</div>
            <span :class="bodySectionLabelOrnamentClass"><span :class="bodySectionLabelLineClass" /></span>
          </div>
          <p v-if="photoCaptionKicker" class="text-[0.74rem] font-semibold uppercase tracking-[0.18em] text-muted">
            {{ photoCaptionKicker }}
          </p>
        </div>

        <div
          v-if="hasMedia"
          ref="mediaFrame"
          data-home-resurfacing-media-frame="true"
          class="relative overflow-hidden rounded-t-sm rounded-b-none border-0 bg-[var(--home-panel-elevated-bg)]"
          :style="mediaFrameStyle"
        >
          <div
            v-if="!renderedMediaReady"
            class="pointer-events-none absolute inset-0 z-20 app-skeleton animate-pulse"
          />
          <div class="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-end gap-2 p-3">
            <span
              v-if="isRenderedPhotoDuo"
              class="inline-flex items-center rounded-full border border-white/15 bg-black/35 px-3 py-1 text-[0.68rem] font-medium uppercase tracking-[0.14em] text-white/85 backdrop-blur-sm"
            >
              2 photos
            </span>
          </div>
          <div class="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-24 bg-gradient-to-t from-black/28 via-black/6 to-transparent" />

          <div
            v-if="isRenderedPhotoDuo"
            class="grid h-full w-full min-h-0 gap-0"
            :class="duoGridClass"
          >
            <div
              v-for="item in renderedMediaItems"
              :key="item.mediaId"
              class="flex min-h-0 items-center justify-center overflow-hidden rounded-none"
            >
              <button
                type="button"
                class="block h-full w-full cursor-zoom-in overflow-hidden"
                :aria-label="`Open photo ${renderedMediaItems.findIndex((candidate) => candidate.mediaId === item.mediaId) + 1}`"
                @click="openSlideshow(renderedMediaItems.findIndex((candidate) => candidate.mediaId === item.mediaId))"
              >
                <img
                  :src="item.originalUrl"
                  :data-resurfacing-media-id="item.mediaId"
                  alt=""
                  class="app-image-cover-bleed transition-[opacity,transform] duration-300 group-hover:scale-[1.02]"
                  :class="isRenderedMediaLoaded(item) ? 'opacity-100' : 'opacity-0'"
                  loading="eager"
                  decoding="async"
                  fetchpriority="high"
                  @load="handleMediaLoad(item.mediaId, $event)"
                >
              </button>
            </div>
          </div>

          <button
            v-else-if="primaryMediaItem"
            type="button"
            class="block h-full w-full cursor-zoom-in overflow-hidden"
            aria-label="Open photo slideshow"
            @click="openSlideshow(0)"
          >
            <img
              :src="primaryMediaItem.originalUrl"
              :data-resurfacing-media-id="primaryMediaItem.mediaId"
              alt=""
              class="app-image-cover-bleed transition-[opacity,transform] duration-300 group-hover:scale-[1.02]"
              :class="isRenderedMediaLoaded(primaryMediaItem) ? 'opacity-100' : 'opacity-0'"
              loading="eager"
              decoding="async"
              fetchpriority="high"
              @load="handleMediaLoad(primaryMediaItem.mediaId, $event)"
            >
          </button>
        </div>

        <div
          v-if="isHabitMetric"
          class="relative pt-1"
        >
          <div class="pointer-events-none absolute inset-x-[18%] top-[24%] h-24 rounded-full bg-[color:var(--resurface-accent-glow)] blur-3xl" />
          <div class="relative mx-auto max-w-full space-y-3 text-center">
            <div class="space-y-2 text-center">
              <div class="flex justify-center">
                <UIcon name="i-noto:glowing-star" class="h-6 w-6 text-yellow-500"/>
              </div>
              <div :class="bodySectionLabelRowClass">
                <span :class="bodySectionLabelOrnamentClass"><span :class="bodySectionLabelLineClass" /></span>
                <div :class="bodySectionLabelClass">{{ sourceTheme.label }}</div>
                <span :class="bodySectionLabelOrnamentClass"><span :class="bodySectionLabelLineClass" /></span>
              </div>
            </div>

            <div class="space-y-3 pt-1">
              <div class="flex justify-center">
                <div class="inline-grid aspect-square max-w-full place-items-center rounded-full bg-[color:var(--resurface-habit-surface)] p-7 shadow-[inset_0_1px_0_color-mix(in_srgb,white_14%,transparent)]">
                  <div class="grid max-w-[10rem] place-items-center overflow-hidden text-center">
                    <div class="max-w-full break-words font-display text-[clamp(1.65rem,3.3vw,2.25rem)] leading-none tracking-[-0.045em] text-highlighted">
                      {{ card.headline }}
                    </div>
                  </div>
                </div>
              </div>

              <div class="mx-auto max-w-[24rem] space-y-1 text-center">
                <p v-if="habitAchievementDisplayLabel" class="text-[1.05rem] leading-snug tracking-[-0.01em] text-highlighted [text-wrap:balance]">
                  {{ habitAchievementDisplayLabel }}
                </p>
                <p v-if="habitAchievementContext" class="text-[1.05rem] leading-snug tracking-[-0.01em] text-toned [text-wrap:balance]">
                  in your
                  <span class="font-semibold text-highlighted underline underline-offset-4 decoration-dotted decoration-[color:color-mix(in_srgb,var(--resurface-accent)_46%,transparent)]">
                    {{ habitAchievementContext }}
                  </span>
                  habit!
                </p>
              </div>
            </div>

            <div v-if="habitAchievementMessage" class="-mx-5 w-auto pb-2 pt-3 sm:-mx-6">
              <div class="w-full bg-[radial-gradient(136%_124%_at_50%_14%,var(--resurface-habit-surface)_0%,var(--resurface-habit-surface)_44%,var(--resurface-habit-surface-soft)_100%)] px-5 py-3 sm:px-6">
                <p class="text-center text-[clamp(0.98rem,1.08vw,1.05rem)] italic leading-relaxed tracking-[-0.005em] text-toned [text-wrap:pretty]">
                  {{ habitAchievementMessage }}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div
          v-else-if="hasMedia"
          class="-mt-4 pt-0 text-center"
        >
          <div
            v-if="photoCaptionText || supportingText"
            class="mx-auto w-full rounded-b-sm rounded-t-none bg-[radial-gradient(138%_126%_at_50%_14%,color-mix(in_srgb,var(--resurface-accent)_11%,var(--home-panel-elevated-bg))_0%,color-mix(in_srgb,var(--resurface-accent)_5%,var(--home-panel-elevated-bg))_42%,transparent_88%),linear-gradient(180deg,color-mix(in_srgb,var(--home-panel-elevated-bg)_96%,var(--resurface-accent)_3%)_0%,color-mix(in_srgb,var(--home-panel-elevated-bg)_90%,var(--resurface-accent)_8%)_100%)] px-5 py-4 shadow-[inset_0_1px_0_color-mix(in_srgb,white_12%,transparent)]"
          >
            <div :class="resurfacingTextSectionClass">
              <p v-if="photoCaptionText" :class="resurfacingBodyTextClass">
                {{ photoCaptionText }}
              </p>
              <p v-if="supportingText" :class="resurfacingSupportingTextClass">{{ supportingText }}</p>
            </div>
          </div>
        </div>

        <div
          v-else-if="isStoryFeature"
          class="py-1 text-center"
        >
          <div :class="bodySectionLabelRowClass">
            <span :class="bodySectionLabelOrnamentClass"><span :class="bodySectionLabelLineClass" /></span>
            <div :class="bodySectionLabelClass">{{ sourceTheme.label }}</div>
            <span :class="bodySectionLabelOrnamentClass"><span :class="bodySectionLabelLineClass" /></span>
          </div>
          <div :class="resurfacingTextSectionClass">
            <h3 class="line-clamp-2 text-[1.2rem] font-semibold leading-snug text-highlighted">{{ card.headline }}</h3>
            <p v-if="bodyText" :class="resurfacingBodyTextClass">{{ bodyText }}</p>
            <p v-if="supportingText" :class="resurfacingSupportingTextClass">{{ supportingText }}</p>
          </div>
        </div>

        <div
          v-else-if="isTextFeature"
          class="pb-5 [--journal-quote-size:2.35rem]"
        >
          <div class="relative space-y-3">
            <div class="text-center" :class="bodySectionLabelClass">
              {{ sourceTheme.label }}
            </div>

            <div class="flex-1">
              <div class="pointer-events-none flex h-2 justify-start">
                <span class="font-display text-[length:var(--journal-quote-size)] leading-none text-[color:var(--resurface-quote)]">“</span>
              </div>
              <div
                v-if="bodyText"
                class="pl-8 pr-8 font-display text-[clamp(1.04rem,1.5vw,1.28rem)] leading-[1.55] tracking-[-0.01em] text-highlighted"
              >
                <p class="line-clamp-6 hyphens-auto text-justify  [text-justify:inter-word] [text-wrap:pretty]">
                  {{ bodyText }}
                </p>
              </div>
              <h3
                v-else-if="captionHeadline"
                class="pl-8 pr-7 font-display text-[clamp(1.06rem,1.55vw,1.3rem)] leading-[1.42] tracking-[-0.015em] text-highlighted line-clamp-4"
              >
                {{ captionHeadline }}
              </h3>
              <div class="pointer-events-none flex -mt-4 h-2 justify-end">
                <span class="font-display text-[length:var(--journal-quote-size)] leading-none text-[color:var(--resurface-quote)]">”</span>
              </div>

              <p v-if="supportingText" class="line-clamp-2 pl-8 pr-7 text-sm text-muted">{{ supportingText }}</p>
            </div>
          </div>
        </div>

        <div v-else class="py-1 text-center">
          <div :class="bodySectionLabelRowClass">
            <span :class="bodySectionLabelOrnamentClass"><span :class="bodySectionLabelLineClass" /></span>
            <div :class="bodySectionLabelClass">{{ sourceTheme.label }}</div>
            <span :class="bodySectionLabelOrnamentClass"><span :class="bodySectionLabelLineClass" /></span>
          </div>
          <div :class="resurfacingTextSectionClass">
            <h3 v-if="captionHeadline" class="line-clamp-2 text-[1.2rem] font-semibold leading-snug text-highlighted">{{ captionHeadline }}</h3>
            <p v-if="bodyText" :class="resurfacingBodyTextClass">{{ bodyText }}</p>
            <p class="text-sm text-toned">{{ metaLine }}</p>
            <p v-if="supportingText" :class="resurfacingSupportingTextClass">{{ supportingText }}</p>
          </div>
        </div>
      </article>
    </UCard>

    <UModal
      v-model:open="slideshowOpen"
      :close="false"
      title="Resurfacing photos"
      description="Browse the photos shown on this From Your Journey card."
      fullscreen
      :ui="{ content: 'fixed inset-0 m-0 h-dvh min-h-dvh max-h-dvh w-auto min-w-0 max-w-none rounded-none border-0 bg-black p-0 shadow-none ring-0 overflow-hidden sm:rounded-none', body: 'h-full p-0 overflow-hidden', header: 'hidden' }"
    >
      <template #body>
        <div class="relative h-full max-h-dvh w-full overflow-hidden bg-black text-white [--slideshow-inset:18px] sm:[--slideshow-inset:22px]">
          <div class="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/45" />

          <div class="absolute inset-[var(--slideshow-inset)] z-20 pointer-events-none flex flex-col">
            <div class="flex items-start justify-between">
              <div class="pointer-events-auto flex h-10 items-center rounded-full border border-white/20 bg-black/35 px-3 text-xs font-medium text-white/90 backdrop-blur-sm">
                {{ slideshowIndex + 1 }} / {{ renderedMediaItems.length }}
              </div>

              <button
                type="button"
                class="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-black/45 backdrop-blur-sm hover:bg-black/70 focus:outline-none focus:ring-2 focus:ring-white/70"
                aria-label="Close slideshow"
                @click="closeSlideshow"
              >
                <UIcon name="i-lucide-x" class="h-5 w-5" />
              </button>
            </div>

            <div class="flex flex-1 items-center justify-between">
              <button
                v-if="renderedMediaItems.length > 1"
                type="button"
                class="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/45 backdrop-blur-sm hover:bg-black/70 focus:outline-none focus:ring-2 focus:ring-white/70"
                aria-label="Previous photo"
                @click="slideshowPrev"
              >
                <UIcon name="i-lucide-chevron-left" class="h-5 w-5" />
              </button>
              <span v-else />

              <button
                v-if="renderedMediaItems.length > 1"
                type="button"
                class="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/45 backdrop-blur-sm hover:bg-black/70 focus:outline-none focus:ring-2 focus:ring-white/70"
                aria-label="Next photo"
                @click="slideshowNext"
              >
                <UIcon name="i-lucide-chevron-right" class="h-5 w-5" />
              </button>
            </div>
          </div>

          <div class="flex h-full w-full items-center justify-center overflow-hidden px-5 py-14 sm:px-8 sm:py-16">
            <img
              v-if="slideshowActiveItem"
              :src="slideshowActiveItem.originalUrl"
              alt=""
              class="max-h-full max-w-full object-contain"
              loading="eager"
              decoding="async"
            >
          </div>
        </div>
      </template>
    </UModal>
  </div>
</template>

<style scoped>
.home-resurfacing-card-shell {
  max-width: 100%;
}

@media (min-width: 64rem) {
  .home-resurfacing-card-shell {
    width: min(100%, var(--home-resurfacing-card-width, 100%));
  }
}
</style>
