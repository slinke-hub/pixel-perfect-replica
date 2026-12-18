import { afterEach, describe, expect, it, vi } from "vitest";
import { deflateSync } from "node:zlib";
import {
  getImageDimensions,
  hasValidImageSignature,
  imageDataUrlToBlob,
  isAllowedImageResponseUrl,
  isValidImageFile,
  readBoundedResponseBytes,
  validateImageBytes,
} from "../features/events/image-validation";
import { isSafeAvatarObjectPath, isSafeVenuePhotoPath } from "../features/events/safe-storage-path";

function jpeg(width: number, height: number) {
  return new Uint8Array([
    0xff,
    0xd8,
    0xff,
    0xc0,
    0,
    11,
    8,
    height >>> 8,
    height & 0xff,
    width >>> 8,
    width & 0xff,
    1,
    1,
    0x11,
    0,
    0xff,
    0xda,
    0,
    8,
    1,
    1,
    0,
    0,
    63,
    0,
    0,
    0xff,
    0xd9,
  ]);
}

function webp(width: number, height: number) {
  const bytes = new Uint8Array(30);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode("RIFF"), 0);
  view.setUint32(4, 22, true);
  bytes.set(new TextEncoder().encode("WEBPVP8X"), 8);
  view.setUint32(16, 10, true);
  bytes[24] = (width - 1) & 0xff;
  bytes[25] = ((width - 1) >>> 8) & 0xff;
  bytes[26] = ((width - 1) >>> 16) & 0xff;
  bytes[27] = (height - 1) & 0xff;
  bytes[28] = ((height - 1) >>> 8) & 0xff;
  bytes[29] = ((height - 1) >>> 16) & 0xff;
  return bytes;
}

function png(width: number, height: number) {
  const crc32 = (data: Uint8Array) => {
    let crc = 0xffffffff;
    for (const byte of data) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++)
        crc = (crc & 1) !== 0 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
    return (crc ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Uint8Array) => {
    const typeBytes = new TextEncoder().encode(type);
    const bytes = new Uint8Array(12 + data.length);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, data.length, false);
    bytes.set(typeBytes, 4);
    bytes.set(data, 8);
    view.setUint32(8 + data.length, crc32(bytes.subarray(4, 8 + data.length)), false);
    return bytes;
  };
  const header = new Uint8Array(13);
  const headerView = new DataView(header.buffer);
  headerView.setUint32(0, width, false);
  headerView.setUint32(4, height, false);
  header[8] = 8;
  header[9] = 6;
  const scanline = new Uint8Array(1 + width * height * 4);
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const chunks = [
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(scanline)),
    chunk("IEND", new Uint8Array()),
  ];
  const result = new Uint8Array(
    signature.length + chunks.reduce((sum, item) => sum + item.length, 0),
  );
  result.set(signature, 0);
  let offset = signature.length;
  for (const item of chunks) {
    result.set(item, offset);
    offset += item.length;
  }
  return result;
}

describe("image upload validation", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("accepts supported signatures and parses their dimensions", () => {
    expect(hasValidImageSignature("image/jpeg", jpeg(1, 1))).toBe(true);
    expect(getImageDimensions("image/jpeg", jpeg(640, 480))).toEqual({ width: 640, height: 480 });
    expect(getImageDimensions("image/webp", webp(320, 200))).toEqual({ width: 320, height: 200 });
    expect(getImageDimensions("image/png", png(32, 24))).toEqual({ width: 32, height: 24 });
    const badCrc = png(1, 1);
    badCrc[29] = badCrc[29]! ^ 1;
    expect(getImageDimensions("image/png", badCrc)).toBeNull();
  });

  it("rejects spoofed, truncated, oversized-dimension and malformed data", () => {
    const truncatedJpeg = jpeg(1, 1).slice(0, -2);
    expect(getImageDimensions("image/jpeg", truncatedJpeg)).toBeNull();
    expect(() => validateImageBytes("image/jpeg", jpeg(4000, 4000), { maxPixels: 10_000 })).toThrow(
      "Image dimensions or structure are invalid.",
    );
    expect(() => validateImageBytes("image/jpeg", jpeg(1, 1), { maxBytes: 8 })).toThrow(
      "Image content is invalid.",
    );
    expect(hasValidImageSignature("image/png", new Uint8Array([0xff, 0xd8, 0xff]))).toBe(false);
    expect(hasValidImageSignature("image/svg+xml", new TextEncoder().encode("<svg/>"))).toBe(false);
    expect(hasValidImageSignature("image/webp", new TextEncoder().encode("<script/>"))).toBe(false);
    expect(getImageDimensions("image/webp", webp(1, 1).slice(0, -1))).toBeNull();
  });

  it("requires successful browser decoding after structural checks", async () => {
    const close = vi.fn();
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 1, height: 1, close })),
    );
    const file = new File([jpeg(1, 1)], "venue.jpg", { type: "image/jpeg" });
    Object.defineProperty(file, "arrayBuffer", {
      value: async () => jpeg(1, 1).buffer,
    });
    expect(await isValidImageFile(file, 1024)).toBe(true);
    expect(close).toHaveBeenCalledOnce();

    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => Promise.reject(new Error("decode"))),
    );
    expect(await isValidImageFile(file, 1024)).toBe(false);
  });

  it("validates server-bound JPEG data URLs and rejects non-image or truncated content", () => {
    const validJpeg = `data:image/jpeg;base64,${btoa(String.fromCharCode(...jpeg(1, 1)))}`;
    expect(imageDataUrlToBlob(validJpeg).type).toBe("image/jpeg");
    expect(() => imageDataUrlToBlob("data:image/png;base64,PHNjcmlwdD4=")).toThrow();
    expect(() => imageDataUrlToBlob("data:image/svg+xml;base64,PHN2Zz4=")).toThrow();
    expect(() => imageDataUrlToBlob(`data:image/jpeg;base64,${btoa("\xff\xd8\xff")}`)).toThrow();
  });

  it("blocks unsafe image download URLs and bounds provider response bodies", async () => {
    expect(isAllowedImageResponseUrl("https://images.example.test/file.jpg")).toBe(false);
    expect(isAllowedImageResponseUrl("http://images.example.test/file.jpg")).toBe(false);
    expect(isAllowedImageResponseUrl("https://user:pass@example.test/file.jpg")).toBe(false);
    expect(isAllowedImageResponseUrl("https://127.0.0.1/image.jpg")).toBe(false);
    expect(isAllowedImageResponseUrl("https://[::1]/image.jpg")).toBe(false);
    expect(isAllowedImageResponseUrl("https://metadata.internal/image.jpg")).toBe(false);

    const small = new Response(new Uint8Array([1, 2, 3]), {
      headers: { "content-length": "3" },
    });
    expect(await readBoundedResponseBytes(small, 4)).toEqual(new Uint8Array([1, 2, 3]));
    const tooLarge = new Response(new Uint8Array([1, 2, 3, 4, 5]));
    await expect(readBoundedResponseBytes(tooLarge, 4)).rejects.toThrow("size limit");
    const declaredTooLarge = new Response(new Uint8Array([1]), {
      headers: { "content-length": "100" },
    });
    await expect(readBoundedResponseBytes(declaredTooLarge, 4)).rejects.toThrow("size limit");
  });

  it("rejects path traversal and non-generated private object names", () => {
    const owner = "a6a3f9b4-6b31-4f35-b9c2-67393af9e058";
    expect(
      isSafeVenuePhotoPath(owner, `${owner}/venues/64a292cc-a115-49bc-82ed-6755b6bd0415.jpg`),
    ).toBe(true);
    expect(isSafeVenuePhotoPath(owner, `${owner}/venues/../../other.jpg`)).toBe(false);
    expect(isSafeVenuePhotoPath(owner, `${owner}/venues/a.jpg/../secret`)).toBe(false);
    expect(
      isSafeVenuePhotoPath(owner, `other-user/venues/64a292cc-a115-49bc-82ed-6755b6bd0415.jpg`),
    ).toBe(false);
    expect(
      isSafeAvatarObjectPath(owner, `${owner}/64a292cc-a115-49bc-82ed-6755b6bd0415.webp`),
    ).toBe(true);
    expect(
      isSafeAvatarObjectPath(
        owner,
        `${owner}/profile/avatar-64a292cc-a115-49bc-82ed-6755b6bd0415.jpg`,
      ),
    ).toBe(true);
    expect(isSafeAvatarObjectPath(owner, `${owner}/../other-user/photo.jpg`)).toBe(false);
  });
});
