function getLibheifModule(mod: any) {
  return mod?.default ?? mod;
}

export async function decodeHeicToJpegWithLibheif(file: File, opts: { quality?: number } = {}) {
  const { quality = 0.92 } = opts;
  const mod = await import('libheif-js/wasm-bundle.js');
  const libheif = getLibheifModule(mod);

  if (!libheif?.HeifDecoder) {
    throw new Error('libheif unavailable');
  }

  const buffer = await file.arrayBuffer();
  const decoder = new libheif.HeifDecoder();
  const decoded = decoder.decode(buffer);
  const image = Array.isArray(decoded) ? decoded[0] : null;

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
