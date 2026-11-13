# Ticket T0052 — Day One importer pilot

Type: ui+api
Created: 2026-11-13 12:32

## Status

_As of 2026-11-13._ **Post-launch; not started.** It starts only after the public release, once the launch blockers are cleared (billing, D-U-N-S, production bring-up). It never delays launch.

Settled by the owner on 2026-11-13, with Astra consulted twice: a time-capped pilot of **one importer, Day One**, built with deterministic parsing. It brings journal text, dates and photos into Journal. Recruiting pilot users runs alongside the build.

**Forecast:** these are judgement calls, not benchmarks.
- Base case: about 10–25 extra buyers in the first 6 months, roughly $650 at 15 buyers. That assumes about 1,000 trial starts.
- Low case: 0–3. High case: 75–150, but only if the importer becomes a way to reach switchers.
- The value is mainly acquisition through the "vs Day One" page and switching conversations, not conversion uplift.

**Gate at start:** at least three qualified Day One switchers agree to try it. Qualified means they have tried All My Days and seen the price, the lack of end-to-end encryption, the same-day merging and the Journal/My Story split.

**Cap:** a feasibility checkpoint after 2 days, and a hard stop at 10 working days.

**Stop rule:** if nobody qualified tries it, stop. Don't add Journey or Daylio.

Research: `_ops/research/2026-11-13-*`.

## User Summary

- A Day One user uploads their Day One export (a ZIP of JSON and media) on the web.
- They see a preview of what will be imported, merged, skipped or left out, then confirm.
- Their entries and photos appear as Journal days on every device.
- Nothing they wrote in All My Days is overwritten. Re-running the same file never duplicates entries.

## Worker Instructions

### Scope

- In:
  - the Day One JSON ZIP export, one documented variant first;
  - desktop web upload, preview, progress and a results report;
  - a server-side deterministic parser and safe writes into Journal days and day media;
  - receipts per source entry, so imports can be resumed and are idempotent;
  - separate import analytics.
- Out:
  - other apps (Journey, Daylio, Apple Journal, Diarium, Diaro);
  - Story memories or phases from imports, or any automatic Journal-to-Story conversion (T0050 is post-v1);
  - runtime LLM conversion, and an "unknown format" fallback;
  - audio, PDFs and, in the pilot, videos;
  - merging into days the user already wrote;
  - mobile upload, competitor credentials or scraping;
  - extra storage plans.

### Decisions and dependencies

- **Settled (owner + Astra, 2026-11-13):**
  - **Deterministic parser, no runtime LLM.** A forced output format proves the result's shape, not that every entry, date and line of text survived. Sending diaries to Gemini also isn't covered by the privacy policy, which discloses Gemini only for Life Setup.
  - **Where agents and LLMs do help:** writing the parser, generating edge-case test files and reviewing the mapping, offline only.
  - **Never paste real customer exports into agent prompts, transcripts or fixtures.** Use made-up or anonymised samples.
- **Settled:** imports go into Journal only. A journal has one entry per user per date (`days` primary key, `server/db/schema.ts`), so several Day One entries on the same date become clearly separated sections in their source order. Each section keeps its time, its title and the name of the Day One journal it came from.
- **Settled:** text is converted to the Markdown subset the journal editor supports (`UEditor content-type="markdown"`). Tags are kept as labelled text unless mapping them onto our tags stays small. Location and weather are labelled text or dropped, and the preview says which. Nothing is dropped without being listed in the preview and in the results report.
- **Settled:** destination days that already have content are skipped and reported. A day partly written by *this* import stays resumable. A day the user created or edited themselves is never overwritten.
- **Settled:** trial and Pro accounts can import within their existing storage limits (2 GB in the trial, a hard 20 GB in Pro; `docs/billing-storage-policy.md`).
  - Archive accounts (trial ended, never bought) can preview an import but not write it.
  - If the trial ends during an import, it pauses and can be resumed; entitlement checks are never bypassed.
- **Settled:** imported days must not count as journaling activity. The ordinary day save sends `day_logged` and retention events. Measure import completion separately, then judge success by new writing, return visits and purchases afterwards.
- **Settled:** the "vs Day One" page claims nothing about importing until this ships. It may invite people to an honestly labelled pilot (`docs/launch-marketing.md` Step 3).
- **Open:** whether the pilot includes videos. Decide from the pilot users' real exports (owner, at the 2-day checkpoint).
- **Prerequisite:** the owner recruits the pilot users and collects anonymised sample exports. The tester screening questions in `docs/launch-marketing.md` Step 1 feed this.

### Owners and contracts

- `server/db/schema.ts` `days`, `dayMedia`: one row per user per date.
- `lib/domain/media.ts`: at most `MAX_DAY_MEDIA_ITEMS` (50) per day, image and video only, with per-kind size limits. The import preview must check these per day, never cut silently.
- `server/api/day/[date].put.ts`: a normal day save is capped at 64 KB. Merged imported days must stay editable through that endpoint.
- `server/db/repositories/appData.ts` bulk writer: it overwrites conflicting days, so it must not be reused as the importer.
- `app/composables/useStoryMediaUpload.ts`: the existing photo processing and multipart upload, to reuse for media.
- **Day One format** (`_ops/research/2026-11-13-competitor-exports.md`):
  - `creationDate` is UTC with an IANA `timeZone`; store entries under the source's local date.
  - Media sit in md5-named folders, and file extensions may not match the JSON `type`.
  - The export is plaintext even for end-to-end encrypted journals.
- **Upload safety:** the ZIP is untrusted input. Bound its total and per-file size and its entry count, reject unsafe paths, and treat every field as data.

### Acceptance criteria

- [ ] A1: Given a valid Day One export, the preview shows the date range, entry and photo counts, merged days, skipped occupied days, omitted content by type, and the projected storage. It shows this before anything is written.
- [ ] A2: After confirming, imported days hold the source's text, local dates, times, titles and journal names, plus their photos. The final report's imported, skipped and failed counts add up to the source's entry count.
- [ ] A3: Re-importing the same file adds nothing. An entry edited in Day One and imported again is reported as a conflict, not appended.
- [ ] A4: After an interruption (a closed tab, a failed upload or a trial ending), choosing the same file again resumes the import without duplicates, and never overwrites days the user wrote.
- [ ] A5: Storage, per-day media and 64 KB limits are checked up front and enforced, and every imported day stays editable. An archive account sees the preview but cannot import.
- [ ] A6: Import events are separate from `day_logged` and retention activity.

### Verification and evidence

| Criteria | Check and expected result | Actual evidence |
| --- | --- | --- |
| A1–A4 | Fixture tests on made-up and anonymised Day One exports, covering many entries on one day, timezones, missing media, mismatched extensions, a malformed ZIP and a re-run | Pending |
| A4–A5 | Real-SQL tests: interrupted import, occupied days, quota, archive account | Pending |
| Pilot | At least 3 qualified pilot users import their real archive; each one's omissions and issues are recorded | Pending |

### Development plan

1. Fixtures and parser, then a report check that every source entry is accounted for. **Feasibility checkpoint at day 2.**
2. Import receipts and safe writes (skipping and resuming), then media through the existing upload path.
3. Preview, progress and results UI on desktop web.
4. Failure tests, then pilot runs with the recruited users. Stop at day 10, then reassess expansion against the stop rule.
