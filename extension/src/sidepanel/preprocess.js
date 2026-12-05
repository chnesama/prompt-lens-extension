import {
  MAX_MODEL_PIXELS,
  MAX_PASSTHROUGH_BYTES,
  MAX_SOURCE_PIXELS,
  MAX_SOURCE_DIMENSION,
  MAX_SOURCE_BYTES,
  SMALL_IMAGE_EDGE_THRESHOLD,
} from '../shared/constants.js';
import { parseImageHeader } from '../shared/image-header.js';
import { computeExactRatio, computeNearestRatio } from '../shared/ratio.js';

const PASSTHROUGH_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  const parts = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    parts.push(String.fromCharCode.apply(null, slice));
  }
  return btoa(parts.join(''));
}

export function computeTargetDimensions(width, height, maxPixels = MAX_MODEL_PIXELS) {
  const total = width * height;
  if (total <= maxPixels) {
    return { width, height, resized: false };
  }
  const scale = Math.sqrt(maxPixels / total);
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
    resized: true,
  };
}

/**
 * Create a lightweight JPEG preview (<= 1024px long edge, ~80-200 KB)
 * used as fallback when full-resolution image caching hits storage quota.
 */
export async function createCompressedPreviewBase64(blob, maxEdge = 1024) {
  if (!blob || typeof createImageBitmap !== 'function' || typeof document === 'undefined') {
    return null;
  }
  let bitmap = null;
  const canvas = document.createElement('canvas');
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    bitmap = null;
    const jpegBlob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.82));
    if (!jpegBlob) return null;
    const buf = await jpegBlob.arrayBuffer();
    return { imageBase64: arrayBufferToBase64(buf), mime: 'image/jpeg' };
  } catch {
    return null;
  } finally {
    if (bitmap) bitmap.close();
    canvas.width = canvas.height = 0;
  }
}

/**
 * Decode an image blob with optional direct resize; falls back cleanly if browser rejects resize options.
 */
async function decodeBitmap(blob, targetW, targetH, needResize) {
  if (needResize) {
    try {
      return await createImageBitmap(blob, {
        imageOrientation: 'from-image',
        resizeWidth: targetW,
        resizeHeight: targetH,
        resizeQuality: 'high',
      });
    } catch {
      // Fallback to standard decode + canvas draw
    }
  }
  return createImageBitmap(blob, { imageOrientation: 'from-image' });
}

/**
 * Preprocess an image Blob before sending to a vision model:
 * 1. Enforce size limit (60 MiB) and inspect binary headers before raster allocation.
 * 2. Enforce source pixel limit (100 MP, max edge 32,768 px).
 * 3. If <= 5 MP AND <= 12 MiB AND standard static JPEG/PNG/WebP AND orientation === 1:
 *    send ORIGINAL bytes directly without any lossy re-encoding.
 * 4. Otherwise resize down to <= 5 MP (preserving alpha as PNG, opaque as JPEG q0.92).
 */
export async function preprocessImageBlob(blob) {
  if (!blob || !blob.size) {
    throw new Error('图片文件为空。');
  }
  if (blob.size > MAX_SOURCE_BYTES) {
    throw new Error('图片文件超过 60 MiB 上限，请先压缩后再试。');
  }

  const buffer = await blob.arrayBuffer();
  const header = parseImageHeader(buffer);

  let srcWidth = header.width;
  let srcHeight = header.height;

  // For AVIF without parsed ispe box, decode to inspect dimensions safely
  if (srcWidth && srcHeight) {
    if (
      srcWidth * srcHeight > MAX_SOURCE_PIXELS ||
      Math.max(srcWidth, srcHeight) > MAX_SOURCE_DIMENSION
    ) {
      throw new Error(
        `原图尺寸 ${srcWidth} × ${srcHeight} 超出 1 亿像素 / 单边 32,768 像素上限，请缩小后再试。`
      );
    }
  }

  const canDirectPassthrough =
    srcWidth > 0 &&
    srcHeight > 0 &&
    PASSTHROUGH_MIMES.has(header.mime) &&
    !header.animated &&
    header.orientation === 1 &&
    srcWidth * srcHeight <= MAX_MODEL_PIXELS &&
    buffer.byteLength <= MAX_PASSTHROUGH_BYTES;

  if (canDirectPassthrough) {
    const exactRatio = computeExactRatio(srcWidth, srcHeight);
    const nearestRatio = computeNearestRatio(srcWidth, srcHeight);
    return {
      previewBlob: new Blob([buffer], { type: header.mime }),
      imageBase64: arrayBufferToBase64(buffer),
      mime: header.mime,
      srcWidth,
      srcHeight,
      sentWidth: srcWidth,
      sentHeight: srcHeight,
      resized: false,
      passthrough: true,
      isSmallImage: Math.min(srcWidth, srcHeight) < SMALL_IMAGE_EDGE_THRESHOLD,
      exactRatio,
      nearestRatio,
      originalBytes: buffer.byteLength,
      sentBytes: buffer.byteLength,
    };
  }

  // Need transcode (AVIF/GIF/animated/EXIF rotation/oversized raw file) or downscale (> 5 MP)
  let bitmap = null;
  const canvas = document.createElement('canvas');
  try {
    let target;
    // Only use createImageBitmap direct resize when orientation is unrotated and format has no unparsed transform (e.g. AVIF irot)
    const allowDirectBitmapResize =
      srcWidth > 0 && srcHeight > 0 && header.orientation === 1 && header.mime !== 'image/avif';

    if (allowDirectBitmapResize) {
      target = computeTargetDimensions(srcWidth, srcHeight, MAX_MODEL_PIXELS);
      bitmap = await decodeBitmap(blob, target.width, target.height, target.resized);
    } else {
      bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      srcWidth = bitmap.width;
      srcHeight = bitmap.height;
      if (
        srcWidth * srcHeight > MAX_SOURCE_PIXELS ||
        Math.max(srcWidth, srcHeight) > MAX_SOURCE_DIMENSION
      ) {
        throw new Error(
          `原图尺寸 ${srcWidth} × ${srcHeight} 超出 1 亿像素 / 单边 32,768 像素上限，请缩小后再试。`
        );
      }
      target = computeTargetDimensions(srcWidth, srcHeight, MAX_MODEL_PIXELS);
    }

    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('浏览器无法创建离屏画布进行图片处理。');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    bitmap = null;

    const outMime = header.hasAlpha ? 'image/png' : 'image/jpeg';
    const outQuality = outMime === 'image/jpeg' ? 0.92 : undefined;
    const outBlob = await new Promise(resolve => canvas.toBlob(resolve, outMime, outQuality));
    if (!outBlob) {
      throw new Error('图片重编码失败，请换一张图片重试。');
    }

    const outBuffer = await outBlob.arrayBuffer();
    const exactRatio = computeExactRatio(srcWidth, srcHeight);
    const nearestRatio = computeNearestRatio(srcWidth, srcHeight);

    return {
      previewBlob: outBlob,
      imageBase64: arrayBufferToBase64(outBuffer),
      mime: outMime,
      srcWidth,
      srcHeight,
      sentWidth: canvas.width,
      sentHeight: canvas.height,
      resized: target.resized,
      passthrough: false,
      isSmallImage: Math.min(srcWidth, srcHeight) < SMALL_IMAGE_EDGE_THRESHOLD,
      exactRatio,
      nearestRatio,
      originalBytes: buffer.byteLength,
      sentBytes: outBuffer.byteLength,
    };
  } finally {
    if (bitmap) bitmap.close();
    canvas.width = canvas.height = 0;
  }
}
