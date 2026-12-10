import { FIELD_LIMITS } from './validation';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_RAW_FILE_BYTES = 10 * 1024 * 1024; // 10MB raw upload cap

export interface CompressedImageResult {
  mimeType: 'image/jpeg';
  dataUrl: string;
  sizeBytes: number;
}

export async function validateAndCompressImage(file: File): Promise<CompressedImageResult> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Please upload a JPEG, PNG, or WebP image.');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Image file must be under 10 MB.');
  }

  const imageBitmap = await loadFileAsImage(file);
  const maxDimension = 720;
  let targetWidth = imageBitmap.width;
  let targetHeight = imageBitmap.height;

  if (targetWidth > maxDimension || targetHeight > maxDimension) {
    if (targetWidth >= targetHeight) {
      targetHeight = Math.round((targetHeight / targetWidth) * maxDimension);
      targetWidth = maxDimension;
    } else {
      targetWidth = Math.round((targetWidth / targetHeight) * maxDimension);
      targetHeight = maxDimension;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize image compression canvas.');
  }
  ctx.drawImage(imageBitmap, 0, 0, targetWidth, targetHeight);

  let quality = 0.78;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  while (dataUrl.length > FIELD_LIMITS.mediaDataUrl.max && quality > 0.35) {
    quality -= 0.1;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }

  if (dataUrl.length > FIELD_LIMITS.mediaDataUrl.max) {
    throw new Error('Compressed image still exceeds storage limit. Please choose a smaller photo.');
  }

  return {
    mimeType: 'image/jpeg',
    dataUrl,
    sizeBytes: Math.round((dataUrl.length * 3) / 4),
  };
}

function loadFileAsImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Could not decode image file.'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}
