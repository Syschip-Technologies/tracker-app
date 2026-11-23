import { loadFont } from '@remotion/fonts';
import { staticFile } from 'remotion';

// Variable latin cuts (OFL) from Google Fonts; loadFont holds the render until they are ready.
export const fontsReady = Promise.all([
  loadFont({ family: 'Outfit', url: staticFile('fonts/Outfit-latin-var.woff2'), weight: '300 700' }),
  loadFont({ family: 'Source Sans 3', url: staticFile('fonts/SourceSans3-latin-var.woff2'), weight: '400 700' })
]);
