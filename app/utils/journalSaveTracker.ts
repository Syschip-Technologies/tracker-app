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
  let expected: JournalDayFields = confirmed;
  let generation = 0;

  return {
    reset(fields: JournalDayFields) {
      confirmed = fields;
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
      expected = applyJournalDayFieldPatch(expected, patch);
      const startedIn = generation;
      return {
        patch,
        confirm: () => {
          if (startedIn === generation) confirmed = applyJournalDayFieldPatch(confirmed, patch);
        },
        fail: () => {
          if (startedIn === generation) expected = confirmed;
        }
      };
    }
  };
}

export type JournalSaveTracker = ReturnType<typeof createJournalSaveTracker>;
