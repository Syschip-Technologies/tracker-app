<script setup lang="ts">
import type { StoryEvent, StoryEventMediaItem, StoryPhase } from '~~/lib/domain/story';
import { getStoryEventCategoryMeta } from '~~/lib/domain/story';
import {
  buildStoryTimelineRows,
  buildStoryTimelineSections,
  monthKeyForDate,
  type StorySectionMode,
  type StoryTimelineSection
} from '~~/lib/domain/storySpineLayout';
import { parseDateKeyToUTC } from '~~/lib/domain/storyLayout';
import {
  buildStoryRibbonModel,
  type StoryRibbonCollapseZone,
  type StoryRibbonDateAnchor
} from '~~/lib/domain/storySpineRouting';

type TimelineEntry =
  | {
    id: string;
    kind: 'event';
    dateKey: string;
    event: StoryEvent;
    phaseStarts: StoryPhase[];
    sectionKey: string;
    sectionLabel: string;
    spacerBefore: number;
    top: number;
    height: number;
    centerY: number;
  }
  | {
    id: string;
    kind: 'marker';
    dateKey: string;
    phaseStarts: StoryPhase[];
    sectionKey: string;
    sectionLabel: string;
    spacerBefore: number;
    top: number;
    height: number;
    centerY: number;
  };

type SectionLayout = {
  section: StoryTimelineSection;
  rows: TimelineEntry[];
  top: number;
  headerTop: number;
  headerHeight: number;
  bodyTop: number;
  bodyHeight: number;
  end: number;
  isExpanded: boolean;
};

const props = defineProps<{
  birthDate: string;
  timeZone: string | null;
  phases: StoryPhase[];
  events: StoryEvent[];
  hoveredPhaseId: string | null;
  hoveredMonthKey: string | null;
  sectionMode: StorySectionMode;
}>();

const emit = defineEmits<{
  'hover-phase': [id: string | null];
  'hover-month': [key: string | null];
  'create-phase': [defaultStartDate: string];
  'create-event': [defaultDate: string];
  'edit-phase': [id: string];
  'edit-event': [id: string];
}>();

const EVENT_ROW_HEIGHT = 248;
const MARKER_ROW_HEIGHT = 92;
const SECTION_HEADER_HEIGHT = 60;
const ROW_GAP = 32;
const SECTION_GAP = 30;
const SECTION_BODY_EDGE_INSET = 18;
const MIN_SECTION_BODY_HEIGHT = 168;
const COLLAPSED_SECTION_BODY_HEIGHT = 30;
const COLLAPSED_SECTION_EDGE_INSET = 4;
const MIN_SECTION_ANCHOR_SPAN = 14;
const colorFallbackByKey: Record<string, string> = {
  blue: '#3b82f6',
  rose: '#f43f5e',
  emerald: '#10b981',
  amber: '#f59e0b',
  violet: '#8b5cf6',
  neutral: '#64748b'
};

const sectionElementByKey = new Map<string, HTMLElement>();
const quickNavOpen = ref(false);
const collapsedSections = useState<Record<string, boolean>>('story.sections.collapsed', () => ({}));
const rightPanelOpen = useState<boolean>('story.rightPanelOpen', () => true);
const rightPanelWidthPx = useState<number>('story.rightPanelWidthPx', () => 260);

const lightboxOpen = ref(false);
const lightboxItems = ref<StoryEventMediaItem[]>([]);
const lightboxIndex = ref(0);
const lightboxEventTitle = ref('');

const nowKey = computed(() => todayKey());

const sortedEventsDesc = computed(() => {
  return [...(props.events ?? [])].sort((a, b) => {
    if (a.eventDate !== b.eventDate) return a.eventDate < b.eventDate ? 1 : -1;
    return a.title.localeCompare(b.title);
  });
});

const phaseById = computed(() => {
  return new Map((props.phases ?? []).map((phase) => [phase.id, phase]));
});
const phaseStartRankById = computed(() => {
  return new Map(
    [...(props.phases ?? [])]
      .sort((left, right) => {
        if (left.startDate !== right.startDate) return left.startDate < right.startDate ? 1 : -1;
        if (left.sortOrder !== right.sortOrder) return left.sortOrder - right.sortOrder;
        return left.title.localeCompare(right.title);
      })
      .map((phase, index) => [phase.id, index])
  );
});

const eventOrderById = computed(() => {
  const map = new Map<string, number>();
  sortedEventsDesc.value.forEach((event, idx) => map.set(event.id, idx));
  return map;
});

const sections = computed(() => {
  return buildStoryTimelineSections({
    birthDate: props.birthDate,
    todayDate: nowKey.value,
    mode: props.sectionMode
  });
});

const sectionByDate = (dateKey: string) => {
  return sections.value.find((section) => dateKey >= section.startDate && dateKey <= section.endDate) ?? null;
};

const dateFractionWithinSection = (section: StoryTimelineSection, dateKey: string) => {
  const startMs = parseDateKeyToUTC(section.startDate).getTime();
  const endMs = parseDateKeyToUTC(section.endDate).getTime();
  const targetMs = parseDateKeyToUTC(dateKey).getTime();
  const span = Math.max(1, endMs - startMs);
  return Math.min(1, Math.max(0, (endMs - targetMs) / span));
};

const groupedRows = computed(() => {
  const baseRows = buildStoryTimelineRows({
    events: props.events ?? [],
    phases: props.phases ?? [],
    birthDate: props.birthDate,
    todayDate: nowKey.value
  });

  const bySection = new Map<string, Array<{ dateKey: string; events: StoryEvent[]; phaseStarts: StoryPhase[] }>>();
  for (const row of baseRows) {
    const section = sectionByDate(row.dateKey);
    if (!section) continue;
    const list = bySection.get(section.key) ?? [];
    list.push(row);
    bySection.set(section.key, list);
  }

  return bySection;
});

const sectionLayouts = computed<SectionLayout[]>(() => {
  const layouts: SectionLayout[] = [];
  let cursor = 0;

  for (const section of sections.value) {
    const isExpanded = !collapsedSections.value[section.key];
    const sourceRows = groupedRows.value.get(section.key) ?? [];
    const rows: TimelineEntry[] = [];
    const bodyTop = cursor + SECTION_HEADER_HEIGHT;

    if (isExpanded) {
      const draftRows: Array<Omit<TimelineEntry, 'top' | 'centerY'>> = [];

      for (const row of sourceRows) {
        if (row.events.length === 0) {
          draftRows.push({
            id: `marker-${section.key}-${row.dateKey}`,
            kind: 'marker',
            dateKey: row.dateKey,
            phaseStarts: row.phaseStarts,
            sectionKey: section.key,
            sectionLabel: section.label,
            height: MARKER_ROW_HEIGHT
          });
          continue;
        }

        row.events.forEach((event, eventIndex) => {
          draftRows.push({
            id: `event-${event.id}`,
            kind: 'event',
            dateKey: row.dateKey,
            event,
            phaseStarts: eventIndex === 0 ? row.phaseStarts : [],
            sectionKey: section.key,
            sectionLabel: section.label,
            height: EVENT_ROW_HEIGHT
          });
        });
      }

      const packedHeight = draftRows.reduce((sum, row, index) => sum + row.height + (index === 0 ? 0 : ROW_GAP), 0);
      const bodyHeight = draftRows.length ? Math.max(MIN_SECTION_BODY_HEIGHT, packedHeight) : 0;
      const bodyBottom = bodyTop + bodyHeight;
      const axisSpan = Math.max(16, bodyHeight - (SECTION_BODY_EDGE_INSET * 2));
      const remainingHeights = draftRows.map((_, index) => {
        return draftRows.slice(index).reduce((sum, row, remainingIndex) => {
          return sum + row.height + (remainingIndex === 0 ? 0 : ROW_GAP);
        }, 0);
      });

      let minTop = bodyTop;
      let flowCursor = bodyTop;
      draftRows.forEach((row, index) => {
        const desiredCenterY = bodyTop + SECTION_BODY_EDGE_INSET + (dateFractionWithinSection(section, row.dateKey) * axisSpan);
        const desiredTop = desiredCenterY - (row.height / 2);
        const maxTop = bodyBottom - remainingHeights[index]!;
        const top = Math.max(minTop, Math.min(desiredTop, maxTop));
        rows.push({
          ...row,
          spacerBefore: Math.max(0, top - flowCursor),
          top,
          centerY: top + (row.height / 2)
        });
        minTop = top + row.height + ROW_GAP;
        flowCursor = top + row.height;
      });
    }

    const bodyHeight = isExpanded
      ? (
          rows.length === 0
            ? 0
            : Math.max(
              MIN_SECTION_BODY_HEIGHT,
              rows[rows.length - 1]!.top + rows[rows.length - 1]!.height - bodyTop
            )
        )
      : COLLAPSED_SECTION_BODY_HEIGHT;
    const end = bodyTop + bodyHeight;

    layouts.push({
      section,
      rows,
      top: cursor,
      headerTop: cursor,
      headerHeight: SECTION_HEADER_HEIGHT,
      bodyTop,
      bodyHeight,
      end,
      isExpanded
    });

    cursor = end + SECTION_GAP;
  }

  return layouts;
});

const canvasHeight = computed(() => {
  const last = sectionLayouts.value.at(-1);
  if (!last) return 0;
  return last.end + 8;
});

const expandedEntries = computed(() => sectionLayouts.value.flatMap((layout) => layout.rows));

const phaseColor = (colorKey: string | null | undefined) => {
  const safe = (colorKey || 'violet').toLowerCase().replace(/[^a-z0-9-]/g, '');
  const fallback = colorFallbackByKey[safe] ?? colorFallbackByKey.violet;
  return `var(--ui-color-${safe}-500, ${fallback})`;
};

const canvasEl = ref<HTMLElement | null>(null);
const canvasWidth = ref(1280);
const centerlineX = computed(() => Math.round(canvasWidth.value / 2));
const eventCardGapPx = computed(() => Math.max(46, Math.min(72, Math.round(canvasWidth.value * 0.05))));
const eventCardWidthPx = computed(() => Math.max(240, Math.min(380, Math.round((canvasWidth.value / 2) - eventCardGapPx.value - 116))));

const sectionAnchorBand = (layout: SectionLayout) => {
  const edgeInset = layout.isExpanded
    ? SECTION_BODY_EDGE_INSET
    : COLLAPSED_SECTION_EDGE_INSET;
  const topY = layout.bodyTop + edgeInset;
  const bottomY = Math.max(topY + MIN_SECTION_ANCHOR_SPAN, layout.end - edgeInset);
  return { topY, bottomY };
};

const ribbonAnchors = computed<StoryRibbonDateAnchor[]>(() => {
  const anchors: StoryRibbonDateAnchor[] = [];
  sectionLayouts.value.forEach((layout) => {
    const { topY, bottomY } = sectionAnchorBand(layout);
    anchors.push({
      id: `section-top-${layout.section.key}`,
      dateKey: layout.section.endDate,
      y: topY
    });
    anchors.push({
      id: `section-bottom-${layout.section.key}`,
      dateKey: layout.section.startDate,
      y: bottomY
    });
  });
  return anchors;
});

const ribbonCollapseZones = computed<StoryRibbonCollapseZone[]>(() => {
  return sectionLayouts.value
    .filter((layout) => !layout.isExpanded && layout.bodyHeight > 0)
    .map((layout) => {
      const { topY, bottomY } = sectionAnchorBand(layout);
      return {
        id: `collapse-${layout.section.key}`,
        startY: topY,
        centerY: (topY + bottomY) / 2,
        endY: bottomY
      };
    });
});

const ribbonModel = computed(() => {
  return buildStoryRibbonModel({
    birthDate: props.birthDate,
    todayDate: nowKey.value,
    phases: props.phases ?? [],
    anchors: ribbonAnchors.value,
    collapseZones: ribbonCollapseZones.value,
    centerX: centerlineX.value,
    collapseFactor: 0.14
  });
});

const updateCanvasMetrics = () => {
  const el = canvasEl.value;
  if (!el) return;
  canvasWidth.value = Math.max(320, Math.floor(el.clientWidth));
};

onMounted(() => {
  updateCanvasMetrics();
  if (!import.meta.client || typeof ResizeObserver === 'undefined') return;
  const el = canvasEl.value;
  if (!el) return;
  const observer = new ResizeObserver(() => updateCanvasMetrics());
  observer.observe(el);
  onBeforeUnmount(() => observer.disconnect());
});

const eventCardSide = (eventId: string) => ((eventOrderById.value.get(eventId) ?? 0) % 2 === 0 ? 'left' : 'right');
const eventCardStaggerPx = (eventId: string) => {
  const order = eventOrderById.value.get(eventId) ?? 0;
  const shift = order % 3;
  if (shift === 0) return -8;
  if (shift === 1) return 6;
  return 14;
};
const eventCardTopPx = (entry: Extract<TimelineEntry, { kind: 'event' }>) => {
  const base = entry.phaseStarts.length ? 56 : 22;
  return base + eventCardStaggerPx(entry.event.id);
};
const eventConnectorTopPx = (entry: Extract<TimelineEntry, { kind: 'event' }>) => eventCardTopPx(entry) + 86;
const eventCardStyle = (entry: Extract<TimelineEntry, { kind: 'event' }>) => {
  const width = eventCardWidthPx.value;
  const gap = eventCardGapPx.value;
  const left = eventCardSide(entry.event.id) === 'left'
    ? Math.max(24, centerlineX.value - gap - width)
    : centerlineX.value + gap;
  return {
    left: `${left}px`,
    top: `${eventCardTopPx(entry)}px`,
    width: `${width}px`
  };
};
const eventConnectorStyle = (entry: Extract<TimelineEntry, { kind: 'event' }>) => {
  const side = eventCardSide(entry.event.id);
  const gap = eventCardGapPx.value;
  return {
    left: side === 'left' ? `${centerlineX.value - gap}px` : `${centerlineX.value}px`,
    top: `${eventConnectorTopPx(entry)}px`,
    width: `${gap}px`
  };
};
const phaseStartChipSide = (phaseId: string) => ((phaseStartRankById.value.get(phaseId) ?? 0) % 2 === 0 ? 'left' : 'right');
const phaseStartChipStyle = (phaseId: string, index: number) => {
  const side = phaseStartChipSide(phaseId);
  return {
    left: side === 'left' ? `${centerlineX.value - 28}px` : `${centerlineX.value + 28}px`,
    top: `${8 + (index * 34)}px`,
    transform: side === 'left' ? 'translateX(-100%)' : undefined
  };
};

const setSectionRef = (key: string, el: Element | null) => {
  if (el instanceof HTMLElement) sectionElementByKey.set(key, el);
  else sectionElementByKey.delete(key);
};

const toggleSection = (key: string) => {
  collapsedSections.value = {
    ...collapsedSections.value,
    [key]: !collapsedSections.value[key]
  };
};

const jumpToSection = async (key: string) => {
  if (collapsedSections.value[key]) {
    collapsedSections.value = {
      ...collapsedSections.value,
      [key]: false
    };
    await nextTick();
  }
  const el = sectionElementByKey.get(key);
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  quickNavOpen.value = false;
};

const phaseTooltip = ref<{ title: string; range: string; description: string | null; x: number; y: number } | null>(null);

const onPhaseHover = (event: MouseEvent, phase: StoryPhase) => {
  emit('hover-phase', phase.id);
  const host = canvasEl.value;
  if (!host) return;
  const rect = host.getBoundingClientRect();
  phaseTooltip.value = {
    title: phase.title,
    range: phase.endDate ? `${phase.startDate} to ${phase.endDate}` : `${phase.startDate} to Ongoing`,
    description: phase.description ?? null,
    x: event.clientX - rect.left,
    y: event.clientY - rect.top
  };
};

const clearPhaseHover = () => {
  emit('hover-phase', null);
  phaseTooltip.value = null;
};

const handlePhasePathEnter = (event: MouseEvent, phaseId: string) => {
  const phase = phaseById.value.get(phaseId);
  if (!phase) return;
  onPhaseHover(event, phase);
};

const openLightbox = (eventTitle: string, items: StoryEventMediaItem[], index: number) => {
  if (!items.length) return;
  lightboxItems.value = items;
  lightboxIndex.value = Math.max(0, Math.min(items.length - 1, index));
  lightboxEventTitle.value = eventTitle;
  lightboxOpen.value = true;
};

const closeLightbox = () => {
  lightboxOpen.value = false;
  lightboxItems.value = [];
  lightboxIndex.value = 0;
  lightboxEventTitle.value = '';
};

const openPrevLightbox = () => {
  if (!lightboxItems.value.length) return;
  lightboxIndex.value = (lightboxIndex.value - 1 + lightboxItems.value.length) % lightboxItems.value.length;
};

const openNextLightbox = () => {
  if (!lightboxItems.value.length) return;
  lightboxIndex.value = (lightboxIndex.value + 1) % lightboxItems.value.length;
};

const lightboxItem = computed(() => {
  if (!lightboxItems.value.length) return null;
  return lightboxItems.value[lightboxIndex.value] ?? null;
});

const monthHoverEnter = (dateKey: string) => {
  emit('hover-month', monthKeyForDate(dateKey));
};

const monthHoverLeave = () => {
  emit('hover-month', null);
};

const quickNavRightOffset = computed(() => {
  if (!rightPanelOpen.value) return '1rem';
  return `${Math.max(16, rightPanelWidthPx.value + 12)}px`;
});
const baseRailStrokeWidth = computed(() => ribbonModel.value.bandThickness + 2);
const baseRailD = computed(() => {
  if (ribbonModel.value.routeEndY <= ribbonModel.value.routeStartY) return '';
  return `M ${centerlineX.value} ${ribbonModel.value.routeStartY} L ${centerlineX.value} ${ribbonModel.value.routeEndY}`;
});
</script>

<template>
  <div
    ref="canvasEl"
    class="relative mx-auto w-full max-w-[1320px] px-5 pb-12 pt-8 text-default"
  >
    <div class="relative z-20">
      <div
        v-for="layout in sectionLayouts"
        :key="layout.section.key"
        :ref="(el) => setSectionRef(layout.section.key, el as Element | null)"
        class="relative"
        :class="layout.isExpanded ? 'mb-8' : 'mb-5'"
      >
        <button
          type="button"
          class="group flex w-full items-center gap-4 px-2 py-3 text-left"
          @click="toggleSection(layout.section.key)"
        >
          <div class="h-px flex-1 bg-white/8" />
          <div class="inline-flex items-center gap-2 rounded-full border border-white/8 bg-white/4 px-4 py-1.5">
            <UIcon :name="layout.isExpanded ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'" class="h-3.5 w-3.5 text-muted" />
            <span class="text-[11px] font-semibold uppercase tracking-[0.24em] text-muted">{{ layout.section.label }}</span>
          </div>
          <div class="h-px flex-1 bg-white/8" />
        </button>

        <div v-if="layout.isExpanded" class="mt-1">
          <div
            v-for="entry in layout.rows"
            :key="entry.id"
            class="relative"
            :class="entry.kind === 'event' ? 'py-6' : 'py-2'"
            :style="{
              marginTop: `${entry.spacerBefore}px`,
              minHeight: `${entry.height}px`
            }"
          >
            <div
              v-if="entry.phaseStarts.length"
              class="pointer-events-none absolute inset-x-0 top-0 z-30"
            >
              <div class="relative h-[72px]">
                <button
                  v-for="(phase, phaseIndex) in entry.phaseStarts"
                  :key="`tag-${phase.id}`"
                  type="button"
                  class="pointer-events-auto absolute inline-flex items-center gap-2 rounded-full border border-white/8 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-default shadow-[0_16px_36px_rgba(0,0,0,0.18)]"
                  :style="[
                    phaseStartChipStyle(phase.id, phaseIndex),
                    { backgroundColor: `color-mix(in_srgb, ${phaseColor(phase.colorKey)} 14%, color-mix(in_srgb,var(--ui-bg)_90%,black))` }
                  ]"
                  @click="emit('edit-phase', phase.id)"
                >
                  <span
                    v-if="phaseStartChipSide(phase.id) === 'right'"
                    class="h-px w-5 bg-[color-mix(in_srgb,white_18%,transparent)]"
                  />
                  Phase Start: {{ phase.title }}
                  <span
                    v-if="phaseStartChipSide(phase.id) === 'left'"
                    class="h-px w-5 bg-[color-mix(in_srgb,white_18%,transparent)]"
                  />
                </button>
              </div>
            </div>

            <template v-if="entry.kind === 'event'">
              <div
                class="pointer-events-none absolute h-px bg-[color-mix(in_srgb,white_18%,transparent)]"
                :style="eventConnectorStyle(entry)"
              />
              <div
                class="pointer-events-none absolute z-20 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/12 bg-[color-mix(in_srgb,var(--ui-bg)_82%,black)] shadow-[0_0_0_5px_color-mix(in_srgb,var(--ui-bg)_94%,transparent)]"
                :style="{ left: `${centerlineX}px`, top: `${eventConnectorTopPx(entry)}px` }"
              />
              <div
                class="absolute rounded-[26px] border border-white/8 bg-[color-mix(in_srgb,var(--ui-bg)_88%,black)] p-4 shadow-[0_20px_52px_rgba(0,0,0,0.18)]"
                :style="eventCardStyle(entry)"
                @mouseenter="monthHoverEnter(entry.event.eventDate)"
                @mouseleave="monthHoverLeave"
              >
                <button
                  type="button"
                  class="absolute right-3 top-3 z-40 inline-flex h-8 w-8 items-center justify-center rounded-full border border-white/8 bg-[color-mix(in_srgb,var(--ui-bg)_78%,black)] text-muted transition-colors hover:text-default"
                  @click="emit('edit-event', entry.event.id)"
                >
                  <UIcon name="i-lucide-pencil" class="h-3.5 w-3.5" />
                </button>

                <div class="mb-2 flex items-center justify-between gap-3">
                  <div class="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted">
                    {{ getStoryEventCategoryMeta(entry.event.category).label }}
                  </div>
                  <div class="text-[11px] text-muted">{{ entry.event.eventDate }}</div>
                </div>

                <button type="button" class="w-full text-left" @click="emit('edit-event', entry.event.id)">
                  <h3 class="text-lg font-semibold text-default">{{ entry.event.title }}</h3>
                </button>

                <div v-if="entry.event.media.length === 1" class="mt-3">
                  <button
                    type="button"
                    class="block w-full overflow-hidden rounded-[22px] border border-white/8"
                    @click="openLightbox(entry.event.title, entry.event.media, 0)"
                  >
                    <img
                      :src="entry.event.media[0]?.originalUrl"
                      alt=""
                      class="aspect-[4/3] w-full object-cover"
                    >
                  </button>
                </div>

                <div v-else-if="entry.event.media.length > 1" class="mt-3 grid grid-cols-2 gap-2">
                  <button
                    v-for="(media, mediaIndex) in entry.event.media.slice(0, 4)"
                    :key="media.id"
                    type="button"
                    class="relative overflow-hidden rounded-[18px] border border-white/8"
                    @click="openLightbox(entry.event.title, entry.event.media, mediaIndex)"
                  >
                    <img :src="media.thumbUrl" alt="" class="aspect-square w-full object-cover">
                    <div
                      v-if="mediaIndex === 3 && entry.event.media.length > 4"
                      class="absolute inset-0 grid place-items-center bg-black/45 text-sm font-semibold text-white"
                    >
                      +{{ entry.event.media.length - 4 }}
                    </div>
                  </button>
                </div>

                <p v-if="entry.event.description" class="mt-3 text-sm leading-relaxed text-muted">
                  {{ entry.event.description }}
                </p>
              </div>
            </template>

            <template v-else>
              <div
                v-if="!entry.phaseStarts.length"
                class="mx-auto flex w-[92px] flex-col items-center py-3 text-center"
              >
                <div class="h-3 w-3 rounded-full border border-white/10 bg-white/5" />
              </div>
            </template>
          </div>

          <div v-if="layout.rows.length === 0" class="py-2 text-center">
            <div class="text-[10px] font-semibold uppercase tracking-[0.22em] text-muted/75">{{ layout.section.label }}</div>
            <div class="mt-1 text-sm text-muted/80">No memories in this section yet.</div>
          </div>
        </div>
      </div>
    </div>

    <svg
      class="pointer-events-none absolute left-0 top-0 z-10 h-full w-full"
      :viewBox="`0 0 ${Math.max(canvasWidth, 1)} ${Math.max(canvasHeight, 1)}`"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient
          v-for="path in ribbonModel.fillPaths.filter((item) => item.gradient)"
          :id="path.gradient!.id"
          :key="`${path.id}-gradient`"
          gradientUnits="userSpaceOnUse"
          :x1="path.gradient!.x1"
          :y1="path.gradient!.y1"
          :x2="path.gradient!.x2"
          :y2="path.gradient!.y2"
        >
          <stop
            offset="0%"
            :stop-color="phaseColor(phaseById.get(path.phaseId)?.colorKey)"
            :stop-opacity="path.gradient!.startOpacity"
          />
          <stop
            offset="100%"
            :stop-color="phaseColor(phaseById.get(path.phaseId)?.colorKey)"
            :stop-opacity="path.gradient!.endOpacity"
          />
        </linearGradient>
      </defs>
      <path
        v-if="baseRailD"
        :d="baseRailD"
        fill="none"
        stroke="color-mix(in_srgb,var(--ui-bg)_72%,black)"
        stroke-linecap="butt"
        :stroke-width="baseRailStrokeWidth"
      />
      <path
        v-if="baseRailD"
        :d="baseRailD"
        fill="none"
        stroke="color-mix(in_srgb,white_10%,transparent)"
        stroke-linecap="butt"
        stroke-width="1"
      />
      <path
        v-for="path in ribbonModel.fillPaths"
        v-show="path.render === 'stroke' && !path.gradient"
        :key="`${path.id}-underpaint`"
        :d="path.d"
        fill="none"
        :stroke="phaseColor(phaseById.get(path.phaseId)?.colorKey)"
        :stroke-width="(path.strokeWidth ?? ribbonModel.bandThickness) + 1.2"
        :stroke-linecap="path.linecap ?? 'round'"
        :stroke-linejoin="path.linejoin ?? 'round'"
        :stroke-opacity="path.fillOpacity ?? 1"
        shape-rendering="geometricPrecision"
        class="transition-opacity duration-150"
        :class="hoveredPhaseId && hoveredPhaseId !== path.phaseId ? 'opacity-50' : 'opacity-100'"
      />
      <path
        v-for="path in ribbonModel.fillPaths"
        :key="path.id"
        :d="path.d"
        :fill="path.render === 'fill' ? (path.gradient ? `url(#${path.gradient.id})` : phaseColor(phaseById.get(path.phaseId)?.colorKey)) : 'none'"
        :stroke="path.render === 'stroke' ? (path.gradient ? `url(#${path.gradient.id})` : phaseColor(phaseById.get(path.phaseId)?.colorKey)) : 'none'"
        :stroke-width="path.render === 'stroke' ? (path.strokeWidth ?? ribbonModel.bandThickness) : undefined"
        :stroke-linecap="path.render === 'stroke' ? (path.linecap ?? 'round') : undefined"
        :stroke-linejoin="path.render === 'stroke' ? (path.linejoin ?? 'round') : undefined"
        :fill-opacity="path.render === 'fill' ? (path.fillOpacity ?? 1) : undefined"
        :stroke-opacity="path.render === 'stroke' ? (path.fillOpacity ?? 1) : undefined"
        class="transition-opacity duration-150"
        :class="hoveredPhaseId && hoveredPhaseId !== path.phaseId ? 'opacity-50' : 'opacity-100'"
      />
      <path
        v-for="path in ribbonModel.hitPaths"
        :key="path.id"
        :d="path.d"
        fill="none"
        stroke="transparent"
        :stroke-width="path.strokeWidth"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="pointer-events-auto"
        @mouseenter="handlePhasePathEnter($event, path.phaseId)"
        @mouseleave="clearPhaseHover"
      />
    </svg>

    <div v-if="phaseTooltip" class="pointer-events-none absolute z-40" :style="{ left: `${phaseTooltip.x + 10}px`, top: `${phaseTooltip.y + 10}px` }">
      <div class="max-w-[260px] rounded-2xl border border-white/10 bg-[color-mix(in_srgb,var(--ui-bg)_86%,black)] px-3 py-2 shadow-[0_24px_60px_rgba(0,0,0,0.35)]">
        <div class="text-sm font-semibold text-default">{{ phaseTooltip.title }}</div>
        <div class="text-xs text-muted">{{ phaseTooltip.range }}</div>
        <div v-if="phaseTooltip.description" class="mt-1 text-xs text-muted">{{ phaseTooltip.description }}</div>
      </div>
    </div>

    <div class="fixed top-1/2 z-50 -translate-y-1/2" :style="{ right: quickNavRightOffset }">
      <div class="relative">
        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-compass"
          class="app-soft-primary-action rounded-full border-white/10 bg-[color-mix(in_srgb,var(--ui-bg)_80%,black)]"
          aria-label="Jump to section"
          @click="quickNavOpen = !quickNavOpen"
        />
        <div v-if="quickNavOpen" class="absolute right-0 mt-2 max-h-[60dvh] w-40 overflow-y-auto rounded-2xl border border-white/10 bg-[color-mix(in_srgb,var(--ui-bg)_84%,black)] p-1.5 shadow-[0_24px_70px_rgba(0,0,0,0.34)]">
          <button
            v-for="section in sections"
            :key="`jump-${section.key}`"
            type="button"
            class="flex w-full items-center justify-between rounded-xl px-2 py-2 text-left text-xs transition-colors hover:bg-white/6"
            @click="jumpToSection(section.key)"
          >
            <span>{{ section.label }}</span>
            <UIcon
              v-if="collapsedSections[section.key]"
              name="i-lucide-plus"
              class="h-3.5 w-3.5 text-muted"
            />
          </button>
        </div>
      </div>
    </div>

    <UModal
      v-model:open="lightboxOpen"
      fullscreen
      title="Memory Photos"
      :description="lightboxEventTitle"
      :ui="{ content: 'max-w-none h-screen w-screen rounded-none' }"
    >
      <template #content>
        <UCard class="h-full w-full rounded-none border-0 bg-[color-mix(in_srgb,var(--ui-bg)_88%,black)] text-white">
          <div class="relative mx-auto flex h-full w-full max-w-6xl flex-col justify-center">
            <img
              v-if="lightboxItem"
              :src="lightboxItem.originalUrl"
              alt=""
              class="max-h-[72vh] w-full rounded-md object-contain"
            >
            <div class="mt-4 flex items-center justify-between">
              <UButton size="sm" variant="ghost" color="neutral" icon="i-lucide-chevron-left" class="text-white" @click="openPrevLightbox">
                Previous
              </UButton>
              <div class="text-xs text-white/80">{{ lightboxIndex + 1 }} / {{ lightboxItems.length }}</div>
              <UButton size="sm" variant="ghost" color="neutral" icon="i-lucide-chevron-right" class="text-white" @click="openNextLightbox">
                Next
              </UButton>
            </div>
          </div>
          <template #footer>
            <div class="flex justify-end">
              <UButton color="neutral" variant="outline" class="app-soft-primary-action border-white/40 text-white" @click="closeLightbox">
                Close
              </UButton>
            </div>
          </template>
        </UCard>
      </template>
    </UModal>
  </div>
</template>
