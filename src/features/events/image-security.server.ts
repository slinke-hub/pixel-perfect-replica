import { z } from "zod";
import {
  DEFAULT_IMAGE_LIMITS,
  validateImageBytes,
  type SupportedImageType,
} from "./image-validation";

const ownerIdSchema = z.string().uuid();
const timeoutMs = 12_000;
const scanResultSchema = z
  .object({ state: z.enum(["clean", "infected", "failed", "unavailable"]) })
  .strict();
const sanitizedImageSchema = z
  .object({
    bytes: z.instanceof(Uint8Array),
    contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    orientationApplied: z.literal(true),
    metadataRemoved: z.literal(true),
  })
  .strict();

export type QuarantineState =
  | "pending_scan"
  | "clean"
  | "infected"
  | "failed"
  | "timed_out"
  | "unavailable"
  | "promoted"
  | "removed";
export type ScanResult = { state: "clean" | "infected" | "failed" | "unavailable" };

export type SanitizedImage = {
  bytes: Uint8Array;
  contentType: SupportedImageType;
  width: number;
  height: number;
  orientationApplied: true;
  metadataRemoved: true;
};

/** A real decoder must fully decode, apply orientation, enforce pixel bounds and re-encode without metadata. */
export interface ServerImageDecoder {
  readonly providerId: string;
  decodeAndSanitize(input: {
    bytes: Uint8Array;
    contentType: SupportedImageType;
    maxDimension: number;
    maxPixels: number;
    signal: AbortSignal;
  }): Promise<SanitizedImage>;
}

/** Production scanners must be configured as server-side providers; test doubles are never trusted. */
export interface MalwareScannerProvider {
  readonly providerId: string;
  scan(input: {
    bytes: Uint8Array;
    contentType: SupportedImageType;
    signal: AbortSignal;
  }): Promise<ScanResult>;
}

export interface QuarantineStorage {
  stage(input: {
    quarantineId: string;
    ownerId: string;
    bytes: Uint8Array;
    contentType: SupportedImageType;
    signal: AbortSignal;
  }): Promise<void>;
  replaceStaged(input: {
    quarantineId: string;
    ownerId: string;
    bytes: Uint8Array;
    contentType: SupportedImageType;
    signal: AbortSignal;
  }): Promise<void>;
  promote(input: {
    quarantineId: string;
    ownerId: string;
    objectPath: string;
    contentType: SupportedImageType;
    signal: AbortSignal;
  }): Promise<void>;
  remove(input: { quarantineId: string; ownerId: string; signal: AbortSignal }): Promise<void>;
}

export interface ImageSecurityAudit {
  record(event: {
    state: QuarantineState;
    contentType: SupportedImageType | null;
    byteLength: number;
  }): Promise<void>;
}

// Empty until an actual reviewed implementation is added to this server-only module.
// Test doubles cannot opt themselves into production trust by setting a string property.
const approvedDecoderIds = new Set<string>();
const approvedScannerIds = new Set<string>();

export class ImageSecurityError extends Error {
  constructor(readonly code: "UNAVAILABLE" | "INVALID_IMAGE" | "SCAN_REJECTED") {
    super(
      code === "UNAVAILABLE"
        ? "Secure image processing is unavailable."
        : "The image could not be accepted.",
    );
    this.name = "ImageSecurityError";
  }
}

export class ImageOperationTimeoutError extends Error {
  constructor() {
    super("Image security operation exceeded its time limit.");
    this.name = "ImageOperationTimeoutError";
  }
}

export function classifyQuarantineFailure(
  error: unknown,
): "infected" | "failed" | "timed_out" | "unavailable" {
  if (error instanceof ImageOperationTimeoutError) return "timed_out";
  if (error instanceof ImageSecurityError) {
    if (error.code === "SCAN_REJECTED") return "infected";
    if (error.code === "UNAVAILABLE") return "unavailable";
  }
  return "failed";
}

export function safeGeneratedImagePath(
  ownerId: string,
  imageId: string,
  contentType: SupportedImageType,
): string {
  const owner = ownerIdSchema.parse(ownerId);
  const id = z.string().uuid().parse(imageId);
  const extension =
    contentType === "image/jpeg" ? "jpg" : contentType === "image/png" ? "png" : "webp";
  return `${owner}/verified/${id}.${extension}`;
}

export function transitionQuarantineState(
  current: QuarantineState,
  next: QuarantineState,
): QuarantineState {
  const allowed: Record<QuarantineState, QuarantineState[]> = {
    pending_scan: ["clean", "infected", "failed", "timed_out", "unavailable", "removed"],
    clean: ["promoted", "removed"],
    infected: ["removed"],
    failed: ["removed"],
    timed_out: ["removed"],
    unavailable: ["removed"],
    promoted: [],
    removed: [],
  };
  if (!allowed[current].includes(next)) throw new ImageSecurityError("INVALID_IMAGE");
  return next;
}

export function withImageOperationDeadline<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  milliseconds = timeoutMs,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new ImageOperationTimeoutError());
    }, milliseconds);
  });
  return Promise.race([
    Promise.resolve().then(() => operation(controller.signal)),
    timeout,
  ]).finally(() => clearTimeout(timer));
}

async function recordAudit(
  audit: ImageSecurityAudit | undefined,
  event: Parameters<ImageSecurityAudit["record"]>[0],
): Promise<void> {
  if (!audit) return;
  try {
    await withImageOperationDeadline(() => audit.record(event));
  } catch {
    throw new ImageSecurityError("UNAVAILABLE");
  }
}

/**
 * A fail-closed server pipeline. No default decoder, scanner or storage adapter is installed.
 * It becomes usable only after separately reviewed production providers are supplied.
 */
export async function processQuarantinedImage(input: {
  ownerId: string;
  bytes: Uint8Array;
  contentType: string;
  decoder?: ServerImageDecoder;
  scanner?: MalwareScannerProvider;
  quarantine?: QuarantineStorage;
  audit?: ImageSecurityAudit;
}): Promise<{
  objectPath: string;
  contentType: SupportedImageType;
  width: number;
  height: number;
}> {
  const ownerId = ownerIdSchema.safeParse(input.ownerId);
  if (!ownerId.success) throw new ImageSecurityError("INVALID_IMAGE");
  if (
    !input.decoder ||
    !approvedDecoderIds.has(input.decoder.providerId) ||
    !input.scanner ||
    !approvedScannerIds.has(input.scanner.providerId) ||
    !input.quarantine
  ) {
    await recordAudit(input.audit, {
      state: "unavailable",
      contentType: null,
      byteLength: input.bytes.byteLength,
    });
    throw new ImageSecurityError("UNAVAILABLE");
  }

  let contentType: SupportedImageType;
  try {
    contentType = z.enum(["image/jpeg", "image/png", "image/webp"]).parse(input.contentType);
    validateImageBytes(contentType, input.bytes, DEFAULT_IMAGE_LIMITS);
  } catch {
    await recordAudit(input.audit, {
      state: "failed",
      contentType: null,
      byteLength: input.bytes.byteLength,
    });
    throw new ImageSecurityError("INVALID_IMAGE");
  }

  const quarantineId = crypto.randomUUID();
  const objectPath = safeGeneratedImagePath(ownerId.data, crypto.randomUUID(), contentType);
  let staged = false;
  let failureStateRecorded = false;
  try {
    // A stage operation can fail after writing; cleanup must be attempted even then.
    staged = true;
    await withImageOperationDeadline((signal) =>
      input.quarantine!.stage({
        quarantineId,
        ownerId: ownerId.data,
        bytes: input.bytes.slice(),
        contentType,
        signal,
      }),
    );
    await recordAudit(input.audit, {
      state: "pending_scan",
      contentType,
      byteLength: input.bytes.byteLength,
    });

    const decoded = await withImageOperationDeadline((signal) =>
      input.decoder!.decodeAndSanitize({
        bytes: input.bytes,
        contentType,
        maxDimension: DEFAULT_IMAGE_LIMITS.maxDimension,
        maxPixels: DEFAULT_IMAGE_LIMITS.maxPixels,
        signal,
      }),
    );
    const sanitized = sanitizedImageSchema.parse(decoded);
    const dimensions = validateImageBytes(
      sanitized.contentType,
      sanitized.bytes,
      DEFAULT_IMAGE_LIMITS,
    );
    if (
      sanitized.orientationApplied !== true ||
      sanitized.metadataRemoved !== true ||
      dimensions.width !== sanitized.width ||
      dimensions.height !== sanitized.height
    )
      throw new ImageSecurityError("INVALID_IMAGE");

    await withImageOperationDeadline((signal) =>
      input.quarantine!.replaceStaged({
        quarantineId,
        ownerId: ownerId.data,
        bytes: sanitized.bytes.slice(),
        contentType: sanitized.contentType,
        signal,
      }),
    );
    const rawScan = await withImageOperationDeadline((signal) =>
      input.scanner!.scan({ bytes: sanitized.bytes, contentType: sanitized.contentType, signal }),
    );
    const scan = scanResultSchema.parse(rawScan);
    if (scan.state !== "clean") {
      const state = transitionQuarantineState("pending_scan", scan.state);
      await recordAudit(input.audit, {
        state,
        contentType: sanitized.contentType,
        byteLength: sanitized.bytes.byteLength,
      });
      failureStateRecorded = true;
      throw new ImageSecurityError(scan.state === "infected" ? "SCAN_REJECTED" : "UNAVAILABLE");
    }

    transitionQuarantineState("pending_scan", "clean");
    await recordAudit(input.audit, {
      state: "clean",
      contentType: sanitized.contentType,
      byteLength: sanitized.bytes.byteLength,
    });
    await withImageOperationDeadline((signal) =>
      input.quarantine!.promote({
        quarantineId,
        ownerId: ownerId.data,
        objectPath,
        contentType: sanitized.contentType,
        signal,
      }),
    );
    staged = false;
    if (input.audit) {
      try {
        await recordAudit(input.audit, {
          state: "promoted",
          contentType: sanitized.contentType,
          byteLength: sanitized.bytes.byteLength,
        });
      } catch {
        // Clean result and promotion were already recorded before this best-effort final event.
      }
    }
    return {
      objectPath,
      contentType: sanitized.contentType,
      width: dimensions.width,
      height: dimensions.height,
    };
  } catch (error) {
    if (staged) {
      if (!failureStateRecorded) {
        try {
          await recordAudit(input.audit, {
            state: classifyQuarantineFailure(error),
            contentType,
            byteLength: input.bytes.byteLength,
          });
        } catch {
          // Audit outages must never turn a failed scan or decode into a promoted asset.
        }
      }
      try {
        await withImageOperationDeadline((signal) =>
          input.quarantine!.remove({ quarantineId, ownerId: ownerId.data, signal }),
        );
        await recordAudit(input.audit, {
          state: "removed",
          contentType,
          byteLength: input.bytes.byteLength,
        });
      } catch {
        // A private quarantine cleanup failure remains an operational alert, never a file promotion.
      }
    }
    if (error instanceof ImageSecurityError) throw error;
    throw new ImageSecurityError("UNAVAILABLE");
  }
}

export const imageSecurityProviderReadiness: Readonly<{
  decoder: boolean;
  malwareScanner: boolean;
  quarantineStorage: boolean;
}> = Object.freeze({ decoder: false, malwareScanner: false, quarantineStorage: false });

export function assertServerImageProcessingAvailable(): void {
  if (
    approvedDecoderIds.size === 0 ||
    approvedScannerIds.size === 0 ||
    imageSecurityProviderReadiness.quarantineStorage !== true
  )
    throw new ImageSecurityError("UNAVAILABLE");
}
