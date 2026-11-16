import {
  applyJournalDayFieldPatch, changedJournalDayFields, journalDayFields,
  type JournalDayFieldPatch, type JournalDayFields
} from '~~/lib/domain/journal';

/**
 * Invariants (T0056): what a journal editor sends for one day.
 * - `reset` takes the confirmed fields the draft was loaded from (a day change, or a fresh open).
 * - A save sends only the fields that differ from the confirmed baseline plus every save still in flight, so a
 *   field is sent once, and an edit that undoes an in-flight value is sent too.
 * - The baseline moves only by what a save sent and the server confirmed; a failed save makes its fields unsent
 *   again. Answers that arrive after a `reset` are ignored: they belong to the previous draft.
 */
export function createJournalSaveTracker() {
  let confirmed: JournalDayFields = journalDayFields(null);
  // Saves sent and not yet answered, oldest first. `expected` is always confirmed + these, so a failed save makes
  // only its own fields unsent again while later saves still in flight keep counting (review r20261116083331-9dr F3).
  let pending: Array<{ id: number; patch: JournalDayFieldPatch }> = [];
  let expected: JournalDayFields = confirmed;
  let generation = 0;
  let nextId = 0;
  const rebuild = () => {
    expected = pending.reduce((fields, save) => applyJournalDayFieldPatch(fields, save.patch), confirmed);
  };

  return {
    reset(fields: JournalDayFields) {
      confirmed = fields;
      pending = [];
      expected = fields;
      generation += 1;
    },
    /** The fields the server has confirmed for this draft's day. */
    confirmed(): JournalDayFields {
      return confirmed;
    },
    /** True when the draft holds something not yet sent. */
    hasPending(draft: JournalDayFields) {
      return Object.keys(changedJournalDayFields(expected, draft)).length > 0;
    },
    /** The patch to send now, or null when there is nothing to send. Call `confirm` or `fail` with its outcome. */
    begin(draft: JournalDayFields): { patch: JournalDayFieldPatch; confirm: () => void; fail: () => void } | null {
      const patch = changedJournalDayFields(expected, draft);
      if (!Object.keys(patch).length) return null;
      const id = nextId += 1;
      const startedIn = generation;
      pending.push({ id, patch });
      rebuild();
      const settle = (saved: boolean) => {
        if (startedIn !== generation || !pending.some(save => save.id === id)) return;
        pending = pending.filter(save => save.id !== id);
        if (saved) confirmed = applyJournalDayFieldPatch(confirmed, patch);
        rebuild();
      };
      return { patch, confirm: () => settle(true), fail: () => settle(false) };
    }
  };
}

export type JournalSaveTracker = ReturnType<typeof createJournalSaveTracker>;
