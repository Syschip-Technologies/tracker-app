import type { ResurfacingCardPayload, ResurfacingMedia } from '~~/lib/domain/home';

function mediaRatio(item: ResurfacingMedia | null | undefined) {
  if (!item) return 4 / 3;
  if (typeof item.aspectRatio === 'number' && Number.isFinite(item.aspectRatio) && item.aspectRatio > 0) {
    return item.aspectRatio;
  }
  if (typeof item.width === 'number' && typeof item.height === 'number' && item.width > 0 && item.height > 0) {
    return item.width / item.height;
  }
  if (item.aspect === 'portrait') return 3 / 4;
  if (item.aspect === 'square') return 1;
  return 4 / 3;
}

function roundedRatio(value: number) {
  return Math.max(0.45, Math.min(3.4, value));
}

export function getHomeResurfacingLayoutStyle(card: ResurfacingCardPayload | null | undefined): Record<string, string> {
  if (!card || card.media.length === 0) {
    return {
      '--home-resurfacing-grid-template': 'minmax(0, 1fr) minmax(0, 1fr)',
      '--resurface-card-max-width': '100%'
    };
  }

  const hasPhotoText = Boolean((card.snippet || '').trim()) || Boolean((card.longText || '').trim());
  const chromeRem = hasPhotoText ? 16.5 : 12.5;
  const items = card.media.slice(0, 2);
  const isDuo = (card.layout === 'photo-duo' || items.length > 1) && items.length >= 2;
  const firstRatio = roundedRatio(mediaRatio(items[0]));
  const secondRatio = roundedRatio(mediaRatio(items[1]));
  const frameRatio = isDuo
    ? roundedRatio(firstRatio + secondRatio)
    : firstRatio;
  const targetMaxRem = isDuo
    ? 58
    : frameRatio < 0.9
      ? 34
      : frameRatio > 1.35
        ? 54
        : 42;

  return {
    '--resurface-frame-ratio': String(frameRatio),
    '--resurface-duo-col-a': `${firstRatio}fr`,
    '--resurface-duo-col-b': `${secondRatio}fr`,
    '--resurface-photo-chrome': `${chromeRem}rem`,
    '--resurface-card-min-width': 'min(100%, 22rem)',
    '--resurface-card-target-max': `${targetMaxRem}rem`,
    '--resurface-media-max-height': 'calc(100svh - var(--app-header-h, 56px) - var(--resurface-photo-chrome))',
    '--resurface-card-max-width': `min(100%, var(--resurface-card-target-max), calc((100svh - var(--app-header-h, 56px) - var(--resurface-photo-chrome)) * ${frameRatio}))`
  };
}
