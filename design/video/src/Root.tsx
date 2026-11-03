import { Composition } from 'remotion';
import { AppStorePreview, PREVIEW_FRAMES } from './AppStorePreview';
import { fontsReady } from './fonts';
import { FILM_FRAMES, LaunchFilm } from './LaunchFilm';
import { slateShots } from './shots';
import { FPS } from './theme';

void fontsReady;
const defaults = { shots: slateShots, music: null };

// Input props come from render.mjs, which resolves every shot on disk (final, else rehearsal stand-in).
export const Root = () => (
  <>
    <Composition id="FilmWide" component={LaunchFilm} durationInFrames={FILM_FRAMES} fps={FPS} width={1920} height={1080} defaultProps={defaults} />
    <Composition id="FilmTall" component={LaunchFilm} durationInFrames={FILM_FRAMES} fps={FPS} width={1080} height={1920} defaultProps={defaults} />
    <Composition id="AppStorePreview" component={AppStorePreview} durationInFrames={PREVIEW_FRAMES} fps={FPS} width={886} height={1920} defaultProps={defaults} />
  </>
);
