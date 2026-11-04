// Every piece of footage the film uses, by role. `final` is the capture-day source (owner iPhone or agent web
// capture of the final account); `standIn` is rehearsal footage used until the final file exists. render.mjs
// resolves each role on disk and passes the result as input props; final renders refuse stand-ins.
export type MediaKind = 'image' | 'video';
export type Crop = { x: number; y: number; w: number; h: number }; // fractions of the source frame

export type ShotSpec = {
  final: string;
  standIn: string | null;
  kind: MediaKind;
  crop?: Crop;
};

export type ResolvedShot = {
  src: string | null; // path under public/, or null for a slate
  kind: MediaKind;
  width: number;
  height: number;
  durationInSeconds?: number;
  standIn: boolean;
  crop?: Crop;
  label: string;
};

const R = 'footage/rehearsal-archive/web';

export const SHOTS = {
  phoneStory: { final: 'footage/archive/iphone/story.mov', standIn: `${R}/phone-story-scroll.mp4`, kind: 'video' },
  // Film: browser phone shell (owner, 2026-11-04), typed via design/video/capture/life-setup-capture.mjs and cut to
  // ~9 s (typing x5, the draft wait cut, review scroll x2.5). The App Store cut needs a native recording instead.
  phoneLifeSetup: { final: 'footage/beginning/web/life-setup-cut.mp4', standIn: null, kind: 'video' },
  appStoreLifeSetup: { final: 'footage/rehearsal-empty/iphone/life-setup.mov', standIn: 'footage/beginning/web/life-setup-cut.mp4', kind: 'video' },
  phoneJournal: { final: 'footage/archive/iphone/journal.mov', standIn: `${R}/phone-journal.png`, kind: 'video' },
  phoneHome: { final: 'footage/archive/iphone/anniversary.mov', standIn: `${R}/phone-home.png`, kind: 'video' },
  desktopStory: { final: 'footage/archive/web/desktop-story-scroll.mp4', standIn: `${R}/desktop-story-scroll.mp4`, kind: 'video' },
  anniversaryCard: {
    final: 'footage/archive/web/desktop-home.png',
    standIn: `${R}/desktop-home.png`,
    kind: 'image',
    crop: { x: 0.467, y: 0.168, w: 0.486, h: 0.77 }
  }
} satisfies Record<string, ShotSpec>;

export type ShotRole = keyof typeof SHOTS;
export type ShotMap = Record<ShotRole, ResolvedShot>;

// Studio defaults (no disk access in the browser): every role as a labelled slate.
export const slateShots = Object.fromEntries(
  Object.entries(SHOTS).map(([role, spec]) => [role, { src: null, kind: spec.kind, width: 1170, height: 2532, standIn: true, label: role }])
) as ShotMap;
