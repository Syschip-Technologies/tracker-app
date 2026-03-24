import type { DayColor } from '~~/lib/domain/appData';

type JournalDetailsDraft = {
  dateKey: string;
  text: string;
  color: DayColor;
  journalEntry?: string | null;
};

type MemoryDetailsDraft = {
  title: string;
  eventDate: string;
  description?: string | null;
};

export function useHomeComposerDrafts() {
  const journalDetailsDraft = useState<JournalDetailsDraft | null>('home.journal-details-draft', () => null);
  const memoryDetailsDraft = useState<MemoryDetailsDraft | null>('home.memory-details-draft', () => null);

  return {
    journalDetailsDraft,
    memoryDetailsDraft,
    setJournalDetailsDraft: (draft: JournalDetailsDraft | null) => {
      journalDetailsDraft.value = draft;
    },
    setMemoryDetailsDraft: (draft: MemoryDetailsDraft | null) => {
      memoryDetailsDraft.value = draft;
    },
    clearJournalDetailsDraft: () => {
      journalDetailsDraft.value = null;
    },
    clearMemoryDetailsDraft: () => {
      memoryDetailsDraft.value = null;
    }
  };
}
