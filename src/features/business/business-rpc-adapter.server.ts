import { z, type ZodType } from "zod";
import {
  addInternalInstallationNoteInputSchema,
  administrativeDashboardStatsResponseSchema,
  administrativeUsersResponseSchema,
  assignInstallationRequestInputSchema,
  customerInstallationRequestDetailResponseSchema,
  customerInstallationRequestListResponseSchema,
  generateInstallationPdfInputSchema,
  getAdministrativeDashboardStatsInputSchema,
  getAuthorizedInstallationRequestDetailInputSchema,
  getInstallationPdfInputSchema,
  getPrivateInstallationRequestImagesInputSchema,
  installationNotificationListResponseSchema,
  installationPdfDownloadResponseSchema,
  installationRequestResponseSchema,
  listAdministrativeInstallationRequestsInputSchema,
  listAdministrativeUsersInputSchema,
  listCustomerInstallationRequestsInputSchema,
  listInstallationNotificationsInputSchema,
  markInstallationNotificationReadInputSchema,
  privateInstallationRequestImagesResponseSchema,
  setUserAccountStatusInputSchema,
  staffInstallationRequestDetailResponseSchema,
  staffInstallationRequestListResponseSchema,
  submitInstallationRequestInputSchema,
  updateInstallationRequestStatusInputSchema,
  installationRequestStatusSchema,
} from "@/features/events/installation-contract";
import { BusinessError } from "./business-service";

const capabilitySchema = z
  .object({
    schemaVersion: z.literal(1),
    operations: z.array(z.string().min(1).max(100)),
  })
  .strict();
const privateObjectKeysResponseSchema = z
  .object({
    requestId: z.string().uuid(),
    images: z
      .array(
        z.object({ assetId: z.string().uuid(), objectKey: z.string().min(1).max(500) }).strict(),
      )
      .max(3),
  })
  .strict();
const privatePdfKeyResponseSchema = z
  .object({ deliverableId: z.string().uuid(), objectKey: z.string().min(1).max(500) })
  .strict();
const assignmentResponse = z
  .object({
    requestId: z.string().uuid(),
    status: installationRequestStatusSchema,
    assignedEmployeeId: z.string().uuid(),
    updatedAt: z.string().datetime({ offset: true }),
    version: z.number().int().positive(),
  })
  .strict();
const statusResponse = z
  .object({
    requestId: z.string().uuid(),
    status: installationRequestStatusSchema,
    updatedAt: z.string().datetime({ offset: true }),
    version: z.number().int().positive(),
  })
  .strict();
const userMutationResponse = z
  .object({
    userId: z.string().uuid(),
    accountStatus: z.enum(["active", "suspended", "disabled"]),
    role: z.enum(["administrator", "employee", "customer"]),
    updatedAt: z.string().datetime({ offset: true }),
  })
  .strict();
const okResponse = z.object({ ok: z.literal(true) }).strict();
const pdfCreatedResponse = z
  .object({ deliverableId: z.string().uuid(), createdAt: z.string().datetime({ offset: true }) })
  .strict();
const strictStaffMembershipInput = z
  .object({
    userId: z.string().uuid(),
    role: z.enum(["administrator", "employee"]).nullable(),
    active: z.boolean(),
    reason: z.string().trim().min(1).max(500),
    expectedUpdatedAt: z.string().datetime({ offset: true }).optional(),
  })
  .strict()
  .refine((input) => input.role !== null || !input.active, {
    message: "A removed staff membership cannot be active",
    path: ["active"],
  });

// The reviewed SQL uses "verified" for the confirmed-email flag.
const userRow = administrativeUsersResponseSchema.shape.users.element;
const directoryOutput = administrativeUsersResponseSchema.extend({
  users: z.array(
    z.union([
      userRow,
      userRow
        .omit({ emailVerified: true })
        .extend({ verified: z.boolean() })
        .transform(({ verified, ...user }) => ({ ...user, emailVerified: verified })),
    ]),
  ),
});

const operations = {
  submitInstallationRequest: {
    rpc: "wahaj_submit_installation_request",
    input: submitInstallationRequestInputSchema.strict(),
    output: installationRequestResponseSchema.strict(),
  },
  listMyRequests: {
    rpc: "wahaj_list_my_requests",
    input: listCustomerInstallationRequestsInputSchema.strict(),
    output: customerInstallationRequestListResponseSchema,
  },
  getMyRequest: {
    rpc: "wahaj_get_my_request",
    input: getAuthorizedInstallationRequestDetailInputSchema.strict(),
    output: customerInstallationRequestDetailResponseSchema,
  },
  listStaffRequests: {
    rpc: "wahaj_list_staff_requests",
    input: listAdministrativeInstallationRequestsInputSchema.strict(),
    output: staffInstallationRequestListResponseSchema,
  },
  getStaffRequest: {
    rpc: "wahaj_get_staff_request",
    input: getAuthorizedInstallationRequestDetailInputSchema.strict(),
    output: staffInstallationRequestDetailResponseSchema,
  },
  getStaffRequestImages: {
    rpc: "wahaj_get_staff_request_images",
    input: getPrivateInstallationRequestImagesInputSchema.strict(),
    output: privateObjectKeysResponseSchema,
  },
  assignRequest: {
    rpc: "wahaj_assign_installation_request",
    input: assignInstallationRequestInputSchema.strict(),
    output: assignmentResponse,
  },
  updateRequestStatus: {
    rpc: "wahaj_update_installation_request_status",
    input: updateInstallationRequestStatusInputSchema.strict(),
    output: statusResponse,
  },
  addInternalNote: {
    rpc: "wahaj_add_internal_installation_note",
    input: addInternalInstallationNoteInputSchema.strict(),
    output: okResponse,
  },
  listUsers: {
    rpc: "wahaj_admin_list_users",
    input: listAdministrativeUsersInputSchema.strict(),
    output: directoryOutput,
  },
  setAccountStatus: {
    rpc: "wahaj_admin_set_account_status",
    input: setUserAccountStatusInputSchema.strict(),
    output: userMutationResponse,
  },
  updateStaffMembership: {
    rpc: "wahaj_admin_update_staff_membership",
    input: strictStaffMembershipInput,
    output: userMutationResponse,
  },
  dashboardStats: {
    rpc: "wahaj_admin_dashboard_stats",
    input: getAdministrativeDashboardStatsInputSchema.strict(),
    output: administrativeDashboardStatsResponseSchema,
  },
  listMyNotifications: {
    rpc: "wahaj_list_my_notifications",
    input: listInstallationNotificationsInputSchema.strict(),
    output: installationNotificationListResponseSchema,
  },
  markMyNotificationRead: {
    rpc: "wahaj_mark_my_notification_read",
    input: markInstallationNotificationReadInputSchema.strict(),
    output: okResponse,
  },
  generateInternalPdf: {
    rpc: "wahaj_admin_generate_internal_pdf",
    input: generateInstallationPdfInputSchema.strict(),
    output: pdfCreatedResponse,
  },
  getInternalPdf: {
    rpc: "wahaj_admin_get_internal_pdf_key",
    input: getInstallationPdfInputSchema.strict(),
    output: privatePdfKeyResponseSchema,
  },
} satisfies Record<string, { rpc: string; input: ZodType; output: ZodType }>;

export type BusinessRpcOperation = keyof typeof operations;
export type BusinessRpcJson =
  null | boolean | number | string | BusinessRpcJson[] | { [key: string]: BusinessRpcJson };
export const requiredBusinessRpcCapabilities = Object.freeze([
  ...Object.values(operations).map(({ rpc }) => rpc),
  "wahaj_get_authorized_private_object_keys",
]);

/** Implement with the request-authenticated Supabase client from server middleware; never a service-role client. */
export interface AuthenticatedBusinessRpcTransport {
  readonly projectRef: string;
  readonly actorId: string;
  rpc(
    name: string,
    args: { p_input?: unknown },
  ): Promise<{ data: unknown; error: { code?: string | null } | null }>;
  createSignedUrl(
    bucket: string,
    objectKey: string,
    expiresInSeconds: number,
  ): Promise<{
    data: { signedUrl?: string | null } | null;
    error: { code?: string | null } | null;
  }>;
}

type VerifiedBusinessRequestContext = {
  userId: string;
  claims: { sub?: string };
  supabase: {
    supabaseUrl: string;
    rpc(
      name: string,
      args: { p_input?: unknown },
    ): PromiseLike<{ data: unknown; error: { code?: string | null } | null }>;
    storage: {
      from(bucket: string): {
        createSignedUrl(
          objectKey: string,
          expiresInSeconds: number,
        ): PromiseLike<{
          data: { signedUrl?: string | null } | null;
          error: { code?: string | null } | null;
        }>;
      };
    };
  };
};

export type BusinessRpcAdapter = {
  discoverCapabilities(): Promise<{ ready: boolean; missing: string[] }>;
  call<K extends BusinessRpcOperation>(operation: K, input: unknown): Promise<BusinessRpcJson>;
};

const liveProjectRef = "nvkyobpixmsxvvakzhxz";
const authenticatedTransportBrand = new WeakSet<object>();

/** Build only inside a server handler after requireSupabaseAuth has verified this request session. */
export function createAuthenticatedBusinessRpcTransport(
  context: VerifiedBusinessRequestContext,
): AuthenticatedBusinessRpcTransport | null {
  if (!z.string().uuid().safeParse(context.userId).success || context.claims.sub !== context.userId)
    return null;
  let url: URL;
  try {
    url = new URL(context.supabase.supabaseUrl);
  } catch {
    return null;
  }
  const projectRef =
    url.hostname === `${liveProjectRef}.supabase.co` && url.protocol === "https:"
      ? liveProjectRef
      : "";
  if (!projectRef) return null;
  const transport: AuthenticatedBusinessRpcTransport = {
    projectRef,
    actorId: context.userId,
    async rpc(name, args) {
      return await context.supabase.rpc(name, args);
    },
    async createSignedUrl(bucket, objectKey, expiresInSeconds) {
      return await context.supabase.storage
        .from(bucket)
        .createSignedUrl(objectKey, expiresInSeconds);
    },
  };
  authenticatedTransportBrand.add(transport);
  return transport;
}

/**
 * Explicitly opt-in, server-only adapter. It calls one atomic RPC per operation because
 * PostgREST cannot hold a transaction open across several HTTP RPC calls.
 */
export function createBusinessRpcAdapter(
  transport: AuthenticatedBusinessRpcTransport | null,
  options: {
    backendApproved: boolean;
    privateStorageOrigin?: string;
    privateAssetAccess?: {
      getRequestImages(actorId: string, requestId: string): Promise<unknown>;
      getPdfObject(actorId: string, deliverableId: string): Promise<unknown>;
    };
  },
): BusinessRpcAdapter {
  let capabilities: Set<string> | null = null;
  const unavailable = () => new BusinessError("STORAGE_UNAVAILABLE");

  return {
    async discoverCapabilities() {
      if (!options.backendApproved || !transport || !isExpectedTransport(transport))
        return { ready: false, missing: [...requiredBusinessRpcCapabilities] };
      try {
        const { data, error } = await transport.rpc("wahaj_business_capabilities", {});
        if (error || !data) return { ready: false, missing: [...requiredBusinessRpcCapabilities] };
        const parsed = capabilitySchema.parse(data);
        capabilities = new Set(parsed.operations);
        const missing = requiredBusinessRpcCapabilities.filter(
          (operation) => !capabilities!.has(operation),
        );
        return { ready: missing.length === 0, missing };
      } catch {
        capabilities = null;
        return { ready: false, missing: [...requiredBusinessRpcCapabilities] };
      }
    },
    async call(operation, input): Promise<BusinessRpcJson> {
      if (
        !options.backendApproved ||
        !transport ||
        !isExpectedTransport(transport) ||
        !capabilities
      )
        throw unavailable();
      const definition = operations[operation];
      if (!capabilities.has(definition.rpc)) throw unavailable();
      let parsedInput: unknown;
      try {
        parsedInput = definition.input.parse(input);
      } catch {
        throw new BusinessError("VALIDATION_ERROR");
      }
      try {
        if (operation === "getStaffRequestImages") {
          if (!options.privateAssetAccess) throw new BusinessError("STORAGE_UNAVAILABLE");
          const keyed = privateObjectKeysResponseSchema.parse(
            await options.privateAssetAccess.getRequestImages(
              transport.actorId,
              (parsedInput as z.infer<typeof getPrivateInstallationRequestImagesInputSchema>)
                .requestId,
            ),
          );
          const images = await signPrivateImages(
            transport,
            keyed.images,
            options.privateStorageOrigin,
          );
          const response = privateInstallationRequestImagesResponseSchema.parse({
            requestId: keyed.requestId,
            images,
          });
          validatePrivateResponseUrls(operation, response, options.privateStorageOrigin);
          return response as BusinessRpcJson;
        }
        if (operation === "getInternalPdf") {
          if (!options.privateAssetAccess) throw new BusinessError("STORAGE_UNAVAILABLE");
          const keyed = privatePdfKeyResponseSchema.parse(
            await options.privateAssetAccess.getPdfObject(
              transport.actorId,
              (parsedInput as z.infer<typeof getInstallationPdfInputSchema>).deliverableId,
            ),
          );
          const signed = await signOnePrivateObject(
            transport,
            keyed.objectKey,
            options.privateStorageOrigin,
          );
          const response = installationPdfDownloadResponseSchema.parse({
            deliverableId: keyed.deliverableId,
            downloadUrl: signed.url,
            expiresAt: signed.expiresAt,
          });
          validatePrivateResponseUrls(operation, response, options.privateStorageOrigin);
          return response as BusinessRpcJson;
        }
        const { data, error } = await transport.rpc(definition.rpc, { p_input: parsedInput });
        if (error) throw mapRpcError(error.code);
        const parsedOutput = definition.output.parse(data);
        if (operation === "getMyRequest" || operation === "getStaffRequest") {
          const detail = parsedOutput as
            | z.infer<typeof customerInstallationRequestDetailResponseSchema>
            | z.infer<typeof staffInstallationRequestDetailResponseSchema>;
          if (!options.privateAssetAccess) throw new BusinessError("STORAGE_UNAVAILABLE");
          const keyed = privateObjectKeysResponseSchema.parse(
            await options.privateAssetAccess.getRequestImages(transport.actorId, detail.requestId),
          );
          if (
            detail.requestId !==
              (parsedInput as z.infer<typeof getAuthorizedInstallationRequestDetailInputSchema>)
                .requestId ||
            detail.requestId !== keyed.requestId ||
            keyed.images.some(
              (image) =>
                !image.objectKey.startsWith("installation-requests/" + detail.requestId + "/"),
            )
          )
            throw new BusinessError("STORAGE_UNAVAILABLE");
          const images = await signPrivateImages(
            transport,
            keyed.images,
            options.privateStorageOrigin,
          );
          const response = {
            ...detail,
            design: {
              ...detail.design,
              images: images.map(({ url, expiresAt }) => ({ url, expiresAt })),
            },
          };
          const checked = definition.output.parse(response);
          validatePrivateResponseUrls(operation, checked, options.privateStorageOrigin);
          return checked as BusinessRpcJson;
        }
        return parsedOutput as BusinessRpcJson;
      } catch (error) {
        if (error instanceof BusinessError) throw error;
        throw unavailable();
      }
    },
  };
}

function validatePrivateResponseUrls(
  operation: BusinessRpcOperation,
  value: unknown,
  expectedOrigin?: string,
): void {
  if (!expectedOrigin) throw new BusinessError("STORAGE_UNAVAILABLE");
  let origin: string;
  try {
    const parsed = new URL(expectedOrigin);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw new Error();
    origin = parsed.origin;
  } catch {
    throw new BusinessError("STORAGE_UNAVAILABLE");
  }
  const now = Date.now();
  const assertUrl = (url: string, expiresAt: string) => {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      throw new BusinessError("INTERNAL");
    }
    const expiry = Date.parse(expiresAt);
    if (
      parsed.protocol !== "https:" ||
      parsed.origin !== origin ||
      parsed.username ||
      parsed.password ||
      !Number.isFinite(expiry) ||
      expiry <= now ||
      expiry > now + 5 * 60_000
    )
      throw new BusinessError("INTERNAL");
  };

  if (operation === "getInternalPdf") {
    const response = value as z.infer<typeof installationPdfDownloadResponseSchema>;
    assertUrl(response.downloadUrl, response.expiresAt);
    return;
  }
  const images =
    operation === "getStaffRequestImages"
      ? (value as z.infer<typeof privateInstallationRequestImagesResponseSchema>).images
      : (value as z.infer<typeof customerInstallationRequestDetailResponseSchema>).design.images;
  for (const image of images) assertUrl(image.url, image.expiresAt);
}

async function signPrivateImages(
  transport: AuthenticatedBusinessRpcTransport,
  images: Array<{ assetId: string; objectKey: string }>,
  expectedOrigin?: string,
): Promise<Array<{ assetId: string; url: string; expiresAt: string }>> {
  const signed: Array<{ assetId: string; url: string; expiresAt: string }> = [];
  for (const image of images) {
    const result = await signOnePrivateObject(transport, image.objectKey, expectedOrigin);
    signed.push({ assetId: image.assetId, url: result.url, expiresAt: result.expiresAt });
  }
  return signed;
}

async function signOnePrivateObject(
  transport: AuthenticatedBusinessRpcTransport,
  objectKey: string,
  expectedOrigin?: string,
): Promise<{ url: string; expiresAt: string }> {
  const validRequestImage = /^installation-requests\/[0-9a-f-]{36}\/[0-2]\.(jpg|png|webp)$/i.test(
    objectKey,
  );
  const validPdf = /^installation-pdfs\/[0-9a-f-]{36}\.pdf$/i.test(objectKey);
  if (!validRequestImage && !validPdf) throw new BusinessError("INTERNAL");
  if (!expectedOrigin) throw new BusinessError("STORAGE_UNAVAILABLE");
  try {
    const { data, error } = await transport.createSignedUrl("installation-private", objectKey, 300);
    if (error || !data?.signedUrl) throw new Error();
    return { url: data.signedUrl, expiresAt: new Date(Date.now() + 300_000).toISOString() };
  } catch {
    throw new BusinessError("STORAGE_UNAVAILABLE");
  }
}

function isExpectedTransport(transport: AuthenticatedBusinessRpcTransport): boolean {
  return authenticatedTransportBrand.has(transport) && transport.projectRef === liveProjectRef;
}

function mapRpcError(code: string | null | undefined): BusinessError {
  switch (code) {
    case "23505":
    case "40001":
      return new BusinessError("CONFLICT");
    case "42501":
      return new BusinessError("FORBIDDEN");
    case "PGRST116":
      return new BusinessError("NOT_FOUND");
    case "PGRST202":
    case "08000":
    case "08003":
    case "08006":
      return new BusinessError("STORAGE_UNAVAILABLE");
    default:
      return new BusinessError("INTERNAL");
  }
}

/** Always-fail-closed default until the current LIVE schema/RPCs are reconciled and approved. */
export const unavailableBusinessRpcAdapter = createBusinessRpcAdapter(null, {
  backendApproved: false,
});
