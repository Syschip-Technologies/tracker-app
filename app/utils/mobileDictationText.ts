import type { DictationTarget, DictationSurface } from './mobileDictation'

const noSpaceScript = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u
const wordCharacter = /[\p{L}\p{M}\p{N}]/u

export function spokenInsertion(value: string, position: number, transcript: string) {
  const safePosition = Math.max(0, Math.min(value.length, position))
  const spoken = transcript.trim()
  const before = value.slice(0, safePosition)
  const after = value.slice(safePosition)
  const left = [...before].at(-1) ?? ''
  const right = [...spoken][0] ?? ''
  const spokenLast = [...spoken].at(-1) ?? ''
  const suffixFirst = [...after][0] ?? ''
  const spaceBefore = wordCharacter.test(left) && wordCharacter.test(right) && !noSpaceScript.test(left) && !noSpaceScript.test(right) ? ' ' : ''
  const spaceAfter = wordCharacter.test(spokenLast) && wordCharacter.test(suffixFirst) && !noSpaceScript.test(spokenLast) && !noSpaceScript.test(suffixFirst) ? ' ' : ''
  return { text: spaceBefore + spoken + spaceAfter, position: safePosition }
}

export function plainDictationTarget(options: {
  owner: string
  identity: string
  surface: DictationSurface
  limit: number
  element: () => HTMLTextAreaElement | null
  value: () => string
  update: (value: string) => void
  currentIdentity: () => string
}): DictationTarget & { rememberSelection: () => void } {
  let selection: number | null = null
  const rememberSelection = () => {
    const element = options.element()
    if (element && document.activeElement === element) selection = element.selectionEnd
  }
  return {
    owner: options.owner, identity: options.identity, surface: options.surface, rememberSelection, revision: options.value,
    capture() {
      if (options.currentIdentity() !== options.identity) return null
      const element = options.element()
      const position = element && document.activeElement === element ? element.selectionEnd : selection
      return { identity: options.identity, revision: options.value(), position: position ?? options.value().length }
    },
    current(snapshot) { return options.currentIdentity() === snapshot.identity },
    fits(snapshot, transcript, atEnd) {
      const value = options.value()
      return value.length + spokenInsertion(value, atEnd ? value.length : snapshot.position, transcript).text.length <= options.limit
    },
    insert(snapshot, transcript, atEnd) {
      if (options.currentIdentity() !== snapshot.identity) return 'conflict'
      const value = options.value()
      if (!atEnd && value !== snapshot.revision) return 'conflict'
      const addition = spokenInsertion(value, atEnd ? value.length : snapshot.position, transcript)
      if (value.length + addition.text.length > options.limit) return 'too_long'
      options.update(value.slice(0, addition.position) + addition.text + value.slice(addition.position))
      selection = addition.position + addition.text.length
      return 'inserted'
    }
  }
}
