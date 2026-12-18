import { describe, expect, it, vi } from "vitest";
import {
  classifyQuarantineFailure,
  imageSecurityProviderReadiness,
  ImageSecurityError,
  ImageOperationTimeoutError,
  processQuarantinedImage,
  safeGeneratedImagePath,
  transitionQuarantineState,
  withImageOperationDeadline,
} from "./image-security.server";

const ownerId = "11111111-1111-4111-8111-111111111111";
const id = "22222222-2222-4222-8222-222222222222";

describe("server image security boundary", () => {
  it("does not claim production decoding or malware scanning is configured", () => {
    expect(imageSecurityProviderReadiness).toEqual({
      decoder: false,
      malwareScanner: false,
      quarantineStorage: false,
    });
  });

  it("fails closed before staging when production providers are unavailable", async () => {
    const stage = vi.fn();
    const audit = vi.fn();
    await expect(
      processQuarantinedImage({
        ownerId,
        bytes: new Uint8Array([1, 2, 3]),
        contentType: "image/jpeg",
        quarantine: { stage, replaceStaged: vi.fn(), promote: vi.fn(), remove: vi.fn() },
        audit: { record: audit },
      }),
    ).rejects.toMatchObject({ code: "UNAVAILABLE" });
    expect(stage).not.toHaveBeenCalled();
    expect(audit).toHaveBeenCalledWith({ state: "unavailable", contentType: null, byteLength: 3 });
  });

  it("does not accept a deterministic test scanner as a production scanner", async () => {
    const stage = vi.fn();
    const fake = {
      providerId: "vitest-clean-mock",
      scan: vi.fn(async () => ({ state: "clean" as const })),
    };
    const decoder = { providerId: "vitest-image-mock", decodeAndSanitize: vi.fn() };
    await expect(
      processQuarantinedImage({
        ownerId,
        bytes: new Uint8Array([0xff, 0xd8, 0xff]),
        contentType: "image/jpeg",
        decoder,
        scanner: fake,
        quarantine: { stage, replaceStaged: vi.fn(), promote: vi.fn(), remove: vi.fn() },
      }),
    ).rejects.toBeInstanceOf(ImageSecurityError);
    expect(stage).not.toHaveBeenCalled();
    expect(fake.scan).not.toHaveBeenCalled();
  });

  it("uses generated owner-scoped paths and rejects unsafe identities", () => {
    expect(safeGeneratedImagePath(ownerId, id, "image/webp")).toBe(
      `${ownerId}/verified/${id}.webp`,
    );
    expect(() => safeGeneratedImagePath("../another-user", id, "image/jpeg")).toThrow();
    expect(() => safeGeneratedImagePath(ownerId, "../file.jpg", "image/jpeg")).toThrow();
  });

  it("enforces quarantine state transitions and terminal removal", () => {
    expect(transitionQuarantineState("pending_scan", "infected")).toBe("infected");
    expect(transitionQuarantineState("pending_scan", "timed_out")).toBe("timed_out");
    expect(transitionQuarantineState("clean", "promoted")).toBe("promoted");
    expect(() => transitionQuarantineState("infected", "promoted")).toThrow();
    expect(() => transitionQuarantineState("promoted", "removed")).toThrow();
  });

  it("aborts a timed-out provider and classifies the failure without exposing provider details", async () => {
    let wasAborted = false;
    const operation = withImageOperationDeadline(
      (signal) =>
        new Promise<never>(() => {
          signal.addEventListener("abort", () => {
            wasAborted = signal.aborted;
          });
        }),
      5,
    );

    await expect(operation).rejects.toBeInstanceOf(ImageOperationTimeoutError);
    expect(wasAborted).toBe(true);
    expect(classifyQuarantineFailure(new ImageOperationTimeoutError())).toBe("timed_out");
    expect(classifyQuarantineFailure(new ImageSecurityError("SCAN_REJECTED"))).toBe("infected");
    expect(classifyQuarantineFailure(new ImageSecurityError("UNAVAILABLE"))).toBe("unavailable");
    expect(classifyQuarantineFailure(new Error("provider secret or customer data"))).toBe("failed");
  });
});
