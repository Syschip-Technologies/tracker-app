import type { OptionsSectionId } from '~/utils/optionsModal';

/** Opening web Settings from outside the layout. `request(section)` is state, not an event, so it
 * is not lost when it is made before the layout has mounted (a page's setup runs first), and it
 * selects the section even when Settings is already open or was opened before (it keeps its own
 * section once mounted). The layout opens Settings; Settings applies and clears the section. */
export function useOptionsModalLaunch() {
  const pending = useState('options-modal-launch-pending', () => false);
  const section = useState<OptionsSectionId | null>('options-modal-launch-section', () => null);
  const requested = useState('options-modal-launch-requested', () => 0);
  function request(target: OptionsSectionId) {
    section.value = target;
    requested.value += 1;
  }
  return { pending, section, requested, request };
}
