import { ofetch, type FetchOptions } from 'ofetch'
import { readonly, ref, type Ref } from 'vue'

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
  fetchOptions?: Omit<FetchOptions, 'method' | 'baseURL' | 'body' | 'parseResponse' | 'responseType'>
}

type MultipartUploader = (file: File) => {
  completed: Promise<MultipartResult | undefined>
  progress: Readonly<Ref<number>>
  abort: () => Promise<void>
}

/** Builds Nuxthub-compatible uploaders using setup-time runtime configuration. */
export function useAppMultipartUpload() {
  const blobProvider = useRuntimeConfig().public.hub?.blobProvider
  const billingPaywall = useBillingPaywall()

  return (baseURL: string, options: MultipartUploadOptions = {}): MultipartUploader => {
    const partSize = options.partSize ?? 10 * 1024 * 1024
    const concurrent = options.concurrent ?? 1
    const maxRetry = options.maxRetry ?? 3
    const prefix = options.prefix
    const queryOptions = options.fetchOptions?.query ?? {}
    const request = ofetch.create({ baseURL, ...options.fetchOptions })
    const apiRequest = ofetch.create(options.fetchOptions ?? {})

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
        body: { mediaId, expectedBytes: file.size, contentType: file.type, allowedPathnames: [pathname] }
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
            query: { ...queryOptions, reservationId: reservation.id },
            headers: { 'x-nuxthub-file-content-type': file.type }
          }
        )
        const state = unwrap(response)
        if (state.pathname !== pathname) throw new Error('Storage returned an unexpected pathname')
        return { ...state, reservationId: reservation.id }
      } catch (error) {
        await apiRequest(`${reservationEndpoint}/${encodeURIComponent(reservation.id)}`, { method: 'DELETE' }).catch(() => undefined)
        throw error
      }
    }
    const upload = (part: { partNumber: number, chunkBody: Blob }, state: MultipartState) => request<unknown>(
      `/upload/${state.pathname}`,
      { method: 'PUT', query: { ...queryOptions, uploadId: state.uploadId, partNumber: part.partNumber, reservationId: state.reservationId }, body: part.chunkBody }
    ).then(unwrap)
    const complete = (parts: unknown[], state: MultipartState) => request<MultipartResult | { data: MultipartResult }>(
      `/complete/${state.pathname}`,
      { method: 'POST', query: { ...queryOptions, uploadId: state.uploadId, reservationId: state.reservationId }, body: { parts } }
    ).then(unwrap)
    const abort = (state: MultipartState) => request<unknown>(`/abort/${state.pathname}`, {
      method: 'DELETE',
      query: { ...queryOptions, uploadId: state.uploadId, reservationId: state.reservationId }
    })

    return (file) => {
      const data = create(file)
      const chunks = Math.ceil(file.size / partSize)
      const queue = Array.from({ length: chunks }, (_, index) => index + 1)
      const parts: unknown[] = []
      const progress = ref(0)
      const errors: unknown[] = []
      let canceled = false

      const cancel = async () => {
        if (canceled) return
        canceled = true
        queue.splice(0, queue.length)
        await abort(await data)
      }
      const prepare = (partNumber: number) => {
        const start = (partNumber - 1) * partSize
        return { partNumber, chunkBody: file.slice(start, Math.min(start + partSize, file.size)) }
      }
      const process = async (partNumber: number): Promise<void> => {
        try {
          const part = await upload(prepare(partNumber), await data)
          progress.value = (parts.length / chunks) * 100
          parts.push(part)
        } catch (error) {
          errors.push(error)
          queue.push(partNumber)
          if (errors.length >= maxRetry) {
            await cancel()
            throw new Error('Upload failed')
          }
        }
        const next = queue.shift()
        if (next) await process(next)
      }
      const start = async () => {
        if (blobProvider === 'vercel-blob') {
          throw new Error('Reserved media uploads require the configured R2 provider')
        }
        try {
          await Promise.all(Array.from({ length: concurrent }, () => {
            const partNumber = queue.shift()
            return partNumber ? process(partNumber) : undefined
          }))
        } catch (error) {
          billingPaywall.handleMutationError(error)
          throw error
        }
        if (canceled || parts.length < chunks) return undefined
        return await complete(parts, await data)
      }

      return { completed: start(), progress: readonly(progress), abort: cancel }
    }
  }
}
