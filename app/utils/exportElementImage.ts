type ExportElementImageOptions = {
  pixelRatio?: number;
};

const nextFrame = () => new Promise<void>((resolve) => {
  requestAnimationFrame(() => resolve());
});

function elementAndDescendants(root: HTMLElement) {
  return [root, ...Array.from(root.querySelectorAll<HTMLElement>('*'))];
}

async function waitForElementFonts(root: HTMLElement) {
  if (!document.fonts?.load) return;

  const fontSamples = new Map<string, string>();
  for (const element of elementAndDescendants(root)) {
    const text = element.childElementCount === 0 ? element.textContent?.trim() : '';
    if (!text) continue;

    const style = getComputedStyle(element);
    const descriptor = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    if (!fontSamples.has(descriptor)) fontSamples.set(descriptor, text.slice(0, 96));
  }

  await Promise.allSettled(
    Array.from(fontSamples, ([descriptor, sample]) => document.fonts.load(descriptor, sample))
  );
  await document.fonts.ready;
}

async function waitForElementImages(root: HTMLElement) {
  const images = Array.from(root.querySelectorAll('img'))
    .filter((image) => image.getClientRects().length > 0);

  await Promise.allSettled(images.map(async (image) => {
    if (!image.complete) {
      await new Promise<void>((resolve) => {
        const timeout = window.setTimeout(resolve, 5000);
        const finish = () => {
          window.clearTimeout(timeout);
          resolve();
        };
        image.addEventListener('load', finish, { once: true });
        image.addEventListener('error', finish, { once: true });
      });
    }
    await image.decode?.().catch(() => undefined);
  }));
}

function includeExportNode(node: HTMLElement) {
  return node.dataset?.exportIgnore !== 'true';
}

export async function renderElementToPngBlob(
  element: HTMLElement,
  options: ExportElementImageOptions = {}
) {
  element.dataset.exportRendering = 'true';

  try {
    await Promise.all([
      waitForElementFonts(element),
      waitForElementImages(element)
    ]);
    await nextFrame();
    await nextFrame();

    const rect = element.getBoundingClientRect();
    const width = Math.ceil(rect.width);
    const height = Math.ceil(rect.height);
    if (width < 1 || height < 1) throw new Error('The card has no exportable dimensions.');

    const computedStyle = getComputedStyle(element);
    const { getFontEmbedCSS, toBlob } = await import('html-to-image');
    const fetchRequestInit = { credentials: 'include' as const };
    const fontEmbedCSS = await getFontEmbedCSS(element, {
      preferredFontFormat: 'woff2',
      fetchRequestInit
    });

    return await toBlob(element, {
      cacheBust: true,
      width,
      height,
      pixelRatio: options.pixelRatio ?? 2,
      skipFonts: false,
      preferredFontFormat: 'woff2',
      fontEmbedCSS,
      fetchRequestInit,
      filter: includeExportNode,
      style: {
        position: 'static',
        inset: 'auto',
        top: 'auto',
        right: 'auto',
        bottom: 'auto',
        left: 'auto',
        width: `${width}px`,
        height: `${height}px`,
        maxWidth: 'none',
        maxHeight: 'none',
        margin: '0',
        transform: 'none',
        fontFamily: computedStyle.fontFamily,
        fontFeatureSettings: computedStyle.fontFeatureSettings,
        fontKerning: computedStyle.fontKerning
      }
    });
  } finally {
    delete element.dataset.exportRendering;
  }
}

export function downloadImageBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
