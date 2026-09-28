export type AccountDataModalSource = 'web-settings' | 'mobile-settings' | 'deep-link';

export function useAccountDataModal() {
  const requested = useState('account-data-modal-requested', () => false);
  const open = useState('account-data-modal-open', () => false);
  const source = useState<AccountDataModalSource | null>('account-data-modal-source', () => null);

  const launch = (nextSource: AccountDataModalSource) => {
    if (requested.value) return;
    source.value = nextSource;
    requested.value = true;
    open.value = true;
  };

  const dismiss = () => { open.value = false; };

  const finishLeave = () => {
    open.value = false;
    requested.value = false;
    source.value = null;
  };

  return { requested, open, source, launch, dismiss, finishLeave };
}
