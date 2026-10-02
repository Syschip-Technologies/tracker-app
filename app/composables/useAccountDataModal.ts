export type AccountDataModalSource = 'web-settings' | 'mobile-settings' | 'deep-link';
export type AccountDataView = 'export' | 'delete';

export function useAccountDataModal() {
  const requested = useState('account-data-modal-requested', () => false);
  const open = useState('account-data-modal-open', () => false);
  const source = useState<AccountDataModalSource | null>('account-data-modal-source', () => null);
  const initialView = useState<AccountDataView>('account-data-modal-initial-view', () => 'export');

  const launch = (nextSource: AccountDataModalSource, nextView: AccountDataView = 'export') => {
    if (requested.value) return;
    source.value = nextSource;
    initialView.value = nextView;
    requested.value = true;
    open.value = true;
  };

  const dismiss = () => { open.value = false; };

  const finishLeave = () => {
    open.value = false;
    requested.value = false;
    source.value = null;
    initialView.value = 'export';
  };

  return { requested, open, source, initialView, launch, dismiss, finishLeave };
}
