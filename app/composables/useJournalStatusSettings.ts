import type { JournalStatusOption, JournalStatusSeries } from '~~/lib/domain/journal'
import {
  JOURNAL_PRESET_SWATCH_VALUES,
  JOURNAL_STATUS_MAX_OPTIONS,
  JOURNAL_STATUS_MAX_SERIES,
  cloneJournalStatusSeries,
  createDefaultJournalStatusSeries
} from '~~/lib/domain/journal'

export type JournalStatusDeleteTarget =
  | { kind: 'group'; seriesId: string; label: string; used: boolean }
  | { kind: 'option'; seriesId: string; optionId: string; label: string; used: boolean }

const normalizeLabel = (value: string) => value.replace(/\s+/g, ' ').trim().slice(0, 40).trim()

const makeId = (prefix: string) => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`.slice(0, 48)
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.round(Math.random() * 1000)}`.slice(0, 48)
}

const reorder = <T>(items: T[], from: number, to: number) => {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return items
  const next = [...items]
  const [moved] = next.splice(from, 1)
  if (moved === undefined) return items
  next.splice(to, 0, moved)
  return next
}

const normalizeSeries = (items: JournalStatusSeries[]) => items.map((series) => ({
  ...series,
  label: normalizeLabel(series.label),
  options: series.options.map((option, index) => ({
    ...option,
    label: normalizeLabel(option.label),
    sortOrder: index
  }))
}))

export const validateJournalStatusSeries = (items: JournalStatusSeries[]) => {
  const groupLabels = new Set<string>()
  for (const series of items) {
    const groupLabel = normalizeLabel(series.label)
    if (!groupLabel) return 'Status group names cannot be empty.'
    const groupKey = groupLabel.toLocaleLowerCase()
    if (groupLabels.has(groupKey)) return `A status group named ${groupLabel} already exists.`
    groupLabels.add(groupKey)
    if (series.options.length < 2) return `${groupLabel} needs at least two options.`
    if (series.options.length > JOURNAL_STATUS_MAX_OPTIONS) return `${groupLabel} can have at most ${JOURNAL_STATUS_MAX_OPTIONS} options.`

    const optionLabels = new Set<string>()
    for (const option of series.options) {
      const optionLabel = normalizeLabel(option.label)
      if (!optionLabel) return `${groupLabel} has an empty status option.`
      const optionKey = optionLabel.toLocaleLowerCase()
      if (optionLabels.has(optionKey)) return `${groupLabel} already has a status named ${optionLabel}.`
      optionLabels.add(optionKey)
    }
  }
  return null
}

export function useJournalStatusSettings() {
  const preferences = useUserPreferences()
  const { removeMetadataReferences } = useJournalData()
  const error = useState<string | null>('mobile.settings.status-error', () => null)
  const pendingDelete = useState<JournalStatusDeleteTarget | null>('mobile.settings.status-delete', () => null)
  const draft = useState<JournalStatusSeries | null>('mobile.settings.status-draft', () => null)
  const deletedOptions = useState<Array<{ seriesId: string; optionId: string }>>('mobile.settings.status-deleted-options', () => [])
  const saving = useState('mobile.settings.status-saving', () => false)

  const commitSeries = async (items: JournalStatusSeries[]) => {
    const normalized = normalizeSeries(items)
    const validationError = validateJournalStatusSeries(normalized)
    if (validationError) {
      error.value = validationError
      return false
    }
    preferences.setJournalStatusSeries(normalized)
    const saved = await preferences.persistNow()
    error.value = saved ? null : 'Could not save status groups. Try again.'
    return saved
  }

  const usageForOption = async (seriesId: string, optionId: string) => {
    try {
      const result = await $fetch<{ usedDays: number }>('/api/journal/metadata-usage', {
        query: { kind: 'status', seriesId, optionId }
      })
      return Number(result.usedDays) > 0
    } catch {
      return true
    }
  }

  const cleanReferences = async (items: Array<{ seriesId: string; optionId: string }>) => {
    if (items.length === 0) return true
    try {
      await $fetch('/api/journal/metadata-cleanup', {
        method: 'POST',
        body: { statusOptions: items, tagIds: [] }
      })
      removeMetadataReferences({ statusOptions: items })
      return true
    } catch {
      error.value = 'Could not update existing journal entries. Try again.'
      return false
    }
  }

  const moveGroup = async (from: number, to: number) => await commitSeries(reorder(preferences.journalStatusSeries.value, from, to))

  const setEnabled = async (seriesId: string, enabled: boolean) => await commitSeries(
    preferences.journalStatusSeries.value.map((series) => series.id === seriesId ? { ...series, enabled } : series)
  )

  const openDraft = (seriesId: string) => {
    const source = preferences.journalStatusSeries.value.find((series) => series.id === seriesId)
    draft.value = source ? (cloneJournalStatusSeries([source])[0] ?? null) : null
    deletedOptions.value = []
    error.value = source ? null : 'That status group no longer exists.'
    return draft.value
  }

  const createDraft = () => {
    if (preferences.journalStatusSeries.value.length >= JOURNAL_STATUS_MAX_SERIES) {
      error.value = `You can have up to ${JOURNAL_STATUS_MAX_SERIES} status groups.`
      draft.value = null
      return null
    }
    const usedLabels = new Set(preferences.journalStatusSeries.value.map((series) => normalizeLabel(series.label).toLocaleLowerCase()))
    let index = preferences.journalStatusSeries.value.length + 1
    let label = `Status Group ${index}`
    while (usedLabels.has(label.toLocaleLowerCase())) label = `Status Group ${++index}`
    draft.value = {
      id: makeId('series'),
      label,
      source: 'custom',
      enabled: true,
      options: [
        { id: makeId('option'), label: 'Option 1', swatch: 'blue', sortOrder: 0 },
        { id: makeId('option'), label: 'Option 2', swatch: 'amber', sortOrder: 1 }
      ]
    }
    deletedOptions.value = []
    error.value = null
    return draft.value
  }

  const addDraftOption = () => {
    if (!draft.value || draft.value.options.length >= JOURNAL_STATUS_MAX_OPTIONS) return
    let index = draft.value.options.length + 1
    const labels = new Set(draft.value.options.map((option) => option.label.toLocaleLowerCase()))
    while (labels.has(`option ${index}`)) index += 1
    const option: JournalStatusOption = {
      id: makeId('option'),
      label: `Option ${index}`,
      swatch: JOURNAL_PRESET_SWATCH_VALUES[draft.value.options.length % JOURNAL_PRESET_SWATCH_VALUES.length] ?? 'blue',
      sortOrder: draft.value.options.length
    }
    draft.value = { ...draft.value, options: [...draft.value.options, option] }
    error.value = null
  }

  const moveDraftOption = (from: number, to: number) => {
    if (!draft.value) return
    draft.value = { ...draft.value, options: reorder(draft.value.options, from, to).map((option, index) => ({ ...option, sortOrder: index })) }
  }

  const requestOptionDelete = async (optionId: string) => {
    if (!draft.value || draft.value.options.length <= 2) {
      error.value = 'A status group needs at least two options.'
      return
    }
    const option = draft.value.options.find((item) => item.id === optionId)
    if (!option) return
    const persisted = preferences.journalStatusSeries.value.some((series) => series.id === draft.value?.id && series.options.some((item) => item.id === optionId))
    if (persisted) {
      pendingDelete.value = {
        kind: 'option',
        seriesId: draft.value.id,
        optionId,
        label: option.label,
        used: await usageForOption(draft.value.id, optionId)
      }
      return
    }
    removeDraftOption(optionId, false)
  }

  const removeDraftOption = (optionId: string, trackCleanup = true) => {
    if (!draft.value) return
    if (trackCleanup && !deletedOptions.value.some((item) => item.seriesId === draft.value?.id && item.optionId === optionId)) {
      deletedOptions.value = [...deletedOptions.value, { seriesId: draft.value.id, optionId }]
    }
    draft.value = { ...draft.value, options: draft.value.options.filter((option) => option.id !== optionId) }
    error.value = null
  }

  const saveDraft = async () => {
    if (!draft.value || saving.value) return false
    saving.value = true
    try {
      const normalizedDraft = normalizeSeries([draft.value])[0]
      if (!normalizedDraft) return false
      const exists = preferences.journalStatusSeries.value.some((series) => series.id === normalizedDraft.id)
      const next = exists
        ? preferences.journalStatusSeries.value.map((series) => series.id === normalizedDraft.id ? normalizedDraft : series)
        : [...preferences.journalStatusSeries.value, normalizedDraft]
      const validationError = validateJournalStatusSeries(normalizeSeries(next))
      if (validationError) {
        error.value = validationError
        return false
      }
      if (!await cleanReferences(deletedOptions.value)) return false
      const saved = await commitSeries(next)
      if (saved) {
        draft.value = null
        deletedOptions.value = []
      }
      return saved
    } finally {
      saving.value = false
    }
  }

  const requestGroupDelete = async (seriesId: string) => {
    const series = preferences.journalStatusSeries.value.find((item) => item.id === seriesId)
    if (!series) return
    const usage = await Promise.all(series.options.map((option) => usageForOption(series.id, option.id)))
    pendingDelete.value = { kind: 'group', seriesId, label: series.label, used: usage.some(Boolean) }
  }

  const removeGroup = async (series: JournalStatusSeries, clean: boolean) => {
    const references = series.options.map((option) => ({ seriesId: series.id, optionId: option.id }))
    if (clean && !await cleanReferences(references)) return false
    return await commitSeries(preferences.journalStatusSeries.value.filter((item) => item.id !== series.id))
  }

  const confirmDelete = async () => {
    const target = pendingDelete.value
    pendingDelete.value = null
    if (!target) return false
    if (target.kind === 'option') {
      if (target.used && !await cleanReferences([{ seriesId: target.seriesId, optionId: target.optionId }])) return false
      removeDraftOption(target.optionId, false)
      return true
    }
    const series = preferences.journalStatusSeries.value.find((item) => item.id === target.seriesId)
    return series ? await removeGroup(series, target.used) : false
  }

  const reset = async () => {
    const defaults = createDefaultJournalStatusSeries()
    const keep = new Set(defaults.flatMap((series) => series.options.map((option) => `${series.id}:${option.id}`)))
    const removed = preferences.journalStatusSeries.value.flatMap((series) => series.options
      .filter((option) => !keep.has(`${series.id}:${option.id}`))
      .map((option) => ({ seriesId: series.id, optionId: option.id })))
    if (!await cleanReferences(removed)) return false
    return await commitSeries(defaults)
  }

  return {
    series: preferences.journalStatusSeries,
    error,
    pendingDelete,
    draft,
    saving: readonly(saving),
    maxOptions: JOURNAL_STATUS_MAX_OPTIONS,
    maxSeries: JOURNAL_STATUS_MAX_SERIES,
    moveGroup,
    setEnabled,
    openDraft,
    createDraft,
    addDraftOption,
    moveDraftOption,
    requestOptionDelete,
    saveDraft,
    requestGroupDelete,
    confirmDelete,
    reset
  }
}
