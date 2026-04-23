<script setup lang="ts">
import type { ResurfacingCardPayload, ResurfacingMedia } from '~~/lib/domain/home';

const props = defineProps<{
  card: ResurfacingCardPayload;
}>();

const emit = defineEmits<{
  openSource: [card: ResurfacingCardPayload];
  seen: [card: ResurfacingCardPayload];
}>();

const cardShell = ref<HTMLElement | null>(null);
const mediaFrame = ref<HTMLElement | null>(null);
const mediaWidthPx = ref<number | null>(null);
const mediaRatios = ref<Record<string, number>>({});
const renderedMediaLoadState = ref<Record<string, boolean>>({});
const lockedShellTopPx = ref<number | null>(null);
const lockedViewportHeightPx = ref<number | null>(null);
const lockedCandidateKey = ref<string | null>(null);
const lockedPhotoPresentation = ref<PhotoPresentation | null>(null);
const slideshowOpen = ref(false);
const slideshowIndex = ref(0);
const resurfacingContentHidden = ref(false);
const exportingCard = ref(false);
let exportFontEmbedCss: string | null = null;

const supabaseUser = useSupabaseUser();
const toast = useToast();

const VIEWPORT_BOTTOM_GUTTER_PX = 20;
const MIN_DUO_MEDIA_HEIGHT_PX = 220;
const DUO_TO_SINGLE_FALLBACK_DELTA = 0.12;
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
type ResurfacingLayoutSnapshot = {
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
    if (typeof parsed.candidateKey !== 'string') return null;
    if (!Number.isFinite(parsed.mediaHeightPx) || (parsed.mediaHeightPx ?? 0) <= 0) return null;
    return {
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
  '--home-card-accent': sourceTheme.value.accent,
  '--home-card-accent-top-strength': '20%',
  '--home-card-accent-bottom-strength': '11%'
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
const bodySectionLabelClass = 'text-[0.8rem] font-semibold uppercase tracking-[0.16em] text-[color:color-mix(in_srgb,var(--resurface-accent)_72%,var(--ui-text-muted))]';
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
    height: `${Math.max(0, Math.floor(mediaHeightPx.value))}px`
  };
});

const estimateRatio = (item: ResurfacingMedia): number => {
  const measured = mediaRatios.value[item.mediaId];
  if (measured && Number.isFinite(measured)) return measured;
  if (item.aspect === 'portrait') return 0.74;
  if (item.aspect === 'square') return 1;
  return 1.42;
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

const computedPhotoPresentation = computed<PhotoPresentation>(() => {
  if (!hasMedia.value) return { mode: 'single', items: [] };

  const bestSingle = bestSinglePhoto.value;
  if (!bestSingle) return { mode: 'single', items: [] };

  const prefersDuo = props.card.layout === 'photo-duo' && mediaItems.value.length >= 2 && (mediaHeightPx.value ?? 0) >= MIN_DUO_MEDIA_HEIGHT_PX;
  if (!prefersDuo) {
    return { mode: 'single', items: [bestSingle.item] };
  }

  let bestDuo: { mode: PhotoLayoutMode; items: ResurfacingMedia[]; penalty: number } | null = null;
  const candidates = mediaItems.value.slice(0, 4);

  for (let firstIndex = 0; firstIndex < candidates.length; firstIndex += 1) {
    for (let secondIndex = firstIndex + 1; secondIndex < candidates.length; secondIndex += 1) {
      const first = candidates[firstIndex];
      const second = candidates[secondIndex];
      const firstRatio = estimateRatio(first);
      const secondRatio = estimateRatio(second);
      const frameRatio = mediaFrameRatio.value;
      const layouts: Array<{ mode: PhotoLayoutMode; items: ResurfacingMedia[]; penalty: number }> = [
        {
          mode: 'duo-columns',
          items: [first, second],
          penalty: coverPenalty(firstRatio, frameRatio / 2) + coverPenalty(secondRatio, frameRatio / 2)
        },
        {
          mode: 'duo-stack',
          items: [first, second],
          penalty: coverPenalty(firstRatio, frameRatio * 2) + coverPenalty(secondRatio, frameRatio * 2)
        },
        {
          mode: 'duo-feature-left',
          items: [first, second],
          penalty: coverPenalty(firstRatio, frameRatio * 0.62) + coverPenalty(secondRatio, frameRatio * 0.38)
        },
        {
          mode: 'duo-feature-right',
          items: [first, second],
          penalty: coverPenalty(firstRatio, frameRatio * 0.38) + coverPenalty(secondRatio, frameRatio * 0.62)
        }
      ];

      for (const layout of layouts) {
        if (!bestDuo || layout.penalty < bestDuo.penalty) bestDuo = layout;
      }
    }
  }

  if (!bestDuo || bestDuo.penalty > bestSingle.penalty + DUO_TO_SINGLE_FALLBACK_DELTA) {
    return { mode: 'single', items: [bestSingle.item] };
  }

  return {
    mode: bestDuo.mode,
    items: bestDuo.items
  };
});

const activePhotoPresentation = computed<PhotoPresentation>(() => lockedPhotoPresentation.value ?? computedPhotoPresentation.value);
const isRenderedPhotoDuo = computed(() => activePhotoPresentation.value.mode !== 'single' && activePhotoPresentation.value.items.length >= 2);
const primaryMediaItem = computed(() => activePhotoPresentation.value.items[0] ?? bestSinglePhoto.value?.item ?? mediaItems.value[0] ?? null);
const renderedMediaItems = computed(() => {
  if (isRenderedPhotoDuo.value) return activePhotoPresentation.value.items.slice(0, 2);
  return primaryMediaItem.value ? [primaryMediaItem.value] : [];
});
const renderedMediaReady = computed(() => {
  if (!renderedMediaItems.value.length) return true;
  return renderedMediaItems.value.every((item) => renderedMediaLoadState.value[item.mediaId]);
});

const slideshowActiveItem = computed(() => renderedMediaItems.value[slideshowIndex.value] ?? null);
const habitAchievementLabel = computed(() => isHabitMetric.value ? (props.card.snippet || '').trim() : '');
const habitAchievementDisplayLabel = computed(() => {
  if (!isHabitMetric.value) return '';
  return habitAchievementLabel.value.replace(/\s+logged$/i, '').trim();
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
  mediaHeightPx.value = Math.max(0, remainingHeight);
  lockPhotoPresentation();
  persistLayoutSnapshot();
};

const syncRenderedMediaLoadStateFromDom = () => {
  if (!import.meta.client || !mediaFrame.value) return;

  const nextLoadState = { ...renderedMediaLoadState.value };
  const images = mediaFrame.value.querySelectorAll<HTMLImageElement>('img[data-resurfacing-media-id]');
  for (const image of images) {
    const mediaId = image.dataset.resurfacingMediaId;
    if (!mediaId) continue;
    if (image.complete && image.naturalWidth > 0 && image.naturalHeight > 0) {
      nextLoadState[mediaId] = true;
    }
  }
  renderedMediaLoadState.value = nextLoadState;
};

const resetMediaViewportLock = () => {
  lockedShellTopPx.value = null;
  lockedViewportHeightPx.value = null;
  lockedCandidateKey.value = props.card.candidateKey;
};

const handleMediaLoad = (mediaId: string, event: Event) => {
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
  () => [props.card.candidateKey, props.card.layout, bodyText.value, supportingText.value, mediaItems.value.length] as const,
  () => {
    seenCandidateKey = null;
    lockedPhotoPresentation.value = null;
    renderedMediaLoadState.value = {};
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
  const nextLoadState: Record<string, boolean> = {};
  for (const item of items) {
    if (renderedMediaLoadState.value[item.mediaId]) {
      nextLoadState[item.mediaId] = true;
    }
  }
  renderedMediaLoadState.value = nextLoadState;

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
  <div ref="cardShell" class="w-full">
    <UCard
      :style="cardToneStyle"
      :ui="{
        root: 'home-dashboard-card group overflow-hidden rounded-[1rem] border border-transparent ring-0 shadow-none',
        header: 'relative px-5 py-4 sm:px-6',
        body: 'px-5 pb-5 pt-4 sm:px-6',
      }"
      data-resurface-export-root="true"
    >
      <template #header>
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="min-w-0">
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

          <div class="flex min-w-[8.75rem] flex-col items-end justify-center gap-1 text-right">
            <span class="text-sm italic tracking-[0.03em] text-toned">{{ card.badge }}</span>
            <span class="text-base font-semibold leading-tight text-highlighted md:text-lg">{{ shortDateLabel }}</span>
          </div>
        </div>
      </template>

      <article class="space-y-4 transition-[filter] duration-200 ease-out" :class="contentBlurClass">
        <div v-if="hasMedia" class="space-y-2 text-center">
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
          class="relative overflow-hidden rounded-sm border-0 bg-[var(--home-panel-elevated-bg)]"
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
            class="grid h-full min-h-0 gap-3"
            :class="duoGridClass"
          >
            <div
              v-for="item in renderedMediaItems"
              :key="item.mediaId"
              class="min-h-0 overflow-hidden rounded-sm"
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
                  :class="renderedMediaLoadState[item.mediaId] ? 'opacity-100' : 'opacity-0'"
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
              :class="renderedMediaLoadState[primaryMediaItem.mediaId] ? 'opacity-100' : 'opacity-0'"
              loading="eager"
              decoding="async"
              fetchpriority="high"
              @load="handleMediaLoad(primaryMediaItem.mediaId, $event)"
            >
          </button>
        </div>

        <div
          v-if="isHabitMetric"
          class="relative py-1"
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
                <div class="inline-flex aspect-square min-h-[9rem] min-w-[9rem] items-center justify-center rounded-full border border-[color:color-mix(in_srgb,var(--resurface-accent)_18%,var(--ui-border))] bg-[color:color-mix(in_srgb,var(--resurface-accent)_9%,var(--ui-bg))] p-4 shadow-[inset_0_1px_0_color-mix(in_srgb,white_14%,transparent)]">
                  <div class="text-center">
                    <div class="font-display text-[clamp(2rem,4.3vw,2.85rem)] leading-none tracking-[-0.06em] text-highlighted">
                      {{ card.headline }}
                    </div>
                    <div v-if="habitAchievementDisplayLabel" class="mt-1 text-[0.98rem] font-medium leading-none text-highlighted/92">
                      {{ habitAchievementDisplayLabel }}
                    </div>
                  </div>
                </div>
              </div>

              <p v-if="habitAchievementContext" class="mx-auto max-w-[24rem] text-[1.12rem] leading-[1.5] text-toned">
                in your
                <span class="font-semibold tracking-[-0.01em] text-highlighted underline underline-offset-4 decoration-dotted decoration-[color:color-mix(in_srgb,var(--resurface-accent)_46%,transparent)]">
                  {{ habitAchievementContext }}
                </span>
                habit!
              </p>
            </div>

            <div v-if="habitAchievementMessage" class="mx-auto max-w-[32rem] pt-2">
              <div class="mx-auto mb-3 flex w-fit items-center gap-2 opacity-90">
                <span class="h-px w-7 bg-[color:color-mix(in_srgb,var(--resurface-accent)_9%,var(--ui-bg))]" />
                <span class="h-1.5 w-1.5 rounded-full bg-[color:color-mix(in_srgb,var(--resurface-accent)_9%,var(--ui-bg))]" />
                <span class="h-px w-7 bg-[color:color-mix(in_srgb,var(--resurface-accent)_9%,var(--ui-bg))]" />
              </div>
              <div class="flex justify-center overflow-hidden px-1">
                <div class="relative inline-flex max-w-full items-center justify-center px-4 py-2">
                  <div class="pointer-events-none absolute inset-x-[20%] top-1/2 h-[68%] -translate-y-1/2 rounded-full bg-[color:color-mix(in_srgb,var(--resurface-accent)_10%,transparent)] blur-2xl" />
                  <div class="relative inline-flex max-w-full items-center gap-3 rounded-[1.15rem] bg-[linear-gradient(180deg,color-mix(in_srgb,var(--ui-bg)_94%,var(--resurface-accent)_4%)_0%,color-mix(in_srgb,var(--ui-bg)_89%,var(--resurface-accent)_8%)_100%)] px-4 py-2.5 shadow-[inset_0_1px_0_color-mix(in_srgb,white_16%,transparent),0_12px_18px_-20px_color-mix(in_srgb,var(--resurface-accent)_34%,transparent)] ring-1 ring-[color:color-mix(in_srgb,var(--resurface-accent)_10%,var(--ui-border))]">
                    <span class="inline-flex items-center gap-1.5 text-[color:color-mix(in_srgb,var(--resurface-accent)_36%,var(--ui-text-muted))]">
                      <span class="h-1.5 w-1.5 rounded-full bg-current" />
                      <span class="h-px w-4 bg-current/65" />
                    </span>
                    <p class="relative whitespace-nowrap text-center text-[clamp(0.98rem,1.08vw,1.06rem)] font-medium leading-none tracking-[-0.005em] text-toned">
                      {{ habitAchievementMessage }}
                    </p>
                    <span class="inline-flex items-center gap-1.5 text-[color:color-mix(in_srgb,var(--resurface-accent)_36%,var(--ui-text-muted))]">
                      <span class="h-px w-4 bg-current/65" />
                      <span class="h-1.5 w-1.5 rounded-full bg-current" />
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div
          v-else-if="hasMedia"
          class="pt-2 text-center"
        >
          <div
            v-if="photoCaptionText || supportingText"
            class="mx-auto w-full rounded-sm bg-[radial-gradient(138%_126%_at_50%_14%,color-mix(in_srgb,var(--resurface-accent)_11%,var(--home-panel-elevated-bg))_0%,color-mix(in_srgb,var(--resurface-accent)_5%,var(--home-panel-elevated-bg))_42%,transparent_88%),linear-gradient(180deg,color-mix(in_srgb,var(--home-panel-elevated-bg)_96%,var(--resurface-accent)_3%)_0%,color-mix(in_srgb,var(--home-panel-elevated-bg)_90%,var(--resurface-accent)_8%)_100%)] px-5 py-4 shadow-[inset_0_1px_0_color-mix(in_srgb,white_12%,transparent)]"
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
      :ui="{ content: 'p-0 overflow-hidden bg-black/90 w-[96vw] max-w-[96vw] sm:w-[92vw] sm:max-w-[92vw]', body: 'p-0 overflow-hidden', header: 'hidden' }"
    >
      <template #body>
        <div class="relative h-[88dvh] max-h-[88dvh] w-full overflow-hidden bg-black text-white [--slideshow-inset:18px] sm:[--slideshow-inset:22px]">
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
