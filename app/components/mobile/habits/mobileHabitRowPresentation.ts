import type { HabitCardSummary } from '~/components/habits/habitCardModels'
import { isSingleDayBinaryHabit } from '~~/lib/domain/habits'

const DEFAULT_METRIC_CHARACTER_COUNT = 3
const MAX_METRIC_CHARACTER_COUNT = 16
const PIE_CENTER = 10
const PIE_RADIUS = 6.25

type Cadence = {
  interval: number
  unit: 'day' | 'week' | 'month'
}

export type MobileHabitRowPresentation = {
  cadenceLabel: string | null
  isComplete: boolean
  metricCharacterCount: number
  progressPercent: number
  valueLabel: string
}

function getCadence(summary: HabitCardSummary): Cadence | null {
  const config = summary.habit.currentConfig
  if (!config) return null

  if (config.trackingMode === 'boolean' && config.boolean) {
    return {
      interval: config.boolean.interval || 1,
      unit: config.boolean.unit
    }
  }

  if (config.trackingMode === 'measured' && config.measured) {
    return {
      interval: config.measured.cadenceInterval || 1,
      unit: config.measured.cadenceUnit
    }
  }

  return null
}

function getCadenceLabel(summary: HabitCardSummary): string | null {
  const cadence = getCadence(summary)
  if (!cadence || (cadence.interval === 1 && cadence.unit === 'day')) return null

  const unitLabel = cadence.unit === 'week' ? 'W' : cadence.unit === 'month' ? 'M' : 'D'
  return `${cadence.interval}${unitLabel}`
}

function getValueLabel(summary: HabitCardSummary, isComplete: boolean): string {
  if (isSingleDayBinaryHabit(summary.habit)) return isComplete ? 'Done' : 'Not done'

  const ring = summary.progress.ring
  if (ring.showCheck) return 'Done'

  const label = [ring.centerText, ring.centerHint].filter(Boolean).join('')
  if (label === '-') return '—'
  if (label) return label
  return isComplete ? 'Done' : summary.statusLabel
}

function getMetricCharacterCount(valueLabel: string, cadenceLabel: string | null): number {
  const widestLabel = Math.max(valueLabel.length, cadenceLabel?.length ?? 0)
  return Math.min(MAX_METRIC_CHARACTER_COUNT, Math.max(DEFAULT_METRIC_CHARACTER_COUNT, widestLabel))
}

export function presentMobileHabitRow(summary: HabitCardSummary): MobileHabitRowPresentation {
  const isComplete = summary.progress.ring.showCheck || summary.statusKey === 'completed'
  const cadenceLabel = getCadenceLabel(summary)
  const valueLabel = getValueLabel(summary, isComplete)

  return {
    cadenceLabel,
    isComplete,
    metricCharacterCount: getMetricCharacterCount(valueLabel, cadenceLabel),
    progressPercent: Math.min(100, Math.max(0, summary.progress.ring.ratio * 100)),
    valueLabel
  }
}

export function getSectionMetricCharacterCount(cards: HabitCardSummary[]): number {
  return cards.reduce(
    (widest, card) => Math.max(widest, presentMobileHabitRow(card).metricCharacterCount),
    DEFAULT_METRIC_CHARACTER_COUNT
  )
}

export function getMobileHabitPieSlicePath(progressPercent: number): string | null {
  const boundedProgress = Math.min(100, Math.max(0, progressPercent))
  if (boundedProgress <= 0 || boundedProgress >= 100) return null

  const endAngle = (boundedProgress / 100) * Math.PI * 2 - Math.PI / 2
  const endX = PIE_CENTER + PIE_RADIUS * Math.cos(endAngle)
  const endY = PIE_CENTER + PIE_RADIUS * Math.sin(endAngle)
  const largeArcFlag = boundedProgress > 50 ? 1 : 0

  return [
    `M ${PIE_CENTER} ${PIE_CENTER}`,
    `L ${PIE_CENTER} ${PIE_CENTER - PIE_RADIUS}`,
    `A ${PIE_RADIUS} ${PIE_RADIUS} 0 ${largeArcFlag} 1 ${endX.toFixed(3)} ${endY.toFixed(3)}`,
    'Z'
  ].join(' ')
}
