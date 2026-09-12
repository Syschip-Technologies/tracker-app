import { Directory, Filesystem } from '@capacitor/filesystem'
import { isCapacitorNativeRuntime } from '~/utils/capacitorRuntime'

export type DownloadedFile = {
  destination: 'browser' | 'documents'
  displayPath: string
}

export type ShareableFile = {
  uri: string
}

export function safeDownloadFileName(value: string | null | undefined, fallback = 'all-my-days-media') {
  const raw = String(value ?? '').trim()
  const safe = raw
    .replace(/[\\/:*?"<>|]/g, '-')
    .split('')
    .map(character => character.charCodeAt(0) <= 0x1f ? '-' : character)
    .join('')
    .replace(/\s+/g, ' ')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 160)
    .trim()
  return safe || fallback
}

const blobToBase64 = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader()
  reader.onerror = () => reject(reader.error ?? new Error('Could not read the generated file.'))
  reader.onload = () => {
    const result = reader.result
    if (typeof result !== 'string') {
      reject(new Error('Could not encode the generated file.'))
      return
    }
    resolve(result.slice(result.indexOf(',') + 1))
  }
  reader.readAsDataURL(blob)
})

export async function downloadBlob(blob: Blob, fileName: string): Promise<DownloadedFile> {
  if (isCapacitorNativeRuntime()) {
    const path = `All My Days/${fileName}`
    await Filesystem.writeFile({
      path,
      data: await blobToBase64(blob),
      directory: Directory.Documents,
      recursive: true
    })
    return {
      destination: 'documents',
      displayPath: `Documents/${path}`
    }
  }

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)

  return {
    destination: 'browser',
    displayPath: fileName
  }
}

export async function cacheBlobForSharing(blob: Blob, fileName: string, ownerUserId: string): Promise<ShareableFile> {
  if (!isCapacitorNativeRuntime()) {
    throw new Error('Native file sharing is not available in this browser.')
  }

  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(ownerUserId)) {
    throw new Error('A signed-in account is required to share this file.')
  }
  const path = `share/${ownerUserId}/${fileName}`
  await Filesystem.writeFile({
    path,
    data: await blobToBase64(blob),
    directory: Directory.Cache,
    recursive: true
  })
  const { uri } = await Filesystem.getUri({ path, directory: Directory.Cache })
  return { uri }
}
