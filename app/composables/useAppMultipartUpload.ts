import { ofetch, type FetchOptions } from 'ofetch'
import { readonly, ref, type Ref } from 'vue'

type MultipartState = {
  pathname: string
  uploadId: string
}

type MultipartResult = {
  pathname: string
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

  return (baseURL: string, options: MultipartUploadOptions = {}): MultipartUploader => {
    const partSize = options.partSize ?? 10 * 1024 * 1024
    const concurrent = options.concurrent ?? 1
    const maxRetry = options.maxRetry ?? 3
    const prefix = options.prefix
    const queryOptions = options.fetchOptions?.query ?? {}
    const request = ofetch.create({ baseURL, ...options.fetchOptions })

    const create = (file: File) => request<MultipartState>(
      joinPath('/create', prefix, file.name),
      { method: 'POST', headers: { 'x-nuxthub-file-content-type': file.type } }
    )
    const upload = (part: { partNumber: number, chunkBody: Blob }, state: MultipartState) => request<unknown>(
      `/upload/${state.pathname}`,
      { method: 'PUT', query: { ...queryOptions, uploadId: state.uploadId, partNumber: part.partNumber }, body: part.chunkBody }
    )
    const complete = (parts: unknown[], state: MultipartState) => request<MultipartResult>(
      `/complete/${state.pathname}`,
      { method: 'POST', query: { ...queryOptions, uploadId: state.uploadId }, body: { parts } }
    )
    const abort = (state: MultipartState) => request<unknown>(`/abort/${state.pathname}`, {
      method: 'DELETE',
      query: { ...queryOptions, uploadId: state.uploadId }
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
          return await import('@vercel/blob/client').then(({ upload }) => upload(file.name, file, {
            access: 'public',
            multipart: true,
            handleUploadUrl: joinPath(baseURL, 'multipart', file.name || ''),
            onUploadProgress: uploadProgress => { progress.value = uploadProgress.percentage }
          }))
        }
        try {
          await Promise.all(Array.from({ length: concurrent }, () => {
            const partNumber = queue.shift()
            return partNumber ? process(partNumber) : undefined
          }))
        } catch {
          return undefined
        }
        if (canceled || parts.length < chunks) return undefined
        return await complete(parts, await data)
      }

      return { completed: start(), progress: readonly(progress), abort: cancel }
    }
  }
}
