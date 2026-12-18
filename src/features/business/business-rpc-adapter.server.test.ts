import { describe, expect, it, vi } from "vitest";
import {
  createAuthenticatedBusinessRpcTransport,
  createBusinessRpcAdapter,
  requiredBusinessRpcCapabilities,
} from "./business-rpc-adapter.server";

const userId = "11111111-1111-4111-8111-111111111111";

function transport(
  overrides: {
    supabaseUrl?: string;
    subject?: string;
    rpc?: (
      name: string,
      args: { p_input?: unknown },
    ) => Promise<{ data: unknown; error: { code?: string | null } | null }>;
    signedUrl?: string;
  } = {},
) {
  return createAuthenticatedBusinessRpcTransport({
    userId,
    claims: { sub: overrides.subject ?? userId },
    supabase: {
      supabaseUrl: overrides.supabaseUrl ?? "https://nvkyobpixmsxvvakzhxz.supabase.co",
      async rpc(name, args) {
        if (overrides.rpc) return overrides.rpc(name, args);
        if (name === "wahaj_business_capabilities")
          return {
            data: { schemaVersion: 1, operations: requiredBusinessRpcCapabilities },
            error: null,
          };
        return { data: { items: [], nextCursor: null }, error: null };
      },
      storage: {
        from() {
          return {
            async createSignedUrl() {
              return {
                data: {
                  signedUrl:
                    overrides.signedUrl ??
                    "https://nvkyobpixmsxvvakzhxz.supabase.co/storage/v1/object/sign/file?token=test",
                },
                error: null,
              };
            },
          };
        },
      },
    },
  });
}

describe("fail-closed Supabase business RPC adapter", () => {
  it("does not make any request until the backend is explicitly approved", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: null }));
    const adapter = createBusinessRpcAdapter(transport({ rpc }), { backendApproved: false });
    expect(await adapter.discoverCapabilities()).toEqual({
      ready: false,
      missing: [...requiredBusinessRpcCapabilities],
    });
    await expect(adapter.call("listMyRequests", {})).rejects.toMatchObject({
      code: "STORAGE_UNAVAILABLE",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects a wrong project or unverified auth context before RPC", async () => {
    for (const wrong of [
      transport({ supabaseUrl: "https://keoeqatiqibcgzukoted.supabase.co" }),
      transport({ subject: "22222222-2222-4222-8222-222222222222" }),
    ]) {
      const adapter = createBusinessRpcAdapter(wrong, { backendApproved: true });
      expect((await adapter.discoverCapabilities()).ready).toBe(false);
    }
  });

  it("fails closed when required transactional RPC capabilities are missing", async () => {
    const rpc = vi.fn(async () => ({
      data: { schemaVersion: 1, operations: ["wahaj_list_my_requests"] },
      error: null,
    }));
    const adapter = createBusinessRpcAdapter(transport({ rpc }), { backendApproved: true });
    const status = await adapter.discoverCapabilities();
    expect(status.ready).toBe(false);
    expect(status.missing.length).toBeGreaterThan(1);
    await expect(adapter.call("listMyRequests", {})).rejects.toMatchObject({
      code: "STORAGE_UNAVAILABLE",
    });
  });

  it("validates request and response schemas and sends no caller-supplied role", async () => {
    const rpc = vi.fn(async (name: string, _args: { p_input?: unknown }) =>
      name === "wahaj_business_capabilities"
        ? { data: { schemaVersion: 1, operations: requiredBusinessRpcCapabilities }, error: null }
        : { data: { items: [], nextCursor: null }, error: null },
    );
    const adapter = createBusinessRpcAdapter(transport({ rpc }), { backendApproved: true });
    await adapter.discoverCapabilities();
    await expect(
      adapter.call("listMyRequests", { limit: 20, role: "administrator" }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await adapter.call("listMyRequests", { limit: 20 });
    expect(rpc.mock.calls.at(-1)?.[1]).toEqual({ p_input: { limit: 20 } });
  });

  it("maps database errors to safe domain codes without returning raw text", async () => {
    const rpc = vi.fn(async (name: string) =>
      name === "wahaj_business_capabilities"
        ? { data: { schemaVersion: 1, operations: requiredBusinessRpcCapabilities }, error: null }
        : { data: null, error: { code: "42501", message: "private row/customer@example.test" } },
    );
    const adapter = createBusinessRpcAdapter(transport({ rpc }), { backendApproved: true });
    await adapter.discoverCapabilities();
    try {
      await adapter.call("listMyRequests", { limit: 10 });
      throw new Error("expected adapter failure");
    } catch (error) {
      expect(error).toMatchObject({ code: "FORBIDDEN" });
      expect(String(error)).not.toContain("customer@example.test");
      expect(String(error)).not.toContain("private row");
    }
  });

  it("requires private signed URLs to match the configured origin and short expiry", async () => {
    const deliverableId = "22222222-2222-4222-8222-222222222222";
    const rpc = vi.fn(async (name: string) =>
      name === "wahaj_business_capabilities"
        ? { data: { schemaVersion: 1, operations: requiredBusinessRpcCapabilities }, error: null }
        : { data: null, error: { code: "42501" } },
    );
    const adapter = createBusinessRpcAdapter(
      transport({ rpc, signedUrl: "https://public.example.test/file.pdf?token=private" }),
      {
        backendApproved: true,
        privateStorageOrigin: "https://private.storage.example.test",
        privateAssetAccess: {
          async getRequestImages() {
            return { requestId: userId, images: [] };
          },
          async getPdfObject() {
            return {
              deliverableId,
              objectKey: `installation-pdfs/${deliverableId}.pdf`,
            };
          },
        },
      },
    );
    await adapter.discoverCapabilities();
    await expect(adapter.call("getInternalPdf", { deliverableId })).rejects.toMatchObject({
      code: "INTERNAL",
    });
  });

  it("uses the verified session actor for private asset access and rejects client role claims", async () => {
    const requestId = "22222222-2222-4222-8222-222222222222";
    const assetId = "44444444-4444-4444-8444-444444444444";
    const getRequestImages = vi.fn(async (_actorId: string, receivedRequestId: string) => ({
      requestId: receivedRequestId,
      images: [{ assetId, objectKey: `installation-requests/${receivedRequestId}/0.jpg` }],
    }));
    const rpc = vi.fn(async (name: string) =>
      name === "wahaj_business_capabilities"
        ? { data: { schemaVersion: 1, operations: requiredBusinessRpcCapabilities }, error: null }
        : { data: { items: [], nextCursor: null }, error: null },
    );
    const adapter = createBusinessRpcAdapter(transport({ rpc }), {
      backendApproved: true,
      privateStorageOrigin: "https://nvkyobpixmsxvvakzhxz.supabase.co",
      privateAssetAccess: {
        getRequestImages,
        async getPdfObject() {
          return { deliverableId: requestId, objectKey: `installation-pdfs/${requestId}.pdf` };
        },
      },
    });
    await adapter.discoverCapabilities();
    await expect(
      adapter.call("getStaffRequestImages", {
        requestId,
        actorId: "33333333-3333-4333-8333-333333333333",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    const result = await adapter.call("getStaffRequestImages", { requestId });
    expect(getRequestImages).toHaveBeenCalledWith(userId, requestId);
    expect(JSON.stringify(result)).not.toContain("objectKey");
    expect(JSON.stringify(result)).toContain("/storage/v1/object/sign/file");
  });
});
