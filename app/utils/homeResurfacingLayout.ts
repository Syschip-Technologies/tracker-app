import type { ResurfacingCardPayload, ResurfacingMedia } from '~~/lib/domain/home';

export type HomeResurfacingPhotoLayoutMode = 'single' | 'duo-columns' | 'mosaic-three' | 'quad-grid';

export type HomeResurfacingPhotoPresentation = {
  mode: HomeResurfacingPhotoLayoutMode;
  items: ResurfacingMedia[];
};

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

function layoutRatio(value: number) {
  return Math.max(0.7, Math.min(2.9, value));
}

function isExtremeRatio(item: ResurfacingMedia) {
  const ratio = mediaRatio(item);
  return ratio < 0.55 || ratio > 2.35;
}

function isPortrait(item: ResurfacingMedia) {
  return mediaRatio(item) < 0.88;
}

export function chooseHomeResurfacingPhotoPresentation(
  card: ResurfacingCardPayload | null | undefined
): HomeResurfacingPhotoPresentation {
  const items = card?.media.slice(0, 4) ?? [];
  const primary = items[0] ?? null;
  if (!primary) return { mode: 'single', items: [] };

  const prefersMultiPhoto = card?.layout === 'photo-duo' && items.length >= 2;
  if (!prefersMultiPhoto) return { mode: 'single', items: [primary] };
  if (items.length === 2) return { mode: 'duo-columns', items };

  const hasExtremeMedia = items.some(isExtremeRatio);
  if (hasExtremeMedia) return { mode: 'duo-columns', items: items.slice(0, 2) };

  const portraitCount = items.filter(isPortrait).length;
  if (items.length >= 4 && portraitCount <= 1) return { mode: 'quad-grid', items };

  return { mode: 'mosaic-three', items: items.slice(0, 3) };
}

export function getHomeResurfacingLayoutStyle(card: ResurfacingCardPayload | null | undefined): Record<string, string> {
  if (!card) {
    return {
      '--resurface-card-max-width': '100%'
    };
  }
  if (card.media.length === 0) {
    return card.sourceKind === 'phase-start' || card.layout === 'text-feature'
      ? {
          '--resurface-card-min-width': '24rem',
          '--resurface-card-max-width': '42rem'
        }
      : { '--resurface-card-max-width': '100%' };
  }

  const hasPhotoText = Boolean((card.snippet || '').trim()) || Boolean((card.longText || '').trim());
  const chromeRem = hasPhotoText ? 16.5 : 12.5;
  const presentation = chooseHomeResurfacingPhotoPresentation(card);
  const items = presentation.items;
  const firstRatio = roundedRatio(mediaRatio(items[0]));
  const secondRatio = roundedRatio(mediaRatio(items[1]));
  const thirdRatio = roundedRatio(mediaRatio(items[2]));
  const fourthRatio = roundedRatio(mediaRatio(items[3]));
  const duoRatio = roundedRatio(firstRatio + secondRatio);
  const mosaicRatio = layoutRatio(firstRatio + ((secondRatio + thirdRatio) / 4));
  const quadRatio = layoutRatio((firstRatio + secondRatio + thirdRatio + fourthRatio) / 4);
  const frameRatio = presentation.mode === 'quad-grid'
    ? quadRatio
    : presentation.mode === 'mosaic-three'
      ? mosaicRatio
      : presentation.mode === 'duo-columns'
        ? duoRatio
        : firstRatio;
  const compactFrameRatio = items.length >= 2 ? duoRatio : firstRatio;
  const targetMaxRem = presentation.mode === 'quad-grid'
    ? 56
    : presentation.mode === 'mosaic-three'
      ? 54
      : presentation.mode === 'duo-columns'
        ? 58
        : frameRatio < 0.9
          ? 34
          : frameRatio > 1.35
            ? 54
            : 42;
  // A height-derived maximum makes portrait cards collapse too narrowly on
  // ordinary desktop viewports. Preserve a readable photo column and let the
  // home container query stack the dashboard before this minimum can collide.
  const targetMinRem = presentation.mode === 'single' && frameRatio < 0.9 ? 28 : 24;

  return {
    '--resurface-frame-ratio': String(frameRatio),
    '--resurface-single-frame-ratio': String(firstRatio),
    '--resurface-compact-frame-ratio': String(compactFrameRatio),
    '--resurface-medium-frame-ratio': String(mosaicRatio),
    '--resurface-duo-col-a': `${firstRatio}fr`,
    '--resurface-duo-col-b': `${secondRatio}fr`,
    '--resurface-feature-col': `${firstRatio}fr`,
    '--resurface-side-col': `${Math.max(0.7, ((secondRatio + thirdRatio) / 2) / 2)}fr`,
    '--resurface-photo-chrome': `${chromeRem}rem`,
    '--resurface-card-min-width': `${targetMinRem}rem`,
    '--resurface-card-target-max': `${targetMaxRem}rem`,
    '--resurface-media-max-height': 'calc(100svh - var(--app-header-h, 56px) - var(--resurface-photo-chrome))',
    '--resurface-card-max-width': `max(min(100%, var(--resurface-card-min-width)), min(100%, var(--resurface-card-target-max), calc((100svh - var(--app-header-h, 56px) - var(--resurface-photo-chrome)) * ${frameRatio})))`
  };
}
