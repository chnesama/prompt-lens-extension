/**
 * Lightweight binary header parser for JPEG, PNG, WebP, GIF, AVIF/HEIF.
 * Inspects encoded dimensions, orientation, alpha, and animation flags
 * BEFORE allocating a browser raster buffer.
 */

export class ImageHeaderError extends Error {
  constructor(message, code = 'INVALID_IMAGE') {
    super(message);
    this.name = 'ImageHeaderError';
    this.code = code;
  }
}

function readTag(bytes, pos) {
  return String.fromCharCode(
    bytes.getUint8(pos),
    bytes.getUint8(pos + 1),
    bytes.getUint8(pos + 2),
    bytes.getUint8(pos + 3)
  );
}

function readU24LE(bytes, pos) {
  return bytes.getUint16(pos, true) + bytes.getUint8(pos + 2) * 65536;
}

/**
 * Parse EXIF orientation (1..8) inside a JPEG APP1 segment.
 * Returns null if this APP1 segment is not an Exif block (e.g. Adobe XMP) or lacks Orientation.
 */
function parseExifOrientation(bytes, start, length) {
  // Expect "Exif\0\0"
  if (length < 14) return null;
  if (
    bytes.getUint8(start) !== 0x45 ||
    bytes.getUint8(start + 1) !== 0x78 ||
    bytes.getUint8(start + 2) !== 0x69 ||
    bytes.getUint8(start + 3) !== 0x66 ||
    bytes.getUint16(start + 4) !== 0x0000
  ) {
    return null;
  }
  const tiff = start + 6;
  const end = start + length;
  if (tiff + 8 > end) return null;
  const endian = bytes.getUint16(tiff);
  let littleEndian;
  if (endian === 0x4949) littleEndian = true; // 'II'
  else if (endian === 0x4d4d) littleEndian = false; // 'MM'
  else return null;

  if (bytes.getUint16(tiff + 2, littleEndian) !== 42) return null;
  const ifdOffset = bytes.getUint32(tiff + 4, littleEndian);
  const ifdStart = tiff + ifdOffset;
  if (ifdStart + 2 > end) return null;

  const entryCount = bytes.getUint16(ifdStart, littleEndian);
  for (let i = 0; i < entryCount; i++) {
    const entryPos = ifdStart + 2 + i * 12;
    if (entryPos + 12 > end) break;
    const tag = bytes.getUint16(entryPos, littleEndian);
    if (tag === 0x0112) {
      const val = bytes.getUint16(entryPos + 8, littleEndian);
      return val >= 1 && val <= 8 ? val : null;
    }
  }
  return null;
}

/**
 * Parse ISO BMFF (AVIF / HEIC / HEIF) boxes to detect brand and primary `ispe` dimensions.
 */
function parseIsoBmff(bytes, totalLen) {
  if (totalLen < 16 || readTag(bytes, 4) !== 'ftyp') return null;
  const ftypSize = bytes.getUint32(0);
  if (ftypSize < 16 || ftypSize > totalLen) return null;

  const brands = new Set();
  brands.add(readTag(bytes, 8));
  for (let pos = 16; pos + 4 <= ftypSize; pos += 4) {
    brands.add(readTag(bytes, pos));
  }

  const isAvif = brands.has('avif') || brands.has('avis');
  const isHeic =
    brands.has('heic') ||
    brands.has('heix') ||
    brands.has('hevc') ||
    brands.has('hevx') ||
    brands.has('mif1') ||
    brands.has('msf1');

  if (!isAvif && isHeic) {
    throw new ImageHeaderError(
      '暂不支持 HEIC / HEIF 格式，请先转换为 JPG、PNG 或 WebP 后再试。',
      'UNSUPPORTED_HEIC'
    );
  }
  if (!isAvif) return null;

  // Locate largest `ispe` (Image Spatial Extents) property inside `meta` -> `iprp` -> `ipco`.
  let bestW = 0;
  let bestH = 0;
  let hasAlpha = false;

  function scanBoxes(start, end, depth) {
    if (depth > 8) return;
    let pos = start;
    while (pos + 8 <= end) {
      let size = bytes.getUint32(pos);
      const type = readTag(bytes, pos + 4);
      let headerLen = 8;
      if (size === 1) {
        if (pos + 16 > end) break;
        const hi = bytes.getUint32(pos + 8);
        const lo = bytes.getUint32(pos + 12);
        size = hi * 4294967296 + lo;
        headerLen = 16;
      } else if (size === 0) {
        size = end - pos;
      }
      if (size < headerLen || pos + size > end) break;
      const bodyStart = pos + headerLen;
      const bodyEnd = pos + size;

      if (type === 'ispe' && bodyEnd - bodyStart >= 12) {
        const w = bytes.getUint32(bodyStart + 4);
        const h = bytes.getUint32(bodyStart + 8);
        if (w * h > bestW * bestH) {
          bestW = w;
          bestH = h;
        }
      } else if (type === 'auxC') {
        // Check for alpha auxiliary type URI
        const maxScan = Math.min(bodyEnd, bodyStart + 80);
        let str = '';
        for (let i = bodyStart + 4; i < maxScan; i++) {
          const ch = bytes.getUint8(i);
          if (ch === 0) break;
          str += String.fromCharCode(ch);
        }
        if (str.includes('alpha')) hasAlpha = true;
      } else if (type === 'meta') {
        // FullBox: 4 bytes version+flags before child boxes
        if (bodyStart + 4 < bodyEnd) scanBoxes(bodyStart + 4, bodyEnd, depth + 1);
      } else if (type === 'iprp' || type === 'ipco') {
        scanBoxes(bodyStart, bodyEnd, depth + 1);
      }

      pos += size;
    }
  }

  scanBoxes(0, totalLen, 0);
  if (!bestW || !bestH) {
    // Valid AVIF ftyp, but dimensions couldn't be parsed from header; let decoder determine them
    return {
      mime: 'image/avif',
      width: 0,
      height: 0,
      rawWidth: 0,
      rawHeight: 0,
      orientation: 1,
      hasAlpha,
      animated: brands.has('avis'),
    };
  }
  return {
    mime: 'image/avif',
    width: bestW,
    height: bestH,
    rawWidth: bestW,
    rawHeight: bestH,
    orientation: 1,
    hasAlpha,
    animated: brands.has('avis'),
  };
}

/**
 * Inspect an ArrayBuffer and return format, oriented dimensions, alpha, and animation metadata.
 */
export function parseImageHeader(buffer) {
  const bytes = new DataView(buffer);
  const length = bytes.byteLength;
  if (length < 12) {
    throw new ImageHeaderError('图片数据不完整或格式不受支持。');
  }

  // 1. PNG: 89 50 4E 47 0D 0A 1A 0A
  if (bytes.getUint32(0) === 0x89504e47 && bytes.getUint32(4) === 0x0d0a1a0a) {
    if (length < 33 || bytes.getUint32(8) !== 13 || readTag(bytes, 12) !== 'IHDR') {
      throw new ImageHeaderError('PNG 文件头损坏。');
    }
    const width = bytes.getUint32(16);
    const height = bytes.getUint32(20);
    const colorType = bytes.getUint8(25);
    let hasAlpha = colorType === 4 || colorType === 6;
    let animated = false;
    let sawIdat = false;
    for (let pos = 33; pos + 12 <= length;) {
      const chunkSize = bytes.getUint32(pos);
      if (chunkSize > length - pos - 12) break;
      const type = readTag(bytes, pos + 4);
      if (type === 'acTL') animated = true;
      if (type === 'tRNS') hasAlpha = true;
      if (type === 'IDAT') {
        sawIdat = true;
        break;
      }
      pos += chunkSize + 12;
    }
    if (!width || !height || !sawIdat) {
      throw new ImageHeaderError('PNG 文件不完整。');
    }
    return { mime: 'image/png', width, height, rawWidth: width, rawHeight: height, orientation: 1, hasAlpha, animated };
  }

  // 2. WebP: RIFF .... WEBP
  if (readTag(bytes, 0) === 'RIFF' && readTag(bytes, 8) === 'WEBP') {
    const end = Math.min(length, bytes.getUint32(4, true) + 8);
    let canvasW = 0;
    let canvasH = 0;
    let hasAlpha = false;
    let animated = false;

    for (let pos = 12; pos + 8 <= end;) {
      const type = readTag(bytes, pos);
      const data = pos + 8;
      const chunkSize = bytes.getUint32(pos + 4, true);
      if (chunkSize > end - data) break;

      if (type === 'ANIM' || type === 'ANMF') {
        animated = true;
      } else if (type === 'ALPH') {
        hasAlpha = true;
      } else if (type === 'VP8X' && chunkSize >= 10) {
        const flags = bytes.getUint8(data);
        if (flags & 0x02) animated = true;
        if (flags & 0x10) hasAlpha = true;
        canvasW = readU24LE(bytes, data + 4) + 1;
        canvasH = readU24LE(bytes, data + 7) + 1;
      } else if (type === 'VP8 ' && chunkSize >= 10) {
        if (readU24LE(bytes, data + 3) !== 0x2a019d) {
          throw new ImageHeaderError('WebP (VP8) 帧头损坏。');
        }
        const fw = bytes.getUint16(data + 6, true) & 0x3fff;
        const fh = bytes.getUint16(data + 8, true) & 0x3fff;
        if (!canvasW) {
          canvasW = fw;
          canvasH = fh;
        }
      } else if (type === 'VP8L' && chunkSize >= 5 && bytes.getUint8(data) === 0x2f) {
        const packed = bytes.getUint32(data + 1, true);
        const fw = (packed & 0x3fff) + 1;
        const fh = ((packed >>> 14) & 0x3fff) + 1;
        if ((packed >>> 28) & 1) hasAlpha = true;
        if (!canvasW) {
          canvasW = fw;
          canvasH = fh;
        }
      }

      pos = data + chunkSize + (chunkSize % 2);
    }

    if (!canvasW || !canvasH) {
      throw new ImageHeaderError('无法解析 WebP 尺寸。');
    }
    return { mime: 'image/webp', width: canvasW, height: canvasH, rawWidth: canvasW, rawHeight: canvasH, orientation: 1, hasAlpha, animated };
  }

  // 3. GIF: GIF87a or GIF89a
  if (
    bytes.getUint8(0) === 0x47 &&
    bytes.getUint8(1) === 0x49 &&
    bytes.getUint8(2) === 0x46 &&
    bytes.getUint8(3) === 0x38 &&
    (bytes.getUint8(4) === 0x37 || bytes.getUint8(4) === 0x39) &&
    bytes.getUint8(5) === 0x61
  ) {
    const width = bytes.getUint16(6, true);
    const height = bytes.getUint16(8, true);
    if (!width || !height) throw new ImageHeaderError('GIF 文件头损坏。');
    return { mime: 'image/gif', width, height, rawWidth: width, rawHeight: height, orientation: 1, hasAlpha: true, animated: true };
  }

  // 4. JPEG: FF D8
  if (bytes.getUint16(0) === 0xffd8) {
    let pos = 2;
    let orientation = 1;
    while (pos + 4 <= length) {
      if (bytes.getUint8(pos) !== 0xff) {
        pos++;
        continue;
      }
      while (pos < length && bytes.getUint8(pos) === 0xff) pos++;
      if (pos >= length) break;
      const marker = bytes.getUint8(pos++);
      if (marker === 0xd9 || marker === 0xda) break; // EOI or SOS
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue; // Standalone markers
      if (pos + 2 > length) break;
      const segmentSize = bytes.getUint16(pos);
      if (segmentSize < 2 || pos + segmentSize > length) break;

      if (marker === 0xe1 && segmentSize > 16) {
        const parsedOrientation = parseExifOrientation(bytes, pos + 2, segmentSize - 2);
        if (parsedOrientation !== null) {
          orientation = parsedOrientation;
        }
      }

      // All SOF markers: C0..CF except C4 (DHT), C8 (JPG), CC (DAC)
      const isSof =
        marker >= 0xc0 &&
        marker <= 0xcf &&
        marker !== 0xc4 &&
        marker !== 0xc8 &&
        marker !== 0xcc;
      if (isSof && segmentSize >= 7) {
        const rawHeight = bytes.getUint16(pos + 3);
        const rawWidth = bytes.getUint16(pos + 5);
        if (!rawWidth || !rawHeight) throw new ImageHeaderError('JPEG 尺寸无效。');
        const swapped = orientation >= 5 && orientation <= 8;
        return {
          mime: 'image/jpeg',
          width: swapped ? rawHeight : rawWidth,
          height: swapped ? rawWidth : rawHeight,
          rawWidth,
          rawHeight,
          orientation,
          hasAlpha: false,
          animated: false,
        };
      }
      pos += segmentSize;
    }
    throw new ImageHeaderError('无法解析 JPEG 尺寸，文件可能不完整。');
  }

  // 5. ISO BMFF: AVIF / HEIC
  const bmff = parseIsoBmff(bytes, length);
  if (bmff) return bmff;

  // 6. TIFF detection for clearer error
  if (
    (bytes.getUint16(0) === 0x4949 && bytes.getUint16(2, true) === 42) ||
    (bytes.getUint16(0) === 0x4d4d && bytes.getUint16(2, false) === 42)
  ) {
    throw new ImageHeaderError('暂不支持 TIFF 格式，请先转为 JPG 或 PNG 后再试。', 'UNSUPPORTED_TIFF');
  }

  throw new ImageHeaderError('不支持的图片格式，请使用 JPEG、PNG、WebP、AVIF 或 GIF。', 'UNSUPPORTED_FORMAT');
}
