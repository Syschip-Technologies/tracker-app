const LIBHEIF_WASM_BUNDLE_URL =
  'https://cdn.jsdelivr.net/npm/libheif-js@1.19.8/libheif-wasm/libheif-bundle.mjs';

type LibheifImage = {
  get_width: () => number;
  get_height: () => number;
  display: (imageData: ImageData, callback: (displayData: ImageData | null) => void) => void;
};

type LibheifModule = {
  HeifDecoder?: new () => {
    decode: (buffer: Uint8Array) => LibheifImage[] | LibheifImage | null;
  };
};

let libheifModulePromise: Promise<LibheifModule> | null = null;

async function resolveLibheifModule(mod: any): Promise<LibheifModule> {
  if (mod?.HeifDecoder) return mod;

  const factory = mod?.default ?? mod;
  if (typeof factory !== 'function') return factory;

  const initialized = await factory();
  return initialized?.default ?? initialized;
}

function loadLibheifModule() {
  libheifModulePromise ??= import(/* @vite-ignore */ LIBHEIF_WASM_BUNDLE_URL)
    .then(resolveLibheifModule);
  return libheifModulePromise;
}

export async function decodeHeicToJpegWithLibheif(file: File, opts: { quality?: number } = {}) {
  const { quality = 0.92 } = opts;
  const libheif = await loadLibheifModule();

  if (!libheif?.HeifDecoder) {
    throw new Error('libheif unavailable');
  }

  const buffer = await file.arrayBuffer();
  const decoder = new libheif.HeifDecoder();
  const decoded = decoder.decode(new Uint8Array(buffer));
  const image = Array.isArray(decoded) ? decoded[0] : decoded;

  if (!image) {
    throw new Error('HEIF decode failed');
  }

  const width = image.get_width();
  const height = image.get_height();
  if (!width || !height) {
    throw new Error('HEIF image dimensions unavailable');
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);

  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas unavailable');
  const imageData = context.createImageData(canvas.width, canvas.height);

  await new Promise<void>((resolve, reject) => {
    image.display(imageData, (displayData: ImageData | null) => {
      if (!displayData) {
        reject(new Error('HEIF display failed'));
        return;
      }
      imageData.data.set(displayData.data);
      resolve();
    });
  });

  context.putImageData(imageData, 0, 0);

  const jpegBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('JPEG encode failed'))),
      'image/jpeg',
      quality
    );
  });

  const base = file.name.replace(/\.(heic|heif)$/i, '') || 'photo';
  return new File([jpegBlob], `${base}.jpg`, { type: 'image/jpeg', lastModified: file.lastModified });
}
