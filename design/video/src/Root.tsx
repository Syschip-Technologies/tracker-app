import { Composition } from 'remotion';
import { AppStorePreview, previewFrames } from './AppStorePreview';
import { estimatedVo } from './filmTimeline';
import { fontsReady } from './fonts';
import { slateShots } from './shots';
import { FPS } from './theme';
import { YearAgoFilm, yearAgoFrames, type YearAgoProps } from './YearAgoFilm';

void fontsReady;
const film: YearAgoProps = { shots: slateShots, music: null, vo: estimatedVo, variant: 'web' };
const filmLength = ({ props }: { props: YearAgoProps }) => ({ durationInFrames: yearAgoFrames(props.vo, props.cut) });

// Input props come from render.mjs, which resolves every shot on disk (final, else rehearsal stand-in) and passes the
// voice-over timings. FilmWide is the landing/YouTube master, FilmTall the social master, FilmWideStore the Google
// Play promo (no CTA, trial line or address). HookA-C are the 9:16 social cuts that differ only in their first seconds.
export const Root = () => (
  <>
    <Composition id="FilmWide" component={YearAgoFilm} durationInFrames={yearAgoFrames(estimatedVo)} fps={FPS} width={1920} height={1080} defaultProps={film} calculateMetadata={filmLength} />
    <Composition id="FilmTall" component={YearAgoFilm} durationInFrames={yearAgoFrames(estimatedVo)} fps={FPS} width={1080} height={1920} defaultProps={film} calculateMetadata={filmLength} />
    <Composition id="FilmWideStore" component={YearAgoFilm} durationInFrames={yearAgoFrames(estimatedVo)} fps={FPS} width={1920} height={1080} defaultProps={{ ...film, variant: 'store' }} calculateMetadata={filmLength} />
    {(['hookA', 'hookB', 'hookC'] as const).map((cut) => (
      <Composition key={cut} id={`Hook${cut.slice(-1)}`} component={YearAgoFilm} durationInFrames={yearAgoFrames(estimatedVo, cut)} fps={FPS} width={1080} height={1920} defaultProps={{ ...film, cut }} calculateMetadata={filmLength} />
    ))}
    <Composition id="AppStorePreview" component={AppStorePreview} durationInFrames={previewFrames(slateShots)} fps={FPS} width={886} height={1920} defaultProps={{ shots: slateShots, music: null, musicCues: null }}
      calculateMetadata={({ props }) => ({ durationInFrames: previewFrames(props.shots) })} />
  </>
);
