type SaveStatus = 'Saved' | 'Saving…' | 'Error saving';

const STATUS_KEY = 'app.shell.status';

export function useSaveStatus() {
  const status = useState<SaveStatus>(STATUS_KEY, () => 'Saved');
  const setStatus = (value: SaveStatus) => {
    status.value = value;
  };
  return { status, setStatus };
}
