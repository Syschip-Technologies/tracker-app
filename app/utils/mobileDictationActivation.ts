import { reactive } from 'vue'
import type { createMobileDictationController, DictationTarget } from './mobileDictation'

type Controller = ReturnType<typeof createMobileDictationController>

// A control can disappear or change records while the capability bridge is pending.
export function createDictationActivation(options: {
  controller: Pick<Controller, 'state' | 'probe' | 'start' | 'unavailableAttempt'>
  target: () => DictationTarget
  language: () => string | null
  acknowledged: (owner: string) => boolean
  acknowledge: (owner: string) => void
  message: (text: string) => void
  started: () => void
}) {
  const state = reactive({ checking: false, disclosure: false })
  let generation = 0
  let acknowledgedOwner: string | null = null
  const invalidate = () => { generation += 1; state.checking = false; state.disclosure = false }
  const start = async (acceptDisclosure = false) => {
    if (state.checking) return
    const target = options.target()
    if (acceptDisclosure) {
      acknowledgedOwner = target.owner
      try { options.acknowledge(target.owner) } catch { /* session acknowledgement still permits capture */ }
      state.disclosure = false
    }
    const controller = options.controller
    const anotherCapture = () => controller.state.owner && controller.state.owner !== target.identity
      && ['requesting_permission', 'starting', 'listening', 'settling', 'recovery'].includes(controller.state.phase)
    if (anotherCapture()) {
      void controller.start(target, options.language())
      options.message('The microphone is already in use.')
      return
    }
    const attempt = ++generation
    let snapshot: ReturnType<DictationTarget['capture']> = null
    try { snapshot = target.capture() } catch { return }
    if (!snapshot) return
    const language = options.language()
    options.message('')
    state.checking = true
    const available = await controller.probe(true)
    if (attempt !== generation) return
    state.checking = false
    if (options.target().identity !== target.identity || !target.current(snapshot)) return
    if (anotherCapture()) { options.message('The microphone is already in use.'); return }
    if (target.revision() !== snapshot.revision) { options.message('The field changed. Tap the microphone again when ready.'); return }
    if (!available) { controller.unavailableAttempt(target, language); return }
    let acknowledged = acknowledgedOwner === target.owner
    try { acknowledged ||= options.acknowledged(target.owner) } catch { /* show the explanation */ }
    if (!acknowledged) { state.disclosure = true; return }
    // Preserve the original caret and revision through the asynchronous capability check.
    if (await controller.start({ ...target, capture: () => snapshot }, language)) options.started()
    else if (attempt === generation && controller.state.owner !== target.identity) options.message(controller.state.blocked
      ? 'Reopen the app before dictating again.' : 'The microphone is already in use.')
  }
  return { state, start, invalidate }
}
