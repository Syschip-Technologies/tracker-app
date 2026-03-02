<script setup lang="ts">
import type { ComponentPublicInstance } from 'vue';
import {
  getMilestoneEventLabel,
  type MilestoneEvent,
  type MilestoneEventMediaItem,
  type MilestonePhase,
  type MilestonePlan
} from '~~/lib/domain/milestones';
import { parseDateKeyToUTC, utcDateToDateKey } from '~~/lib/domain/milestonesLayout';

const props = defineProps<{
  birthDate: string;
  lifespanYears: number;
  timeZone: string | null;
  phases: MilestonePhase[];
  events: MilestoneEvent[];
  plans: MilestonePlan[];
  hoveredPhaseId: string | null;
  hoveredMonthKey: string | null;
}>();

const emit = defineEmits<{
  'hover-phase': [id: string | null];
  'hover-month': [key: string | null];
  'select-month': [payload: { monthKey: string; year: number; month: number; defaultEventDate: string }];
  'create-phase': [defaultStartDate: string];
  'create-event': [defaultDate: string];
  'create-plan': [defaultTargetDate: string | null];
  'edit-phase': [id: string];
  'edit-event': [id: string];
  'edit-plan': [id: string];
}>();

type TimelineYearState = 'empty' | 'expanded';
type TimelineYear = {
  id: string;
  year: number;
  startMonth: number;
  endMonth: number;
};
type PhaseBoundary = {
  phase: MilestonePhase;
  kind: 'start' | 'end';
  month: number;
};
type EventPillLayout = {
  id: string;
  event: MilestoneEvent;
  label: string;
  width: number;
  left: number;
};
type MonthSlotLayout = {
  id: string;
  month: number;
  key: string;
  label: string;
  left: number;
  width: number;
  centerX: number;
  isVisible: boolean;
  hasEvents: boolean;
  hasBoundary: boolean;
  events: MilestoneEvent[];
  pills: EventPillLayout[];
  activePhases: MilestonePhase[];
};
type FlowSlice = {
  id: string;
  rowIndex: number;
  direction: 'ltr' | 'rtl';
  left: number;
  right: number;
  centerY: number;
  activePhases: MilestonePhase[];
};
type YearVisual = {
  yearData: TimelineYear;
  state: TimelineYearState;
  rowIndex: number;
  direction: 'ltr' | 'rtl';
  top: number;
  centerY: number;
  xStart: number;
  xEnd: number;
  width: number;
  age: number;
  events: MilestoneEvent[];
  boundaries: PhaseBoundary[];
  activePhases: MilestonePhase[];
  capsulePhase: MilestonePhase | null;
  monthSlots: MonthSlotLayout[];
  visibleMonths: MonthSlotLayout[];
  slices: FlowSlice[];
  emptyTickX: number | null;
  capsuleTop: number | null;
  capsuleHeight: number | null;
};
type YearDraft = {
  yearData: TimelineYear;
  state: TimelineYearState;
  events: MilestoneEvent[];
  boundaries: PhaseBoundary[];
  eventGroups: Map<number, MilestoneEvent[]>;
  activePhases: MilestonePhase[];
  capsulePhase: MilestonePhase | null;
  nominalWidth: number;
};
type RowVisual = {
  id: string;
  rowIndex: number;
  direction: 'ltr' | 'rtl';
  top: number;
  centerY: number;
  items: YearVisual[];
};
type RibbonRect = {
  id: string;
  phaseId: string;
  phaseTitle: string;
  fill: string;
  left: number;
  top: number;
  width: number;
  height: number;
  tooltipX: number;
  tooltipY: number;
};
type RibbonPath = {
  id: string;
  phaseId: string;
  phaseTitle: string;
  fill: string;
  d: string;
  tooltipX: number;
  tooltipY: number;
};
type PhaseTooltip = {
  phaseId: string;
  title: string;
  x: number;
  y: number;
};
type MediaHoverState = {
  eventId: string;
  x: number;
  y: number;
  activeIndex: number;
};

const GUTTER_PX = 4;
const TRACK_STROKE_PX = 30;
const ROW_HEIGHT_PX = 96;
const ROW_GAP_PX = 16;
const ROW_PITCH_PX = ROW_HEIGHT_PX + ROW_GAP_PX;
const TURN_RADIUS_PX = ROW_PITCH_PX / 2;
const CANVAS_TOP_PAD_PX = 18;
const CANVAS_BOTTOM_PAD_PX = 18;
const YEAR_TICK_HEIGHT_PX = 72;
const YEAR_TICK_WIDTH_PX = 3;
const EMPTY_YEAR_BASE_WIDTH_PX = 62;
const CAPSULE_HEIGHT_PX = 72;
const CAPSULE_RADIUS_PX = 16;
const CAPSULE_PADDING_X_PX = 14;
const MONTH_SLOT_GAP_PX = 10;
const MONTH_GROUP_PADDING_X_PX = 10;
const MONTH_LABEL_CHAR_PX = 7;
const EVENT_PILL_CHAR_PX = 7.3;
const EVENT_PILL_MIN_WIDTH_PX = 76;
const EVENT_PILL_MAX_WIDTH_PX = 156;
const EVENT_PILL_GAP_PX = 8;
const EVENT_GROUP_MIN_WIDTH_PX = 56;
const EXPANDED_MIN_WIDTH_PX = 140;
const PHASE_TRANSITION_STUB_HEIGHT_PX = 3.5;
const HOVERCARD_WIDTH_PX = 224;
const TRACK_GRADIENT_TOP = 'rgba(226, 230, 235, 0.94)';
const TRACK_GRADIENT_BOTTOM = 'rgba(208, 214, 221, 0.94)';
const DEFAULT_CAPSULE_BORDER = 'rgba(122, 184, 227, 0.7)';
const DEFAULT_CAPSULE_BG = 'rgba(151, 204, 241, 0.34)';
const EVENT_PILL_BORDER = 'rgba(71, 85, 105, 0.28)';
const EVENT_PILL_BG = 'rgba(255, 255, 255, 0.94)';
const EVENT_PILL_TEXT = '#102032';
const YEAR_MARKER_DEFAULT = 'rgba(63, 68, 79, 0.84)';
const TRACK_EDGE_SAFE_INSET_PX = GUTTER_PX + Math.ceil(TRACK_STROKE_PX / 2);

const viewportEl = ref<HTMLElement | null>(null);
const innerEl = ref<HTMLElement | null>(null);
const currentYearEl = ref<HTMLElement | null>(null);
const canvasWidthPx = ref(0);
const didAutoScrollToCurrentRow = ref(false);

const birthDt = computed(() => parseDateKeyToUTC(props.birthDate));
const birthYear = computed(() => birthDt.value.getUTCFullYear());
const birthMonth = computed(() => birthDt.value.getUTCMonth() + 1);

const lifespanYearsClamped = computed(() => {
  return Math.max(1, Math.min(120, Math.round(props.lifespanYears || 80)));
});

const endDateKey = computed(() => {
  const next = new Date(birthDt.value.getTime());
  next.setUTCFullYear(next.getUTCFullYear() + lifespanYearsClamped.value);
  return utcDateToDateKey(next);
});
const endDt = computed(() => parseDateKeyToUTC(endDateKey.value));
const endYear = computed(() => endDt.value.getUTCFullYear());
const endMonth = computed(() => endDt.value.getUTCMonth() + 1);

const monthShortFormatter = new Intl.DateTimeFormat(undefined, { month: 'short' });
const monthLongFormatter = new Intl.DateTimeFormat(undefined, { month: 'long' });

const monthKey = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`;
const monthStartDateKey = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}-01`;
const monthEndDateKey = (year: number, month: number) => {
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
};
const clampNumber = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const phaseSort = (left: MilestonePhase, right: MilestonePhase) => {
  if (left.sortOrder !== right.sortOrder) return left.sortOrder - right.sortOrder;
  if (left.startDate !== right.startDate) return left.startDate.localeCompare(right.startDate);
  return left.title.localeCompare(right.title);
};
const eventSort = (left: MilestoneEvent, right: MilestoneEvent) => {
  if (left.eventDate !== right.eventDate) return left.eventDate.localeCompare(right.eventDate);
  return left.title.localeCompare(right.title);
};
const estimateTextWidth = (text: string, charWidth: number, basePadding = 0) => {
  return Math.ceil((text.length * charWidth) + basePadding);
};
const withCacheVersion = (url: string, version: string) => {
  if (!version) return url;
  const tag = encodeURIComponent(version);
  return url.includes('?') ? `${url}&v=${tag}` : `${url}?v=${tag}`;
};
const formatMonthShort = (year: number, month: number) => monthShortFormatter.format(new Date(Date.UTC(year, month - 1, 1)));
const formatMonthLong = (year: number, month: number) => monthLongFormatter.format(new Date(Date.UTC(year, month - 1, 1)));
const colorCssVar = (key: string | null | undefined) => {
  const safe = (key || 'emerald').toLowerCase().replace(/[^a-z0-9-]/g, '');
  return `--ui-color-${safe}-500`;
};
const phaseColorValue = (colorKey: string | null | undefined) => {
  if (!colorKey) return 'rgb(156, 220, 168)';
  return `var(${colorCssVar(colorKey)}, rgb(156, 220, 168))`;
};
const phaseFill = (phase: MilestonePhase, activeId: string | null) => {
  const base = phaseColorValue(phase.colorKey);
  if (activeId && activeId !== phase.id) {
    return `color-mix(in srgb, ${base} 68%, white 32%)`;
  }
  return `color-mix(in srgb, ${base} 88%, white 12%)`;
};

const years = computed<TimelineYear[]>(() => {
  const result: TimelineYear[] = [];
  for (let year = birthYear.value; year <= endYear.value; year += 1) {
    result.push({
      id: `year-${year}`,
      year,
      startMonth: year === birthYear.value ? birthMonth.value : 1,
      endMonth: year === endYear.value ? endMonth.value : 12
    });
  }
  return result;
});

const frameWidthPx = computed(() => {
  const measured = canvasWidthPx.value > 0 ? canvasWidthPx.value : 980;
  return Math.max(640, measured);
});
const flowStartX = computed(() => TRACK_EDGE_SAFE_INSET_PX + TURN_RADIUS_PX);
const flowEndX = computed(() => frameWidthPx.value - TRACK_EDGE_SAFE_INSET_PX - TURN_RADIUS_PX);
const usableFlowWidthPx = computed(() => flowEndX.value - flowStartX.value);
const baseYearWidthPx = computed(() => clampNumber(Math.round(usableFlowWidthPx.value / 12), 54, 74));

const rowEventMap = computed(() => {
  const map = new Map<number, MilestoneEvent[]>();
  for (const event of props.events ?? []) {
    const year = parseDateKeyToUTC(event.eventDate).getUTCFullYear();
    const bucket = map.get(year) ?? [];
    bucket.push(event);
    map.set(year, bucket);
  }
  for (const bucket of map.values()) {
    bucket.sort(eventSort);
  }
  return map;
});

const rowBoundaryMap = computed(() => {
  const map = new Map<number, PhaseBoundary[]>();
  for (const phase of props.phases ?? []) {
    const startDt = parseDateKeyToUTC(phase.startDate);
    const startYearLocal = startDt.getUTCFullYear();
    const startMonthLocal = startDt.getUTCMonth() + 1;
    const startBucket = map.get(startYearLocal) ?? [];
    startBucket.push({ phase, kind: 'start', month: startMonthLocal });
    map.set(startYearLocal, startBucket);

    if (phase.endDate) {
      const endDtLocal = parseDateKeyToUTC(phase.endDate);
      const endYearLocal = endDtLocal.getUTCFullYear();
      const endMonthLocal = endDtLocal.getUTCMonth() + 1;
      const endBucket = map.get(endYearLocal) ?? [];
      endBucket.push({ phase, kind: 'end', month: endMonthLocal });
      map.set(endYearLocal, endBucket);
    }
  }
  for (const bucket of map.values()) {
    bucket.sort((left, right) => {
      if (left.month !== right.month) return left.month - right.month;
      const phaseOrder = phaseSort(left.phase, right.phase);
      if (phaseOrder !== 0) return phaseOrder;
      return left.kind.localeCompare(right.kind);
    });
  }
  return map;
});

const phaseById = computed(() => new Map((props.phases ?? []).map((phase) => [phase.id, phase])));

const activePhasesByYear = computed(() => {
  const yearMap = new Map<number, MilestonePhase[]>();
  for (const yearData of years.value) {
    const yearStartKey = monthStartDateKey(yearData.year, yearData.startMonth);
    const yearEndKey = monthEndDateKey(yearData.year, yearData.endMonth);
    const activeForYear = [...(props.phases ?? [])]
      .filter((phase) => phase.startDate <= yearEndKey && (phase.endDate ?? endDateKey.value) >= yearStartKey)
      .sort(phaseSort)
      .slice(0, 3);
    yearMap.set(yearData.year, activeForYear);
  }
  return yearMap;
});

const eventGroupsByYear = computed(() => {
  const map = new Map<number, Map<number, MilestoneEvent[]>>();
  for (const yearData of years.value) {
    const yearEvents = rowEventMap.value.get(yearData.year) ?? [];
    const grouped = new Map<number, MilestoneEvent[]>();
    for (const event of yearEvents) {
      const month = parseDateKeyToUTC(event.eventDate).getUTCMonth() + 1;
      const bucket = grouped.get(month) ?? [];
      bucket.push(event);
      grouped.set(month, bucket);
    }
    for (const bucket of grouped.values()) {
      bucket.sort(eventSort);
    }
    map.set(yearData.year, grouped);
  }
  return map;
});

const activePhaseFocusId = computed(() => props.hoveredPhaseId ?? phaseTooltip.value?.phaseId ?? null);

function phaseForEvent(event: MilestoneEvent) {
  if (!event.phaseId) return null;
  return phaseById.value.get(event.phaseId) ?? null;
}

function attributedPhaseForYear(events: MilestoneEvent[], activePhases: MilestonePhase[]) {
  const linked = new Map<string, { phase: MilestonePhase; count: number }>();
  events.forEach((event) => {
    const phase = phaseForEvent(event);
    if (!phase) return;
    const current = linked.get(phase.id);
    linked.set(phase.id, { phase, count: (current?.count ?? 0) + 1 });
  });
  const ranked = [...linked.values()].sort((left, right) => {
    if (left.count !== right.count) return right.count - left.count;
    return phaseSort(left.phase, right.phase);
  });
  return ranked[0]?.phase ?? activePhases[0] ?? null;
}

function capsuleBorderColorForPhase(phase: MilestonePhase | null) {
  if (!phase) return DEFAULT_CAPSULE_BORDER;
  return `color-mix(in srgb, ${phaseColorValue(phase.colorKey)} 58%, rgba(255,255,255,0.72) 42%)`;
}

function capsuleBackgroundForPhase(phase: MilestonePhase | null) {
  if (!phase) return DEFAULT_CAPSULE_BG;
  return `color-mix(in srgb, ${phaseColorValue(phase.colorKey)} 24%, rgba(255,255,255,0.14) 76%)`;
}

function laneLayout(count: number) {
  if (count <= 1) {
    return { height: 14, offsets: [0] };
  }
  if (count === 2) {
    return { height: 8, offsets: [-5, 5] };
  }
  return { height: 6, offsets: [-8, 0, 8] };
}

function bandForPhase(activePhases: MilestonePhase[], phaseId: string, centerY: number) {
  const index = activePhases.findIndex((phase) => phase.id === phaseId);
  if (index === -1) return null;
  const layout = laneLayout(activePhases.length);
  const offset = layout.offsets[index] ?? 0;
  const height = layout.height;
  return {
    centerY: centerY + offset,
    height,
    top: centerY + offset - (height / 2)
  };
}

function bandOrStub(activePhases: MilestonePhase[], phaseId: string, centerY: number) {
  return bandForPhase(activePhases, phaseId, centerY) ?? {
    centerY,
    height: PHASE_TRANSITION_STUB_HEIGHT_PX,
    top: centerY - (PHASE_TRANSITION_STUB_HEIGHT_PX / 2)
  };
}

function buildTubePath(
  startX: number,
  startY: number,
  startHeight: number,
  endX: number,
  endY: number,
  endHeight: number,
  control1X: number,
  control2X: number
) {
  if (startHeight <= 0 && endHeight <= 0) return '';

  if (startHeight <= 0) {
    const endTop = endY - (endHeight / 2);
    const endBottom = endY + (endHeight / 2);
    return [
      `M ${startX} ${startY}`,
      `C ${control1X} ${startY}, ${control2X} ${endTop}, ${endX} ${endTop}`,
      `L ${endX} ${endBottom}`,
      `C ${control2X} ${endBottom}, ${control1X} ${startY}, ${startX} ${startY}`,
      'Z'
    ].join(' ');
  }

  if (endHeight <= 0) {
    const startTop = startY - (startHeight / 2);
    const startBottom = startY + (startHeight / 2);
    return [
      `M ${startX} ${startTop}`,
      `C ${control1X} ${startTop}, ${control2X} ${endY}, ${endX} ${endY}`,
      `L ${endX} ${endY}`,
      `C ${control2X} ${endY}, ${control1X} ${startBottom}, ${startX} ${startBottom}`,
      'Z'
    ].join(' ');
  }

  const startTop = startY - (startHeight / 2);
  const startBottom = startY + (startHeight / 2);
  const endTop = endY - (endHeight / 2);
  const endBottom = endY + (endHeight / 2);
  return [
    `M ${startX} ${startTop}`,
    `C ${control1X} ${startTop}, ${control2X} ${endTop}, ${endX} ${endTop}`,
    `L ${endX} ${endBottom}`,
    `C ${control2X} ${endBottom}, ${control1X} ${startBottom}, ${startX} ${startBottom}`,
    'Z'
  ].join(' ');
}

const yearDrafts = computed<YearDraft[]>(() => {
  return years.value.map((yearData) => {
    const events = [...(rowEventMap.value.get(yearData.year) ?? [])];
    const boundaries = [...(rowBoundaryMap.value.get(yearData.year) ?? [])];
    const eventGroups = new Map(eventGroupsByYear.value.get(yearData.year) ?? []);
    const activePhases = [...(activePhasesByYear.value.get(yearData.year) ?? [])];
    const visibleMonths = [...eventGroups.keys()]
      .filter((month) => month >= yearData.startMonth && month <= yearData.endMonth)
      .sort((left, right) => left - right);
    const state: TimelineYearState = visibleMonths.length === 0 ? 'empty' : 'expanded';
    const capsulePhase = attributedPhaseForYear(events, activePhases);

    if (state === 'empty') {
      return {
        yearData,
        state,
        events,
        boundaries,
        eventGroups,
        activePhases,
        capsulePhase,
        nominalWidth: baseYearWidthPx.value
      };
    }

    let targetWidth = CAPSULE_PADDING_X_PX * 2;
    visibleMonths.forEach((month, monthIndex) => {
      const label = formatMonthShort(yearData.year, month);
      const monthEvents = [...(eventGroups.get(month) ?? [])];
      const pillWidths = monthEvents.map((event) => {
        const labelText = getMilestoneEventLabel(event);
        return clampNumber(estimateTextWidth(labelText, EVENT_PILL_CHAR_PX, 26), EVENT_PILL_MIN_WIDTH_PX, EVENT_PILL_MAX_WIDTH_PX);
      });
      const pillRowWidth = pillWidths.length
        ? pillWidths.reduce((sum, current) => sum + current, 0) + (Math.max(0, pillWidths.length - 1) * EVENT_PILL_GAP_PX)
        : 0;
      const labelWidth = estimateTextWidth(label, MONTH_LABEL_CHAR_PX, 4);
      const slotWidth = Math.max(EVENT_GROUP_MIN_WIDTH_PX, Math.max(pillRowWidth, labelWidth) + (MONTH_GROUP_PADDING_X_PX * 2));
      targetWidth += slotWidth;
      if (monthIndex < visibleMonths.length - 1) targetWidth += MONTH_SLOT_GAP_PX;
    });
    const unitCount = Math.max(2, Math.ceil(targetWidth / baseYearWidthPx.value));

    return {
      yearData,
      state,
      events,
      boundaries,
      eventGroups,
      activePhases,
      capsulePhase,
      nominalWidth: Math.max(EXPANDED_MIN_WIDTH_PX, Math.min(unitCount * baseYearWidthPx.value, usableFlowWidthPx.value - baseYearWidthPx.value))
    };
  });
});

const packedRows = computed<RowVisual[]>(() => {
  const rows: Array<{ items: YearDraft[]; nominalWidth: number }> = [];
  let currentItems: YearDraft[] = [];
  let currentWidth = 0;

  for (const draft of yearDrafts.value) {
    const required = draft.nominalWidth;
    if (currentItems.length > 0 && currentWidth + required > usableFlowWidthPx.value) {
      rows.push({ items: currentItems, nominalWidth: currentWidth });
      currentItems = [];
      currentWidth = 0;
    }
    currentItems.push(draft);
    currentWidth += required;
  }

  if (currentItems.length) {
    rows.push({ items: currentItems, nominalWidth: currentWidth });
  }

  return rows.map((bucket, rowIndex) => {
    const direction: 'ltr' | 'rtl' = rowIndex % 2 === 0 ? 'ltr' : 'rtl';
    const top = CANVAS_TOP_PAD_PX + (rowIndex * ROW_PITCH_PX);
    const centerY = top + (ROW_HEIGHT_PX / 2);
    const widthScale = bucket.nominalWidth > 0 ? usableFlowWidthPx.value / bucket.nominalWidth : 1;
    const items: YearVisual[] = [];
    let cursor = direction === 'ltr' ? flowStartX.value : flowEndX.value;

    for (const draft of bucket.items) {
      const width = draft.nominalWidth * widthScale;
      const xStart = direction === 'ltr' ? cursor : cursor - width;
      const xEnd = direction === 'ltr' ? cursor + width : cursor;
      cursor = direction === 'ltr' ? xEnd : xStart;
      const age = draft.yearData.year - birthYear.value;
      const activePhases = [...draft.activePhases];

      if (draft.state === 'empty') {
        const tickX = xStart + (width / 2);
        items.push({
          yearData: draft.yearData,
          state: 'empty',
          rowIndex,
          direction,
          top,
          centerY,
          xStart,
          xEnd,
          width,
          age,
          events: draft.events,
          boundaries: draft.boundaries,
          activePhases,
          capsulePhase: null,
          monthSlots: [],
          visibleMonths: [],
          slices: [{
            id: `${draft.yearData.id}-slice`,
            rowIndex,
            direction,
            left: xStart,
            right: xEnd,
            centerY,
            activePhases
          }],
          emptyTickX: tickX,
          capsuleTop: null,
          capsuleHeight: null
        });
        continue;
      }

      const visibleOrder = [...draft.eventGroups.keys()]
        .filter((month) => month >= draft.yearData.startMonth && month <= draft.yearData.endMonth)
        .sort((left, right) => direction === 'ltr' ? left - right : right - left);
      const capsuleTop = centerY - (CAPSULE_HEIGHT_PX / 2);
      const monthSlots: MonthSlotLayout[] = [];
      const rawSlots = visibleOrder.map((month) => {
        const events = [...(draft.eventGroups.get(month) ?? [])];
        const label = formatMonthShort(draft.yearData.year, month);
        const pillWidths = events.map((event) => {
          const labelText = getMilestoneEventLabel(event);
          return clampNumber(estimateTextWidth(labelText, EVENT_PILL_CHAR_PX, 26), EVENT_PILL_MIN_WIDTH_PX, EVENT_PILL_MAX_WIDTH_PX);
        });
        const pillRowWidth = pillWidths.reduce((sum, current) => sum + current, 0) + (Math.max(0, pillWidths.length - 1) * EVENT_PILL_GAP_PX);
        const labelWidth = estimateTextWidth(label, MONTH_LABEL_CHAR_PX, 4);
        const slotWidth = Math.max(EVENT_GROUP_MIN_WIDTH_PX, Math.max(pillRowWidth, labelWidth) + (MONTH_GROUP_PADDING_X_PX * 2));
        return { month, label, events, pillWidths, slotWidth, pillRowWidth };
      });
      const rawWidth = rawSlots.reduce((sum, slot) => sum + slot.slotWidth, 0);
      const availableWidth = Math.max(0, width - (CAPSULE_PADDING_X_PX * 2));
      const gapCount = Math.max(0, rawSlots.length - 1);
      const gapWidth = gapCount > 0 ? Math.max(MONTH_SLOT_GAP_PX, (availableWidth - rawWidth) / gapCount) : 0;
      const filledWidth = rawWidth + (gapCount * gapWidth);
      let slotCursor = xStart + CAPSULE_PADDING_X_PX + Math.max(0, (availableWidth - filledWidth) / 2);

      rawSlots.forEach((slot) => {
        const pills: EventPillLayout[] = [];
        const leftStart = slotCursor + ((slot.slotWidth - slot.pillRowWidth) / 2);
        let pillCursor = leftStart;
        slot.events.forEach((event, index) => {
          const pillWidth = slot.pillWidths[index] ?? EVENT_PILL_MIN_WIDTH_PX;
          pills.push({
            id: `${event.id}-pill`,
            event,
            label: getMilestoneEventLabel(event),
            width: pillWidth,
            left: pillCursor
          });
          pillCursor += pillWidth + EVENT_PILL_GAP_PX;
        });

        const centerX = slotCursor + (slot.slotWidth / 2);
        monthSlots.push({
          id: `${draft.yearData.id}-month-${slot.month}`,
          month: slot.month,
          key: monthKey(draft.yearData.year, slot.month),
          label: slot.label,
          left: slotCursor,
          width: slot.slotWidth,
          centerX,
          isVisible: slot.events.length > 0,
          hasEvents: slot.events.length > 0,
          hasBoundary: false,
          events: slot.events,
          pills,
          activePhases
        });
        slotCursor += slot.slotWidth + gapWidth;
      });

      items.push({
        yearData: draft.yearData,
        state: 'expanded',
        rowIndex,
        direction,
        top,
        centerY,
        xStart,
        xEnd,
        width,
        age,
        events: draft.events,
        boundaries: draft.boundaries,
        activePhases,
        capsulePhase: draft.capsulePhase,
        monthSlots,
        visibleMonths: monthSlots.filter((slot) => slot.isVisible),
        slices: [{
          id: `${draft.yearData.id}-slice`,
          rowIndex,
          direction,
          left: xStart,
          right: xEnd,
          centerY,
          activePhases
        }],
        emptyTickX: null,
        capsuleTop,
        capsuleHeight: CAPSULE_HEIGHT_PX
      });
    }

    return {
      id: `row-${rowIndex}`,
      rowIndex,
      direction,
      top,
      centerY,
      items
    };
  });
});

const yearVisuals = computed(() => packedRows.value.flatMap((row) => row.items));
const canvasHeightPx = computed(() => {
  if (!packedRows.value.length) return 0;
  const lastRow = packedRows.value[packedRows.value.length - 1]!;
  return Math.ceil(lastRow.top + ROW_HEIGHT_PX + CANVAS_BOTTOM_PAD_PX);
});

const baseTrackPath = computed(() => {
  if (!packedRows.value.length) return '';
  const parts: string[] = [];
  const firstRow = packedRows.value[0]!;
  const firstStartX = firstRow.direction === 'ltr' ? flowStartX.value : flowEndX.value;
  parts.push(`M ${firstStartX} ${firstRow.centerY}`);

  packedRows.value.forEach((row, rowIndex) => {
    const endX = row.direction === 'ltr' ? flowEndX.value : flowStartX.value;
    parts.push(`L ${endX} ${row.centerY}`);

    const nextRow = packedRows.value[rowIndex + 1];
    if (!nextRow) return;
    const sweep = row.direction === 'ltr' ? 1 : 0;
    parts.push(`A ${TURN_RADIUS_PX} ${TURN_RADIUS_PX} 0 0 ${sweep} ${endX} ${nextRow.centerY}`);
  });
  return parts.join(' ');
});

const rowSlices = computed(() => {
  return packedRows.value.map((row) => {
    const slices = row.items.flatMap((item) => item.slices);
    const ordered = row.direction === 'ltr'
      ? [...slices].sort((left, right) => left.left - right.left)
      : [...slices].sort((left, right) => right.right - left.right);
    return { row, slices: ordered };
  });
});

const ribbonRects = computed<RibbonRect[]>(() => {
  const pieces: RibbonRect[] = [];
  rowSlices.value.forEach(({ slices, row }) => {
    type Run = {
      phase: MilestonePhase;
      left: number;
      right: number;
      centerY: number;
      height: number;
    };

    const activeRuns = new Map<string, Run>();
    const flushRun = (phaseId: string) => {
      const run = activeRuns.get(phaseId);
      if (!run) return;
      pieces.push({
        id: `run-${row.rowIndex}-${phaseId}-${run.left}-${run.right}`,
        phaseId,
        phaseTitle: run.phase.title,
        fill: phaseFill(run.phase, activePhaseFocusId.value),
        left: run.left,
        top: run.centerY - (run.height / 2),
        width: Math.max(1, run.right - run.left),
        height: run.height,
        tooltipX: run.left + ((run.right - run.left) / 2),
        tooltipY: run.centerY - (run.height / 2) - 10
      });
      activeRuns.delete(phaseId);
    };

    slices.forEach((slice) => {
      const slicePhaseIds = new Set(slice.activePhases.map((phase) => phase.id));
      for (const phaseId of [...activeRuns.keys()]) {
        if (!slicePhaseIds.has(phaseId)) {
          flushRun(phaseId);
        }
      }

      slice.activePhases.forEach((phase) => {
        const band = bandForPhase(slice.activePhases, phase.id, row.centerY);
        if (!band) return;
        const existing = activeRuns.get(phase.id);
        if (!existing) {
          activeRuns.set(phase.id, {
            phase,
            left: slice.left,
            right: slice.right,
            centerY: band.centerY,
            height: band.height
          });
          return;
        }

        const sameLane = Math.abs(existing.centerY - band.centerY) < 0.25 && Math.abs(existing.height - band.height) < 0.25;
        if (!sameLane) {
          flushRun(phase.id);
          activeRuns.set(phase.id, {
            phase,
            left: slice.left,
            right: slice.right,
            centerY: band.centerY,
            height: band.height
          });
          return;
        }

        existing.left = Math.min(existing.left, slice.left);
        existing.right = Math.max(existing.right, slice.right);
      });
    });

    for (const phaseId of [...activeRuns.keys()]) {
      flushRun(phaseId);
    }
  });
  return pieces;
});

const ribbonSameRowPaths = computed<RibbonPath[]>(() => {
  const paths: RibbonPath[] = [];
  rowSlices.value.forEach(({ slices, row }) => {
    for (let index = 0; index < slices.length - 1; index += 1) {
      const current = slices[index]!;
      const next = slices[index + 1]!;
      const startX = row.direction === 'ltr' ? current.right : current.left;
      const endX = row.direction === 'ltr' ? next.left : next.right;
      const gap = Math.abs(endX - startX);
      if (gap < 2) continue;

      const phaseIds = [...new Set([
        ...current.activePhases.map((phase) => phase.id),
        ...next.activePhases.map((phase) => phase.id)
      ])];

      phaseIds.forEach((phaseId) => {
        const phase = props.phases.find((item) => item.id === phaseId);
        if (!phase) return;
        const currentActualBand = bandForPhase(current.activePhases, phaseId, row.centerY);
        const nextActualBand = bandForPhase(next.activePhases, phaseId, row.centerY);
        if (!currentActualBand && !nextActualBand) return;
        if (
          currentActualBand &&
          nextActualBand &&
          Math.abs(currentActualBand.centerY - nextActualBand.centerY) < 0.25 &&
          Math.abs(currentActualBand.height - nextActualBand.height) < 0.25
        ) {
          return;
        }

        const currentBand = bandOrStub(current.activePhases, phaseId, row.centerY);
        const nextBand = bandOrStub(next.activePhases, phaseId, row.centerY);
        const effectiveGap = Math.max(gap, 8);
        const control1X = row.direction === 'ltr' ? startX + (effectiveGap * 0.45) : startX - (effectiveGap * 0.45);
        const control2X = row.direction === 'ltr' ? endX - (effectiveGap * 0.45) : endX + (effectiveGap * 0.45);
        const d = buildTubePath(
          startX,
          currentBand.centerY,
          currentBand.height,
          endX,
          nextBand.centerY,
          nextBand.height,
          control1X,
          control2X
        );
        if (!d) return;
        paths.push({
          id: `${current.id}-${next.id}-${phaseId}-path`,
          phaseId,
          phaseTitle: phase.title,
          fill: phaseFill(phase, activePhaseFocusId.value),
          d,
          tooltipX: (startX + endX) / 2,
          tooltipY: Math.min(currentBand.centerY, nextBand.centerY) - 18
        });
      });
    }
  });
  return paths;
});

const ribbonTurnPaths = computed<RibbonPath[]>(() => {
  const paths: RibbonPath[] = [];
  for (let rowIndex = 0; rowIndex < packedRows.value.length - 1; rowIndex += 1) {
    const row = packedRows.value[rowIndex]!;
    const nextRow = packedRows.value[rowIndex + 1]!;
    const currentSlices = rowSlices.value[rowIndex]?.slices ?? [];
    const nextSlices = rowSlices.value[rowIndex + 1]?.slices ?? [];
    const currentEdge = currentSlices[currentSlices.length - 1];
    const nextEdge = nextSlices[0];
    if (!currentEdge || !nextEdge) continue;

    const startX = row.direction === 'ltr' ? currentEdge.right : currentEdge.left;
    const endX = nextRow.direction === 'ltr' ? nextEdge.left : nextEdge.right;
    const controlX = row.direction === 'ltr' ? Math.max(startX, endX) + TURN_RADIUS_PX : Math.min(startX, endX) - TURN_RADIUS_PX;
    const phaseIds = [...new Set([
      ...currentEdge.activePhases.map((phase) => phase.id),
      ...nextEdge.activePhases.map((phase) => phase.id)
    ])];

    phaseIds.forEach((phaseId) => {
      const phase = props.phases.find((item) => item.id === phaseId);
      if (!phase) return;
      const currentActualBand = bandForPhase(currentEdge.activePhases, phaseId, row.centerY);
      const nextActualBand = bandForPhase(nextEdge.activePhases, phaseId, nextRow.centerY);
      if (!currentActualBand && !nextActualBand) return;
      const currentBand = bandOrStub(currentEdge.activePhases, phaseId, row.centerY);
      const nextBand = bandOrStub(nextEdge.activePhases, phaseId, nextRow.centerY);
      const d = buildTubePath(
        startX,
        currentBand.centerY,
        currentBand.height,
        endX,
        nextBand.centerY,
        nextBand.height,
        controlX,
        controlX
      );
      if (!d) return;
      paths.push({
        id: `turn-${row.rowIndex}-${nextRow.rowIndex}-${phaseId}`,
        phaseId,
        phaseTitle: phase.title,
        fill: phaseFill(phase, activePhaseFocusId.value),
        d,
        tooltipX: controlX,
        tooltipY: Math.min(currentBand.centerY, nextBand.centerY) - 18
      });
    });
  }
  return paths;
});

const currentMonthKey = computed(() => {
  if (!import.meta.client) return '1970-01';
  const now = new Date();
  const tz = props.timeZone ?? undefined;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit'
    }).formatToParts(now);
    const year = parts.find((part) => part.type === 'year')?.value;
    const month = parts.find((part) => part.type === 'month')?.value;
    if (year && month) return `${year}-${month}`;
  } catch {
    return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  }
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
});

const yearForCurrentMonth = computed(() => {
  const [yearRaw] = currentMonthKey.value.split('-');
  return Number(yearRaw);
});

const setYearEl = (visual: YearVisual, el: Element | ComponentPublicInstance | null) => {
  if (!import.meta.client) return;
  if (!el || !(el instanceof Element)) return;
  if (yearForCurrentMonth.value === visual.yearData.year) {
    currentYearEl.value = el as HTMLElement;
  }
};

const phaseTooltip = ref<PhaseTooltip | null>(null);
const mediaHover = ref<MediaHoverState | null>(null);
const mediaHoverPinned = ref(false);
const mediaHoverCache = ref<Record<string, { loading: boolean; error: string | null; items: MilestoneEventMediaItem[] }>>({});
const carouselPausedUntil = ref(0);
let mediaHoverTimer: ReturnType<typeof setTimeout> | null = null;
let carouselTimer: ReturnType<typeof setInterval> | null = null;
let carouselResumeTimer: ReturnType<typeof setTimeout> | null = null;

function stopCarousel() {
  if (carouselTimer) clearInterval(carouselTimer);
  carouselTimer = null;
}

function startCarousel() {
  stopCarousel();
  carouselTimer = setInterval(() => {
    const hover = mediaHover.value;
    if (!hover) return;
    if (Date.now() < carouselPausedUntil.value) return;
    const items = mediaHoverCache.value[hover.eventId]?.items ?? [];
    if (items.length <= 1) return;
    mediaHover.value = {
      ...hover,
      activeIndex: (hover.activeIndex + 1) % items.length
    };
  }, 1900);
}

function pauseCarouselTemporarily() {
  carouselPausedUntil.value = Date.now() + 1400;
  if (carouselResumeTimer) clearTimeout(carouselResumeTimer);
  carouselResumeTimer = setTimeout(() => {
    carouselPausedUntil.value = 0;
  }, 1450);
}

function clearMediaHoverSoon() {
  if (!import.meta.client) return;
  if (mediaHoverTimer) clearTimeout(mediaHoverTimer);
  mediaHoverTimer = setTimeout(() => {
    if (!mediaHoverPinned.value) {
      mediaHover.value = null;
    }
  }, 110);
}

async function ensureEventMedia(eventId: string) {
  const existing = mediaHoverCache.value[eventId];
  if (existing && (existing.loading || existing.items.length > 0 || existing.error)) return;

  mediaHoverCache.value = {
    ...mediaHoverCache.value,
    [eventId]: { loading: true, error: null, items: [] }
  };

  try {
    const res = await $fetch<{ items: MilestoneEventMediaItem[] }>(`/api/milestones/events/${eventId}/media`);
    mediaHoverCache.value = {
      ...mediaHoverCache.value,
      [eventId]: { loading: false, error: null, items: res.items ?? [] }
    };
  } catch (err: any) {
    mediaHoverCache.value = {
      ...mediaHoverCache.value,
      [eventId]: {
        loading: false,
        error: err?.statusMessage ?? err?.message ?? 'Failed to load photos',
        items: []
      }
    };
  }
}

function showMediaHover(evt: MouseEvent, eventId: string) {
  if (!import.meta.client) return;
  if (mediaHoverTimer) clearTimeout(mediaHoverTimer);
  const target = evt.currentTarget as HTMLElement | null;
  const container = innerEl.value;
  if (!target || !container) return;
  const targetRect = target.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  mediaHover.value = {
    eventId,
    x: clampNumber(
      targetRect.left - containerRect.left + (targetRect.width / 2),
      HOVERCARD_WIDTH_PX / 2,
      frameWidthPx.value - (HOVERCARD_WIDTH_PX / 2)
    ),
    y: targetRect.bottom - containerRect.top + 12,
    activeIndex: 0
  };
  carouselPausedUntil.value = 0;
  void ensureEventMedia(eventId);
}

function mediaPreviewUrl(item: MilestoneEventMediaItem) {
  return withCacheVersion(item.originalUrl, item.createdAt);
}

function showPhaseTooltip(evt: MouseEvent, phaseId: string, phaseTitle: string) {
  const container = innerEl.value;
  if (!container) return;
  const containerRect = container.getBoundingClientRect();
  phaseTooltip.value = {
    phaseId,
    title: phaseTitle,
    x: evt.clientX - containerRect.left,
    y: evt.clientY - containerRect.top - 12
  };
  emit('hover-phase', phaseId);
}

function movePhaseTooltip(evt: MouseEvent) {
  const tooltip = phaseTooltip.value;
  const container = innerEl.value;
  if (!tooltip || !container) return;
  const containerRect = container.getBoundingClientRect();
  phaseTooltip.value = {
    ...tooltip,
    x: evt.clientX - containerRect.left,
    y: evt.clientY - containerRect.top - 12
  };
}

function clearPhaseTooltip() {
  phaseTooltip.value = null;
  emit('hover-phase', null);
}

const activeMediaItems = computed(() => {
  const eventId = mediaHover.value?.eventId;
  if (!eventId) return [];
  return mediaHoverCache.value[eventId]?.items ?? [];
});
const activeMediaItem = computed(() => {
  if (!mediaHover.value) return null;
  const items = activeMediaItems.value;
  if (!items.length) return null;
  const index = clampNumber(mediaHover.value.activeIndex, 0, items.length - 1);
  return items[index] ?? null;
});

watch(
  () => mediaHover.value?.eventId,
  () => {
    if (mediaHover.value) {
      startCarousel();
      return;
    }
    stopCarousel();
  }
);

watch(
  () => activeMediaItems.value.length,
  (length) => {
    if (!mediaHover.value) return;
    if (length === 0) return;
    if (mediaHover.value.activeIndex >= length) {
      mediaHover.value = {
        ...mediaHover.value,
        activeIndex: 0
      };
    }
  }
);

watch(
  () => yearForCurrentMonth.value,
  async () => {
    if (!import.meta.client || didAutoScrollToCurrentRow.value) return;
    const el = currentYearEl.value;
    if (!el) return;

    await nextTick();
    requestAnimationFrame(() => {
      const rect = el.getBoundingClientRect();
      const headerRaw = getComputedStyle(document.documentElement).getPropertyValue('--app-header-h').trim();
      const headerPx = Number.parseFloat(headerRaw) || 0;
      const target = window.scrollY + rect.top - (window.innerHeight / 2) + (rect.height / 2) - (headerPx / 2);
      window.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
      didAutoScrollToCurrentRow.value = true;
    });
  },
  { immediate: true }
);

function tooltipText(visual: YearVisual) {
  return `Year ${visual.yearData.year} • Age ${visual.age}`;
}

function isHoveredMonth(key: string) {
  return props.hoveredMonthKey === key;
}

function handleMonthCreate(year: number, month: number) {
  emit('select-month', {
    monthKey: monthKey(year, month),
    year,
    month,
    defaultEventDate: monthStartDateKey(year, month)
  });
}

onMounted(() => {
  if (!import.meta.client) return;
  const el = viewportEl.value;
  if (!el || typeof ResizeObserver === 'undefined') return;
  const observer = new ResizeObserver(() => {
    canvasWidthPx.value = Math.ceil(el.getBoundingClientRect().width);
  });
  observer.observe(el);
  canvasWidthPx.value = Math.ceil(el.getBoundingClientRect().width);
  onBeforeUnmount(() => observer.disconnect());
});

onBeforeUnmount(() => {
  if (mediaHoverTimer) clearTimeout(mediaHoverTimer);
  if (carouselResumeTimer) clearTimeout(carouselResumeTimer);
  stopCarousel();
});
</script>

<template>
  <div ref="viewportEl" class="relative w-full overflow-hidden">
    <div ref="innerEl" class="relative mx-auto" :style="{ width: `${frameWidthPx}px`, height: `${canvasHeightPx}px` }">
      <svg class="absolute inset-0" :width="frameWidthPx" :height="canvasHeightPx">
        <defs>
          <linearGradient id="milestones-neutral-ribbon" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" :stop-color="TRACK_GRADIENT_TOP" />
            <stop offset="100%" :stop-color="TRACK_GRADIENT_BOTTOM" />
          </linearGradient>
        </defs>

        <path
          :d="baseTrackPath"
          fill="none"
          stroke="url(#milestones-neutral-ribbon)"
          :stroke-width="TRACK_STROKE_PX"
          stroke-linecap="round"
          stroke-linejoin="round"
        />

        <path
          v-for="path in ribbonTurnPaths"
          :key="path.id"
          :d="path.d"
          :fill="path.fill"
          class="cursor-pointer transition-opacity"
          @mouseenter="showPhaseTooltip($event, path.phaseId, path.phaseTitle)"
          @mousemove="movePhaseTooltip($event)"
          @mouseleave="clearPhaseTooltip"
        />

        <path
          v-for="path in ribbonSameRowPaths"
          :key="path.id"
          :d="path.d"
          :fill="path.fill"
          class="cursor-pointer transition-opacity"
          @mouseenter="showPhaseTooltip($event, path.phaseId, path.phaseTitle)"
          @mousemove="movePhaseTooltip($event)"
          @mouseleave="clearPhaseTooltip"
        />

        <rect
          v-for="piece in ribbonRects"
          :key="piece.id"
          :x="piece.left"
          :y="piece.top"
          :width="piece.width"
          :height="piece.height"
          :fill="piece.fill"
          rx="999"
          ry="999"
          class="cursor-pointer transition-opacity"
          @mouseenter="showPhaseTooltip($event, piece.phaseId, piece.phaseTitle)"
          @mousemove="movePhaseTooltip($event)"
          @mouseleave="clearPhaseTooltip"
        />
      </svg>

      <div
        v-for="visual in yearVisuals"
        :key="visual.yearData.id"
        :ref="(el) => setYearEl(visual, el)"
        class="absolute"
        :style="{ left: `${visual.xStart}px`, top: `${visual.top}px`, width: `${visual.width}px`, height: `${ROW_HEIGHT_PX}px` }"
      >
        <UTooltip v-if="visual.state === 'empty'" :text="tooltipText(visual)" :content="{ side: 'top', sideOffset: 8 }">
          <button
            type="button"
            class="group absolute inset-0 rounded-full"
            :aria-label="tooltipText(visual)"
            @click="emit('create-event', monthStartDateKey(visual.yearData.year, visual.yearData.startMonth))"
          >
            <span
              class="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full opacity-80 transition-opacity group-hover:opacity-100"
              :style="{
                width: `${YEAR_TICK_WIDTH_PX}px`,
                height: `${YEAR_TICK_HEIGHT_PX}px`,
                background: YEAR_MARKER_DEFAULT
              }"
            />
          </button>
        </UTooltip>

        <div v-else class="absolute inset-0">
          <div
            class="pointer-events-none absolute inset-x-0 border shadow-sm backdrop-blur-sm"
            :style="{
              top: `${visual.capsuleTop! - visual.top}px`,
              height: `${visual.capsuleHeight}px`,
              borderRadius: `${CAPSULE_RADIUS_PX}px`,
              borderColor: capsuleBorderColorForPhase(visual.capsulePhase),
              background: capsuleBackgroundForPhase(visual.capsulePhase)
            }"
          />

          <div
            class="pointer-events-none absolute left-1/2 -translate-x-1/2 text-[10px] font-semibold tracking-[0.18em] text-muted"
            :style="{ top: `${visual.capsuleTop! - visual.top - 20}px` }"
          >
            {{ visual.yearData.year }}
          </div>

          <button
            v-if="visual.visibleMonths.length === 0"
            type="button"
            class="absolute inset-0 rounded-[22px]"
            :aria-label="`Add event in ${visual.yearData.year}`"
            @click="emit('create-event', monthStartDateKey(visual.yearData.year, visual.yearData.startMonth))"
          />

          <template v-for="month in visual.visibleMonths" :key="month.id">
            <button
              type="button"
              class="absolute rounded-[16px]"
              :style="{
                left: `${month.left - visual.xStart}px`,
                top: `${visual.capsuleTop! - visual.top}px`,
                width: `${month.width}px`,
                height: `${visual.capsuleHeight}px`
              }"
              :aria-label="`${tooltipText(visual)} • ${formatMonthLong(visual.yearData.year, month.month)}`"
              @mouseenter="emit('hover-month', month.key)"
              @mouseleave="emit('hover-month', null)"
              @click="handleMonthCreate(visual.yearData.year, month.month)"
            />

            <span
              class="pointer-events-none absolute -translate-x-1/2 text-[10px] font-semibold tracking-[0.08em] text-muted"
              :style="{
                left: `${month.centerX - visual.xStart}px`,
                top: `${visual.capsuleTop! - visual.top + 9}px`
              }"
            >
              {{ month.label }}
            </span>

            <button
              v-for="pill in month.pills"
              :key="pill.id"
              type="button"
              class="absolute rounded-[14px] border px-2.5 py-1 text-[12px] font-medium shadow-sm backdrop-blur-sm"
              :class="isHoveredMonth(month.key) ? 'ring-1 ring-primary/30' : ''"
              :style="{
                left: `${pill.left - visual.xStart}px`,
                top: `${visual.capsuleTop! - visual.top + 26}px`,
                width: `${pill.width}px`,
                borderColor: EVENT_PILL_BORDER,
                background: EVENT_PILL_BG,
                color: EVENT_PILL_TEXT
              }"
              @mouseenter="showMediaHover($event, pill.event.id); emit('hover-month', month.key)"
              @mouseleave="clearMediaHoverSoon(); emit('hover-month', null)"
              @click.stop="emit('edit-event', pill.event.id)"
            >
              <span class="block truncate">{{ pill.label }}</span>
            </button>
          </template>
        </div>
      </div>

      <div
        v-if="phaseTooltip"
        class="pointer-events-none absolute z-40 -translate-x-1/2 rounded-full border border-default/70 bg-default/96 px-2.5 py-1 text-[11px] font-medium text-default shadow-lg backdrop-blur-sm"
        :style="{ left: `${phaseTooltip.x}px`, top: `${phaseTooltip.y}px` }"
      >
        {{ phaseTooltip.title }}
      </div>

      <div
        v-if="mediaHover"
        class="absolute z-50"
        :style="{ left: `${mediaHover.x}px`, top: `${mediaHover.y}px`, width: `${HOVERCARD_WIDTH_PX}px` }"
        @mouseenter="mediaHoverPinned = true"
        @mouseleave="mediaHoverPinned = false; clearMediaHoverSoon()"
        @mousemove="pauseCarouselTemporarily()"
      >
        <div class="-translate-x-1/2 overflow-hidden rounded-[22px] border border-default/70 bg-default/96 shadow-xl backdrop-blur-md">
          <div v-if="mediaHoverCache[mediaHover.eventId]?.loading" class="p-4 text-sm text-muted">Loading photos...</div>
          <div v-else-if="mediaHoverCache[mediaHover.eventId]?.error" class="p-4 text-sm text-error">
            {{ mediaHoverCache[mediaHover.eventId]?.error }}
          </div>
          <div v-else-if="activeMediaItems.length === 0" class="p-4 text-sm text-muted">
            No photos attached.
          </div>
          <template v-else>
            <a
              v-if="activeMediaItem"
              :href="withCacheVersion(activeMediaItem.originalUrl, activeMediaItem.createdAt)"
              target="_blank"
              rel="noreferrer"
              class="block"
            >
              <img
                :src="mediaPreviewUrl(activeMediaItem)"
                alt=""
                class="h-44 w-full object-cover"
                decoding="async"
              >
            </a>

            <div class="flex items-center justify-between px-3 py-2">
              <div class="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
                {{ mediaHover.activeIndex + 1 }} / {{ activeMediaItems.length }}
              </div>
              <div class="flex items-center gap-1.5">
                <button
                  v-for="(item, index) in activeMediaItems"
                  :key="item.id"
                  type="button"
                  class="h-2 w-2 rounded-full transition-colors"
                  :class="index === mediaHover.activeIndex ? 'bg-primary' : 'bg-primary/25'"
                  @mouseenter="pauseCarouselTemporarily()"
                  @click="mediaHover = { ...mediaHover, activeIndex: index }"
                />
              </div>
            </div>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>
