import type { FetchOptions } from 'ofetch'
import { readonly, ref, type Ref } from 'vue'
import { billingMutationProblem } from '~~/lib/domain/billingErrors'
import { MEDIA_UPLOAD_PART_MAX_BYTES } from '~~/lib/domain/media'

type MultipartState = {
  pathname: string
  uploadId: string
  reservationId: string
}

type MultipartResult = {
  pathname: string
}

type ReservationResult = {
  id: string
}

const joinPath = (...parts: Array<string | undefined>) => {
  const joined = parts
    .filter((part): part is string => !!part)
    .map(part => part.replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/')
  return `/${joined}`
}

type MultipartUploadOptions = {
  partSize?: number
  concurrent?: number
  maxRetry?: number
  prefix?: string
  batchId?: string
  fetchOptions?: Omit<FetchOptions, 'method' | 'baseURL' | 'body' | 'parseResponse' | 'responseType'>
}

type MultipartUploader = (file: File) => {
  completed: Promise<MultipartResult | undefined>
  progress: Readonly<Ref<number>>
  abort: () => Promise<void>
}
type MultipartRequest = <T = unknown>(path: string, options?: FetchOptions<'json'>) => Promise<T>

type MultipartNetwork = {
  online: () => boolean;
  /** Resolves true once the connection is back, false on abort or after `timeoutMs`. */
  waitForOnline: (signal: AbortSignal, timeoutMs: number) => Promise<boolean>;
}

type MultipartUploadDependencies = {
  blobProvider?: string;
  billingPaywall?: { handleMutationError: (error: unknown) => unknown };
  requestFactory?: (baseURL: string | undefined, options: MultipartUploadOptions['fetchOptions']) => MultipartRequest;
  network?: MultipartNetwork;
}

// A part that stops moving fails after this long (the shared signal makes ofetch ignore its own `timeout`).
const PART_TIMEOUT_MS = 5 * 60_000
// A known disconnect pauses a part instead of spending its retries, up to this long each time, a few times over.
const OFFLINE_WAIT_MS = 2 * 60_000
const MAX_OFFLINE_WAITS = 5
// The app's own rate limit answers 429 with Retry-After: 60.
const MAX_RETRY_AFTER_MS = 60_000

const browserNetwork: MultipartNetwork = {
  online: () => typeof navigator === 'undefined' || navigator.onLine !== false,
  waitForOnline: (signal, timeoutMs) => new Promise<boolean>((resolve) => {
    if (typeof window === 'undefined' || navigator.onLine !== false) return resolve(true)
    if (signal.aborted) return resolve(false)
    const finish = (value: boolean) => {
      clearTimeout(timer)
      window.removeEventListener('online', onOnline)
      signal.removeEventListener('abort', onAbort)
      resolve(value)
    }
    const onOnline = () => finish(true)
    const onAbort = () => finish(false)
    const timer = setTimeout(() => finish(navigator.onLine !== false), timeoutMs)
    window.addEventListener('online', onOnline)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

const sleep = (ms: number, signal: AbortSignal) => new Promise<void>((resolve) => {
  if (signal.aborted) return resolve()
  const timer = setTimeout(done, ms)
  function done() {
    clearTimeout(timer)
    signal.removeEventListener('abort', done)
    resolve()
  }
  signal.addEventListener('abort', done, { once: true })
})

/** Wait before retrying a part: a Retry-After header (seconds) when present and short enough, else backoff. */
export function partRetryDelayMs(error: unknown, attempt: number) {
  const headers = (error as { response?: { headers?: { get?: (name: string) => string | null } } })?.response?.headers
  const raw = headers?.get?.('retry-after')
  // An absent header is null, and Number(null) would read as "retry now".
  const seconds = raw != null && raw.trim() !== '' ? Number(raw) : Number.NaN
  if (Number.isFinite(seconds) && seconds >= 0 && seconds * 1000 <= MAX_RETRY_AFTER_MS) return seconds * 1000
  return Math.min(8000, 500 * 2 ** attempt)
}

/** Builds Nuxthub-compatible uploaders using setup-time runtime configuration. */
export function useAppMultipartUpload(dependencies: MultipartUploadDependencies = {}) {
  const hub = dependencies.blobProvider == null ? useRuntimeConfig().public.hub : undefined
  const blobProvider = dependencies.blobProvider
    ?? (hub && typeof hub === 'object' && 'blobProvider' in hub ? hub.blobProvider : undefined)
  const billingPaywall = dependencies.billingPaywall ?? useBillingPaywall()
  const network = dependencies.network ?? browserNetwork
  const api = dependencies.requestFactory ? undefined : useAppApi()
  const requestFactory = dependencies.requestFactory
    ?? ((baseURL: string | undefined, defaults: MultipartUploadOptions['fetchOptions']): MultipartRequest => (
      <T>(path: string, requestOptions: FetchOptions<'json'> = {}) => {
        const headers = new Headers(defaults?.headers)
        new Headers(requestOptions.headers).forEach((value, key) => headers.set(key, value))
        // All steps use the same native origin, current auth, and account guards
        // as other app APIs. Retry belongs to the multipart loop, not two layers.
        return api!.fetchApi<T>(joinPath(baseURL, path), {
          ...defaults,
          ...requestOptions,
          headers,
          query: { ...defaults?.query, ...requestOptions.query },
          signal: requestOptions.signal ?? defaults?.signal ?? undefined,
          retry: 0
        })
      }
    ))

  return (baseURL: string, options: MultipartUploadOptions = {}): MultipartUploader => {
    const partSize = options.partSize ?? MEDIA_UPLOAD_PART_MAX_BYTES
    const concurrent = options.concurrent ?? 1
    const maxRetry = options.maxRetry ?? 3
    if (!Number.isSafeInteger(partSize) || partSize <= 0 || partSize > MEDIA_UPLOAD_PART_MAX_BYTES
      || !Number.isSafeInteger(concurrent) || concurrent < 1
      || !Number.isSafeInteger(maxRetry) || maxRetry < 0) {
      throw new Error('Invalid multipart upload configuration')
    }
    const prefix = options.prefix
    const queryOptions = options.fetchOptions?.query ?? {}
    const request = requestFactory(baseURL, options.fetchOptions ?? {})
    const apiRequest = requestFactory(undefined, options.fetchOptions ?? {})

    const unwrap = <T>(value: T | { data: T }): T => (
      value && typeof value === 'object' && 'data' in value ? value.data : value
    )
    const reservationEndpoint = baseURL.includes('/upload-session/')
      ? baseURL.replace(/\/blob\/?$/, '/reservations')
      : '/api/media/reservations'

    const reserve = async (file: File) => {
      if (!prefix) throw new Error('A media upload prefix is required')
      const pathname = [prefix, file.name].map(part => part.replace(/^\/+|\/+$/g, '')).join('/')
      const segments = prefix.split('/').filter(Boolean)
      const mediaIndex = segments.lastIndexOf('media')
      const mediaId = mediaIndex >= 0 ? segments[mediaIndex + 1] : null
      if (!mediaId) throw new Error('A media allocation ID is required')
      const reservation = await apiRequest<ReservationResult>(reservationEndpoint, {
        method: 'POST',
        timeout: 60_000,
        body: { mediaId, expectedBytes: file.size, contentType: file.type, allowedPathnames: [pathname], ...(options.batchId ? { batchId: options.batchId } : {}) }
      })
      return { reservation, pathname }
    }

    const create = async (file: File): Promise<MultipartState> => {
      const { reservation, pathname } = await reserve(file)
      try {
        const response = await request<Omit<MultipartState, 'reservationId'> | { data: Omit<MultipartState, 'reservationId'> }>(
          joinPath('/create', prefix, file.name),
          {
            method: 'POST',
            timeout: 60_000,
            query: { ...queryOptions, reservationId: reservation.id },
            headers: { 'x-nuxthub-file-content-type': file.type }
          }
        )
        const state = unwrap(response)
        if (state.pathname !== pathname) throw new Error('Storage returned an unexpected pathname')
        return { ...state, reservationId: reservation.id }
      } catch (error) {
        await apiRequest(`${reservationEndpoint}/${encodeURIComponent(reservation.id)}`, { method: 'DELETE', timeout: 30_000 }).catch(() => undefined)
        throw error
      }
    }
    const upload = async (part: { partNumber: number, chunkBody: Blob }, state: MultipartState, signal: AbortSignal) => {
      // The part's own deadline, alongside the upload's cancel signal.
      const partController = new AbortController()
      const forward = () => partController.abort(signal.reason)
      if (signal.aborted) forward()
      else signal.addEventListener('abort', forward, { once: true })
      const timer = setTimeout(() => partController.abort(new Error('Part upload timed out')), PART_TIMEOUT_MS)
      try {
        return unwrap(await request<unknown>(
          `/upload/${state.pathname}`,
          { method: 'PUT', query: { ...queryOptions, uploadId: state.uploadId, partNumber: part.partNumber, reservationId: state.reservationId }, body: part.chunkBody, signal: partController.signal }
        ))
      } finally {
        clearTimeout(timer)
        signal.removeEventListener('abort', forward)
      }
    }
    const complete = (parts: unknown[], state: MultipartState) => request<MultipartResult | { data: MultipartResult }>(
      `/complete/${state.pathname}`,
      { method: 'POST', timeout: 120_000, query: { ...queryOptions, uploadId: state.uploadId, reservationId: state.reservationId }, body: { parts } }
    ).then(unwrap)
    const abort = (state: MultipartState) => request<unknown>(`/abort/${state.pathname}`, {
      method: 'DELETE',
      timeout: 30_000,
      query: { ...queryOptions, uploadId: state.uploadId, reservationId: state.reservationId }
    })
    const isRetryable = (error: unknown) => {
      if (billingMutationProblem(error)) return false
      const value = error as { status?: number; statusCode?: number; response?: { status?: number } }
      const status = Number(value?.statusCode ?? value?.status ?? value?.response?.status ?? 0)
      return status === 0 || status === 408 || status === 429 || status >= 500
    }

    return (file) => {
      const controller = new AbortController()
      let data: Promise<MultipartState> | null = null
      const chunks = Math.ceil(file.size / partSize)
      const queue = Array.from({ length: chunks }, (_, index) => index + 1)
      const parts: Array<{ partNumber: number; value: unknown }> = []
      const progress = ref(0)
      let canceled = false
      let abortPromise: Promise<void> | null = null
      // Once complete is sent it may commit, so cancel lets it settle (the caller removes an object it won't use).
      let completing: Promise<MultipartResult> | null = null

      const cancel = async () => {
        canceled = true
        if (completing) {
          await completing.catch(() => undefined)
          return
        }
        controller.abort()
        queue.splice(0, queue.length)
        if (data) abortPromise ??= data.then(async (state) => { await abort(state) })
        await abortPromise
      }
      const prepare = (partNumber: number) => {
        const start = (partNumber - 1) * partSize
        return { partNumber, chunkBody: file.slice(start, Math.min(start + partSize, file.size)) }
      }
      const process = async (state: MultipartState): Promise<void> => {
        while (!canceled) {
          const partNumber = queue.shift()
          if (!partNumber) return
          let attempt = 0
          let offlineWaits = 0
          while (true) {
            if (canceled) return
            try {
              const part = await upload(prepare(partNumber), state, controller.signal)
              if (canceled) return
              parts.push({ partNumber, value: part })
              progress.value = (parts.length / chunks) * 100
              break
            } catch (error) {
              if (canceled) return
              // A known disconnect waits for the connection rather than spending this part's retries.
              if (isRetryable(error) && !network.online() && offlineWaits < MAX_OFFLINE_WAITS) {
                offlineWaits += 1
                if (await network.waitForOnline(controller.signal, OFFLINE_WAIT_MS)) continue
                if (canceled) return
              }
              if (!isRetryable(error) || attempt >= maxRetry) {
                // Stop sibling requests immediately, then let start() await their settlement.
                void cancel().catch(() => undefined)
                throw error
              }
              await sleep(partRetryDelayMs(error, attempt), controller.signal)
              attempt += 1
            }
          }
        }
      }
      const start = async () => {
        if (blobProvider === 'vercel-blob') {
          throw new Error('Reserved media uploads require the configured R2 provider')
        }
        try {
          data = create(file)
          const state = await data
          if (canceled) return undefined
          const results = await Promise.allSettled(Array.from({ length: Math.min(concurrent, chunks) }, () => process(state)))
          const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')
          if (failed) throw failed.reason
        } catch (error) {
          await cancel().catch(() => undefined)
          billingPaywall.handleMutationError(error)
          throw error
        }
        if (canceled || parts.length < chunks) return undefined
        try {
          const state = await data!
          if (canceled) return undefined
          completing = complete(parts.sort((a, b) => a.partNumber - b.partNumber).map(part => part.value), state)
          return await completing
        } catch (error) {
          completing = null
          await cancel().catch(() => undefined)
          billingPaywall.handleMutationError(error)
          throw error
        }
      }

      return { completed: start(), progress: readonly(progress), abort: cancel }
    }
  }
}
