export async function convertHeicToJpegHeic2any(file: File) {
  const mod = await import('heic2any');
  const heic2any = (mod as any).default ?? (mod as any);
  const converted = await heic2any({ blob: file, toType: 'image/jpeg', quality: 0.92 });
  const blob = Array.isArray(converted) ? converted[0] : converted;
  if (!(blob instanceof Blob)) {
    throw new Error('HEIC conversion failed');
  }
  const base = file.name.replace(/\.(heic|heif)$/i, '') || 'photo';
  return new File([blob], `${base}.jpg`, { type: 'image/jpeg', lastModified: file.lastModified });
}

