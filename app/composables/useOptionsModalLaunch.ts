export function useOptionsModalLaunch() {
  const pending = useState('options-modal-launch-pending', () => false);

  return { pending };
}