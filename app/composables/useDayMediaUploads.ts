/**
 * Invariants: media uploads for one mobile day (MobileJournalEntryModal).
 * One batch at a time, bound to the account and day it started on: attaches go to that day, and only reach the editor
 * (applyItems, failures) while it still shows that day for that account. Failures carry that owner too: Retry and
 * reconnect only take the shown account's and day's, and an account change stops the batch and drops the rest.
 * Cancel (owner, 2026-11-30) stops scheduling at once and aborts part transfers (and waits for those aborts); a
 * completion or attach already sent settles. Attached items stay (an unanswered attach is checked by reading the day,
 * never sent again); uploaded blobs that never attached are removed; a cancelled batch leaves no failures and
 * starts nothing more.
 * A lost attach response keeps its stored blobs and payload: Retry re-sends the same media ID (a repeat attach is a
 * no-op on the server), so one file never attaches twice. A server rejection (4xx) removes the blobs instead.
 * Known-offline work fails with an offline reason before any billing check and is retried by itself once the
 * connection is back (retry({ offlineOnly: true })); other failures wait for Retry.
 */
import { computed, ref, watch, type Ref } from 'vue'
import type { MediaKind, MediaOriginalNormalization } from '~~/lib/domain/media'
import { MediaSizeLimitError } from '~~/lib/domain/media'
import type { MediaUploadProgress } from '~/types/mediaUpload'
import { extForType, normalizeMediaFile } from '~/utils/mediaClient'

export type DayMediaUploadStage = 'preparation' | 'upload' | 'attach'

export type DayMediaAttachBody = {
  mediaId: string
  mediaKind: MediaKind
  originalFilename: string | null
  originalPathname: string
  displayPathname: string | null
  thumbPathname: string
  originalWidth: number | null
  originalHeight: number | null
  displayWidth: number | null
  displayHeight: number | null
  thumbWidth: number | null
  thumbHeight: number | null
  durationMs: number | null
  posterTimeMs: number | null
  originalNormalization: MediaOriginalNormalization | null
}

type PendingAttach = { userId: string; dateKey: string; body: DayMediaAttachBody }

export type DayMediaUploadFailure = {
  /** The account and day it was picked for. */
  userId: string
  dateKey: string
  file: File
  stage: DayMediaUploadStage
  reason: string
  /** Failed while the device was offline: retried by itself when the connection is back. */
  offline?: boolean
  /** The attach's answer was lost: its blobs are stored, and Retry re-sends this payload. */
  pendingAttach?: PendingAttach
}

type MultipartOperation = {
  completed: Promise<{ pathname: string } | undefined>
  progress: Readonly<Ref<number>>
  abort: () => Promise<void>
}

export type DayMediaUploadDependencies<Item extends { id: string }> = {
  fetchApi: <T>(path: string, options?: { method?: string; body?: unknown; timeout?: number }) => Promise<T>
  createMultipartUploader: (baseURL: string, options: { concurrent?: number; maxRetry?: number; prefix?: string }) => (file: File) => MultipartOperation
  normalize?: typeof normalizeMediaFile
  userId: () => string | null
  /** The day the editor shows. */
  dateKey: () => string
  isOffline: () => boolean
  /** Free places on the shown day. */
  remainingSlots: () => number
  /** Quota admission for new bytes (may open the paywall). */
  admitBytes: (bytes: number) => Promise<boolean>
  /** A blob upload error, for the billing paywall. */
  handleUploadError: (error: unknown) => void
  /** The day's canonical list, only while the editor still shows the batch's day. */
  applyItems: (items: Item[]) => void
  refreshFailed: (message: string) => void
}

type PreparedUpload = {
  index: number
  file: File
  mediaId: string
  mediaKind: MediaKind
  original: File
  display: File | null
  preview: File
  originalWidth: number | null
  originalHeight: number | null
  displayWidth: number | null
  displayHeight: number | null
  previewWidth: number | null
  previewHeight: number | null
  durationMs: number | null
  posterTimeMs: number | null
  originalNormalization: MediaOriginalNormalization | null
  prefix: string
}
type UploadedBlobs = PreparedUpload & { originalPathname: string; displayPathname: string | null; thumbPathname: string }
type BatchEntry = { file: File; pending?: PendingAttach }
type Batch = { controller: AbortController; userId: string; dateKey: string; settled: Promise<void> }
type AttachOutcome<Item> =
  | { status: 'attached'; items: Item[] }
  | { status: 'rejected' }
  | { status: 'uncertain'; pending: PendingAttach }

const OFFLINE_REASON = "You're offline. It will upload when you're back online."
const REQUEST_TIMEOUT_MS = 60_000

const failureReason = (stage: DayMediaUploadStage, error?: unknown) => {
  if (error instanceof MediaSizeLimitError) return error.message
  // Android can stop letting the app read a picked file (e.g. a cloud item); picking it again gets a fresh copy.
  if ((error as { name?: string } | null)?.name === 'NotReadableError') return 'This file can no longer be read. Pick it again with Add.'
  if (stage === 'preparation') return 'This file could not be prepared. Try a different photo or video.'
  if (stage === 'upload') return 'This media could not be uploaded. Check your connection and try again.'
  return 'This uploaded media could not be added to this day. Please try again.'
}

const errorStatus = (error: unknown) => {
  const value = error as { statusCode?: number; status?: number; response?: { status?: number } } | null
  return Number(value?.statusCode ?? value?.status ?? value?.response?.status ?? 0)
}
/** The server answered and refused: retrying the same attach cannot help. */
const isRejection = (error: unknown) => {
  const status = errorStatus(error)
  return status >= 400 && status < 500 && status !== 408 && status !== 429
}

export function useDayMediaUploads<Item extends { id: string }>(deps: DayMediaUploadDependencies<Item>) {
  const normalize = deps.normalize ?? normalizeMediaFile
  const uploading = ref(false)
  const canceling = ref(false)
  const failures = ref<DayMediaUploadFailure[]>([]) as Ref<DayMediaUploadFailure[]>
  const counts = ref({ total: 0, completed: 0 })
  // Fraction (0–1) of each in-flight file, by its index: preparing → 15%, blob upload (byte-weighted across the
  // original, display and preview copies) → 90%, attach → done. Without it a single file sits at 0% until it finishes.
  const inFlight = ref<Record<number, number>>({})
  let batch: Batch | null = null

  const progress = computed<MediaUploadProgress>(() => {
    const { total, completed } = counts.value
    const partial = Object.values(inFlight.value).reduce((sum, fraction) => sum + fraction, 0)
    return {
      completed,
      total,
      percent: total ? Math.min(100, Math.round(((completed + partial) / total) * 100)) : 0,
      stage: total > 0 && completed === total ? 'complete' : 'uploading'
    }
  })

  // Never called from inside a tracking effect: it reads and writes inFlight, so two files' progress watchers would
  // trigger each other without end.
  const setFileProgress = (index: number, fraction: number | null) => {
    const current = inFlight.value
    const next = fraction === null ? undefined : Math.max(current[index] ?? 0, fraction)
    if (next === current[index]) return
    const { [index]: _previous, ...others } = current
    inFlight.value = next === undefined ? others : { ...others, [index]: next }
  }
  const isCurrent = (target: { userId: string; dateKey: string }) => deps.userId() === target.userId && deps.dateKey() === target.dateKey
  // Another account by now: its session can't remove these (the scheduled sweep does).
  const removeBlob = async (pathname: string | null | undefined, owner: string) => {
    if (!pathname || deps.userId() !== owner) return
    const encoded = pathname.split('/').filter(Boolean).map(encodeURIComponent).join('/')
    await deps.fetchApi(`/api/media/blob/remove/${encoded}`, { method: 'DELETE', timeout: REQUEST_TIMEOUT_MS }).catch(() => undefined)
  }
  const removeBlobs = (paths: Array<string | null | undefined>, owner: string) => Promise.all(paths.map(path => removeBlob(path, owner)))
  const dayMediaPath = (dateKey: string) => `/api/day/${dateKey}/media`

  const prepare = async (file: File, index: number, userId: string): Promise<PreparedUpload> => {
    const normalized = await normalize(file)
    const mediaId = crypto.randomUUID()
    const originalType = normalized.originalFile.type || 'image/jpeg'
    return {
      index,
      file,
      mediaId,
      mediaKind: normalized.mediaKind,
      original: new File([normalized.originalFile], `original.${extForType(originalType)}`, { type: originalType }),
      display: normalized.displayFile ? new File([normalized.displayFile], 'display.jpg', { type: 'image/jpeg' }) : null,
      preview: new File([normalized.previewFile], 'thumb.jpg', { type: 'image/jpeg' }),
      originalWidth: normalized.originalWidth,
      originalHeight: normalized.originalHeight,
      displayWidth: normalized.displayWidth,
      displayHeight: normalized.displayHeight,
      previewWidth: normalized.previewWidth,
      previewHeight: normalized.previewHeight,
      durationMs: normalized.durationMs,
      posterTimeMs: normalized.posterTimeMs,
      originalNormalization: normalized.originalNormalization,
      prefix: `users/${userId}/media/${mediaId}`
    }
  }

  /** Uploads the three copies; null when cancelled (anything already stored is removed). */
  const uploadBlobs = async (prepared: PreparedUpload, signal: AbortSignal, owner: string): Promise<UploadedBlobs | null> => {
    const uploader = deps.createMultipartUploader('/api/media/blob', { concurrent: prepared.mediaKind === 'video' ? 1 : 2, maxRetry: 3, prefix: prepared.prefix })
    const copies = [[prepared.original, uploader(prepared.original)], ...(prepared.display ? [[prepared.display, uploader(prepared.display)] as const] : []), [prepared.preview, uploader(prepared.preview)]] as const
    const operations = copies.map(([, operation]) => operation)
    // Aborts are awaited, so a cancel settles only once storage has been told.
    const aborts: Array<Promise<unknown>> = []
    const abortAll = () => { for (const operation of operations) aborts.push(operation.abort().catch(() => undefined)) }
    signal.addEventListener('abort', abortAll, { once: true })
    const totalBytes = copies.reduce((sum, [file]) => sum + file.size, 0) || 1
    // The getter reads only the transfers' progress; the write happens in the callback, outside tracking.
    const stopProgress = watch(
      () => copies.reduce((sum, [file, operation]) => sum + file.size * operation.progress.value / 100, 0),
      uploaded => setFileProgress(prepared.index, 0.15 + 0.75 * (uploaded / totalBytes)),
      { immediate: true }
    )
    const results = await Promise.allSettled(operations.map(operation => operation.completed.catch((error) => {
      abortAll()
      throw error
    })))
    stopProgress()
    signal.removeEventListener('abort', abortAll)
    await Promise.all(aborts)
    const paths = results.map(result => (result.status === 'fulfilled' ? result.value?.pathname ?? null : null))
    const originalPathname = paths[0] ?? null
    const displayPathname = prepared.display ? paths[1] ?? null : null
    const thumbPathname = paths[paths.length - 1] ?? null
    if (signal.aborted || !originalPathname || (prepared.display && !displayPathname) || !thumbPathname) {
      await removeBlobs(paths, owner)
      if (signal.aborted) return null
      const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')
      throw failed ? failed.reason : new Error('Media upload did not complete.')
    }
    return { ...prepared, originalPathname, displayPathname, thumbPathname }
  }

  const attachBody = (item: UploadedBlobs): DayMediaAttachBody => ({
    mediaId: item.mediaId,
    mediaKind: item.mediaKind,
    originalFilename: item.file.name || null,
    originalPathname: item.originalPathname,
    displayPathname: item.displayPathname,
    thumbPathname: item.thumbPathname,
    originalWidth: item.originalWidth,
    originalHeight: item.originalHeight,
    displayWidth: item.displayWidth,
    displayHeight: item.displayHeight,
    thumbWidth: item.previewWidth,
    thumbHeight: item.previewHeight,
    durationMs: item.durationMs,
    posterTimeMs: item.posterTimeMs,
    originalNormalization: item.originalNormalization
  })

  // Each attach answers with the day's whole list. A lost answer is checked against the day; when that check fails
  // too, or the item isn't listed yet (the attach may still be committing), the blobs and payload are kept.
  const attach = async (pending: PendingAttach): Promise<AttachOutcome<Item>> => {
    const path = dayMediaPath(pending.dateKey)
    try {
      const response = await deps.fetchApi<{ items?: Item[] }>(path, { method: 'POST', body: pending.body, timeout: REQUEST_TIMEOUT_MS })
      return { status: 'attached', items: response.items ?? [] }
    } catch (error) {
      if (isRejection(error)) {
        await removeBlobs([pending.body.originalPathname, pending.body.displayPathname, pending.body.thumbPathname], pending.userId)
        return { status: 'rejected' }
      }
    }
    try {
      const response = await deps.fetchApi<{ items?: Item[] }>(path, { timeout: REQUEST_TIMEOUT_MS })
      if ((response.items ?? []).some(item => item.id === pending.body.mediaId)) return { status: 'attached', items: response.items ?? [] }
    } catch {
      // Unknown: keep it pending.
    }
    return { status: 'uncertain', pending }
  }

  const mapWithConcurrency = async <Input, Output>(items: Input[], concurrency: number, operation: (item: Input) => Promise<Output>) => {
    const results = new Array<Output>(items.length)
    let nextIndex = 0
    const worker = async () => {
      while (nextIndex < items.length) {
        const index = nextIndex++
        results[index] = await operation(items[index]!)
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker))
    return results
  }

  const processBatch = async (entries: BatchEntry[], current: Omit<Batch, 'settled'>): Promise<DayMediaUploadFailure[]> => {
    const signal = current.controller.signal
    // Checked before every new request: a session switched in place stops the batch (nothing more is sent for it).
    const stopped = () => {
      if (deps.userId() !== current.userId) current.controller.abort()
      return signal.aborted
    }
    let out: DayMediaUploadFailure[] = []
    // Removals started outside the main flow; the batch settles only after them.
    const cleanups: Array<Promise<unknown>> = []
    const fail = (index: number, file: File, stage: DayMediaUploadStage, error?: unknown, pendingAttach?: PendingAttach) => {
      setFileProgress(index, null)
      const offline = stage !== 'preparation' && deps.isOffline()
      out.push({ userId: current.userId, dateKey: current.dateKey, file, stage, reason: offline ? OFFLINE_REASON : failureReason(stage, error), ...(offline ? { offline } : {}), ...(pendingAttach ? { pendingAttach } : {}) })
    }
    const done = (index: number) => {
      setFileProgress(index, null)
      counts.value = { ...counts.value, completed: counts.value.completed + 1 }
    }
    // The latest attach answer is the day's list, unless some attach ended unknown (then the day is fetched).
    const day: { canonical: Item[] | null; anyAttached: boolean; uncertain: boolean } = { canonical: null, anyAttached: false, uncertain: false }
    const settleAttach = (index: number, file: File, outcome: AttachOutcome<Item>) => {
      if (outcome.status === 'attached') {
        day.anyAttached = true
        if (outcome.items.length) day.canonical = outcome.items
        done(index)
      } else if (outcome.status === 'uncertain') {
        // Cancelled meanwhile: never re-sent. Its blobs go unless the attach committed (the deletion guard keeps
        // referenced media, and an attach needs its blobs still stored).
        if (signal.aborted) {
          setFileProgress(index, null)
          const body = outcome.pending.body
          cleanups.push(removeBlobs([body.originalPathname, body.displayPathname, body.thumbPathname], current.userId))
          day.uncertain = true
          return
        }
        day.uncertain = true
        fail(index, file, 'attach', undefined, outcome.pending)
      } else {
        fail(index, file, 'attach')
      }
    }

    // Attaches whose answer was lost come first: their blobs are stored, so they need no slot check or new quota.
    const fresh: Array<{ index: number; file: File }> = []
    for (const [index, entry] of entries.entries()) {
      if (!entry.pending) {
        fresh.push({ index, file: entry.file })
        continue
      }
      if (stopped() || entry.pending.userId !== current.userId || entry.pending.dateKey !== current.dateKey) continue
      if (deps.isOffline()) {
        fail(index, entry.file, 'attach', undefined, entry.pending)
        continue
      }
      settleAttach(index, entry.file, await attach(entry.pending))
    }

    if (fresh.length && !signal.aborted) {
      const offlineNow = deps.isOffline()
      const prepared: PreparedUpload[] = []
      for (const { index, file } of fresh) {
        if (offlineNow) {
          fail(index, file, 'upload')
          continue
        }
        if (stopped()) break
        try {
          prepared.push(await prepare(file, index, current.userId))
          setFileProgress(index, 0.15)
        } catch (error) {
          fail(index, file, 'preparation', error)
        }
      }
      let admitted = false
      if (prepared.length && !stopped()) {
        if (deps.isOffline()) {
          for (const item of prepared) fail(item.index, item.file, 'upload')
        } else {
          const bytes = prepared.reduce((sum, item) => sum + item.original.size + (item.display?.size ?? 0) + item.preview.size, 0)
          admitted = await deps.admitBytes(bytes)
          if (!admitted && !signal.aborted) for (const item of prepared) fail(item.index, item.file, 'upload')
        }
      }
      if (admitted && !stopped()) {
        const blobConcurrency = prepared.every(item => item.mediaKind === 'image') ? 2 : 1
        const uploaded = await mapWithConcurrency(prepared, blobConcurrency, async (item) => {
          if (stopped()) return null
          try {
            return await uploadBlobs(item, signal, current.userId)
          } catch (error) {
            if (signal.aborted) return null
            deps.handleUploadError(error)
            fail(item.index, item.file, 'upload', error)
            return null
          }
        })
        for (const item of uploaded.filter((value): value is UploadedBlobs => Boolean(value)).sort((left, right) => left.index - right.index)) {
          // Cancelled before its attach was sent: it never joins the day, so its blobs go.
          if (stopped()) {
            await removeBlobs([item.originalPathname, item.displayPathname, item.thumbPathname], current.userId)
            continue
          }
          settleAttach(item.index, item.file, await attach({ userId: current.userId, dateKey: current.dateKey, body: attachBody(item) }))
        }
      }
    }

    await Promise.all(cleanups)
    // A cancelled (or account-switched) batch leaves no failures to retry.
    if (signal.aborted) out = []
    if (!isCurrent(current)) return out
    if (day.canonical && !day.uncertain) {
      deps.applyItems(day.canonical)
    } else if (day.anyAttached || day.uncertain) {
      try {
        const response = await deps.fetchApi<{ items?: Item[] }>(dayMediaPath(current.dateKey), { timeout: REQUEST_TIMEOUT_MS })
        const items = response.items ?? []
        if (isCurrent(current)) deps.applyItems(items)
        // An unanswered attach that the day now lists did commit: it is no longer a failure.
        const listed = new Set(items.map(item => item.id))
        out = out.filter(failure => !(failure.pendingAttach && listed.has(failure.pendingAttach.body.mediaId)))
      } catch {
        if (day.anyAttached) deps.refreshFailed('Media was uploaded, but the updated media list could not be refreshed.')
      }
    }
    return out
  }

  const runBatch = async (entries: BatchEntry[], retained: DayMediaUploadFailure[], followUp = true) => {
    const userId = deps.userId()
    if (uploading.value || !entries.length || !userId) return
    const current = { controller: new AbortController(), userId, dateKey: deps.dateKey() }
    uploading.value = true
    canceling.value = false
    failures.value = retained
    counts.value = { total: entries.length, completed: 0 }
    inFlight.value = {}
    let reconnected = false
    const settled = (async () => {
      try {
        const out = await processBatch(entries, current)
        // Another day or account by now: these failures don't belong to what the editor shows.
        failures.value = isCurrent(current) ? [...retained, ...out] : []
        reconnected = !current.controller.signal.aborted && out.some(failure => failure.offline) && !deps.isOffline()
      } finally {
        uploading.value = false
        canceling.value = false
        inFlight.value = {}
        counts.value = { total: 0, completed: 0 }
        batch = null
      }
    })()
    batch = { ...current, settled }
    await settled
    // The connection came back while this batch was finishing: its offline failures go again, once.
    if (reconnected && followUp) await retry({ offlineOnly: true, followUp: false })
  }

  // Failures for the shown account and day; any other owner's are dropped, never sent under this session.
  const ownedFailures = () => {
    const userId = deps.userId()
    const dateKey = deps.dateKey()
    const owned = failures.value.filter(failure => failure.userId === userId && failure.dateKey === dateKey)
    if (owned.length !== failures.value.length && !uploading.value) failures.value = owned
    return owned
  }

  async function upload(files: File[]) {
    const room = Math.max(0, deps.remainingSlots())
    await runBatch(files.slice(0, room).map(file => ({ file })), ownedFailures())
  }

  async function retry(options: { offlineOnly?: boolean; followUp?: boolean } = {}) {
    if (uploading.value) return
    const owned = ownedFailures()
    const chosen = owned.filter(failure => !options.offlineOnly || failure.offline)
    if (!chosen.length) return
    const pending = chosen.filter(failure => failure.pendingAttach)
    const reuploads = chosen.filter(failure => !failure.pendingAttach)
    const room = Math.max(0, deps.remainingSlots() - pending.length)
    const kept = owned.filter(failure => !chosen.includes(failure))
    await runBatch(
      [...pending.map(failure => ({ file: failure.file, pending: failure.pendingAttach })), ...reuploads.slice(0, room).map(failure => ({ file: failure.file }))],
      [...kept, ...reuploads.slice(room)],
      options.followUp ?? true
    )
  }

  /** Stops the running batch; resolves once it has settled. */
  async function cancel() {
    const current = batch
    if (!current) return
    canceling.value = true
    current.controller.abort()
    await current.settled
  }

  function clearFailures() {
    if (!uploading.value) failures.value = []
  }

  // A session switched in place: stop the running batch and drop the other account's failures at once.
  watch(deps.userId, (next, previous) => {
    if (next === previous) return
    batch?.controller.abort()
    failures.value = []
  }, { flush: 'sync' })

  return { uploading, canceling, failures, progress, upload, retry, cancel, clearFailures }
}
