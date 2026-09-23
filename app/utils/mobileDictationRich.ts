import type { Editor } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import { TextSelection } from '@tiptap/pm/state'
import type { DictationSnapshot, DictationTarget } from './mobileDictation'
import { spokenInsertion } from './mobileDictationText'

export function insertRichDictation(editor: Editor, position: number, spoken: string, append = false) {
  const { state, view } = editor
  const text = spoken.trim()
  if (!text) return false
  let transaction = closeHistory(state.tr)
  if (append && !state.doc.lastChild?.isTextblock) {
    const paragraph = state.schema.nodes.paragraph
    if (!paragraph) return false
    transaction = transaction.insert(state.doc.content.size, paragraph.create())
  }
  const safe = append ? transaction.doc.content.size - 1 : Math.max(1, Math.min(position, transaction.doc.content.size - 1))
  const resolved = transaction.doc.resolve(safe)
  if (!resolved.parent.isTextblock) return false
  const left = [...(resolved.nodeBefore?.text ?? '')].at(-1) ?? ''
  const right = [...(resolved.nodeAfter?.text ?? '')][0] ?? ''
  const insertion = spokenInsertion(left + right, left.length, text).text
  const marks = resolved.parent.type.allowedMarks(state.storedMarks ?? resolved.marks())
  transaction = transaction.insert(safe, state.schema.text(insertion, marks))
  transaction.setSelection(TextSelection.create(transaction.doc, safe + insertion.length))
  view.dispatch(transaction)
  view.dispatch(closeHistory(view.state.tr))
  return true
}

export function richDictationTarget(options: {
  owner: string
  identity: string
  editor: () => Editor | null
  currentIdentity: () => string
}): DictationTarget & { rememberSelection: () => void } {
  let selection: number | null = null
  const rememberSelection = () => { const editor = options.editor(); if (editor?.isFocused) selection = editor.state.selection.to }
  return {
    owner: options.owner, identity: options.identity, surface: 'journal_entry', rememberSelection,
    revision: () => JSON.stringify(options.editor()?.state.doc.toJSON() ?? null),
    capture() {
      const editor = options.editor()
      if (!editor || options.currentIdentity() !== options.identity) return null
      if (editor.isFocused) rememberSelection()
      return { identity: options.identity, revision: JSON.stringify(editor.state.doc.toJSON()), position: selection ?? -1 }
    },
    current(snapshot) { return options.currentIdentity() === snapshot.identity },
    insert(snapshot: DictationSnapshot, text, atEnd) {
      const editor = options.editor()
      if (!editor || options.currentIdentity() !== snapshot.identity) return 'conflict'
      if (!atEnd && JSON.stringify(editor.state.doc.toJSON()) !== snapshot.revision) return 'conflict'
      return insertRichDictation(editor, snapshot.position, text, atEnd || snapshot.position < 0) ? 'inserted' : 'conflict'
    }
  }
}
