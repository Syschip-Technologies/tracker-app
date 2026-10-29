import type { MediaOriginalNormalization } from '~~/lib/domain/media'
import type { StoryEventMediaItem } from '~~/lib/domain/story'
import { extForType, normalizeMediaFile } from '~/utils/mediaClient'
import type { MediaUploadProgress } from '~/types/mediaUpload'

type StoryMediaAttachment = {
  mediaId: string
  mediaKind: 'image' | 'video'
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
  originalFilename: string | null
  originalNormalization: MediaOriginalNormalization | null
  source: 'desktop' | 'phone'
}

export function useStoryMediaUpload(args: {
  attachEventMedia: (eventId: string, payload: StoryMediaAttachment) => Promise<StoryEventMediaItem[]>
  attachPhaseMedia: (phaseId: string, payload: StoryMediaAttachment) => Promise<StoryEventMediaItem[]>
}) {
  const appApi = useAppApi()
  const user = useSupabaseUser()
  const createMultipartUploader = useAppMultipartUpload()
  const { useMobileShell } = useMobileShellRuntime()
  const userId = computed(() => {
    const value = user.value as { id?: string; sub?: string } | null
    return value?.id ?? value?.sub ?? null
  })

  const cleanupUploadedPaths = async (pathnames: Array<string | null | undefined>) => {
    const unique = [...new Set(pathnames.filter((pathname): pathname is string => Boolean(pathname)))]
    await Promise.all(unique.map(async pathname => {
      const encoded = pathname.split('/').filter(Boolean).map(segment => encodeURIComponent(segment)).join('/')
      await appApi.fetchApi(`/api/media/blob/remove/${encoded}`, { method: 'DELETE' }).catch(() => {})
    }))
  }

  const uploadAndAttachStoryMedia = async (input: {
    target: 'event' | 'phase'
    targetId: string
    file: File
    mediaId?: string
    onProgress?: (progress: Omit<MediaUploadProgress, 'completed' | 'total'>) => void
  }) => {
    if (!userId.value) throw new Error('Uploads are unavailable. Please sign in again.')
    input.onProgress?.({ percent: 2, stage: 'preparing' })
    const normalized = await normalizeMediaFile(input.file)
    const mediaId = input.mediaId ?? globalThis.crypto?.randomUUID?.() ?? Math.random().toString(16).slice(2)
    const originalExt = extForType(normalized.originalFile.type || (normalized.mediaKind === 'video' ? 'video/mp4' : 'image/jpeg'))
    const thumbExt = extForType(normalized.previewFile.type || 'image/jpeg')
    const originalFile = new File([normalized.originalFile], `original.${originalExt}`, {
      type: normalized.originalFile.type || (normalized.mediaKind === 'video' ? 'video/mp4' : 'image/jpeg'),
      lastModified: normalized.originalFile.lastModified
    })
    const thumbFile = new File([normalized.previewFile], `thumb.${thumbExt}`, {
      type: normalized.previewFile.type || 'image/jpeg',
      lastModified: normalized.previewFile.lastModified || Date.now()
    })
    const displayFile = normalized.displayFile
      ? new File([normalized.displayFile], 'display.jpg', { type: 'image/jpeg' })
      : null
    const uploader = createMultipartUploader('/api/media/blob', { concurrent: 2, maxRetry: 3, prefix: `users/${userId.value}/media/${mediaId}` })
    let originalPathname: string | null = null
    let displayPathname: string | null = null
    let thumbPathname: string | null = null
    let attachmentStarted = false
    let latestProgress = 2
    const reportProgress = (percent: number, stage: 'preparing' | 'uploading' | 'attaching' | 'failed') => {
      latestProgress = Math.max(latestProgress, Math.min(99, percent))
      input.onProgress?.({ percent: latestProgress, stage })
    }

    try {
      const originalUpload = uploader(originalFile)
      const displayUpload = displayFile ? uploader(displayFile) : null
      const thumbUpload = uploader(thumbFile)
      const operations = [originalUpload, ...(displayUpload ? [displayUpload] : []), thumbUpload]
      const stopProgress = watch(
        [originalUpload.progress, thumbUpload.progress],
        ([original, thumb]) => reportProgress(
          Math.round(5 + ((original + thumb) / 2) * 0.85),
          'uploading'
        ),
        { immediate: true }
      )
      const results = await Promise.allSettled([
        originalUpload.completed, displayUpload?.completed ?? Promise.resolve(null), thumbUpload.completed
      ].map(completed => completed.catch(error => {
        for (const operation of operations) void operation.abort().catch(() => undefined)
        throw error
      })))
      stopProgress()
      originalPathname = results[0].status === 'fulfilled' ? results[0].value?.pathname ?? null : null
      displayPathname = results[1].status === 'fulfilled' ? results[1].value?.pathname ?? null : null
      thumbPathname = results[2].status === 'fulfilled' ? results[2].value?.pathname ?? null : null
      const failed = results.find((result): result is PromiseRejectedResult => result.status === 'rejected')
      if (failed) throw failed.reason
      if (!originalPathname || (displayFile && !displayPathname) || !thumbPathname) throw new Error('Media upload failed')
      const payload: StoryMediaAttachment = {
        mediaId,
        mediaKind: normalized.mediaKind,
        originalPathname,
        displayPathname,
        thumbPathname,
        originalWidth: normalized.originalWidth,
        originalHeight: normalized.originalHeight,
        displayWidth: normalized.displayWidth,
        displayHeight: normalized.displayHeight,
        thumbWidth: normalized.previewWidth,
        thumbHeight: normalized.previewHeight,
        durationMs: normalized.durationMs,
        posterTimeMs: normalized.posterTimeMs,
        originalFilename: input.file.name || null,
        originalNormalization: normalized.originalNormalization,
        source: useMobileShell.value ? 'phone' : 'desktop'
      }
      attachmentStarted = true
      reportProgress(92, 'attaching')
      const items = input.target === 'event'
        ? await args.attachEventMedia(input.targetId, payload)
        : await args.attachPhaseMedia(input.targetId, payload)
      reportProgress(99, 'attaching')
      return items
    } catch (error) {
      if (!attachmentStarted) await cleanupUploadedPaths([originalPathname, displayPathname, thumbPathname])
      reportProgress(latestProgress, 'failed')
      throw error
    }
  }

  return { uploadAndAttachStoryMedia }
}
