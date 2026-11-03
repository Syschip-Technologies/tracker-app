import { Composition } from 'remotion';
import { Probe } from './Probe';

export const Root = () => (
  <Composition id="Probe" component={Probe} durationInFrames={150} fps={30} width={1920} height={1080} />
);
