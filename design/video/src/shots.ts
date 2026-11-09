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
  // synthetic narration into Chrome's fake mic; the app recorded and processed it). life-setup-film.mp4 plays its phases
  // at 1x with 0.3 s dissolves (ffmpeg xfade of life-setup.mp4 8.4-12.4 Record and recording, 47.2-49.9 stop and Create
  // draft, 50.0-51.6 processing, 64.8-66.8 the review list). The App Store cut needs a native recording instead.
  phoneLifeSetup: { final: 'footage/rehearsal-empty/web-record/life-setup-film.mp4', standIn: null, kind: 'video', in: ['film'] },
  // App Store: native take on the `rehearsal` account (owner, 2026-11-08; capture-2, 8 items added), 10.7 s of
  // life-setup.mp4 with 0.25 s dissolves: welcome 1.0-2.4, recording 39.2-41.5, processing 84.6-85.9, review 97.2-99.1,
  // then the Add tap 110.0-110.8, the button's wait 110.8-114.6 at 5x, "Adding to your story" 114.6-117.4 at 2.2x and
  // "Your story has begun" 117.4-119.4. It skips the date picker and the first-run microphone prompt and paused start.
  appStoreLifeSetup: { final: 'footage/rehearsal-empty/iphone/life-setup-preview.mp4', standIn: null, kind: 'video', in: ['appStore'] },
  // App Store preview v2 (Astra-directed, 2026-11-09): the full native take, played at 41-45 s and 108-110.5 s, with
  // held frames extracted from it (footage/appstore/*.png: story 6.0, setup 108.0 and 118.5, home 12.0).
  appStoreSetupTake: { final: 'footage/rehearsal-empty/iphone/life-setup.mp4', standIn: null, kind: 'video', in: ['appStore'] },
  // App Store: journal.mp4 10.4-13.4 and 17.1-19.9 (Summary, Media, Journal), 5.8 s.
  phoneJournal: { final: 'footage/archive/iphone/journal-preview.mp4', standIn: `${R}/phone-journal.png`, kind: 'video', in: ['appStore'] },
  // Film: the same tabs with time to read each (journal.mp4 9.0-15.3 and 17.1-20.9: Summary, Media, Journal, about 3-4 s each).
  phoneJournalFilm: { final: 'footage/archive/iphone/journal-film.mp4', standIn: `${R}/phone-journal.png`, kind: 'video', in: ['film'] },
  // Life Setup's last step on the native take (rehearsal-empty/iphone/life-setup.mp4): the review list, the "Add 8
  // items" tap, "Adding to your story..." and My Story's "Your story has begun" (109.4-110.8 at 1x, 110.8-114.6 at 3x,
  // 114.6-117.4 at 1.6x, 117.4-119.9 at 1x, last frame held 1.2 s; ffmpeg trim/setpts/tpad). It follows the web cut.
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
