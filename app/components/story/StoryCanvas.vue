<!--
  Invariants:
  One global px/day scale: content pressure may raise it but never inserts non-time space inside a section.
  Phase connectors take their side from the routing model's connectorSide, not lane geometry, so they never cross; decade and Birth markers block card placement (Birth replaces the first partial-decade marker).
  Category accents follow Dots/Tint/None without recoloring ribbons or markers; Dots and None use --ui-bg-elevated, and None alone adds a 1px border (plus a resting shadow on phase cards).
  Card titles are the keyboard activation path; never wrap media or guide controls in an interactive parent. Example cards open their normal modal, made view-only by EventModal/PhaseModal (isReadonlyExample).
-->
<script setup lang="ts">
import { appIcons } from '~/utils/appIcons';
import type { CSSProperties } from 'vue';
import type { StoryEvent, StoryEventMediaItem, StoryPhase } from '~~/lib/domain/story';
import { storyCategoryColorKey } from '~~/lib/domain/story';
import type { StoryCardAccentMode, StoryDescriptionDisplayMode } from '~~/lib/domain/userPreferences';
import {
  buildStoryTimelineRows,
  buildStoryTimelineSections,
  monthKeyForDate,
  type StorySectionMode,
  type StoryTimelineSection
} from '~~/lib/domain/storySpineLayout';
import { parseDateKeyToUTC, utcDateToDateKey } from '~~/lib/domain/storyLayout';
import { formatStoryDate, isExactStoryAnniversary } from '~~/lib/domain/storyDates';
import {
  buildStoryRibbonModel,
  STORY_RIBBON_BAND_THICKNESS_PX,
  type StoryRibbonDateAnchor,
  type StoryRibbonFillPath,
  type StoryRibbonPhaseStartAnchor,
  type StoryRibbonVisibleDateRange
} from '~~/lib/domain/storySpineRouting';
import { formatStoryPhaseDurationLabel, formatStoryPhaseRangeLabel } from '~~/app/utils/storyPhaseDateDisplay';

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

type EventTimelineEntry = Extract<TimelineEntry, { kind: 'event' }>;

type SectionLayout = {
  section: StoryTimelineSection;
  rows: TimelineEntry[];
  top: number;
  headerTop: number;
  headerHeight: number;
  bodyTop: number;
  bodyHeight: number;
  axisTop: number;
  axisBottom: number;
  end: number;
};

type SectionDraftLayout = {
  section: StoryTimelineSection;
  draftRows: DraftTimelineEntry[];
  requiredBodyHeight: number;
  durationDays: number;
};

type PhaseStartMarkerLayout = {
  phase: StoryPhase;
  anchor: StoryRibbonPhaseStartAnchor;
  side: 'left' | 'right';
  sectionLabel: string;
  cardLeft: number;
  cardTop: number;
  cardWidth: number;
  cardHeight: number;
  previewPlan: PhaseMediaPreviewPlan;
  targetX: number;
  targetY: number;
  connectorPath: string;
  connectorEndX: number;
  isConnected: boolean;
};

type EventCardLayout = {
  entry: EventTimelineEntry;
  side: 'left' | 'right';
  cardLeft: number;
  cardTop: number;
  cardWidth: number;
  cardHeight: number;
  previewPlan: EventMediaPreviewPlan;
  targetY: number;
  cardCenterY: number;
  connectorPath: string;
  connectorEndX: number;
  isDisplaced: boolean;
};

type EventMediaPreviewTile = {
  media: StoryEventMediaItem;
  originalIndex: number;
  itemStyle: Record<string, string>;
};

type StoryTitleSegment =
  | { kind: 'text'; value: string }
  | { kind: 'icon'; token: 'heart' | 'plane'; icon: string; label: string };

type EventMediaStripView = {
  tiles: EventMediaPreviewTile[];
  contentStyle: Record<string, string>;
};

type MediaStripModel = {
  id: string;
  cardWidth: number;
  mediaHeight: number;
  mediaItems: StoryEventMediaItem[];
  stripStyle: Record<string, string>;
};

type EventMediaPreviewPlan = {
  maxCardHeight: number;
  estimatedCardHeight: number;
  mediaHeight: number;
  stripStyle: Record<string, string>;
  mediaItems: StoryEventMediaItem[];
  descriptionLines: number;
};

type StoryDecadeMarkerLayout = {
  id: string;
  label: string;
  kind: 'decade' | 'birth';
  sectionKey: string;
  left: number;
  top: number;
  width: number;
  lineWidth: number;
  y: number;
  blocker: LayoutRect;
};

type PhaseMediaPreviewPlan = {
  maxCardHeight: number;
  estimatedCardHeight: number;
  mediaHeight: number;
  stripStyle: Record<string, string>;
  mediaItems: StoryEventMediaItem[];
  descriptionLines: number;
};

type LayoutRect = { left: number; top: number; right: number; bottom: number };
type StoryCardPlacementSide = 'left' | 'right';
type StoryCardPlacementCandidate =
  | {
    kind: 'event';
    id: string;
    entry: EventTimelineEntry;
    targetY: number;
    preferredSide: StoryCardPlacementSide;
    sideOptions: StoryCardPlacementSide[];
    sectionKey: string;
    sortRank: number;
  }
  | {
    kind: 'phase';
    id: string;
    phase: StoryPhase;
    anchor: StoryRibbonPhaseStartAnchor;
    sectionKey: string;
    sectionLabel: string;
    targetY: number;
    preferredSide: StoryCardPlacementSide;
    sideOptions: StoryCardPlacementSide[];
    sortRank: number;
  };
type StoryCardPlacementResult =
  | {
    kind: 'event';
    id: string;
    candidate: Extract<StoryCardPlacementCandidate, { kind: 'event' }>;
    side: StoryCardPlacementSide;
    cardLeft: number;
    cardTop: number;
    cardWidth: number;
    cardHeight: number;
    targetY: number;
  }
  | {
    kind: 'phase';
    id: string;
    candidate: Extract<StoryCardPlacementCandidate, { kind: 'phase' }>;
    side: StoryCardPlacementSide;
    cardLeft: number;
    cardTop: number;
    cardWidth: number;
    cardHeight: number;
    targetY: number;
    previewPlan: PhaseMediaPreviewPlan;
  };
type StoryCardPlacementBest = {
  side: StoryCardPlacementSide;
  cardLeft: number;
  cardTop: number;
  cardWidth: number;
  cardHeight: number;
  previewPlan: PhaseMediaPreviewPlan | null;
  score: number;
  rect: LayoutRect;
};
type DistributiveOmit<T, K extends keyof any> = T extends unknown ? Omit<T, K> : never;
type DraftTimelineEntry = DistributiveOmit<TimelineEntry, 'spacerBefore' | 'top' | 'centerY'>;

const props = defineProps<{
  birthDate: string;
  timeZone: string | null;
  phases: StoryPhase[];
  events: StoryEvent[];
  descriptionDisplayMode: StoryDescriptionDisplayMode;
  cardAccentMode: StoryCardAccentMode;
  hoveredPhaseId: string | null;
  hoveredMonthKey: string | null;
  sectionMode: StorySectionMode;
  exampleMode?: boolean;
  showBirthMarker?: boolean;
}>();

const emit = defineEmits<{
  'hover-phase': [id: string | null];
  'hover-month': [key: string | null];
  'create-phase': [defaultStartDate: string];
  'create-event': [defaultDate: string];
  'hide-example': [];
  'edit-phase': [id: string];
  'edit-event': [id: string];
  'viewport-year-change': [year: number];
  'viewport-date-change': [dateKey: string];
}>();

const showEventDescriptions = computed(() => (
  props.descriptionDisplayMode === 'both' || props.descriptionDisplayMode === 'events'
));
const showPhaseDescriptions = computed(() => (
  props.descriptionDisplayMode === 'both' || props.descriptionDisplayMode === 'phases'
));
const showCardDots = computed(() => props.cardAccentMode === 'dots');
const showCardTint = computed(() => props.cardAccentMode === 'tint');
const showNeutralCardSurface = computed(() => props.cardAccentMode === 'none');

const EVENT_ROW_HEIGHT = 248;
const MARKER_ROW_HEIGHT = 92;
const SECTION_HEADER_HEIGHT = 0;
const CANVAS_CONTENT_TOP_PX = 0;
const ROW_GAP = 32;
const SECTION_GAP = 0;
const SECTION_BODY_EDGE_INSET = 18;
const MIN_SECTION_BODY_HEIGHT = 168;
const MIN_SECTION_ANCHOR_SPAN = 14;
const BASE_SECTION_PX_PER_DAY = MIN_SECTION_BODY_HEIGHT / (365 * 7);
const STORY_TIME_SCALE_MULTIPLIER = 0.7;
const EMPTY_STORY_VIEWPORT_HEIGHT_RATIO = 1.25;
const EMPTY_STORY_MIN_SECTION_HEIGHT_PX = 260;
const YEAR_LENS_SETTLED_ANCHOR_VIEWPORT_RATIO = 0.4;
const YEAR_LENS_TOP_ANCHOR_OFFSET_PX = 24;
const YEAR_LENS_ANCHOR_BLEND_DISTANCE_PX = 280;
const EMPTY_STORY_PANEL_WIDTH_PX = 300;
const EVENT_CARD_SECTION_CLEARANCE_PX = 40;
const EVENT_CARD_BOUNDARY_CLEARANCE_PX = 0;
const STORY_FIELD_RIGHT_INSET_PX = 9;
const CARD_SPINE_MIN_GAP_PX = 42;
const EVENT_CARD_MAX_HEIGHT_RATIO = 0.56;
const EVENT_CARD_MAX_HEIGHT_PX = 560;
const EVENT_CARD_MIN_MEDIA_HEIGHT_PX = 160;
const EVENT_CARD_DESC_LINE_HEIGHT_PX = 24;
const EVENT_CARD_TEXT_CHROME_HEIGHT_PX = 58;
const EVENT_CARD_DESC_DIVIDER_HEIGHT_PX = 22;
const EVENT_CARD_TEXT_ONLY_MIN_DESCRIPTION_LINES = 2;
const EVENT_CARD_MEDIA_MIN_DESCRIPTION_LINES = 0;
const EVENT_CARD_TITLE_LINE_HEIGHT_PX = 22;
const EVENT_CARD_TEXT_HORIZONTAL_CHROME_PX = 32;
const EVENT_CARD_DESCRIPTION_CHAR_WIDTH_PX = 7.2;
const EVENT_CARD_TITLE_CHAR_WIDTH_PX = 9.2;
const EVENT_CARD_DATE_WIDTH_PX = 96;
const EVENT_DESCRIPTION_EXPAND_CONTROL_HEIGHT_PX = 28;
const EVENT_MEDIA_STRIP_GAP_PX = 10;
const EVENT_MEDIA_STRIP_HORIZONTAL_PADDING_PX = 16;
const EVENT_MEDIA_STRIP_VERTICAL_PADDING_PX = 20;
const STORY_MEDIA_CARD_MIN_WIDTH_PX = 220;
const STORY_MEDIA_CARD_LONG_DESCRIPTION_MIN_WIDTH_PX = 320;
const STORY_MEDIA_CARD_LONG_DESCRIPTION_LINE_THRESHOLD = 4;
const PHASE_MARKER_MEDIA_MAX_WIDTH_PX = 640;
const PHASE_MARKER_TITLE_MIN_WIDTH_PX = 206;
const PHASE_MARKER_TITLE_MAX_WIDTH_PX = 330;
const PHASE_MARKER_TEXT_MAX_WIDTH_PX = 390;
const PHASE_MARKER_TITLE_CHAR_WIDTH_PX = 8.4;
const PHASE_MARKER_TITLE_CHROME_WIDTH_PX = 76;
const PHASE_MARKER_DATE_CHAR_WIDTH_PX = 7.8;
const PHASE_MARKER_DATE_CHROME_WIDTH_PX = 64;
const PHASE_MARKER_TITLE_LINE_HEIGHT_PX = 19;
const PHASE_MARKER_TEXT_CHROME_HEIGHT_PX = 62;
const PHASE_MARKER_STACK_STEP_PX = 30;
const PHASE_MARKER_VERTICAL_CLUSTER_PX = 72;
const PHASE_MARKER_CLEARANCE_PX = 14;
const PHASE_MARKER_SECTION_CLEARANCE_PX = 18;
const PHASE_MARKER_BOUNDARY_CLEARANCE_PX = 0;
const SPINE_TARGET_RING_STROKE_PX = 2.15;
const EVENT_CARD_MARKER_CLEARANCE_PX = 22;
const EVENT_CONNECTOR_ARROW_GAP_PX = 3;
const DECADE_MARKER_WIDTH_PX = 112;
const DECADE_MARKER_HEIGHT_PX = 34;
const DECADE_MARKER_CLEARANCE_PX = 10;
const DECADE_JUMP_VIEWPORT_BOTTOM_OFFSET_PX = 120;
const phaseTokenFamilies = new Set([
  'blue',
  'rose',
  'emerald',
  'amber',
  'violet',
  'cyan',
  'lime',
  'orange',
  'pink',
  'red',
  'yellow',
  'teal',
  'indigo',
  'purple',
  'neutral'
]);
const DEFAULT_TIME_PHASE_ID = '__story-default-time__';
const clampNumber = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const pressureScaleForHeight = (heightPx: number, durationDays: number) => {
  // Content pressure is a requirement on the final rendered px/day scale.
  // Because STORY_TIME_SCALE_MULTIPLIER is applied after choosing the global
  // scale, pressure inputs must be normalized first; otherwise dense sections
  // overflow locally and distort marker-to-marker time proportions.
  return heightPx / Math.max(1, durationDays) / STORY_TIME_SCALE_MULTIPLIER;
};
const rectOverlapArea = (left: LayoutRect, right: LayoutRect) => {
  const width = Math.max(0, Math.min(left.right, right.right) - Math.max(left.left, right.left));
  const height = Math.max(0, Math.min(left.bottom, right.bottom) - Math.max(left.top, right.top));
  return width * height;
};
const connectorElbowX = (args: {
  startX: number;
  cardEdgeX: number;
  side: 'left' | 'right';
  minInset?: number;
  maxInset?: number;
}) => {
  const { startX, cardEdgeX, side, minInset = 18, maxInset = 64 } = args;
  const span = Math.abs(startX - cardEdgeX);
  const inset = clampNumber(span * 0.38, minInset, maxInset);
  return side === 'left' ? cardEdgeX + inset : cardEdgeX - inset;
};
const connectorPathToTarget = (args: {
  targetX: number;
  targetY: number;
  cardEdgeX: number;
  cardMidY: number;
  side: 'left' | 'right';
  minInset?: number;
  maxInset?: number;
}) => {
  if (Math.abs(args.cardMidY - args.targetY) <= 4) {
    return `M ${args.cardEdgeX} ${args.cardMidY} L ${args.targetX} ${args.targetY}`;
  }

  const elbowX = connectorElbowX({
    startX: args.targetX,
    cardEdgeX: args.cardEdgeX,
    side: args.side,
    minInset: args.minInset,
    maxInset: args.maxInset
  });
  return [
    `M ${args.cardEdgeX} ${args.cardMidY}`,
    `L ${elbowX} ${args.cardMidY}`,
    `L ${elbowX} ${args.targetY}`,
    `L ${args.targetX} ${args.targetY}`
  ].join(' ');
};
type HorizontalConnectorDirection = 'left' | 'right';
const roundedConnectorTrianglePath = (args: {
  tipX: number;
  cy: number;
  width: number;
  height: number;
  direction: HorizontalConnectorDirection;
}) => {
  const width = Math.max(8, args.width);
  const height = Math.max(8, args.height);
  const baseX = args.direction === 'right' ? args.tipX - width : args.tipX + width;
  const vertices = [
    { x: args.tipX, y: args.cy },
    { x: baseX, y: args.cy - (height / 2) },
    { x: baseX, y: args.cy + (height / 2) }
  ];
  const roundness = 0.34;
  const pointBetween = (
    from: { x: number; y: number },
    to: { x: number; y: number },
    amount = roundness
  ) => ({
    x: from.x + ((to.x - from.x) * amount),
    y: from.y + ((to.y - from.y) * amount)
  });
  const fmt = (value: number) => Number(value.toFixed(3));
  const cornerPoints = vertices.map((vertex, index) => {
    const previous = vertices[(index + vertices.length - 1) % vertices.length];
    const next = vertices[(index + 1) % vertices.length];
    return {
      in: pointBetween(vertex, previous),
      out: pointBetween(vertex, next),
      vertex
    };
  });

  const commands = [
    `M ${fmt(cornerPoints[0].out.x)} ${fmt(cornerPoints[0].out.y)}`
  ];
  for (let index = 1; index < cornerPoints.length; index += 1) {
    const corner = cornerPoints[index];
    commands.push(`L ${fmt(corner.in.x)} ${fmt(corner.in.y)}`);
    commands.push(`Q ${fmt(corner.vertex.x)} ${fmt(corner.vertex.y)} ${fmt(corner.out.x)} ${fmt(corner.out.y)}`);
  }
  const firstCorner = cornerPoints[0];
  commands.push(`L ${fmt(firstCorner.in.x)} ${fmt(firstCorner.in.y)}`);
  commands.push(`Q ${fmt(firstCorner.vertex.x)} ${fmt(firstCorner.vertex.y)} ${fmt(firstCorner.out.x)} ${fmt(firstCorner.out.y)}`);
  commands.push('Z');
  return commands.join(' ');
};
const phaseConnectorTrianglePath = (marker: PhaseStartMarkerLayout) => {
  const direction: HorizontalConnectorDirection = marker.side === 'left' ? 'right' : 'left';
  const width = spineTargetRingOuterRadiusPx.value * 2.25;
  const height = spineTargetRingOuterRadiusPx.value * 2.1;
  return roundedConnectorTrianglePath({
    tipX: marker.connectorEndX,
    cy: marker.targetY,
    width,
    height,
    direction
  });
};
const eventConnectorTrianglePath = (layout: EventCardLayout) => {
  const direction: HorizontalConnectorDirection = layout.side === 'left' ? 'right' : 'left';
  const width = spineTargetRingOuterRadiusPx.value * 2.25;
  const height = spineTargetRingOuterRadiusPx.value * 2.1;
  return roundedConnectorTrianglePath({
    tipX: layout.connectorEndX,
    cy: layout.targetY,
    width,
    height,
    direction
  });
};

const { storyCategories } = useUserPreferences();

const lightboxOpen = ref(false);
const lightboxItems = ref<StoryEventMediaItem[]>([]);
const lightboxIndex = ref(0);
const lightboxEventTitle = ref('');

const storyTitleIconByToken = {
  heart: { icon: 'i-lucide-heart', label: 'Heart' },
  plane: { icon: 'i-lucide-plane', label: 'Travel' }
} as const;

const storyTitleSegments = (title: string): StoryTitleSegment[] => {
  const segments: StoryTitleSegment[] = [];
  const tokenPattern = /\{(heart|plane|aeroplane)\}/gi;
  let cursor = 0;
  const pushText = (value: string) => {
    const normalised = value.replace(/\s+/g, ' ').trim();
    if (normalised) segments.push({ kind: 'text', value: normalised });
  };
  for (const match of title.matchAll(tokenPattern)) {
    const index = match.index ?? 0;
    if (index > cursor) {
      pushText(title.slice(cursor, index));
    }
    const token = match[1]?.toLowerCase() === 'heart' ? 'heart' : 'plane';
    segments.push({ kind: 'icon', token, ...storyTitleIconByToken[token] });
    cursor = index + match[0].length;
  }
  if (cursor < title.length) {
    pushText(title.slice(cursor));
  }
  return segments.length ? segments : [{ kind: 'text', value: title.trim() }];
};

const nowKey = computed(() => todayKey());
const safeEvents = computed<StoryEvent[]>(() => (
  Array.isArray(props.events)
    ? props.events.filter((event): event is StoryEvent => !!event && typeof event.id === 'string')
    : []
));
const safePhases = computed<StoryPhase[]>(() => (
  Array.isArray(props.phases)
    ? props.phases.filter((phase): phase is StoryPhase => !!phase && typeof phase.id === 'string')
    : []
));
const isStoryEmpty = computed(() => safePhases.value.length === 0 && safeEvents.value.length === 0);
const routedPhases = computed<StoryPhase[]>(() => (
  safePhases.value.map((phase) => ({
    ...phase,
    colorKey: storyCategoryColorKey(storyCategories.value, phase.categoryId, 'neutral')
  }))
));
const routedEvents = computed<StoryEvent[]>(() => (
  safeEvents.value.map((event) => ({
    ...event,
    colorKey: storyCategoryColorKey(storyCategories.value, event.categoryId, 'neutral')
  }))
));

const sortedEventsDesc = computed(() => {
  return [...routedEvents.value].sort((a, b) => {
    if (a.eventDate !== b.eventDate) return a.eventDate < b.eventDate ? 1 : -1;
    return a.title.localeCompare(b.title);
  });
});

const phaseById = computed(() => {
  return new Map(routedPhases.value.map((phase) => [phase.id, phase]));
});
const phaseStartRankById = computed(() => {
  return new Map(
    [...routedPhases.value]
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

const sectionDurationDays = (section: StoryTimelineSection) => {
  const startMs = parseDateKeyToUTC(section.startDate).getTime();
  const endMs = parseDateKeyToUTC(section.endDate).getTime();
  return Math.max(1, Math.round((endMs - startMs) / 86_400_000) + 1);
};

const phaseMarkerEstimatedHeightForLayout = (phase: StoryPhase) => {
  const leftWidth = phaseMarkerWidthForSide(phase, 'left');
  const rightWidth = phaseMarkerWidthForSide(phase, 'right');
  const estimatedHeight = buildPhasePreviewPlan(phase, Math.max(leftWidth, rightWidth)).estimatedCardHeight;
  return phaseMarkerHeightById[phase.id] ?? estimatedHeight;
};

const phaseMarkerRowHeightForLayout = (phases: StoryPhase[]) => {
  if (!phases.length) return MARKER_ROW_HEIGHT;
  const stackHeight = phases.reduce((sum, phase, index) => {
    return sum + phaseMarkerEstimatedHeightForLayout(phase) + (index === 0 ? 0 : PHASE_MARKER_CLEARANCE_PX);
  }, 0);
  return Math.max(MARKER_ROW_HEIGHT, stackHeight + (PHASE_MARKER_SECTION_CLEARANCE_PX * 2));
};

const groupedRows = computed(() => {
  const baseRows = buildStoryTimelineRows({
    events: routedEvents.value,
    phases: routedPhases.value,
    birthDate: props.birthDate,
    todayDate: nowKey.value
  });

  const bySection = new Map<string, Array<{ dateKey: string; events: StoryEvent[]; phaseStarts: StoryPhase[] }>>();
  for (const row of baseRows) {
    const section = sectionByDate(row.dateKey);
    if (!section) continue;
    const normalizedRow = {
      dateKey: row.dateKey,
      events: Array.isArray(row.events) ? row.events : [],
      phaseStarts: Array.isArray(row.phaseStarts) ? row.phaseStarts : []
    };
    const list = bySection.get(section.key) ?? [];
    list.push(normalizedRow);
    bySection.set(section.key, list);
  }

  return bySection;
});

const sectionLayouts = computed<SectionLayout[]>(() => {
  const sectionDrafts: SectionDraftLayout[] = sections.value.map((section) => {
    const sourceRows = groupedRows.value.get(section.key) ?? [];
    const draftRows: DraftTimelineEntry[] = [];

    for (const row of sourceRows) {
      const rowEvents = Array.isArray(row.events) ? row.events : [];
      const rowPhaseStarts = Array.isArray(row.phaseStarts) ? row.phaseStarts : [];
      if (rowEvents.length === 0) {
        draftRows.push({
          id: `marker-${section.key}-${row.dateKey}`,
          kind: 'marker',
          dateKey: row.dateKey,
          phaseStarts: rowPhaseStarts,
          sectionKey: section.key,
          sectionLabel: section.label,
          height: phaseMarkerRowHeightForLayout(rowPhaseStarts)
        });
        continue;
      }

      rowEvents.forEach((event, eventIndex) => {
        const axisCardHeight = eventAxisCardHeightForLayout(event);
        const phaseStartRowHeight = eventIndex === 0 ? phaseMarkerRowHeightForLayout(rowPhaseStarts) : 0;
        draftRows.push({
          id: `event-${event.id}`,
          kind: 'event',
          dateKey: row.dateKey,
          event,
          phaseStarts: eventIndex === 0 ? rowPhaseStarts : [],
          sectionKey: section.key,
          sectionLabel: section.label,
          height: Math.max(
            EVENT_ROW_HEIGHT,
            axisCardHeight + (EVENT_CARD_SECTION_CLEARANCE_PX * 2),
            phaseStartRowHeight
          )
        });
      });
    }

    const packedHeight = draftRows.reduce((sum, row, index) => sum + row.height + (index === 0 ? 0 : ROW_GAP), 0);
    return {
      section,
      draftRows,
      requiredBodyHeight: draftRows.length ? Math.max(MIN_SECTION_BODY_HEIGHT, packedHeight) : 0,
      durationDays: sectionDurationDays(section)
    };
  });

  const contentDrivenScales = sectionDrafts
    .filter((draft) => draft.requiredBodyHeight > 0)
    .map((draft) => pressureScaleForHeight(draft.requiredBodyHeight, draft.durationDays));
  const totalDurationDays = sectionDrafts.reduce((sum, draft) => sum + draft.durationDays, 0);
  const viewportTargetHeight = Math.max(
    viewportHeightPx.value * EMPTY_STORY_VIEWPORT_HEIGHT_RATIO,
    sectionDrafts.length * EMPTY_STORY_MIN_SECTION_HEIGHT_PX
  );
  const viewportScaleFloor = totalDurationDays > 0
    ? viewportTargetHeight / totalDurationDays / STORY_TIME_SCALE_MULTIPLIER
    : 0;
  const pixelsPerDay = Math.max(BASE_SECTION_PX_PER_DAY, viewportScaleFloor, ...contentDrivenScales) * STORY_TIME_SCALE_MULTIPLIER;
  const layouts: SectionLayout[] = [];
  let cursor = 0;

  for (const draft of sectionDrafts) {
    const { section, draftRows } = draft;
    const rows: TimelineEntry[] = [];
    const bodyTop = cursor + SECTION_HEADER_HEIGHT;
    const proportionalBodyHeight = Math.ceil(draft.durationDays * pixelsPerDay);
    // Keep one model for time: content can raise the global px/day scale, but it
    // must not create extra non-time body space inside a section.
    const layoutBodyHeight = proportionalBodyHeight;
    const bodyBottom = bodyTop + layoutBodyHeight;
    const axisTop = bodyTop;
    const axisBottom = bodyTop + proportionalBodyHeight;
    const axisSpan = Math.max(16, proportionalBodyHeight - (SECTION_BODY_EDGE_INSET * 2));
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

    const bodyHeight = layoutBodyHeight;
    const end = axisBottom;

    layouts.push({
      section,
      rows,
      top: cursor,
      headerTop: cursor,
      headerHeight: SECTION_HEADER_HEIGHT,
      bodyTop,
      bodyHeight,
      axisTop,
      axisBottom,
      end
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
const sectionLayoutByKey = computed(() => {
  return new Map(sectionLayouts.value.map((layout) => [layout.section.key, layout]));
});

const phaseColor = (colorKey: string | null | undefined) => {
  const safe = (colorKey || 'violet').toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (safe === 'default-time') return 'var(--story-default-time-phase)';
  const [family, shadePart] = safe.split('-');
  const shade = /^\d+$/.test(shadePart || '') ? shadePart : '500';
  const tokenFamily = phaseTokenFamilies.has(family || '') ? family : 'violet';
  return `var(--story-phase-${tokenFamily}-${shade})`;
};
const resolvedPhaseColorKeyById = computed<Record<string, string>>(() => ribbonModel.value.phaseDisplayColorKeyById ?? {});
const phaseDisplayColorKey = (phaseId: string | null | undefined) => {
  if (phaseId === DEFAULT_TIME_PHASE_ID) return 'default-time';
  if (!phaseId) return 'violet-500';
  const resolved = resolvedPhaseColorKeyById.value[phaseId];
  if (resolved) return resolved;
  const baseKey = (phaseById.value.get(phaseId)?.colorKey ?? 'violet').toLowerCase().replace(/[^a-z0-9-]/g, '');
  if (/-\d+$/.test(baseKey)) return baseKey;
  return `${baseKey}-500`;
};
const phaseDisplayColor = (phaseId: string | null | undefined) => phaseColor(phaseDisplayColorKey(phaseId));
const spineTargetRingOuterRadiusPx = computed(() => STORY_RIBBON_BAND_THICKNESS_PX / 2);
const spineTargetRingRadiusPx = computed(() => Math.max(1, spineTargetRingOuterRadiusPx.value - (SPINE_TARGET_RING_STROKE_PX / 2)));

const canvasEl = ref<HTMLElement | null>(null);
const canvasWidth = ref(1280);
const canvasMetricsReady = ref(false);
const viewportHeightPx = ref(900);
const eventCardMaxHeightPx = () => Math.min(
  EVENT_CARD_MAX_HEIGHT_PX,
  Math.max(320, Math.floor(viewportHeightPx.value * EVENT_CARD_MAX_HEIGHT_RATIO))
);
const canvasViewportLeftPx = ref(0);
const canvasViewportTopPx = ref(0);
const viewportYearProbeY = ref(0);
const canvasPaddingLeftPx = ref(0);
const canvasPaddingRightPx = ref(0);
const leftRailInsetPx = computed(() => 4);
const storyFieldLeftPx = computed(() => leftRailInsetPx.value);
const storyFieldRightPx = computed(() => Math.max(storyFieldLeftPx.value, canvasWidth.value - STORY_FIELD_RIGHT_INSET_PX));
const storyFieldWidthPx = computed(() => Math.max(1, storyFieldRightPx.value - storyFieldLeftPx.value));
const centerlineX = computed(() => Math.round(storyFieldLeftPx.value + (storyFieldWidthPx.value / 2)));
const eventCardMinLeftPx = computed(() => storyFieldLeftPx.value);
const spineOuterGapPx = computed(() => CARD_SPINE_MIN_GAP_PX + Math.ceil(STORY_RIBBON_BAND_THICKNESS_PX / 2));
const eventCardWidthPx = computed(() => {
  const leftAvailableWidth = centerlineX.value - spineOuterGapPx.value - eventCardMinLeftPx.value;
  const rightAvailableWidth = storyFieldRightPx.value - rightCardMinLeftPx();
  const availableWidth = Math.round(Math.min(leftAvailableWidth, rightAvailableWidth));
  return Math.max(220, Math.min(640, availableWidth));
});
const leftCardMaxLeftPx = (width: number) => centerlineX.value - spineOuterGapPx.value - width;
const rightCardMinLeftPx = () => centerlineX.value + spineOuterGapPx.value;
const decadeMarkerLayouts = computed<StoryDecadeMarkerLayout[]>(() => {
  return sectionLayouts.value.flatMap((layout) => {
    const isBirthBoundary = props.showBirthMarker !== false && layout.section.startDate === props.birthDate;
    const isDecadeBoundary = props.sectionMode !== 'calendar'
      || (layout.section.startYear % 10 === 0 && layout.section.startDate === `${layout.section.startYear}-01-01`);
    if (!isBirthBoundary && !isDecadeBoundary) return [];

    const kind = isBirthBoundary ? 'birth' : 'decade';
    const label = kind === 'birth'
      ? `Birth · ${props.birthDate.slice(0, 4)}`
      : props.sectionMode === 'age' ? `Age ${layout.section.label}` : layout.section.label;
    const y = Math.round(layout.axisBottom);
    const lineEndX = centerlineX.value + (STORY_RIBBON_BAND_THICKNESS_PX / 2);
    const left = Math.max(storyFieldLeftPx.value + 2, Math.round(lineEndX - DECADE_MARKER_WIDTH_PX));
    const width = Math.max(0, lineEndX - left);
    const lineWidth = width;
    const top = Math.round(y - DECADE_MARKER_HEIGHT_PX + 6);

    return [{
      id: `decade-marker-${layout.section.key}`,
      label,
      kind,
      sectionKey: layout.section.key,
      left,
      top,
      width,
      lineWidth,
      y,
      blocker: {
        left: left - DECADE_MARKER_CLEARANCE_PX,
        top: top - DECADE_MARKER_CLEARANCE_PX,
        right: left + width + DECADE_MARKER_CLEARANCE_PX,
        bottom: top + DECADE_MARKER_HEIGHT_PX + DECADE_MARKER_CLEARANCE_PX
      }
    }];
  });
});

const dateKeyForCanvasY = (y: number) => {
  const layouts = sectionLayouts.value;
  if (!layouts.length) return nowKey.value;

  const layout = layouts.find((candidate) => y >= candidate.axisTop && y <= candidate.axisBottom)
    ?? (y < layouts[0]!.axisTop ? layouts[0] : layouts.at(-1)!);
  const { topY, bottomY } = sectionAnchorBand(layout);
  const fraction = Math.min(1, Math.max(0, (y - topY) / Math.max(1, bottomY - topY)));
  const startMs = parseDateKeyToUTC(layout.section.startDate).getTime();
  const endMs = parseDateKeyToUTC(layout.section.endDate).getTime();
  const targetMs = endMs - ((endMs - startMs) * fraction);
  return utcDateToDateKey(new Date(targetMs));
};

const viewportDateKey = computed(() => dateKeyForCanvasY(viewportYearProbeY.value));
const viewportYear = computed(() => parseDateKeyToUTC(viewportDateKey.value).getUTCFullYear());

const appHeaderHeightPx = () => (
  Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-header-h')) || 56
);

const settledYearLensAnchorViewportY = () => {
  const headerHeight = appHeaderHeightPx();
  const readableViewportHeight = Math.max(1, viewportHeightPx.value - headerHeight);
  return headerHeight + Math.round(readableViewportHeight * YEAR_LENS_SETTLED_ANCHOR_VIEWPORT_RATIO);
};

const detectionYearLensAnchorViewportY = (canvasTopViewportY: number) => {
  const headerHeight = appHeaderHeightPx();
  const topAnchor = headerHeight + YEAR_LENS_TOP_ANCHOR_OFFSET_PX;
  const settledAnchor = settledYearLensAnchorViewportY();
  const scrollDepth = Math.max(0, headerHeight - canvasTopViewportY);
  const blendProgress = Math.min(1, scrollDepth / YEAR_LENS_ANCHOR_BLEND_DISTANCE_PX);
  return topAnchor + ((settledAnchor - topAnchor) * blendProgress);
};

const scrollTopForYearLensCanvasY = (pageTop: number, y: number) => {
  const headerHeight = appHeaderHeightPx();
  const topAnchor = headerHeight + YEAR_LENS_TOP_ANCHOR_OFFSET_PX;
  const settledAnchor = settledYearLensAnchorViewportY();
  const topProbeY = topAnchor - headerHeight;
  const blendEndProbeY = detectionYearLensAnchorViewportY(headerHeight - YEAR_LENS_ANCHOR_BLEND_DISTANCE_PX)
    - (headerHeight - YEAR_LENS_ANCHOR_BLEND_DISTANCE_PX);

  if (y <= topProbeY) return Math.max(0, pageTop - headerHeight);

  if (y < blendEndProbeY) {
    const anchorTravel = settledAnchor - topAnchor;
    const probeTravelRate = 1 + (anchorTravel / YEAR_LENS_ANCHOR_BLEND_DISTANCE_PX);
    const scrollDepth = (y - topProbeY) / probeTravelRate;
    return Math.max(0, pageTop - headerHeight + scrollDepth);
  }

  return Math.max(0, pageTop + y - settledAnchor);
};

const scrollCanvasYIntoView = (y: number) => {
  if (!import.meta.client) return;
  const el = canvasEl.value;
  if (!el) return;
  const pageTop = window.scrollY + el.getBoundingClientRect().top;
  const targetTop = scrollTopForYearLensCanvasY(pageTop, y);
  window.scrollTo({ top: targetTop, behavior: 'smooth' });
};
const scrollCanvasYToViewportAnchor = (y: number, viewportAnchorY: number) => {
  if (!import.meta.client) return;
  const el = canvasEl.value;
  if (!el) return;
  const pageTop = window.scrollY + el.getBoundingClientRect().top;
  window.scrollTo({
    top: Math.max(0, pageTop + y - viewportAnchorY),
    behavior: 'smooth'
  });
};
const decadeJumpViewportAnchorY = () => {
  const headerHeight = appHeaderHeightPx();
  const actualViewportHeight = Math.max(1, window.innerHeight || viewportHeightPx.value);
  const lowerAnchor = actualViewportHeight - DECADE_JUMP_VIEWPORT_BOTTOM_OFFSET_PX;
  return Math.max(headerHeight + 96, lowerAnchor);
};
const scrollToSectionKey = (sectionKey: string) => {
  const marker = decadeMarkerLayouts.value.find((candidate) => candidate.sectionKey === sectionKey);
  if (marker) scrollCanvasYToViewportAnchor(marker.y, decadeJumpViewportAnchorY());
};
const scrollToDateKey = (dateKey: string) => {
  const layouts = sectionLayouts.value;
  const layout = layouts.find((candidate) => (
    dateKey >= candidate.section.startDate && dateKey <= candidate.section.endDate
  )) ?? layouts.find((candidate) => (
    dateKey >= `${candidate.section.startYear}-01-01` && dateKey <= `${candidate.section.endYear}-12-31`
  ));
  if (!layout) return;

  const { topY, bottomY } = sectionAnchorBand(layout);
  const startMs = parseDateKeyToUTC(layout.section.startDate).getTime();
  const endMs = parseDateKeyToUTC(layout.section.endDate).getTime();
  const targetMs = Math.min(endMs, Math.max(startMs, parseDateKeyToUTC(dateKey).getTime()));
  const span = Math.max(1, endMs - startMs);
  const fractionFromEnd = Math.min(1, Math.max(0, (endMs - targetMs) / span));
  scrollCanvasYIntoView(topY + (fractionFromEnd * Math.max(1, bottomY - topY)));
};

defineExpose({
  scrollToDateKey,
  scrollToSectionKey
});

const phaseMarkerDateLabel = (phase: StoryPhase | string) => {
  const startDate = typeof phase === 'string' ? phase : phase.startDate;
  const endDate = typeof phase === 'string' ? phase : phase.endDate;
  const metadata = typeof phase === 'string' ? {} : phase;
  const effectiveEndDate = endDate ?? nowKey.value;
  const durationIsExact = typeof phase === 'string'
    || (isExactStoryAnniversary({ precision: phase.startDatePrecision })
      && (!phase.endDate || isExactStoryAnniversary({ precision: phase.endDatePrecision })));
  const durationLabel = durationIsExact ? formatStoryPhaseDurationLabel(startDate, effectiveEndDate) : '';
  return durationLabel === '<1M'
    ? formatStoryPhaseRangeLabel(startDate, endDate, metadata)
    : [formatStoryPhaseRangeLabel(startDate, endDate, metadata), durationLabel].filter(Boolean).join(' | ');
};
const phaseMarkerAvailableWidth = (side: 'left' | 'right') => side === 'left'
  ? leftCardMaxLeftPx(0) - phaseMarkerMinLeftPx.value
  : storyFieldRightPx.value - rightCardMinLeftPx();
const phaseMarkerTitleDrivenWidth = (phase: StoryPhase) => (
  Math.ceil((phase.title.trim().length * PHASE_MARKER_TITLE_CHAR_WIDTH_PX) + PHASE_MARKER_TITLE_CHROME_WIDTH_PX)
);
const phaseMarkerDateDrivenWidth = (phase: StoryPhase) => (
  Math.ceil((phaseMarkerDateLabel(phase).length * PHASE_MARKER_DATE_CHAR_WIDTH_PX) + PHASE_MARKER_DATE_CHROME_WIDTH_PX)
);
const phaseMarkerWrappedTitleWidth = (phase: StoryPhase, availableWidth: number) => Math.max(
  Math.min(PHASE_MARKER_TITLE_MIN_WIDTH_PX, availableWidth),
  Math.min(
    PHASE_MARKER_TEXT_MAX_WIDTH_PX,
    Math.max(
      Math.min(PHASE_MARKER_TITLE_MAX_WIDTH_PX, phaseMarkerTitleDrivenWidth(phase)),
      phaseMarkerDateDrivenWidth(phase)
    ),
    availableWidth
  )
);
const phaseMarkerTextChromeHeight = (phase: StoryPhase, cardWidth: number) => {
  const titleWidth = Math.max(80, cardWidth - PHASE_MARKER_TITLE_CHROME_WIDTH_PX);
  const charsPerLine = Math.max(8, Math.floor(titleWidth / PHASE_MARKER_TITLE_CHAR_WIDTH_PX));
  const titleLines = Math.max(1, Math.ceil(phase.title.trim().length / charsPerLine));
  return PHASE_MARKER_TEXT_CHROME_HEIGHT_PX + ((titleLines - 1) * PHASE_MARKER_TITLE_LINE_HEIGHT_PX);
};
const phaseMarkerWidthForSide = (phase: StoryPhase, side: 'left' | 'right') => {
  const availableWidth = Math.max(1, Math.floor(phaseMarkerAvailableWidth(side)));
  const mediaItems = phaseMediaItems(phase);
  if (mediaItems.length > 0) {
    const maxWidth = Math.min(PHASE_MARKER_MEDIA_MAX_WIDTH_PX, eventCardWidthPx.value, availableWidth);
    return storyMediaCardWidth(mediaItems, maxWidth, STORY_MEDIA_CARD_MIN_WIDTH_PX);
  }

  return phaseMarkerWrappedTitleWidth(phase, availableWidth);
};
const eventCardElementById = new Map<string, HTMLElement>();
const eventCardHeightById = shallowReactive<Record<string, number>>({});
const phaseMarkerElementById = new Map<string, HTMLElement>();
const phaseMarkerHeightById = shallowReactive<Record<string, number>>({});
const eventMediaStripStateById = shallowReactive<Record<string, { index: number }>>({});
const expandedEventDescriptionIds = ref<Set<string>>(new Set());
const expandedPhaseDescriptionIds = ref<Set<string>>(new Set());
const mediaControlStyle = {
  background: 'var(--story-event-media-control-bg)',
  color: 'var(--story-event-media-control-fg)',
  boxShadow: 'var(--story-event-media-control-shadow)'
};
const mediaCounterStyle = {
  background: 'var(--story-event-media-control-bg)',
  color: 'var(--story-event-media-control-fg)',
  border: 'none',
  boxShadow: 'none'
};
const transitioningMediaStripId = ref<string | null>(null);
let mediaStripTransitionTimer: ReturnType<typeof setTimeout> | null = null;
let eventCardResizeObserver: ResizeObserver | null = null;
let phaseMarkerResizeObserver: ResizeObserver | null = null;

const sectionAnchorBand = (layout: SectionLayout) => {
  const topY = layout.axisTop;
  const bottomY = Math.max(topY + MIN_SECTION_ANCHOR_SPAN, layout.axisBottom);
  return { topY, bottomY };
};

const eventTargetYOnSpine = (entry: EventTimelineEntry) => {
  const sectionLayout = sectionLayoutByKey.value.get(entry.sectionKey);
  if (!sectionLayout) return entry.centerY;
  const { topY, bottomY } = sectionAnchorBand(sectionLayout);
  return Math.round(topY + (dateFractionWithinSection(sectionLayout.section, entry.dateKey) * (bottomY - topY)));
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

const ribbonVisibleDateRanges = computed<StoryRibbonVisibleDateRange[]>(() => {
  const newestLayout = sectionLayouts.value[0];
  const oldestLayout = sectionLayouts.value.at(-1);
  if (!newestLayout || !oldestLayout) return [];
  const topBand = sectionAnchorBand(newestLayout);
  const bottomBand = sectionAnchorBand(oldestLayout);
  return [{
    id: 'visible-full-story',
    startDate: oldestLayout.section.startDate,
    endDate: newestLayout.section.endDate,
    topY: topBand.topY,
    bottomY: bottomBand.bottomY,
    clipTopY: topBand.topY,
    clipBottomY: bottomBand.bottomY
  }];
});

const ribbonModel = computed(() => {
  return buildStoryRibbonModel({
    birthDate: props.birthDate,
    todayDate: nowKey.value,
    phases: routedPhases.value,
    anchors: ribbonAnchors.value,
    visibleDateRanges: ribbonVisibleDateRanges.value,
    centerX: centerlineX.value
  });
});

const updateCanvasMetrics = () => {
  const el = canvasEl.value;
  if (!el) return;
  if (import.meta.client) {
    viewportHeightPx.value = Math.max(640, window.innerHeight || viewportHeightPx.value);
  }
  const rect = el.getBoundingClientRect();
  canvasViewportLeftPx.value = Math.round(rect.left);
  canvasViewportTopPx.value = Math.round(rect.top);
  const styles = window.getComputedStyle(el);
  const paddingLeft = Number.parseFloat(styles.paddingLeft) || 0;
  const paddingRight = Number.parseFloat(styles.paddingRight) || 0;
  canvasPaddingLeftPx.value = Math.round(paddingLeft);
  canvasPaddingRightPx.value = Math.round(paddingRight);
  canvasWidth.value = Math.max(320, Math.floor(el.clientWidth - paddingLeft - paddingRight));
  canvasMetricsReady.value = true;
};

const updateViewportProbe = () => {
  const el = canvasEl.value;
  if (!el || !import.meta.client) return;
  const rect = el.getBoundingClientRect();
  const y = detectionYearLensAnchorViewportY(rect.top) - rect.top;
  viewportYearProbeY.value = Math.min(Math.max(0, y), Math.max(0, canvasHeight.value));
  canvasViewportLeftPx.value = Math.round(rect.left);
  canvasViewportTopPx.value = Math.round(rect.top);
};

const ribbonSvgHeight = computed(() => Math.max(canvasHeight.value, 1));
const canvasCoordinatePlaneStyle = computed(() => ({
  left: `${canvasPaddingLeftPx.value}px`,
  right: `${canvasPaddingRightPx.value}px`,
  top: `${CANVAS_CONTENT_TOP_PX}px`,
  height: `${ribbonSvgHeight.value}px`
}));
const emptyStoryBlurStyle = computed(() => {
  const capBleedPx = Math.ceil(STORY_RIBBON_BAND_THICKNESS_PX / 2) + 2;
  return {
    top: `${-capBleedPx}px`,
    height: `${ribbonSvgHeight.value + (capBleedPx * 2)}px`
  };
});
const emptyStoryPanelStyle = computed(() => {
  const panelWidth = Math.min(EMPTY_STORY_PANEL_WIDTH_PX, Math.max(240, storyFieldWidthPx.value - 32));
  const top = Math.max(40, Math.min(Math.round(viewportHeightPx.value * 0.18), Math.round(canvasHeight.value * 0.22)));
  return {
    left: `${Math.round(centerlineX.value - (panelWidth / 2))}px`,
    top: `${top}px`,
    width: `${panelWidth}px`
  };
});

onMounted(() => {
  updateCanvasMetrics();
  updateViewportProbe();
  if (!import.meta.client || typeof ResizeObserver === 'undefined') return;
  let probeFrame: number | null = null;
  const scheduleViewportProbe = () => {
    if (probeFrame != null) return;
    probeFrame = window.requestAnimationFrame(() => {
      probeFrame = null;
      updateViewportProbe();
    });
  };
  const handleWindowResize = () => {
    updateCanvasMetrics();
    scheduleViewportProbe();
  };
  window.addEventListener('scroll', scheduleViewportProbe, { passive: true });
  window.addEventListener('resize', handleWindowResize);
  const el = canvasEl.value;
  if (el) {
    const observer = new ResizeObserver(() => {
      updateCanvasMetrics();
      scheduleViewportProbe();
    });
    observer.observe(el);
    onBeforeUnmount(() => {
      if (probeFrame != null) window.cancelAnimationFrame(probeFrame);
      observer.disconnect();
      window.removeEventListener('scroll', scheduleViewportProbe);
      window.removeEventListener('resize', handleWindowResize);
    });
  }

  eventCardResizeObserver = new ResizeObserver((entries) => {
    entries.forEach((entry) => {
      const target = entry.target as HTMLElement;
      const eventId = target.dataset.storyEventId;
      if (!eventId) return;
      const nextHeight = Math.ceil(entry.contentRect.height);
      if (eventCardHeightById[eventId] !== nextHeight) {
        eventCardHeightById[eventId] = nextHeight;
      }
    });
  });

  eventCardElementById.forEach((cardEl) => eventCardResizeObserver?.observe(cardEl));
  phaseMarkerResizeObserver = new ResizeObserver((entries) => {
    entries.forEach((entry) => {
      const target = entry.target as HTMLElement;
      const phaseId = target.dataset.storyPhaseId;
      if (!phaseId) return;
      const nextHeight = Math.ceil(entry.contentRect.height);
      if (phaseMarkerHeightById[phaseId] !== nextHeight) {
        phaseMarkerHeightById[phaseId] = nextHeight;
      }
    });
  });

  phaseMarkerElementById.forEach((cardEl) => phaseMarkerResizeObserver?.observe(cardEl));
  onBeforeUnmount(() => {
    eventCardResizeObserver?.disconnect();
    phaseMarkerResizeObserver?.disconnect();
  });
});

const eventCardSide = (eventId: string) => ((eventOrderById.value.get(eventId) ?? 0) % 2 === 0 ? 'left' : 'right');
const eventCardHeightPx = (event: StoryEvent) => eventCardHeightById[event.id] ?? eventPreviewPlan(event).estimatedCardHeight;
const setEventCardRef = (eventId: string, el: Element | null) => {
  const existing = eventCardElementById.get(eventId);
  if (existing && existing !== el) {
    eventCardResizeObserver?.unobserve(existing);
    eventCardElementById.delete(eventId);
  }
  if (!(el instanceof HTMLElement)) return;
  el.dataset.storyEventId = eventId;
  eventCardElementById.set(eventId, el);
  const nextHeight = Math.ceil(el.getBoundingClientRect().height);
  if (eventCardHeightById[eventId] !== nextHeight) {
    eventCardHeightById[eventId] = nextHeight;
  }
  eventCardResizeObserver?.observe(el);
};
const setPhaseMarkerRef = (phaseId: string, el: Element | null) => {
  const existing = phaseMarkerElementById.get(phaseId);
  if (existing && existing !== el) {
    phaseMarkerResizeObserver?.unobserve(existing);
    phaseMarkerElementById.delete(phaseId);
  }
  if (!(el instanceof HTMLElement)) return;
  el.dataset.storyPhaseId = phaseId;
  phaseMarkerElementById.set(phaseId, el);
  const nextHeight = Math.ceil(el.getBoundingClientRect().height);
  if (phaseMarkerHeightById[phaseId] !== nextHeight) {
    phaseMarkerHeightById[phaseId] = nextHeight;
  }
  phaseMarkerResizeObserver?.observe(el);
};
const mediaStripIndex = (stripId: string, totalCount: number) => {
  if (totalCount <= 0) return 0;
  return clampNumber(eventMediaStripStateById[stripId]?.index ?? 0, 0, totalCount - 1);
};
const setMediaStripIndex = (stripId: string, nextIndex: number, totalCount: number) => {
  const index = mediaStripIndex(stripId, totalCount);
  const clampedNextIndex = clampNumber(nextIndex, 0, Math.max(0, totalCount - 1));
  if (index === clampedNextIndex) return;
  eventMediaStripStateById[stripId] = { index: clampedNextIndex };
};
const eventMediaBleedUrl = (layout: EventCardLayout) => eventMediaUrl(layout.previewPlan.mediaItems[0]);
const scrollMediaStrip = (strip: MediaStripModel, direction: 'previous' | 'next') => {
  const totalCount = strip.mediaItems.length;
  if (totalCount <= 1) return;
  const currentIndex = mediaStripIndex(strip.id, totalCount);
  const nextIndex = direction === 'next'
    ? (currentIndex >= totalCount - 1 ? 0 : currentIndex + 1)
    : clampNumber(currentIndex - 1, 0, totalCount - 1);
  if (nextIndex === currentIndex) return;

  transitioningMediaStripId.value = strip.id;
  if (mediaStripTransitionTimer) clearTimeout(mediaStripTransitionTimer);
  mediaStripTransitionTimer = setTimeout(() => {
    transitioningMediaStripId.value = null;
    mediaStripTransitionTimer = null;
  }, 340);
  setMediaStripIndex(strip.id, nextIndex, totalCount);
};
const mediaStripTransitionClass = (stripId: string) => (
  transitioningMediaStripId.value === stripId
    ? 'transition-transform duration-300 ease-out'
    : ''
);
onBeforeUnmount(() => {
  if (mediaStripTransitionTimer) clearTimeout(mediaStripTransitionTimer);
});
const eventMediaStripModel = (layout: EventCardLayout): MediaStripModel => ({
  id: `event:${layout.entry.event.id}`,
  cardWidth: layout.cardWidth,
  mediaHeight: layout.previewPlan.mediaHeight,
  mediaItems: layout.previewPlan.mediaItems,
  stripStyle: layout.previewPlan.stripStyle
});
const phaseMediaStripModel = (marker: PhaseStartMarkerLayout): MediaStripModel => ({
  id: `phase:${marker.phase.id}`,
  cardWidth: marker.cardWidth,
  mediaHeight: marker.previewPlan.mediaHeight,
  mediaItems: marker.previewPlan.mediaItems,
  stripStyle: marker.previewPlan.stripStyle
});
const eventMediaStripIndex = (eventId: string, totalCount: number) => mediaStripIndex(`event:${eventId}`, totalCount);
const scrollEventMedia = (eventId: string, direction: 'previous' | 'next') => {
  const layout = eventCardLayouts.value.find((item) => item.entry.event.id === eventId);
  if (!layout) return;
  scrollMediaStrip(eventMediaStripModel(layout), direction);
};
const markerHoveredPhaseId = ref<string | null>(null);
const pathHoveredPhaseId = ref<string | null>(null);
const highlightedPhaseId = computed(() => markerHoveredPhaseId.value ?? pathHoveredPhaseId.value ?? props.hoveredPhaseId);
const hoveredEventId = ref<string | null>(null);
const phaseStartAnchorById = computed(() => {
  return new Map((ribbonModel.value.phaseStartAnchors ?? []).map((anchor) => [anchor.phaseId, anchor]));
});
const phaseMarkerMinLeftPx = computed(() => storyFieldLeftPx.value);
const storyCardCandidateTops = (args: {
  desiredTop: number;
  cardHeight: number;
  minTop: number;
  maxTop: number;
  blockers: LayoutRect[];
  clearancePx: number;
}) => {
  const values = new Set<number>();
  const add = (value: number) => values.add(Math.round(clampNumber(value, args.minTop, args.maxTop)));

  [
    0,
    -PHASE_MARKER_STACK_STEP_PX,
    PHASE_MARKER_STACK_STEP_PX,
    -PHASE_MARKER_VERTICAL_CLUSTER_PX,
    PHASE_MARKER_VERTICAL_CLUSTER_PX,
    -PHASE_MARKER_VERTICAL_CLUSTER_PX * 1.5,
    PHASE_MARKER_VERTICAL_CLUSTER_PX * 1.5,
    -PHASE_MARKER_VERTICAL_CLUSTER_PX * 2,
    PHASE_MARKER_VERTICAL_CLUSTER_PX * 2,
    -PHASE_MARKER_VERTICAL_CLUSTER_PX * 3,
    PHASE_MARKER_VERTICAL_CLUSTER_PX * 3
  ].forEach((offset) => add(args.desiredTop + offset));

  args.blockers.forEach((blocker) => {
    add(blocker.top - args.clearancePx - args.cardHeight);
    add(blocker.bottom + args.clearancePx);
  });

  if (args.desiredTop < args.minTop) return [...values].sort((left, right) => left - right);
  return [...values].sort((left, right) => Math.abs(left - args.desiredTop) - Math.abs(right - args.desiredTop));
};
const phaseConnectorSide = (anchor: StoryRibbonPhaseStartAnchor): 'left' | 'right' => {
  // The inward connector point can pass through a transition curve, so it may
  // sit on the opposite side of the lane start. The routing model's
  // connectorSide is derived from the actual phase start offset and is the
  // invariant we need for no-crossing marker connectors.
  return anchor.connectorSide;
};
const oppositeStoryCardSide = (side: StoryCardPlacementSide): StoryCardPlacementSide => side === 'left' ? 'right' : 'left';
const phaseMarkerSideOptions = (anchor: StoryRibbonPhaseStartAnchor): StoryCardPlacementSide[] => {
  const preferredSide = phaseConnectorSide(anchor);
  const branchOffset = Math.abs(anchor.connectorTargetX - centerlineX.value);
  const isOuterLaneStart = branchOffset >= STORY_RIBBON_BAND_THICKNESS_PX * 0.45;
  return isOuterLaneStart ? [preferredSide] : [preferredSide, oppositeStoryCardSide(preferredSide)];
};
const phaseMediaItems = (phase: StoryPhase | null | undefined) => {
  return Array.isArray(phase?.media) ? phase.media.filter((media) => eventMediaUrl(media)) : [];
};
const buildPhasePreviewPlan = (
  phase: StoryPhase,
  cardWidth: number,
  mediaWidthBasis = cardWidth
): PhaseMediaPreviewPlan => {
  const maxCardHeight = eventCardMaxHeightPx();
  const mediaItems = phaseMediaItems(phase);
  const textChromeHeight = phaseMarkerTextChromeHeight(phase, cardWidth);
  if (!mediaItems.length) {
    const descriptionLines = phaseDescriptionLinesForPlan(phase, 0, maxCardHeight, cardWidth);
    const isExpanded = phaseDescriptionExpanded(phase.id);
    return {
      maxCardHeight,
      estimatedCardHeight: textChromeHeight
        + (descriptionLines > 0
          ? EVENT_CARD_DESC_DIVIDER_HEIGHT_PX
            + (descriptionLines * EVENT_CARD_DESC_LINE_HEIGHT_PX)
            + (isExpanded ? EVENT_DESCRIPTION_EXPAND_CONTROL_HEIGHT_PX : 0)
          : 0),
      mediaHeight: 0,
      stripStyle: {},
      mediaItems: [],
      descriptionLines
    };
  }

  const mediaHeight = storyMediaStripHeightPx(mediaWidthBasis);
  const descriptionLines = phaseDescriptionLinesForPlan(phase, mediaHeight, maxCardHeight, cardWidth);
  const isExpanded = phaseDescriptionExpanded(phase.id);
  return {
    maxCardHeight,
    estimatedCardHeight: textChromeHeight
      + mediaHeight
      + (descriptionLines > 0
        ? EVENT_CARD_DESC_DIVIDER_HEIGHT_PX
          + (descriptionLines * EVENT_CARD_DESC_LINE_HEIGHT_PX)
          + (isExpanded ? EVENT_DESCRIPTION_EXPAND_CONTROL_HEIGHT_PX : 0)
        : 0),
    mediaHeight,
    stripStyle: {
      gap: `${EVENT_MEDIA_STRIP_GAP_PX}px`
    },
    mediaItems,
    descriptionLines
  };
};
const storyCardLeftForSide = (side: StoryCardPlacementSide, width: number) => {
  if (side === 'left') return Math.max(phaseMarkerMinLeftPx.value, leftCardMaxLeftPx(width));
  return rightCardMinLeftPx();
};
const storyCardRect = (args: {
  cardLeft: number;
  cardTop: number;
  cardWidth: number;
  cardHeight: number;
  clearancePx: number;
}): LayoutRect => ({
  left: args.cardLeft - args.clearancePx,
  top: args.cardTop - args.clearancePx,
  right: args.cardLeft + args.cardWidth + args.clearancePx,
  bottom: args.cardTop + args.cardHeight + args.clearancePx
});
const storyCardRectSide = (rect: LayoutRect): StoryCardPlacementSide => {
  const rectCenterX = (rect.left + rect.right) / 2;
  return rectCenterX < centerlineX.value ? 'left' : 'right';
};
const phaseMarkerCandidates = computed<Extract<StoryCardPlacementCandidate, { kind: 'phase' }>[]>(() => {
  const markerItems: Array<{
    phase: StoryPhase;
    anchor: StoryRibbonPhaseStartAnchor;
    sectionKey: string;
    sectionLabel: string;
  }> = [];
  const seenPhaseIds = new Set<string>();

  expandedEntries.value.forEach((entry) => {
    const entryPhaseStarts = Array.isArray(entry.phaseStarts) ? entry.phaseStarts : [];
    if (!entryPhaseStarts.length) return;
    entryPhaseStarts.forEach((phase) => {
      const anchor = phaseStartAnchorById.value.get(phase.id);
      if (!anchor) return;
      if (seenPhaseIds.has(phase.id)) return;
      seenPhaseIds.add(phase.id);
      markerItems.push({ phase, anchor, sectionKey: entry.sectionKey, sectionLabel: entry.sectionLabel });
    });
  });

  const orderedItems = markerItems.sort((left, right) => {
    const rankDelta = (phaseStartRankById.value.get(left.phase.id) ?? 0) - (phaseStartRankById.value.get(right.phase.id) ?? 0);
    if (rankDelta !== 0) return rankDelta;
    if (Math.abs(left.anchor.x - right.anchor.x) > 0.01) return left.anchor.x - right.anchor.x;
    return left.phase.title.localeCompare(right.phase.title);
  });
  return orderedItems.map((item) => {
    const phaseSide = phaseConnectorSide(item.anchor);
    const sideOptions = phaseMarkerSideOptions(item.anchor);
    return {
      kind: 'phase' as const,
      id: item.phase.id,
      phase: item.phase,
      anchor: item.anchor,
      sectionKey: item.sectionKey,
      sectionLabel: item.sectionLabel,
      targetY: item.anchor.connectorTargetY,
      preferredSide: phaseSide,
      sideOptions,
      sortRank: phaseStartRankById.value.get(item.phase.id) ?? 0
    };
  });
});
const eventCardCandidates = computed<Extract<StoryCardPlacementCandidate, { kind: 'event' }>[]>(() => {
  return expandedEntries.value
    .filter((entry): entry is EventTimelineEntry => entry.kind === 'event')
    .map((entry) => {
      const preferredSide = eventCardSide(entry.event.id);
      return {
        kind: 'event' as const,
        id: entry.event.id,
        entry,
        targetY: eventTargetYOnSpine(entry),
        preferredSide,
        sideOptions: preferredSide === 'left' ? ['left', 'right'] : ['right', 'left'],
        sectionKey: entry.sectionKey,
        sortRank: eventOrderById.value.get(entry.event.id) ?? 0
      };
    });
});
const storyCardPlacementCandidates = computed<StoryCardPlacementCandidate[]>(() => {
  return [...phaseMarkerCandidates.value, ...eventCardCandidates.value].sort((left, right) => {
    if (Math.abs(left.targetY - right.targetY) > 0.01) return left.targetY - right.targetY;
    if (left.kind !== right.kind) return left.kind === 'phase' ? -1 : 1;
    return left.sortRank - right.sortRank;
  });
});
const storyCardPlacementSize = (
  candidate: StoryCardPlacementCandidate,
  side: StoryCardPlacementSide
) => {
  if (candidate.kind === 'event') {
    const cardWidth = eventCardWidthForEvent(candidate.entry.event);
    return {
      cardWidth,
      cardHeight: eventCardHeightPx(candidate.entry.event),
      previewPlan: null
    };
  }
  const cardWidth = phaseMarkerWidthForSide(candidate.phase, side);
  const mediaWidthBasis = Math.min(
    PHASE_MARKER_MEDIA_MAX_WIDTH_PX,
    eventCardWidthPx.value,
    Math.max(1, Math.floor(phaseMarkerAvailableWidth(side)))
  );
  const previewPlan = buildPhasePreviewPlan(candidate.phase, cardWidth, mediaWidthBasis);
  return {
    cardWidth,
    cardHeight: phaseMarkerHeightById[candidate.phase.id] ?? previewPlan.estimatedCardHeight,
    previewPlan
  };
};
const placeStoryCardCandidate = (
  candidate: StoryCardPlacementCandidate,
  placedRects: LayoutRect[],
  reservedRectCount = 0
): StoryCardPlacementResult | null => {
  const sectionLayout = sectionLayoutByKey.value.get(candidate.sectionKey);
  let best: StoryCardPlacementBest | null = null;

  candidate.sideOptions.forEach((side, sideIndex) => {
    const { cardWidth, cardHeight, previewPlan } = storyCardPlacementSize(candidate, side);
    const clearancePx = candidate.kind === 'phase' ? PHASE_MARKER_CLEARANCE_PX : EVENT_CARD_MARKER_CLEARANCE_PX;
    const cardLeft = storyCardLeftForSide(side, cardWidth);
    const desiredTop = candidate.targetY - (cardHeight / 2);
    const boundaryClearance = candidate.kind === 'phase' ? PHASE_MARKER_BOUNDARY_CLEARANCE_PX : EVENT_CARD_BOUNDARY_CLEARANCE_PX;
    const minTop = (sectionLayout?.bodyTop ?? 0) + boundaryClearance;
    const sectionMaxTop = sectionLayout
      ? sectionLayout.end - boundaryClearance - cardHeight
      : canvasHeight.value - cardHeight - 8;
    const maxTop = Math.max(minTop, sectionMaxTop);
    const blockers = placedRects;
    const placedCardRects = blockers.slice(reservedRectCount);
    const sideGapViolation = Math.max(0, PHASE_MARKER_TITLE_MIN_WIDTH_PX - phaseMarkerAvailableWidth(side));
    const isFlexiblePhaseSide = candidate.kind === 'phase' && candidate.sideOptions.length > 1;
    const nearbySameSideCount = isFlexiblePhaseSide
      ? placedCardRects.filter((blocker) => {
        const blockerCenterY = (blocker.top + blocker.bottom) / 2;
        const nearbyThreshold = Math.max(cardHeight + clearancePx, PHASE_MARKER_VERTICAL_CLUSTER_PX * 2);
        return storyCardRectSide(blocker) === side && Math.abs(blockerCenterY - candidate.targetY) <= nearbyThreshold;
      }).length
      : 0;
    const topCandidates = storyCardCandidateTops({
      desiredTop,
      cardHeight,
      minTop,
      maxTop,
      blockers,
      clearancePx
    });

    topCandidates.forEach((cardTop, topIndex) => {
      const rect = storyCardRect({ cardLeft, cardTop, cardWidth, cardHeight, clearancePx });
      const overlapArea = blockers.reduce((sum, blocker) => sum + rectOverlapArea(rect, blocker), 0);
      const displacement = Math.abs(cardTop - desiredTop);
      const sidePenalty = side === candidate.preferredSide
        ? 0
        : candidate.kind === 'event'
          ? 80
          : isFlexiblePhaseSide
            ? 90
            : 700;
      const displacementPenalty = candidate.kind === 'event'
        ? displacement + (Math.max(0, displacement - 48) * 3)
        : displacement;
      const score = (overlapArea * 100_000)
        + displacementPenalty
        + sidePenalty
        + (nearbySameSideCount * 520)
        + (sideGapViolation * 3_000)
        + (topIndex * 18)
        + (sideIndex * 40);

      if (!best || score < best.score) {
        best = {
          side,
          cardLeft,
          cardTop,
          cardWidth,
          cardHeight,
          previewPlan,
          score,
          rect
        };
      }
    });
  });

  if (!best) return null;
  const selected = best as StoryCardPlacementBest;
  placedRects.push(selected.rect);
  if (candidate.kind === 'event') {
    return {
      kind: 'event',
      id: candidate.id,
      candidate,
      side: selected.side,
      cardLeft: selected.cardLeft,
      cardTop: selected.cardTop,
      cardWidth: selected.cardWidth,
      cardHeight: selected.cardHeight,
      targetY: candidate.targetY
    };
  }
  return {
    kind: 'phase',
    id: candidate.id,
    candidate,
    side: selected.side,
    cardLeft: selected.cardLeft,
    cardTop: selected.cardTop,
    cardWidth: selected.cardWidth,
    cardHeight: selected.cardHeight,
    targetY: candidate.targetY,
    previewPlan: selected.previewPlan ?? buildPhasePreviewPlan(candidate.phase, selected.cardWidth)
  };
};
const storyCardPlacements = computed(() => {
  const placedRects: LayoutRect[] = decadeMarkerLayouts.value.map((marker) => marker.blocker);
  const reservedRectCount = placedRects.length;
  const placements: StoryCardPlacementResult[] = [];
  storyCardPlacementCandidates.value.forEach((candidate) => {
    const placement = placeStoryCardCandidate(candidate, placedRects, reservedRectCount);
    if (placement) placements.push(placement);
  });
  return placements;
});
const eventCardLayouts = computed<EventCardLayout[]>(() => {
  return storyCardPlacements.value
    .filter((placement): placement is Extract<StoryCardPlacementResult, { kind: 'event' }> => placement.kind === 'event')
    .map((placement) => {
      const { entry } = placement.candidate;
      const side = placement.side;
      const cardCenterY = placement.cardTop + (placement.cardHeight / 2);
      const cardEdgeX = side === 'left' ? placement.cardLeft + placement.cardWidth : placement.cardLeft;
      const connectorEndX = centerlineX.value + (
        (side === 'left' ? -1 : 1) * (spineTargetRingRadiusPx.value + EVENT_CONNECTOR_ARROW_GAP_PX)
      );
      const connectorLineEndX = connectorEndX + (
        (side === 'left' ? -1 : 1) * (spineTargetRingOuterRadiusPx.value * 2.25)
      );
      const connectorPath = connectorPathToTarget({
        targetX: connectorLineEndX,
        targetY: placement.targetY,
        cardEdgeX,
        cardMidY: cardCenterY,
        side,
        minInset: 16,
        maxInset: 64
      });
      return {
        entry,
        side,
        cardLeft: placement.cardLeft,
        cardTop: placement.cardTop,
        cardWidth: placement.cardWidth,
        cardHeight: placement.cardHeight,
        previewPlan: eventPreviewPlan(entry.event),
        targetY: placement.targetY,
        cardCenterY,
        connectorPath,
        connectorEndX,
        isDisplaced: Math.abs(cardCenterY - placement.targetY) > 4
      };
    });
});
const phaseMarkerLayouts = computed<PhaseStartMarkerLayout[]>(() => {
  return storyCardPlacements.value
    .filter((placement): placement is Extract<StoryCardPlacementResult, { kind: 'phase' }> => placement.kind === 'phase')
    .map((placement) => {
      const { phase, anchor, sectionLabel } = placement.candidate;
      const cardSideSign = placement.side === 'left' ? -1 : 1;
      const ribbonContactX = anchor.connectorTargetX + (cardSideSign * (STORY_RIBBON_BAND_THICKNESS_PX / 2));
      const cardEdgeX = placement.side === 'left'
        ? placement.cardLeft + placement.cardWidth
        : placement.cardLeft;
      const cardMidY = placement.cardTop + (placement.cardHeight / 2);
      const connectorLineEndX = ribbonContactX + (
        (placement.side === 'left' ? -1 : 1) * (spineTargetRingOuterRadiusPx.value * 2.25)
      );
      const connectorPath = connectorPathToTarget({
        targetX: connectorLineEndX,
        targetY: anchor.connectorTargetY,
        cardEdgeX,
        cardMidY,
        side: placement.side,
        minInset: 14,
        maxInset: 56
      });
      const isConnected = Math.abs(cardMidY - anchor.connectorTargetY) > 4;
      return {
        phase,
        anchor,
        side: placement.side,
        sectionLabel,
        cardLeft: placement.cardLeft,
        cardTop: placement.cardTop,
        cardWidth: placement.cardWidth,
        cardHeight: placement.cardHeight,
        previewPlan: placement.previewPlan,
        targetX: ribbonContactX,
        targetY: anchor.connectorTargetY,
        connectorPath,
        connectorEndX: ribbonContactX,
        isConnected
      };
    });
});
const setMarkerHover = (phaseId: string | null) => {
  markerHoveredPhaseId.value = phaseId;
  emit('hover-phase', phaseId);
};
const eventDateLabel = (event: StoryEvent) => formatStoryDate({
  date: event.eventDate,
  precision: event.eventDatePrecision
});
const phaseMarkerCardStyle = (marker: PhaseStartMarkerLayout) => {
  const color = phaseDisplayColor(marker.phase.id);
  const active = highlightedPhaseId.value === marker.phase.id;
  return {
    left: `${marker.cardLeft}px`,
    top: `${marker.cardTop}px`,
    width: `${marker.cardWidth}px`,
    border: showNeutralCardSurface.value ? '1px solid var(--ui-border)' : 'none',
    background: showCardTint.value ? 'var(--story-event-card-body-bg)' : 'var(--ui-bg-elevated)',
    boxShadow: active
      ? `0 8px 18px color-mix(in srgb, ${color} 8%, transparent)`
      : showNeutralCardSurface.value ? 'var(--story-event-card-shadow)' : 'none',
    color: 'var(--story-phase-marker-text)'
  };
};
const phaseMarkerColorSurfaceStyle = (marker: PhaseStartMarkerLayout) => ({
  background: showCardTint.value ? 'var(--story-event-card-body-bg)' : 'var(--ui-bg-elevated)',
  '--story-event-card-local-divider': showCardTint.value
    ? `color-mix(in srgb, ${phaseDisplayColor(marker.phase.id)} var(--story-category-card-divider-tint), var(--story-event-card-divider))`
    : 'var(--story-event-card-divider)'
});
const phaseMarkerColorOverlayStyle = (marker: PhaseStartMarkerLayout, options: { hoverReactive: boolean } = { hoverReactive: false }) => {
  const active = highlightedPhaseId.value === marker.phase.id;
  return {
    backgroundColor: phaseDisplayColor(marker.phase.id),
    opacity: showCardTint.value ? 'var(--story-category-card-overlay-opacity)' : '0',
    filter: options.hoverReactive && active ? 'var(--story-phase-hover-filter)' : undefined
  };
};
const eventCardTextSurfaceStyle = (event: StoryEvent) => {
  if (!event.categoryId || !showCardTint.value) {
    return {
      background: showCardTint.value ? 'var(--story-event-card-body-bg)' : 'var(--ui-bg-elevated)',
      '--story-event-card-local-title': 'var(--story-event-card-title)',
      '--story-event-card-local-muted': 'var(--story-event-card-muted)',
      '--story-event-card-local-kicker': 'var(--story-event-card-kicker)',
      '--story-event-card-local-divider': 'var(--story-event-card-divider)'
    };
  }
  const categoryColorKey = storyCategoryColorKey(storyCategories.value, event.categoryId, 'neutral');
  const categoryColor = phaseColor(categoryColorKey);
  return {
    background: `color-mix(in srgb, ${categoryColor} var(--story-category-card-tint), var(--story-event-card-body-bg))`,
    '--story-event-card-local-title': 'var(--story-event-card-title)',
    '--story-event-card-local-muted': 'var(--story-event-card-muted)',
    '--story-event-card-local-kicker': 'var(--story-event-card-kicker)',
    '--story-event-card-local-divider': `color-mix(in srgb, ${categoryColor} var(--story-category-card-divider-tint), var(--story-event-card-divider))`
  };
};
const eventCategoryColor = (event: StoryEvent) => {
  if (!event.categoryId) return null;
  return phaseColor(storyCategoryColorKey(storyCategories.value, event.categoryId, 'neutral'));
};
const eventTargetMarkerStyle = (event: StoryEvent) => ({
  fill: 'var(--ui-bg)',
  stroke: eventCategoryColor(event) ?? 'var(--story-event-target-fill)'
});
const eventCardShellStyle = (eventId: string) => {
  const hovered = hoveredEventId.value === eventId;
  return {
    border: showNeutralCardSurface.value ? '1px solid var(--ui-border)' : 'none',
    boxShadow: hovered
      ? '0 0 0 1px var(--story-event-card-border-hover), var(--story-event-card-shadow)'
      : 'var(--story-event-card-shadow)'
  };
};
const eventHasDescription = (event: StoryEvent) => showEventDescriptions.value && Boolean(event.description?.trim());
const eventDescriptionExpanded = (eventId: string) => expandedEventDescriptionIds.value.has(eventId);
const setEventDescriptionExpanded = (eventId: string, expanded: boolean) => {
  const next = new Set(expandedEventDescriptionIds.value);
  if (expanded) next.add(eventId);
  else next.delete(eventId);
  expandedEventDescriptionIds.value = next;
};
const phaseHasDescription = (phase: StoryPhase) => showPhaseDescriptions.value && Boolean(phase.description?.trim());
const phaseDescriptionExpanded = (phaseId: string) => expandedPhaseDescriptionIds.value.has(phaseId);
const setPhaseDescriptionExpanded = (phaseId: string, expanded: boolean) => {
  const next = new Set(expandedPhaseDescriptionIds.value);
  if (expanded) next.add(phaseId);
  else next.delete(phaseId);
  expandedPhaseDescriptionIds.value = next;
};
const estimateTextLines = (text: string, widthPx: number, charWidthPx: number) => {
  const normalized = text.trim();
  if (!normalized) return 0;
  const charsPerLine = Math.max(8, Math.floor(widthPx / charWidthPx));
  const paragraphs = normalized.split(/\n+/).filter(Boolean);
  return Math.max(1, paragraphs.reduce((sum, paragraph) => {
    return sum + Math.max(1, Math.ceil(paragraph.trim().length / charsPerLine));
  }, 0));
};
const eventTitleLinesForWidth = (event: StoryEvent, cardWidth: number) => {
  const titleWidth = Math.max(
    90,
    cardWidth - EVENT_CARD_TEXT_HORIZONTAL_CHROME_PX - EVENT_CARD_DATE_WIDTH_PX
  );
  return estimateTextLines(event.title, titleWidth, EVENT_CARD_TITLE_CHAR_WIDTH_PX);
};
const storyMediaStripHeightPx = (cardWidth: number) => {
  const maxCardHeight = eventCardMaxHeightPx();
  const mediaBudget = Math.max(
    EVENT_CARD_MIN_MEDIA_HEIGHT_PX,
    maxCardHeight - EVENT_CARD_TEXT_CHROME_HEIGHT_PX - EVENT_CARD_DESC_DIVIDER_HEIGHT_PX
  );
  return clampNumber(cardWidth * 0.46, EVENT_CARD_MIN_MEDIA_HEIGHT_PX, Math.min(320, mediaBudget));
};
const eventMediaUrl = (media: StoryEventMediaItem | null | undefined) => {
  const candidate = media?.thumbUrl || media?.originalUrl;
  return typeof candidate === 'string' && candidate.length > 0 ? candidate : null;
};
const eventMediaItems = (event: StoryEvent | null | undefined) => Array.isArray(event?.media) ? event.media : [];
const eventMediaAspectRatio = (media: StoryEventMediaItem) => {
  if (typeof media.aspectRatio === 'number' && Number.isFinite(media.aspectRatio) && media.aspectRatio > 0) {
    return media.aspectRatio;
  }
  if (
    typeof media.width === 'number'
    && typeof media.height === 'number'
    && media.width > 0
    && media.height > 0
  ) {
    return media.width / media.height;
  }
  return 1.18;
};
const storyMediaCardWidth = (
  mediaItems: StoryEventMediaItem[],
  maxWidth: number,
  minWidth: number
) => {
  const safeMaxWidth = Math.max(1, Math.floor(maxWidth));
  if (!mediaItems.length) return safeMaxWidth;

  const mediaHeight = storyMediaStripHeightPx(safeMaxWidth);
  const itemHeight = Math.max(86, mediaHeight - EVENT_MEDIA_STRIP_VERTICAL_PADDING_PX);
  const contentWidth = mediaItems.reduce((sum, media, index) => {
    const itemWidth = Math.max(1, Math.round(itemHeight * eventMediaAspectRatio(media)));
    return sum + itemWidth + (index > 0 ? EVENT_MEDIA_STRIP_GAP_PX : 0);
  }, 0);
  const preferredWidth = Math.ceil(contentWidth + EVENT_MEDIA_STRIP_HORIZONTAL_PADDING_PX);
  const safeMinWidth = Math.min(minWidth, safeMaxWidth);
  return clampNumber(preferredWidth, safeMinWidth, safeMaxWidth);
};
const eventMediaCardMinWidth = (event: StoryEvent) => {
  const title = event.title?.trim() ?? '';
  const dateLabelText = eventDateLabel(event);
  const titleAndDateWidth = Math.ceil(
    (title.length * EVENT_CARD_TITLE_CHAR_WIDTH_PX)
    + (dateLabelText.length * 7.5)
    + EVENT_CARD_TEXT_HORIZONTAL_CHROME_PX
    + 24 // gap and dot indicator
  );

  if (!eventHasDescription(event)) {
    return clampNumber(titleAndDateWidth, STORY_MEDIA_CARD_MIN_WIDTH_PX, 360);
  }
  const description = event.description?.trim() ?? '';

  const narrowDescriptionWidth = Math.max(
    1,
    STORY_MEDIA_CARD_MIN_WIDTH_PX - EVENT_CARD_TEXT_HORIZONTAL_CHROME_PX
  );
  const narrowLineCount = estimateTextLines(
    description,
    narrowDescriptionWidth,
    EVENT_CARD_DESCRIPTION_CHAR_WIDTH_PX
  );
  const descMinWidth = narrowLineCount > STORY_MEDIA_CARD_LONG_DESCRIPTION_LINE_THRESHOLD
    ? STORY_MEDIA_CARD_LONG_DESCRIPTION_MIN_WIDTH_PX
    : STORY_MEDIA_CARD_MIN_WIDTH_PX;

  return clampNumber(Math.max(titleAndDateWidth, descMinWidth), STORY_MEDIA_CARD_MIN_WIDTH_PX, 380);
};
const eventCardWidthForEvent = (event: StoryEvent) => {
  const mediaItems = eventMediaItems(event).filter((media) => eventMediaUrl(media));
  if (!mediaItems.length) return eventCardWidthPx.value;
  return storyMediaCardWidth(mediaItems, eventCardWidthPx.value, eventMediaCardMinWidth(event));
};
const eventDescriptionLineCount = (event: StoryEvent, cardWidth: number) => {
  if (!eventHasDescription(event)) return 0;
  return estimateTextLines(
    event.description ?? '',
    Math.max(1, cardWidth - EVENT_CARD_TEXT_HORIZONTAL_CHROME_PX),
    EVENT_CARD_DESCRIPTION_CHAR_WIDTH_PX
  );
};
const eventDescriptionCollapsedLinesForPlan = (event: StoryEvent, mediaHeight: number, maxCardHeight: number) => {
  if (!eventHasDescription(event)) return 0;
  const available = maxCardHeight - EVENT_CARD_TEXT_CHROME_HEIGHT_PX - mediaHeight - EVENT_CARD_DESC_DIVIDER_HEIGHT_PX;
  const hasMedia = eventMediaItems(event).length > 0;
  const maxLines = hasMedia ? 3 : 5;
  const minLines = hasMedia ? EVENT_CARD_MEDIA_MIN_DESCRIPTION_LINES : EVENT_CARD_TEXT_ONLY_MIN_DESCRIPTION_LINES;
  return clampNumber(Math.floor(available / EVENT_CARD_DESC_LINE_HEIGHT_PX), minLines, maxLines);
};
const eventDescriptionLinesForPlan = (
  event: StoryEvent,
  mediaHeight: number,
  maxCardHeight: number,
  cardWidth: number,
  options: { forceCollapsed?: boolean } = {}
) => {
  if (!options.forceCollapsed && eventDescriptionExpanded(event.id)) return eventDescriptionLineCount(event, cardWidth);
  return eventDescriptionCollapsedLinesForPlan(event, mediaHeight, maxCardHeight);
};
const eventDescriptionCanExpand = (layout: EventCardLayout) => {
  const event = layout.entry.event;
  if (!eventHasDescription(event)) return false;
  const collapsedLines = eventDescriptionCollapsedLinesForPlan(event, layout.previewPlan.mediaHeight, layout.previewPlan.maxCardHeight);
  return eventDescriptionExpanded(event.id) || eventDescriptionLineCount(event, layout.cardWidth) > collapsedLines;
};
const eventDescriptionStyle = (layout: EventCardLayout): CSSProperties => {
  if (eventDescriptionExpanded(layout.entry.event.id)) return {};
  return {
    display: '-webkit-box',
    WebkitLineClamp: String(layout.previewPlan.descriptionLines),
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden'
  };
};
const phaseDescriptionLineCount = (phase: StoryPhase, cardWidth: number) => {
  if (!phaseHasDescription(phase)) return 0;
  return estimateTextLines(
    phase.description ?? '',
    Math.max(1, cardWidth - EVENT_CARD_TEXT_HORIZONTAL_CHROME_PX),
    EVENT_CARD_DESCRIPTION_CHAR_WIDTH_PX
  );
};
const phaseDescriptionCollapsedLinesForPlan = (
  phase: StoryPhase,
  mediaHeight: number,
  maxCardHeight: number,
  cardWidth: number
) => {
  if (!phaseHasDescription(phase)) return 0;
  const headerHeight = phaseMarkerTextChromeHeight(phase, cardWidth);
  const available = maxCardHeight - headerHeight - mediaHeight - EVENT_CARD_DESC_DIVIDER_HEIGHT_PX;
  const hasMedia = phaseMediaItems(phase).length > 0;
  const maxLines = hasMedia ? 3 : 4;
  const minLines = hasMedia ? 1 : 2;
  return clampNumber(Math.floor(available / EVENT_CARD_DESC_LINE_HEIGHT_PX), minLines, maxLines);
};
const phaseDescriptionLinesForPlan = (
  phase: StoryPhase,
  mediaHeight: number,
  maxCardHeight: number,
  cardWidth: number
) => {
  if (phaseDescriptionExpanded(phase.id)) return phaseDescriptionLineCount(phase, cardWidth);
  return phaseDescriptionCollapsedLinesForPlan(phase, mediaHeight, maxCardHeight, cardWidth);
};
const phaseDescriptionCanExpand = (marker: PhaseStartMarkerLayout) => {
  if (!phaseHasDescription(marker.phase)) return false;
  const collapsedLines = phaseDescriptionCollapsedLinesForPlan(
    marker.phase,
    marker.previewPlan.mediaHeight,
    marker.previewPlan.maxCardHeight,
    marker.cardWidth
  );
  return phaseDescriptionExpanded(marker.phase.id) || phaseDescriptionLineCount(marker.phase, marker.cardWidth) > collapsedLines;
};
const phaseDescriptionStyle = (marker: PhaseStartMarkerLayout): CSSProperties => {
  if (phaseDescriptionExpanded(marker.phase.id)) return {};
  return {
    display: '-webkit-box',
    WebkitLineClamp: String(marker.previewPlan.descriptionLines),
    WebkitBoxOrient: 'vertical',
    overflow: 'hidden'
  };
};
const buildEventPreviewPlan = (
  event: StoryEvent,
  cardWidth: number,
  mediaWidthBasis = cardWidth,
  options: { forceCollapsed?: boolean } = {}
): EventMediaPreviewPlan => {
  const maxCardHeight = eventCardMaxHeightPx();
  const allMediaItems = eventMediaItems(event);
  const mediaItems = allMediaItems.filter((media) => eventMediaUrl(media));
  const titleLines = eventTitleLinesForWidth(event, cardWidth);
  const titleExtraHeight = Math.max(0, titleLines - 1) * EVENT_CARD_TITLE_LINE_HEIGHT_PX;
  if (!mediaItems.length) {
    const descriptionLines = eventDescriptionLinesForPlan(event, 0, maxCardHeight, cardWidth, options);
    const isExpanded = !options.forceCollapsed && eventDescriptionExpanded(event.id);
    return {
      maxCardHeight,
      estimatedCardHeight: EVENT_CARD_TEXT_CHROME_HEIGHT_PX
        + titleExtraHeight
        + (descriptionLines > 0
          ? EVENT_CARD_DESC_DIVIDER_HEIGHT_PX
            + (descriptionLines * EVENT_CARD_DESC_LINE_HEIGHT_PX)
            + (isExpanded ? EVENT_DESCRIPTION_EXPAND_CONTROL_HEIGHT_PX : 0)
          : 0),
      mediaHeight: 0,
      stripStyle: {},
      mediaItems: [],
      descriptionLines
    };
  }

  const mediaHeight = storyMediaStripHeightPx(mediaWidthBasis);
  const descriptionLines = eventDescriptionLinesForPlan(event, mediaHeight, maxCardHeight, cardWidth, options);
  const isExpanded = !options.forceCollapsed && eventDescriptionExpanded(event.id);

  return {
    maxCardHeight,
    estimatedCardHeight: mediaHeight
      + EVENT_CARD_TEXT_CHROME_HEIGHT_PX
      + titleExtraHeight
      + (descriptionLines > 0
        ? EVENT_CARD_DESC_DIVIDER_HEIGHT_PX
          + (descriptionLines * EVENT_CARD_DESC_LINE_HEIGHT_PX)
          + (isExpanded ? EVENT_DESCRIPTION_EXPAND_CONTROL_HEIGHT_PX : 0)
        : 0),
    mediaHeight,
    stripStyle: {
      gap: `${EVENT_MEDIA_STRIP_GAP_PX}px`
    },
    mediaItems,
    descriptionLines
  };
};
const eventPreviewPlanById = computed(() => {
  const map = new Map<string, EventMediaPreviewPlan>();
  for (const event of routedEvents.value) {
    map.set(event.id, buildEventPreviewPlan(
      event,
      eventCardWidthForEvent(event),
      eventCardWidthPx.value
    ));
  }
  return map;
});
const eventPreviewPlan = (event: StoryEvent) => eventPreviewPlanById.value.get(event.id) ?? buildEventPreviewPlan(
  event,
  eventCardWidthForEvent(event),
  eventCardWidthPx.value
);
const eventAxisCardHeightForLayout = (event: StoryEvent) => buildEventPreviewPlan(
  event,
  eventCardWidthForEvent(event),
  eventCardWidthPx.value,
  { forceCollapsed: true }
).estimatedCardHeight;
const mediaStripViewportWidth = (strip: MediaStripModel) => Math.max(1, strip.cardWidth - EVENT_MEDIA_STRIP_HORIZONTAL_PADDING_PX);
const mediaStripItemHeight = (strip: MediaStripModel) => Math.max(86, strip.mediaHeight - EVENT_MEDIA_STRIP_VERTICAL_PADDING_PX);
const mediaStripItemWidth = (strip: MediaStripModel, media: StoryEventMediaItem) => {
  const itemHeight = mediaStripItemHeight(strip);
  const naturalWidth = itemHeight * eventMediaAspectRatio(media);
  return Math.max(1, Math.round(naturalWidth));
};
const mediaStripTotalWidth = (strip: MediaStripModel) => {
  return strip.mediaItems.reduce((sum, media, index) => {
    return sum + mediaStripItemWidth(strip, media) + (index > 0 ? EVENT_MEDIA_STRIP_GAP_PX : 0);
  }, 0);
};
const mediaStripCanNavigate = (strip: MediaStripModel) => {
  return strip.mediaItems.length > 1
    && mediaStripTotalWidth(strip) > mediaStripViewportWidth(strip) + 1;
};
const eventMediaCanGoPrevious = (layout: EventCardLayout) => {
  const strip = eventMediaStripModel(layout);
  return mediaStripCanNavigate(strip)
    && eventMediaStripIndex(layout.entry.event.id, layout.previewPlan.mediaItems.length) > 0;
};
const eventMediaCanGoNext = (layout: EventCardLayout) => {
  const strip = eventMediaStripModel(layout);
  return mediaStripCanNavigate(strip);
};
const eventMediaCanNavigate = (layout: EventCardLayout) => mediaStripCanNavigate(eventMediaStripModel(layout));
const mediaStripCanGoPrevious = (strip: MediaStripModel) => {
  return mediaStripCanNavigate(strip)
    && mediaStripIndex(strip.id, strip.mediaItems.length) > 0;
};
const mediaStripCanGoNext = (strip: MediaStripModel) => {
  return mediaStripCanNavigate(strip);
};
const mediaStripView = (strip: MediaStripModel): EventMediaStripView => {
  const mediaItems = strip.mediaItems;
  if (!mediaItems.length) return { tiles: [], contentStyle: {} };
  const activeIndex = mediaStripIndex(strip.id, mediaItems.length);
  const isOverflowing = mediaStripCanNavigate(strip);
  const tiles = mediaItems.map((media, index) => {
    return {
      media,
      originalIndex: index,
      itemStyle: {
        width: `${mediaStripItemWidth(strip, media)}px`
      }
    };
  });

  if (!isOverflowing) {
    const centerOffset = Math.round((mediaStripViewportWidth(strip) - mediaStripTotalWidth(strip)) / 2);
    return {
      tiles,
      contentStyle: {
        transform: `translateX(${centerOffset}px)`
      }
    };
  }

  if (activeIndex === 0) {
    return {
      tiles,
      contentStyle: { transform: 'translateX(0px)' }
    };
  }

  const activeCenter = mediaItems.reduce((sum, media, index) => {
    if (index < activeIndex) {
      return sum + mediaStripItemWidth(strip, media) + EVENT_MEDIA_STRIP_GAP_PX;
    }
    return sum;
  }, 0) + (mediaStripItemWidth(strip, mediaItems[activeIndex]!) / 2);
  const translateX = Math.round((mediaStripViewportWidth(strip) / 2) - activeCenter);

  return {
    tiles,
    contentStyle: {
      transform: `translateX(${translateX}px)`
    }
  };
};
const eventMediaStripView = (layout: EventCardLayout): EventMediaStripView => mediaStripView(eventMediaStripModel(layout));
const phaseMediaBleedUrl = (marker: PhaseStartMarkerLayout) => eventMediaUrl(marker.previewPlan.mediaItems[0]);
const phaseMediaStripIndex = (marker: PhaseStartMarkerLayout) => {
  const strip = phaseMediaStripModel(marker);
  return mediaStripIndex(strip.id, strip.mediaItems.length);
};
const phaseMediaStripView = (marker: PhaseStartMarkerLayout): EventMediaStripView => mediaStripView(phaseMediaStripModel(marker));

const clearPhaseHover = () => {
  pathHoveredPhaseId.value = null;
  emit('hover-phase', null);
};

const handlePhasePathEnter = (phaseId: string) => {
  const phase = phaseById.value.get(phaseId);
  if (!phase) return;
  pathHoveredPhaseId.value = phase.id;
  emit('hover-phase', phase.id);
};

const isVisiblePhaseStrokePath = (path: StoryRibbonFillPath) => {
  if (path.phaseId === DEFAULT_TIME_PHASE_ID) return false;
  if (path.id.endsWith('-underpaint')) return false;
  if (path.id.includes('-base-stroke-')) return false;
  if (path.gradient) return false;
  return path.render === 'stroke';
};
const phasePathStyle = (path: StoryRibbonFillPath) => {
  const styles: Record<string, string> = {};
  if (path.render === 'stroke' && path.phaseId !== DEFAULT_TIME_PHASE_ID) {
    styles.pointerEvents = 'stroke';
  }
  if (path.phaseId === highlightedPhaseId.value && isVisiblePhaseStrokePath(path)) {
    styles.filter = 'var(--story-phase-hover-filter)';
  }
  return styles;
};

const openLightbox = (eventTitle: string, items: StoryEventMediaItem[] | null | undefined, index: number) => {
  const safeItems = (Array.isArray(items) ? items : []).filter((item) => eventMediaUrl(item));
  if (!safeItems.length) return;
  lightboxItems.value = safeItems;
  lightboxIndex.value = Math.max(0, Math.min(safeItems.length - 1, index));
  lightboxEventTitle.value = eventTitle;
  lightboxOpen.value = true;
};

const lightboxSlideshowItems = computed(() => lightboxItems.value.map((item) => ({
  id: item.id,
  url: item.originalUrl,
  posterUrl: item.thumbUrl,
  kind: item.mediaKind,
  contentType: item.originalContentType,
  durationMs: item.durationMs,
  alt: lightboxEventTitle.value
})));

const monthHoverEnter = (dateKey: string) => {
  emit('hover-month', monthKeyForDate(dateKey));
};

const monthHoverLeave = () => {
  emit('hover-month', null);
};
const eventHoverEnter = (event: StoryEvent) => {
  hoveredEventId.value = event.id;
  monthHoverEnter(event.eventDate);
};
const eventHoverLeave = () => {
  hoveredEventId.value = null;
  monthHoverLeave();
};

const baseRailBackingStrokeWidth = computed(() => STORY_RIBBON_BAND_THICKNESS_PX + 2);
const baseRailStrokeWidth = computed(() => STORY_RIBBON_BAND_THICKNESS_PX);
const baseRailD = computed(() => {
  if (ribbonModel.value.routeEndY <= ribbonModel.value.routeStartY) return '';
  return `M ${centerlineX.value} ${ribbonModel.value.routeStartY} L ${centerlineX.value} ${ribbonModel.value.routeEndY}`;
});

watch(viewportYear, (year) => {
  if (!import.meta.client) return;
  emit('viewport-year-change', year);
});
watch(viewportDateKey, (dateKey) => {
  if (!import.meta.client) return;
  emit('viewport-date-change', dateKey);
});
</script>

<template>
  <div
    ref="canvasEl"
    class="relative w-full my-6 text-default"
    :style="{ visibility: canvasMetricsReady ? 'visible' : 'hidden' }"
  >
    <div class="relative z-20">
      <div
        v-for="(layout, layoutIndex) in sectionLayouts"
        :key="layout.section.key"
        class="relative"
        :style="{ marginBottom: `${layoutIndex === sectionLayouts.length - 1 ? 0 : SECTION_GAP}px` }"
      >
        <div
          class="flow-root"
          :style="{ height: `${layout.bodyHeight}px` }"
        >
          <div
            v-for="entry in layout.rows"
            :key="entry.id"
            class="relative"
            :style="{
              marginTop: `${entry.spacerBefore}px`,
              height: `${entry.height}px`
            }"
          >
            <template v-if="entry.kind === 'event'">
              <div class="h-full w-full" />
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
        </div>
      </div>
    </div>

    <div class="pointer-events-none absolute left-0 right-0 z-20" :style="canvasCoordinatePlaneStyle" aria-hidden="true">
      <div
        v-for="marker in decadeMarkerLayouts"
        :key="marker.id"
        class="absolute"
        :style="{
          left: `${marker.left}px`,
          top: `${marker.top}px`,
          width: `${marker.width}px`,
          height: `${DECADE_MARKER_HEIGHT_PX}px`
        }"
      >
        <div class="absolute left-0 top-0 flex items-center gap-1.5">
          <UIcon
            :name="marker.kind === 'birth' ? 'i-lucide-circle-dot' : 'i-lucide-arrow-up'"
            class="h-4 w-4 shrink-0 text-[color:var(--story-decade-marker-text)]"
            aria-hidden="true"
          />
          <span class="font-display text-sm font-semibold leading-none tracking-[0.035em] text-[color:var(--story-decade-marker-text)]">
            {{ marker.label }}
          </span>
        </div>
        <svg
          class="absolute bottom-0 left-0 h-3 overflow-visible"
          :width="marker.lineWidth"
          height="12"
          :viewBox="`0 0 ${marker.lineWidth} 12`"
        >
          <line
            x1="0"
            y1="6"
            :x2="marker.lineWidth"
            y2="6"
            stroke="var(--story-decade-marker-line)"
            stroke-width="1.5"
            stroke-dasharray="7 6"
            stroke-linecap="round"
          />
        </svg>
      </div>
    </div>

    <div
      v-if="isStoryEmpty"
      class="absolute left-0 right-0 z-40"
      :style="canvasCoordinatePlaneStyle"
    >
      <div
        class="pointer-events-none absolute left-0 right-0 bg-[color:var(--story-empty-canvas-blur-bg)] backdrop-blur-[2px]"
        :style="emptyStoryBlurStyle"
      />
      <div
        class="absolute overflow-hidden rounded-xl border border-default/70 bg-[color:var(--story-empty-panel-bg)] px-6 py-5 shadow-lg"
        :style="emptyStoryPanelStyle"
      >
        <div class="font-display text-lg font-semibold tracking-tight text-default">
          Start building your story
        </div>
        <p class="mt-2 text-sm leading-relaxed text-muted">
          Add a phase or memory to begin shaping your timeline.
        </p>
        <div class="mt-5 grid grid-cols-2 gap-2.5">
          <UButton
            block
            color="neutral"
            variant="ghost"
            icon="i-lucide-plus"
            label="Phase"
            class="justify-center rounded-sm bg-[color:var(--story-action-phase-bg)] text-[color:var(--story-action-phase-text)] hover:bg-[color:var(--story-action-phase-bg-hover)]"
            @click="emit('create-phase', nowKey)"
          />
          <UButton
            block
            color="neutral"
            variant="ghost"
            icon="i-lucide-plus"
            label="Memory"
            class="justify-center rounded-sm bg-[color:var(--story-action-memory-bg)] text-[color:var(--story-action-memory-text)] hover:bg-[color:var(--story-action-memory-bg-hover)]"
            @click="emit('create-event', nowKey)"
          />
        </div>
      </div>
    </div>

    <div class="pointer-events-none absolute left-0 right-0 z-20" :style="canvasCoordinatePlaneStyle">
      <svg class="absolute inset-0 h-full w-full overflow-visible">
        <template v-for="layout in eventCardLayouts" :key="`event-spine-ring-${layout.entry.event.id}`">
          <path
            v-if="hoveredEventId === layout.entry.event.id"
            :d="layout.connectorPath"
            fill="none"
            stroke-width="1.5"
            stroke-dasharray="2.5 5"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="transition-colors duration-150"
            :style="{ stroke: hoveredEventId === layout.entry.event.id
              ? 'var(--story-connector-line-active)'
              : 'var(--story-connector-line)' }"
          />
          <circle
            :cx="centerlineX"
            :cy="layout.targetY"
            :r="spineTargetRingRadiusPx"
            class="pointer-events-auto transition-colors duration-150"
            :stroke-width="SPINE_TARGET_RING_STROKE_PX"
            :style="eventTargetMarkerStyle(layout.entry.event)"
            @mouseenter="eventHoverEnter(layout.entry.event)"
            @mouseleave="eventHoverLeave"
          />
          <path
            v-if="hoveredEventId === layout.entry.event.id"
            :d="eventConnectorTrianglePath(layout)"
            class="transition-colors duration-150"
            :style="{
              fill: 'var(--story-connector-arrow-active-color)',
              fillOpacity: 'var(--story-connector-arrow-active-opacity)'
            }"
          />
        </template>
      </svg>
      <template v-for="layout in eventCardLayouts" :key="`event-card-${layout.entry.event.id}`">
        <ExampleGuide
          v-if="props.exampleMode"
          class="pointer-events-auto absolute z-40"
          :style="{
            left: `${layout.cardLeft}px`,
            top: `${layout.cardTop}px`,
            width: `${layout.cardWidth}px`,
            transform: 'translateY(-100%)'
          }"
          label="Example memory"
          description="A dated moment with photos and notes."
          action-label="Add memory"
          placement="attached-header"
          dismissible
          @create="emit('create-event', nowKey)"
          @dismiss="emit('hide-example')"
        />
        <div
          :ref="(el) => setEventCardRef(layout.entry.event.id, el as Element | null)"
          class="group/card pointer-events-auto absolute overflow-hidden rounded-card"
          :class="props.exampleMode ? 'rounded-t-none' : ''"
          :style="{
            left: `${layout.cardLeft}px`,
            top: `${layout.cardTop}px`,
            width: `${layout.cardWidth}px`,
            maxHeight: eventDescriptionExpanded(layout.entry.event.id) ? undefined : `${layout.previewPlan.maxCardHeight}px`,
            ...eventCardShellStyle(layout.entry.event.id),
            transition: 'box-shadow 180ms ease',
            cursor: 'pointer'
          }"
          @mouseenter="eventHoverEnter(layout.entry.event)"
          @mouseleave="eventHoverLeave"
          @click="emit('edit-event', layout.entry.event.id)"
        >
          <!-- Photos: horizontal filmstrip with a single active-image wash behind it. -->
          <div
            v-if="layout.previewPlan.mediaItems.length"
            class="relative overflow-hidden bg-[color:var(--story-event-card-media-bg)]"
            :style="{ height: `${layout.previewPlan.mediaHeight}px` }"
          >
            <img
              v-if="eventMediaBleedUrl(layout)"
              :src="eventMediaBleedUrl(layout)!"
              alt=""
              class="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-[var(--story-event-card-media-bleed-opacity)] blur-2xl saturate-150"
              loading="lazy"
              decoding="async"
              aria-hidden="true"
            >
            <div
              class="pointer-events-none absolute inset-0 story-event-media-edge-shade"
              aria-hidden="true"
            />
            <div
              class="story-event-media-strip relative z-10 h-full overflow-hidden px-2 py-3"
            >
              <div
                class="flex h-full snap-x snap-proximity"
                :class="mediaStripTransitionClass(`event:${layout.entry.event.id}`)"
                :style="[layout.previewPlan.stripStyle, eventMediaStripView(layout).contentStyle]"
              >
                <StoryMediaStripTile
                  v-for="tile in eventMediaStripView(layout).tiles"
                  :key="tile.media.id"
                  :media="tile.media"
                  :src="eventMediaUrl(tile.media)!"
                  :item-style="tile.itemStyle"
                  :ariaLabel="tile.media.mediaKind === 'video' ? 'Open video' : 'Open photo'"
                  @open="openLightbox(layout.entry.event.title, layout.previewPlan.mediaItems, tile.originalIndex)"
                />
              </div>
            </div>
            <button
              v-if="eventMediaCanGoPrevious(layout)"
              type="button"
              class="directional-chevron-button absolute left-3 top-1/2 z-20 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full p-0 opacity-0 backdrop-blur-md transition-opacity duration-150 group-hover/card:opacity-100"
              :style="mediaControlStyle"
              aria-label="Previous photo"
              @click.stop="scrollEventMedia(layout.entry.event.id, 'previous')"
            >
              <UIcon name="i-lucide-chevron-left" class="h-3 w-3" />
            </button>
            <button
              v-if="eventMediaCanGoNext(layout)"
              type="button"
              class="directional-chevron-button absolute right-3 top-1/2 z-20 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full p-0 opacity-0 backdrop-blur-md transition-opacity duration-150 group-hover/card:opacity-100"
              :style="mediaControlStyle"
              aria-label="Next photo"
              @click.stop="scrollEventMedia(layout.entry.event.id, 'next')"
            >
              <UIcon name="i-lucide-chevron-right" class="h-3 w-3" />
            </button>
            <div
              v-if="eventMediaCanNavigate(layout)"
              class="flex flex-col justify-center items-center pointer-events-none absolute bottom-2 right-3 z-20 rounded-full p-1.5 font-display text-micro font-semibold leading-none opacity-0 backdrop-blur-md aspect-square transition-opacity duration-150 group-hover/card:opacity-100"
              :style="mediaCounterStyle"
            >
              {{ eventMediaStripIndex(layout.entry.event.id, layout.previewPlan.mediaItems.length) + 1 }} / {{ layout.previewPlan.mediaItems.length }}
            </div>
          </div>

          <!-- Text body: distinct surface bg -->
          <div
            class="px-4 pb-4 pt-3"
            :class="props.exampleMode ? 'rounded-b-card' : ''"
            :style="eventCardTextSurfaceStyle(layout.entry.event)"
          >
            <div
              v-if="layout.previewPlan.mediaItems.length"
              class="-mx-4 mb-3 -mt-3 h-px"
              :style="{ background: 'var(--story-event-card-local-divider)' }"
            />
            <div class="flex items-center justify-between gap-3">
              <h3 class="min-w-0 flex-1 break-words text-[1.08rem] font-bold leading-[1.24] tracking-[-0.018em] text-[color:var(--story-event-card-local-title)]">
                <button
                  type="button"
                  class="rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  :aria-label="`Open memory ${layout.entry.event.title}`"
                  @focus="eventHoverEnter(layout.entry.event)"
                  @blur="eventHoverLeave"
                  @click.stop="emit('edit-event', layout.entry.event.id)"
                >
                  <span
                    v-if="showCardDots && eventCategoryColor(layout.entry.event)"
                    class="me-1.5 inline-block size-2 shrink-0 align-middle rounded-full"
                    :style="{ backgroundColor: eventCategoryColor(layout.entry.event) || undefined }"
                    aria-hidden="true"
                  />
                  <template
                    v-for="(segment, segmentIndex) in storyTitleSegments(layout.entry.event.title)"
                    :key="`event-title-${layout.entry.event.id}-${segmentIndex}`"
                  >
                    <span v-if="segment.kind === 'text'">{{ segment.value }}</span>
                    <UIcon
                      v-else
                      :name="segment.icon"
                      class="mt-[0.04em] h-[0.95em] w-[0.95em] shrink-0 align-middle"
                      :aria-label="segment.label"
                    />
                  </template>
                </button>
              </h3>
              <span class="shrink-0 font-display text-xs font-semibold uppercase tracking-widest tabular-nums text-[color:var(--story-event-card-local-title)]">
                {{ eventDateLabel(layout.entry.event) }}
              </span>
            </div>

            <!-- Divider -->
            <div
              v-if="layout.previewPlan.descriptionLines > 0"
              class="my-3 h-px w-full"
              :style="{ background: 'var(--story-event-card-local-divider)' }"
            />

            <!-- Description -->
            <p
              v-if="layout.previewPlan.descriptionLines > 0"
              class="text-[15px] leading-[1.56] text-[color:var(--story-event-card-local-muted)]"
              :style="eventDescriptionStyle(layout)"
            >
              {{ layout.entry.event.description }}
            </p>
            <button
              v-if="!props.exampleMode && eventDescriptionCanExpand(layout)"
              type="button"
              class="ml-auto mt-2 block text-right text-caption font-semibold uppercase tracking-eyebrow text-[color:var(--story-event-card-local-title)] opacity-75 transition-opacity hover:opacity-100"
              @click.stop="setEventDescriptionExpanded(layout.entry.event.id, !eventDescriptionExpanded(layout.entry.event.id))"
            >
              {{ eventDescriptionExpanded(layout.entry.event.id) ? 'See less' : 'See more' }}
            </button>
          </div>
        </div>
      </template>
    </div>

    <div class="pointer-events-none absolute left-0 right-0 z-30" :style="canvasCoordinatePlaneStyle">
      <svg class="absolute inset-0 h-full w-full overflow-visible">
        <template v-for="marker in phaseMarkerLayouts.filter((item) => item.isConnected && highlightedPhaseId === item.phase.id)" :key="`phase-start-path-${marker.phase.id}`">
          <path
            fill="none"
            stroke-width="1.5"
            stroke-dasharray="2.5 5"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="transition-colors duration-150"
            :style="{ stroke: highlightedPhaseId === marker.phase.id
              ? 'var(--story-connector-line-active)'
              : 'var(--story-connector-line)' }"
            :d="marker.connectorPath"
          />
          <path
            :d="phaseConnectorTrianglePath(marker)"
            class="transition-colors duration-150"
            :style="{
              fill: highlightedPhaseId === marker.phase.id
                ? 'var(--story-connector-arrow-active-color)'
                : 'var(--story-connector-arrow-color)',
              fillOpacity: highlightedPhaseId === marker.phase.id
                ? 'var(--story-connector-arrow-active-opacity)'
                : 'var(--story-connector-arrow-opacity)'
            }"
          />
        </template>
      </svg>
      <template v-for="marker in phaseMarkerLayouts" :key="`phase-start-${marker.phase.id}`">
        <ExampleGuide
          v-if="props.exampleMode"
          class="pointer-events-auto absolute z-40"
          :style="{
            left: `${marker.cardLeft}px`,
            top: `${marker.cardTop}px`,
            width: `${marker.cardWidth}px`,
            transform: 'translateY(-100%)'
          }"
          label="Example phase"
          description="A chapter spanning part of your life."
          action-label="Add phase"
          placement="attached-header"
          dismissible
          @create="emit('create-phase', nowKey)"
          @dismiss="emit('hide-example')"
        />
        <div
          :ref="(el) => setPhaseMarkerRef(marker.phase.id, el as Element | null)"
          class="group/phase-card pointer-events-auto absolute overflow-hidden rounded-card text-left backdrop-blur-xl transition-[background,border-color,box-shadow] duration-150"
          :class="props.exampleMode ? 'rounded-t-none' : ''"
          :style="phaseMarkerCardStyle(marker)"
          @mouseenter="setMarkerHover(marker.phase.id)"
          @mouseleave="setMarkerHover(null)"
          @click="emit('edit-phase', marker.phase.id)"
        >
          <div
            class="relative flex min-w-0 flex-col gap-2.5 overflow-hidden px-4 py-4.5 text-center"
            :class="props.exampleMode && !marker.previewPlan.mediaItems.length ? 'rounded-b-card' : ''"
            :style="{
              ...phaseMarkerColorSurfaceStyle(marker),
              color: 'var(--story-phase-marker-text)',
              '--story-category-card-title': 'var(--story-phase-marker-text)',
              '--story-category-card-muted': 'var(--story-phase-marker-muted)'
            }"
          >
            <span
              class="pointer-events-none absolute inset-0 transition-[filter] duration-150"
              :style="phaseMarkerColorOverlayStyle(marker, { hoverReactive: true })"
              aria-hidden="true"
            />
            <div class="relative flex min-w-0 items-center justify-center">
              <button
                type="button"
                class="min-w-0 rounded-sm text-center text-[1.06rem] font-semibold leading-[1.1] tracking-[-0.025em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                :aria-label="`Open phase ${marker.phase.title}`"
                @focus="setMarkerHover(marker.phase.id)"
                @blur="setMarkerHover(null)"
                @click.stop="emit('edit-phase', marker.phase.id)"
              >
                <UIcon
                  v-if="showCardDots"
                  :name="appIcons.phase"
                  class="me-1.5 inline-block size-3.5 shrink-0 align-middle"
                  :style="{ color: phaseDisplayColor(marker.phase.id) }"
                  aria-hidden="true"
                />
                <template
                  v-for="(segment, segmentIndex) in storyTitleSegments(marker.phase.title)"
                  :key="`phase-title-${marker.phase.id}-${segmentIndex}`"
                >
                  <span v-if="segment.kind === 'text'">{{ segment.value }}</span>
                  <UIcon
                    v-else
                    :name="segment.icon"
                    class="mt-[0.04em] h-[0.95em] w-[0.95em] shrink-0 align-middle"
                    :aria-label="segment.label"
                  />
                </template>
              </button>
            </div>
            <div class="relative self-center whitespace-nowrap font-display text-xs font-semibold uppercase leading-none tracking-widest tabular-nums text-[color:var(--story-category-card-title)]">
              {{ phaseMarkerDateLabel(marker.phase) }}
            </div>
          </div>
          <div
            v-if="marker.previewPlan.mediaItems.length"
            class="relative overflow-hidden bg-[color:var(--story-event-card-media-bg)]"
            :class="props.exampleMode ? 'rounded-b-card' : ''"
            :style="{ height: `${marker.previewPlan.mediaHeight}px` }"
          >
            <img
              v-if="phaseMediaBleedUrl(marker)"
              :src="phaseMediaBleedUrl(marker)!"
              alt=""
              class="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-[var(--story-event-card-media-bleed-opacity)] blur-2xl saturate-150"
              loading="lazy"
              decoding="async"
              aria-hidden="true"
            >
            <div class="story-event-media-strip relative z-10 h-full overflow-hidden px-2 py-3">
              <div
                class="flex h-full snap-x snap-proximity"
                :class="mediaStripTransitionClass(`phase:${marker.phase.id}`)"
                :style="[marker.previewPlan.stripStyle, phaseMediaStripView(marker).contentStyle]"
              >
                <StoryMediaStripTile
                  v-for="tile in phaseMediaStripView(marker).tiles"
                  :key="tile.media.id"
                  :media="tile.media"
                  :src="eventMediaUrl(tile.media)!"
                  :item-style="tile.itemStyle"
                  :ariaLabel="tile.media.mediaKind === 'video' ? 'Open video' : 'Open photo'"
                  @open="openLightbox(marker.phase.title, marker.previewPlan.mediaItems, tile.originalIndex)"
                />
              </div>
            </div>
            <button
              v-if="mediaStripCanGoPrevious(phaseMediaStripModel(marker))"
              type="button"
              class="directional-chevron-button absolute left-3 top-1/2 z-20 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full p-0 opacity-0 backdrop-blur-md transition-opacity duration-150 group-hover/phase-card:opacity-100"
              :style="mediaControlStyle"
              aria-label="Previous phase media"
              @click.stop="scrollMediaStrip(phaseMediaStripModel(marker), 'previous')"
            >
              <UIcon name="i-lucide-chevron-left" class="h-3 w-3" />
            </button>
            <button
              v-if="mediaStripCanGoNext(phaseMediaStripModel(marker))"
              type="button"
              class="directional-chevron-button absolute right-3 top-1/2 z-20 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full p-0 opacity-0 backdrop-blur-md transition-opacity duration-150 group-hover/phase-card:opacity-100"
              :style="mediaControlStyle"
              aria-label="Next phase media"
              @click.stop="scrollMediaStrip(phaseMediaStripModel(marker), 'next')"
            >
              <UIcon name="i-lucide-chevron-right" class="h-3 w-3" />
            </button>
            <div
              v-if="mediaStripCanNavigate(phaseMediaStripModel(marker))"
              class="pointer-events-none absolute bottom-2 right-3 z-20 flex aspect-square items-center justify-center rounded-full p-1.5 font-display text-micro font-semibold leading-none opacity-0 backdrop-blur-md transition-opacity duration-150 group-hover/phase-card:opacity-100"
              :style="mediaCounterStyle"
            >
              {{ phaseMediaStripIndex(marker) + 1 }} / {{ marker.previewPlan.mediaItems.length }}
            </div>
          </div>
          <div
            v-if="!props.exampleMode && marker.previewPlan.descriptionLines > 0"
            class="relative overflow-hidden px-4 pb-4"
            :class="marker.previewPlan.mediaItems.length ? 'pt-3' : 'pt-0'"
            :style="phaseMarkerColorSurfaceStyle(marker)"
          >
            <span
              class="pointer-events-none absolute inset-0 transition-[filter] duration-150"
              :style="phaseMarkerColorOverlayStyle(marker, { hoverReactive: true })"
              aria-hidden="true"
            />
            <div
              v-if="!marker.previewPlan.mediaItems.length"
              class="relative mb-3 h-px w-full"
              :style="{ background: 'var(--story-event-card-local-divider)' }"
            />
            <p
              class="relative text-[15px] leading-[1.56] text-[color:var(--story-phase-marker-muted)]"
              :style="phaseDescriptionStyle(marker)"
            >
              {{ marker.phase.description }}
            </p>
            <button
              v-if="phaseDescriptionCanExpand(marker)"
              type="button"
              class="relative ml-auto mt-2 block text-right text-caption font-semibold uppercase tracking-eyebrow text-[color:var(--story-phase-marker-text)] opacity-75 transition-opacity hover:opacity-100"
              @click.stop="setPhaseDescriptionExpanded(marker.phase.id, !phaseDescriptionExpanded(marker.phase.id))"
            >
              {{ phaseDescriptionExpanded(marker.phase.id) ? 'See less' : 'See more' }}
            </button>
          </div>
        </div>
      </template>
    </div>

    <svg
      class="pointer-events-none absolute z-10 overflow-visible"
      :viewBox="`0 0 ${Math.max(canvasWidth, 1)} ${Math.max(ribbonSvgHeight, 1)}`"
      :width="Math.max(canvasWidth, 1)"
      :height="Math.max(ribbonSvgHeight, 1)"
      :style="{
        left: `${canvasPaddingLeftPx}px`,
        top: `${CANVAS_CONTENT_TOP_PX}px`,
        width: `${Math.max(canvasWidth, 1)}px`,
        height: `${Math.max(ribbonSvgHeight, 1)}px`
      }"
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
            :stop-color="phaseDisplayColor(path.phaseId)"
            :stop-opacity="path.gradient!.startOpacity"
          />
          <stop
            offset="100%"
            :stop-color="phaseDisplayColor(path.phaseId)"
            :stop-opacity="path.gradient!.endOpacity"
          />
        </linearGradient>
      </defs>
      <path
        v-if="baseRailD"
        :d="baseRailD"
        fill="none"
        stroke="color-mix(in_srgb,var(--ui-bg)_72%,black)"
        stroke-linecap="round"
        :stroke-width="baseRailBackingStrokeWidth"
        pointer-events="none"
      />
      <path
        v-if="baseRailD"
        :d="baseRailD"
        fill="none"
        stroke="var(--story-default-time-phase)"
        stroke-linecap="round"
        :stroke-width="baseRailStrokeWidth"
        pointer-events="none"
      />
      <template
        v-for="path in ribbonModel.fillPaths"
        :key="path.id"
      >
        <path
          :d="path.d"
          :fill="path.render === 'fill' ? (path.gradient ? `url(#${path.gradient.id})` : phaseDisplayColor(path.phaseId)) : 'none'"
          :stroke="path.render === 'stroke' ? (path.gradient ? `url(#${path.gradient.id})` : phaseDisplayColor(path.phaseId)) : 'none'"
          :stroke-width="path.render === 'stroke' ? (path.strokeWidth ?? ribbonModel.bandThickness) : undefined"
          :stroke-linecap="path.render === 'stroke' ? (path.linecap ?? 'round') : undefined"
          :stroke-linejoin="path.render === 'stroke' ? (path.linejoin ?? 'round') : undefined"
          :fill-opacity="path.render === 'fill' ? (path.fillOpacity ?? 1) : undefined"
          :stroke-opacity="path.render === 'stroke' ? (path.fillOpacity ?? 1) : undefined"
          :style="phasePathStyle(path)"
          shape-rendering="geometricPrecision"
          @mouseenter="path.phaseId !== DEFAULT_TIME_PHASE_ID && handlePhasePathEnter(path.phaseId)"
          @mouseleave="path.phaseId !== DEFAULT_TIME_PHASE_ID && clearPhaseHover()"
        />
      </template>
    </svg>

    <svg
      class="pointer-events-none absolute z-40 overflow-visible"
      :viewBox="`0 0 ${Math.max(canvasWidth, 1)} ${Math.max(ribbonSvgHeight, 1)}`"
      :width="Math.max(canvasWidth, 1)"
      :height="Math.max(ribbonSvgHeight, 1)"
      :style="{
        left: `${canvasPaddingLeftPx}px`,
        top: `${CANVAS_CONTENT_TOP_PX}px`,
        width: `${Math.max(canvasWidth, 1)}px`,
        height: `${Math.max(ribbonSvgHeight, 1)}px`
      }"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path
        v-for="path in ribbonModel.hitPaths"
        :key="`phase-hover-${path.id}`"
        :d="path.d"
        fill="none"
        stroke="transparent"
        :stroke-width="path.strokeWidth"
        stroke-linecap="round"
        stroke-linejoin="round"
        class="pointer-events-auto cursor-pointer"
        @mouseenter="handlePhasePathEnter(path.phaseId)"
        @mouseleave="clearPhaseHover"
        @click="emit('edit-phase', path.phaseId)"
      />
    </svg>

    <AppPhotoSlideshowModal
      v-model:open="lightboxOpen"
      v-model:index="lightboxIndex"
      title="Story media"
      :description="lightboxEventTitle"
      :items="lightboxSlideshowItems"
    />
  </div>
</template>

<style scoped>
.story-event-media-strip {
  scrollbar-width: none;
  -ms-overflow-style: none;
}

.story-event-media-strip::-webkit-scrollbar {
  display: none;
}

.story-event-media-edge-shade {
  background: linear-gradient(
    90deg,
    rgba(0, 0, 0, 0.2),
    transparent 18%,
    transparent 82%,
    rgba(0, 0, 0, 0.2)
  );
}
</style>
