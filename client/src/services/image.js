import { MAX_PHOTO_BYTES } from '../utils/constants.js';

/**
 * 现场照片压缩：先按最长边缩放，再用 JPEG 质量递降，
 * 仍超 200KB 则继续降分辨率，直到达标。
 * 用 createImageBitmap 的 from-image 处理 EXIF 方向。
 */
export async function compressImage(file, maxBytes = MAX_PHOTO_BYTES) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const sideCandidates = [1280, 1024, 800, 640];

  for (const maxSide of sideCandidates) {
    const canvas = scaleToCanvas(bitmap, maxSide);
    const blob = await encodeUnderLimit(canvas, maxBytes);
    if (blob) {
      bitmap.close?.();
      return blob;
    }
  }
  bitmap.close?.();
  throw new Error('照片压缩后仍超过 200KB，请更换更小的照片');
}

function scaleToCanvas(bitmap, maxSide) {
  const ratio = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * ratio));
  const h = Math.max(1, Math.round(bitmap.height * ratio));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, w, h);
  return canvas;
}

async function encodeUnderLimit(canvas, maxBytes) {
  for (const quality of [0.8, 0.65, 0.5, 0.4]) {
    const blob = await canvasToJpeg(canvas, quality);
    if (blob.size <= maxBytes) return blob;
  }
  return null;
}

function canvasToJpeg(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('图片编码失败'))),
      'image/jpeg',
      quality
    );
  });
}
