import type { StoryEventMediaItem } from '~~/lib/domain/story'
import { extForType, normalizeMediaFile } from '~/utils/mediaClient'

type StoryMediaAttachment = {
  mediaId: string
  mediaKind: 'image' | 'video'
  originalPathname: string
  thumbPathname: string
  originalWidth: number | null
  originalHeight: number | null
  thumbWidth: number | null
  thumbHeight: number | null
  durationMs: number | null
  posterTimeMs: number | null
  originalFilename: string | null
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
  }) => {
    if (!userId.value) throw new Error('Uploads are unavailable. Please sign in again.')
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
    const uploader = createMultipartUploader('/api/media/blob', { concurrent: 2, maxRetry: 3, prefix: `users/${userId.value}/media/${mediaId}` })
    let originalPathname: string | null = null
    let thumbPathname: string | null = null
    let attachmentStarted = false

    try {
      const [originalResult, thumbResult] = await Promise.all([uploader(originalFile).completed, uploader(thumbFile).completed])
      originalPathname = originalResult?.pathname ?? null
      thumbPathname = thumbResult?.pathname ?? null
      if (!originalPathname || !thumbPathname) throw new Error('Media upload failed')
      const payload: StoryMediaAttachment = {
        mediaId,
        mediaKind: normalized.mediaKind,
        originalPathname,
        thumbPathname,
        originalWidth: normalized.originalWidth,
        originalHeight: normalized.originalHeight,
        thumbWidth: normalized.previewWidth,
        thumbHeight: normalized.previewHeight,
        durationMs: normalized.durationMs,
        posterTimeMs: normalized.posterTimeMs,
        originalFilename: input.file.name || null,
        source: useMobileShell.value ? 'phone' : 'desktop'
      }
      attachmentStarted = true
      return input.target === 'event'
        ? await args.attachEventMedia(input.targetId, payload)
        : await args.attachPhaseMedia(input.targetId, payload)
    } catch (error) {
      if (!attachmentStarted) await cleanupUploadedPaths([originalPathname, thumbPathname])
      throw error
    }
  }

  return { uploadAndAttachStoryMedia }
}
