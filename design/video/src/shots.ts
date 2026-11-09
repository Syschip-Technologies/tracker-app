// Every piece of footage the film uses, by role. `final` is the capture-day source (owner iPhone or agent web
// capture of the final account); `standIn` is rehearsal footage used until the final file exists. render.mjs
// resolves each role on disk and passes the result as input props; final renders refuse stand-ins.
export type MediaKind = 'image' | 'video';
export type Crop = { x: number; y: number; w: number; h: number }; // fractions of the source frame

export type Use = 'film' | 'appStore';
export type ShotSpec = {
  final: string;
  standIn: string | null;
  kind: MediaKind;
  crop?: Crop;
  in: Use[]; // compositions that show it: final renders check only these
  optional?: true; // a final render omits it when its final file is missing (never a stand-in)
};

export type ResolvedShot = {
  src: string | null; // path under public/, or null for a slate
  kind: MediaKind;
  width: number;
  height: number;
  durationInSeconds?: number;
  standIn: boolean;
  omitted?: true;
  crop?: Crop;
  label: string;
};

const R = 'footage/rehearsal-archive/web';

export const SHOTS = {
  phoneStory: { final: 'footage/archive/iphone/story.mp4', standIn: `${R}/phone-story-scroll.mp4`, kind: 'video', in: ['film', 'appStore'] },
  // Film: browser phone shell (owner, 2026-11-04), spoken via design/video/capture/life-setup-capture.mjs --record (a
  // synthetic narration into Chrome's fake mic; the app recorded and processed it) and cut to ~8.6 s (recording x16,
  // the draft wait cut, review scroll x2.5). Not added, so the account stays empty. The typed take is kept at
  // footage/beginning/web/life-setup-cut.mp4. The App Store cut needs a native recording instead.
  phoneLifeSetup: { final: 'footage/rehearsal-empty/web-record/life-setup-cut.mp4', standIn: null, kind: 'video', in: ['film'] },
  // App Store: native take on the `rehearsal` account (owner, 2026-11-08; capture-2, 8 items added), a 10 s excerpt of
  // life-setup.mp4 (iphone-ingest.sh excerpt 1.0-3.2,39.2-41.2,85.0-86.0,96.7-100.2,117.4-118.7): welcome, recording,
  // processing, review, My Story. It skips the date picker and the first-run microphone prompt and paused start.
  appStoreLifeSetup: { final: 'footage/rehearsal-empty/iphone/life-setup-cut.mp4', standIn: 'footage/rehearsal-empty/web-record/life-setup-cut.mp4', kind: 'video', in: ['appStore'], optional: true },
  // A 6 s excerpt of journal.mp4 (Summary, Media, Journal; iphone-ingest.sh excerpt 10.6-13.2,16.3-19.7): the beats
  // play videos from 0 s, where the full take is still on the month list.
  phoneJournal: { final: 'footage/archive/iphone/journal-cut.mp4', standIn: `${R}/phone-journal.png`, kind: 'video', in: ['appStore'] },
  // Film: the same tabs with time to read each (journal.mp4 10.2-13.7 and 17.1-19.7: Summary, Media, Journal held).
  phoneJournalFilm: { final: 'footage/archive/iphone/journal-film.mp4', standIn: `${R}/phone-journal.png`, kind: 'video', in: ['film'] },
  // Life Setup's last step on the native take (rehearsal-empty/iphone/life-setup.mp4): the review list, the "Add 8
  // items" tap, "Adding to your story..." and My Story's "Your story has begun" (109.2-110.8 at 1x, 110.8-114.6 at 8x,
  // 114.6-117.4 at 3.5x, 117.4-119.9 at 1x; ffmpeg trim/setpts; "begun" from 2.867 s). The film dissolves into it on the narrator's "Review".
  phoneSetupAdd: { final: 'footage/rehearsal-empty/iphone/life-setup-add.mp4', standIn: null, kind: 'video', in: ['film'] },
  phoneHome: { final: 'footage/archive/iphone/anniversary.mp4', standIn: `${R}/phone-home.png`, kind: 'video', in: ['appStore'] },
  // Home with Clara's 1-year card (the phone shows it whole; the card is lifted out of it by its crop, fractions of the
  // 1170x2532 frame).
  liftedCard: { final: 'footage/archive/iphone/stills/home.png', standIn: null, kind: 'image', crop: { x: 0.02, y: 0.142, w: 0.96, h: 0.512 }, in: ['film'] }
} satisfies Record<string, ShotSpec>;

export type ShotRole = keyof typeof SHOTS;
export type ShotMap = Record<ShotRole, ResolvedShot>;

// Whether any shot a composition shows is rehearsal footage (drives its REHEARSAL badge).
export const usesStandIn = (shots: ShotMap, use: Use) =>
  (Object.keys(SHOTS) as ShotRole[]).some((role) => (SHOTS[role].in as Use[]).includes(use) && shots[role]?.standIn);

// Studio defaults (no disk access in the browser): every role as a labelled slate.
export const slateShots = Object.fromEntries(
  Object.entries(SHOTS).map(([role, spec]) => [role, { src: null, kind: spec.kind, width: 1170, height: 2532, standIn: true, label: role }])
) as ShotMap;
