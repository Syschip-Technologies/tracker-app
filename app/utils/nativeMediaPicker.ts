import { Capacitor } from '@capacitor/core'
import type { MediaResult } from '@capacitor/camera'
import { getCapacitorNativePlatform } from '~/utils/capacitorRuntime'

const CHOOSE_MEDIA_CANCELLED_CODE = 'OS-PLUG-CAMR-0020'

function mediaExtension(result: MediaResult, blob: Blob): string {
  const format = result.metadata?.format?.trim().toLowerCase()
  if (format) return format === 'jpeg' ? 'jpg' : format

  const subtype = blob.type.split('/')[1]?.split(';')[0]?.trim().toLowerCase()
  if (!subtype) return result.type === 1 ? 'mp4' : 'jpg'
  if (subtype === 'jpeg') return 'jpg'
  if (subtype === 'quicktime') return 'mov'
  return subtype
}

function mediaContentType(result: MediaResult, blob: Blob, extension: string): string {
  if (blob.type) return blob.type
  if (result.type === 1) return extension === 'mov' ? 'video/quicktime' : `video/${extension}`
  return extension === 'jpg' ? 'image/jpeg' : `image/${extension}`
}

function isPickerCancellation(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false
  const code = 'code' in error ? String(error.code) : ''
  return code === CHOOSE_MEDIA_CANCELLED_CODE
}

async function mediaResultToFile(result: MediaResult, index: number): Promise<File> {
  const source = result.webPath || (result.uri ? Capacitor.convertFileSrc(result.uri) : '')
  if (!source) throw new Error('The selected media could not be read.')

  const response = await fetch(source)
  if (!response.ok) throw new Error('The selected media could not be read.')
  const blob = await response.blob()
  const extension = mediaExtension(result, blob)
  const type = mediaContentType(result, blob, extension)
  return new File([blob], `all-my-days-media-${Date.now()}-${index + 1}.${extension}`, {
    type,
    lastModified: Date.now()
  })
}

export function usesAndroidNativeMediaPicker(): boolean {
  return getCapacitorNativePlatform() === 'android'
}

export async function chooseAndroidMediaFiles(limit: number): Promise<File[]> {
  if (!usesAndroidNativeMediaPicker() || limit <= 0) return []

  const { Camera, MediaTypeSelection } = await import('@capacitor/camera')
  try {
    const selection = await Camera.chooseFromGallery({
      mediaType: MediaTypeSelection.All,
      allowMultipleSelection: limit > 1,
      limit
    })
    return Promise.all(selection.results.slice(0, limit).map(mediaResultToFile))
  } catch (error) {
    if (isPickerCancellation(error)) return []
    throw error
  }
}
