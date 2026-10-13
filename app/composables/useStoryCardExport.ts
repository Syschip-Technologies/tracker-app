/**
 * Invariants:
 * One in-flight preparation with a fingerprint-keyed cache; a blob is cached only if the fingerprint is unchanged at completion. Required images (img[data-export-required]) are awaited with a 10s timeout; decode() failures fall back to natural-size checks.
 * Exports share AppExportBrand's centered "Made with · icon · All My Days" signature (StoryShareCard, HomeResurfacingCard, MobileTodayResurfacing). Story notes use a word-safe 420-char excerpt (lib/domain/storyExport.ts); the share-only notes editor appears only for longer sources and never changes saved notes.
 * EventModal/PhaseModal disable the download preview while fields or media are pending.
 */
import type { Ref } from 'vue'
import { renderElementToPngBlob } from '~/utils/exportElementImage'

type StoryCardExportOptions = {
  element: Ref<HTMLElement | null>
  fingerprint: Ref<string>
}

async function waitForRequiredImages(root: HTMLElement) {
  const images = Array.from(root.querySelectorAll<HTMLImageElement>('img[data-export-required="true"]'))
  await Promise.all(images.map(async (image) => {
    if (!image.complete) {
      await new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(() => reject(new Error('An image took too long to load.')), 10_000)
        const finish = (error?: Error) => {
          window.clearTimeout(timeout)
          if (error) reject(error)
          else resolve()
        }
        image.addEventListener('load', () => finish(), { once: true })
        image.addEventListener('error', () => finish(new Error('A required image could not be loaded.')), { once: true })
      })
    }
    try {
      await image.decode?.()
    } catch {
      // Chromium/WebView can reject decode() for an image whose pixels have
      // already loaded successfully. Natural dimensions are the authoritative
      // readiness check for the DOM export that follows.
      if (image.naturalWidth < 1 || image.naturalHeight < 1) {
        throw new Error('A required image could not be loaded.')
      }
    }
    if (image.naturalWidth < 1 || image.naturalHeight < 1) throw new Error('A required image could not be loaded.')
  }))
}

export function useStoryCardExport(options: StoryCardExportOptions) {
  const preparing = ref(false)
  const preparedBlob = shallowRef<Blob | null>(null)
  const preparedFingerprint = ref('')
  let preparation: Promise<Blob> | null = null
  let activePreparations = 0

  function invalidate() {
    preparedBlob.value = null
    preparedFingerprint.value = ''
    preparation = null
  }

  watch(options.fingerprint, invalidate)

  async function prepare() {
    const fingerprint = options.fingerprint.value
    if (preparedBlob.value && preparedFingerprint.value === fingerprint) return preparedBlob.value
    if (preparation) return preparation

    const currentPreparation = Promise.resolve().then(async () => {
      activePreparations += 1
      preparing.value = true
      try {
        await nextTick()
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
        const element = options.element.value
        if (!element) throw new Error('The share card is not ready yet.')
        await waitForRequiredImages(element)
        // Let image load/error state classes settle before capturing the
        // off-screen export card; otherwise a newly selected cover can be
        // captured during its transparent loading frame.
        await nextTick()
        const blob = await renderElementToPngBlob(element, { pixelRatio: 2 })
        if (!blob) throw new Error('The share card could not be created.')
        if (options.fingerprint.value === fingerprint) {
          preparedBlob.value = blob
          preparedFingerprint.value = fingerprint
        }
        return blob
      } finally {
        activePreparations -= 1
        preparing.value = activePreparations > 0
        if (preparation === currentPreparation) preparation = null
      }
    })
    preparation = currentPreparation
    return currentPreparation
  }

  return { preparing: readonly(preparing), prepare, invalidate }
}
