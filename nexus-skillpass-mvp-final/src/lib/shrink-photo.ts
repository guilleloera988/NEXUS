/** Longest side, in pixels, and JPEG quality of each attempt: the first leaves about 1 MB and small print readable. */
const ATTEMPTS = [[2560, 0.85], [1920, 0.8], [1280, 0.7]] as const;

/**
 * A lighter JPEG copy of a photo that is over the upload limit, made in the browser; null when it cannot be made (not a
 * photo, damaged, too much for the phone's memory) and the limit has to be explained instead. The original stays as it
 * is on the device. A copy carries no metadata, such as where the photo was taken.
 */
export async function shrinkPhoto(file: File, maxBytes: number): Promise<File | null> {
  if (!/^image\/(?:jpeg|png|webp)$/.test(file.type) || typeof createImageBitmap !== 'function') return null;
  try {
    const photo = await createImageBitmap(file, { imageOrientation: 'from-image' });
    try {
      for (const [side, quality] of ATTEMPTS) {
        const scale = Math.min(1, side / Math.max(photo.width, photo.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(photo.width * scale));
        canvas.height = Math.max(1, Math.round(photo.height * scale));
        const paint = canvas.getContext('2d');
        if (!paint) return null;
        paint.fillStyle = '#ffffff'; // JPEG has no transparency
        paint.fillRect(0, 0, canvas.width, canvas.height);
        paint.imageSmoothingQuality = 'high';
        paint.drawImage(photo, 0, 0, canvas.width, canvas.height);
        const copy = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (copy && copy.size <= maxBytes) return new File([copy], `${file.name.replace(/\.[^.]*$/, '') || 'foto'}.jpg`, { type: 'image/jpeg', lastModified: file.lastModified });
      }
    } finally {
      photo.close();
    }
  } catch {
    /* the form explains the limit */
  }
  return null;
}
