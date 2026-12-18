const SIGNATURE_LENGTHS = {
  "image/jpeg": 3,
  "image/png": 16,
  "image/webp": 12,
} as const;

export type SupportedImageType = keyof typeof SIGNATURE_LENGTHS;

export const DEFAULT_IMAGE_LIMITS = {
  maxBytes: 10 * 1024 * 1024,
  maxDimension: 10_000,
  maxPixels: 25_000_000,
} as const;

export type ImageDimensions = { width: number; height: number };

function readU16BE(bytes: Uint8Array, offset: number) {
  return (bytes[offset]! << 8) | bytes[offset + 1]!;
}

function readU32BE(bytes: Uint8Array, offset: number) {
  return (
    (((bytes[offset]! << 24) |
      (bytes[offset + 1]! << 16) |
      (bytes[offset + 2]! << 8) |
      bytes[offset + 3]!) >>>
      0) >>>
    0
  );
}

function readU32LE(bytes: Uint8Array, offset: number) {
  return (
    (bytes[offset]! |
      (bytes[offset + 1]! << 8) |
      (bytes[offset + 2]! << 16) |
      (bytes[offset + 3]! << 24)) >>>
    0
  );
}

function readU24LE(bytes: Uint8Array, offset: number) {
  return bytes[offset]! | (bytes[offset + 1]! << 8) | (bytes[offset + 2]! << 16);
}

/**
 * Checks the declared MIME type against its byte signature. This is an early
 * rejection check only; it is not a malware scanner or a complete decoder.
 */
export function hasValidImageSignature(
  type: string,
  bytes: Uint8Array,
): type is SupportedImageType {
  if (
    !Object.hasOwn(SIGNATURE_LENGTHS, type) ||
    bytes.byteLength < SIGNATURE_LENGTHS[type as SupportedImageType]
  ) {
    return false;
  }

  if (type === "image/jpeg") {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  if (type === "image/png") {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a &&
      bytes[12] === 0x49 &&
      bytes[13] === 0x48 &&
      bytes[14] === 0x44 &&
      bytes[15] === 0x52
    );
  }

  return (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  );
}

function jpegDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  let dimensions: ImageDimensions | null = null;
  let sawScan = false;

  while (offset + 1 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++];
    if (marker === undefined || marker === 0x00 || marker === 0xd8 || marker === 0xd9) return null;
    if (marker >= 0xd0 && marker <= 0xd7) continue;
    if (offset + 2 > bytes.length) return null;
    const segmentLength = readU16BE(bytes, offset);
    if (segmentLength < 2 || offset + segmentLength > bytes.length) return null;

    const isStartOfFrame =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);
    if (isStartOfFrame) {
      if (segmentLength < 8) return null;
      const height = readU16BE(bytes, offset + 3);
      const width = readU16BE(bytes, offset + 5);
      dimensions = { width, height };
    }

    offset += segmentLength;
    if (marker === 0xda) {
      sawScan = true;
      break;
    }
  }

  if (!sawScan || !dimensions || bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) return null;
  return dimensions;
}

const pngCrcTable = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < table.length; index++) {
    let value = index;
    for (let bit = 0; bit < 8; bit++)
      value = (value & 1) !== 0 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[index] = value >>> 0;
  }
  return table;
})();

function pngCrc32(bytes: Uint8Array, start: number, end: number) {
  let crc = 0xffffffff;
  for (let offset = start; offset < end; offset++) {
    crc = pngCrcTable[(crc ^ bytes[offset]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 57) return null;
  let offset = 8;
  let chunkCount = 0;
  let dimensions: ImageDimensions | null = null;
  let sawImageData = false;

  while (offset + 12 <= bytes.length && chunkCount < 4096) {
    chunkCount++;
    const chunkLength = readU32BE(bytes, offset);
    const typeOffset = offset + 4;
    const dataOffset = offset + 8;
    const crcOffset = dataOffset + chunkLength;
    const chunkEnd = crcOffset + 4;
    if (chunkEnd > bytes.length) return null;
    const type = String.fromCharCode(
      bytes[typeOffset]!,
      bytes[typeOffset + 1]!,
      bytes[typeOffset + 2]!,
      bytes[typeOffset + 3]!,
    );
    if (pngCrc32(bytes, typeOffset, crcOffset) !== readU32BE(bytes, crcOffset)) return null;

    if (chunkCount === 1) {
      if (type !== "IHDR" || chunkLength !== 13) return null;
      dimensions = {
        width: readU32BE(bytes, dataOffset),
        height: readU32BE(bytes, dataOffset + 4),
      };
      const bitDepth = bytes[dataOffset + 8]!;
      const colorType = bytes[dataOffset + 9]!;
      if (![1, 2, 4, 8, 16].includes(bitDepth) || ![0, 2, 3, 4, 6].includes(colorType)) {
        return null;
      }
    } else if (type === "IHDR") {
      return null;
    }

    if (type === "IDAT") sawImageData = true;
    offset = chunkEnd;
    if (type === "IEND") {
      if (chunkLength !== 0 || offset !== bytes.length || !sawImageData) return null;
      return dimensions;
    }
  }
  return null;
}

function webpDimensions(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 30 || readU32LE(bytes, 4) !== bytes.length - 8) return null;
  let offset = 12;
  let chunkCount = 0;
  let dimensions: ImageDimensions | null = null;

  while (offset + 8 <= bytes.length && chunkCount < 4096) {
    chunkCount++;
    const type = String.fromCharCode(...bytes.subarray(offset, offset + 4));
    const littleEndianLength =
      bytes[offset + 4]! |
      (bytes[offset + 5]! << 8) |
      (bytes[offset + 6]! << 16) |
      (bytes[offset + 7]! << 24);
    const chunkLength = littleEndianLength >>> 0;
    const dataOffset = offset + 8;
    const paddedLength = chunkLength + (chunkLength & 1);
    if (dataOffset + paddedLength > bytes.length) return null;

    if (type === "VP8X" && chunkLength >= 10) {
      dimensions = {
        width: 1 + readU24LE(bytes, dataOffset + 4),
        height: 1 + readU24LE(bytes, dataOffset + 7),
      };
    } else if (type === "VP8 " && chunkLength >= 10) {
      const frameOffset = dataOffset;
      if (
        bytes[frameOffset + 3] === 0x9d &&
        bytes[frameOffset + 4] === 0x01 &&
        bytes[frameOffset + 5] === 0x2a
      ) {
        dimensions = {
          width: (bytes[frameOffset + 6]! | (bytes[frameOffset + 7]! << 8)) & 0x3fff,
          height: (bytes[frameOffset + 8]! | (bytes[frameOffset + 9]! << 8)) & 0x3fff,
        };
      }
    } else if (type === "VP8L" && chunkLength >= 5 && bytes[dataOffset] === 0x2f) {
      const b1 = bytes[dataOffset + 1]!;
      const b2 = bytes[dataOffset + 2]!;
      const b3 = bytes[dataOffset + 3]!;
      const b4 = bytes[dataOffset + 4]!;
      dimensions = {
        width: 1 + b1 + ((b2 & 0x3f) << 8),
        height: 1 + ((b2 >>> 6) | (b3 << 2) | ((b4 & 0x0f) << 10)),
      };
    }

    offset = dataOffset + paddedLength;
  }
  return offset === bytes.length ? dimensions : null;
}

export function getImageDimensions(
  type: SupportedImageType,
  bytes: Uint8Array,
): ImageDimensions | null {
  if (!hasValidImageSignature(type, bytes)) return null;
  if (type === "image/jpeg") return jpegDimensions(bytes);
  if (type === "image/png") return pngDimensions(bytes);
  return webpDimensions(bytes);
}

export function validateImageBytes(
  type: string,
  bytes: Uint8Array,
  limits: { maxBytes?: number; maxDimension?: number; maxPixels?: number } = {},
): ImageDimensions {
  const maxBytes = limits.maxBytes ?? DEFAULT_IMAGE_LIMITS.maxBytes;
  const maxDimension = limits.maxDimension ?? DEFAULT_IMAGE_LIMITS.maxDimension;
  const maxPixels = limits.maxPixels ?? DEFAULT_IMAGE_LIMITS.maxPixels;
  if (
    bytes.byteLength <= 0 ||
    bytes.byteLength > maxBytes ||
    !hasValidImageSignature(type, bytes)
  ) {
    throw new Error("Image content is invalid.");
  }
  const dimensions = getImageDimensions(type, bytes);
  if (
    !dimensions ||
    dimensions.width <= 0 ||
    dimensions.height <= 0 ||
    dimensions.width > maxDimension ||
    dimensions.height > maxDimension ||
    dimensions.width * dimensions.height > maxPixels
  ) {
    throw new Error("Image dimensions or structure are invalid.");
  }
  return dimensions;
}

/** Remote URL retrieval is disabled because this runtime cannot pin resolved addresses. */
export function isAllowedImageResponseUrl(value: string) {
  void value;
  return false;
}

/** Decode untrusted browser uploads before sending them to the server. */
export async function isValidImageFile(file: File, maxBytes: number): Promise<boolean> {
  if (file.size <= 0 || file.size > maxBytes || !Object.hasOwn(SIGNATURE_LENGTHS, file.type)) {
    return false;
  }

  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const dimensions = validateImageBytes(file.type, bytes, { maxBytes });
    if (typeof createImageBitmap !== "function") return false;
    const bitmap = await createImageBitmap(file);
    try {
      return (
        bitmap.width > 0 &&
        bitmap.height > 0 &&
        bitmap.width <= DEFAULT_IMAGE_LIMITS.maxDimension &&
        bitmap.height <= DEFAULT_IMAGE_LIMITS.maxDimension &&
        bitmap.width * bitmap.height <= DEFAULT_IMAGE_LIMITS.maxPixels &&
        dimensions.width * dimensions.height <= DEFAULT_IMAGE_LIMITS.maxPixels
      );
    } finally {
      bitmap.close();
    }
  } catch {
    return false;
  }
}

export function imageDataUrlToBlob(value: string, maxBytes = DEFAULT_IMAGE_LIMITS.maxBytes): Blob {
  const maxEncodedCharacters = 4 * Math.ceil(maxBytes / 3) + 128;
  if (value.length > maxEncodedCharacters) throw new Error("Image exceeds the allowed size.");
  const match =
    /^data:image\/(jpeg|png|webp);base64,((?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?)$/.exec(
      value,
    );
  if (!match) throw new Error("Image data is invalid.");

  let bytes: Uint8Array;
  try {
    bytes = Uint8Array.from(atob(match[2]!), (character) => character.charCodeAt(0));
  } catch {
    throw new Error("Image data is invalid.");
  }

  const type = `image/${match[1]}`;
  validateImageBytes(type, bytes, { maxBytes });
  const blobBuffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(blobBuffer).set(bytes);
  return new Blob([blobBuffer], { type });
}

/** Read a provider image response under a hard cap rather than trusting Content-Length. */
export async function readBoundedResponseBytes(
  response: Response,
  maxBytes = DEFAULT_IMAGE_LIMITS.maxBytes,
): Promise<Uint8Array> {
  const contentLength = response.headers.get("content-length");
  if (contentLength && (!/^\d+$/.test(contentLength) || Number(contentLength) > maxBytes)) {
    await response.body?.cancel();
    throw new Error("Image response exceeds the size limit.");
  }
  if (!response.ok || !response.body) throw new Error("Image response is unavailable.");

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Error("Image response exceeds the size limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}
