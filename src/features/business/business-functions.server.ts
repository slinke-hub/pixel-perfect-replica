import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { applicationRoleSchema } from "@/features/events/installation-contract";
import {
  createAuthenticatedBusinessRpcTransport,
  createBusinessRpcAdapter,
  unavailableBusinessRpcAdapter,
} from "./business-rpc-adapter.server";
import { BusinessError } from "./business-service";

/**
 * Deployment is intentionally disabled until the LIVE schema is reconciled,
 * separately approved, migrated, and negative authorization tests pass.
 * Only a server-side release flag on the reviewed backend enables access.
 */
export const businessBackendDeploymentApproved =
  process.env["WAHAJ_BUSINESS_RELEASE"] === "approved-v1" &&
  process.env["SUPABASE_URL"] === "https://nvkyobpixmsxvvakzhxz.supabase.co";

export type AuthContext = {
  userId: string;
  claims: { sub?: string };
  supabase: SupabaseClient<Database>;
};

function createPrivateAssetAccess() {
  const supabaseUrl = process.env["SUPABASE_URL"];
  const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  if (!supabaseUrl || !serviceRoleKey || !businessBackendDeploymentApproved) return undefined;

  const serviceClient = createClient<Database>(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const rpc = serviceClient.rpc.bind(serviceClient) as unknown as (
    name: string,
    args: { p_input: unknown },
  ) => Promise<{ data: unknown; error: { code?: string | null } | null }>;

  return {
    async getRequestImages(actorId: string, requestId: string) {
      const { data, error } = await rpc("wahaj_get_authorized_private_object_keys", {
        p_input: { actorId, requestId },
      });
      if (error || !data) throw new BusinessError("STORAGE_UNAVAILABLE");
      return data;
    },
    async getPdfObject(actorId: string, deliverableId: string) {
      const { data, error } = await rpc("wahaj_admin_get_internal_pdf_key", {
        p_input: { actorId, deliverableId },
      });
      if (error || !data) throw new BusinessError("STORAGE_UNAVAILABLE");
      return data;
    },
  };
}

function adapterFor(context: AuthContext) {
  if (!businessBackendDeploymentApproved) return unavailableBusinessRpcAdapter;
  const supabaseUrl = process.env["SUPABASE_URL"];
  if (!supabaseUrl) return unavailableBusinessRpcAdapter;
  const requestRpc = context.supabase.rpc.bind(context.supabase) as unknown as (
    name: string,
    args: { p_input?: unknown },
  ) => Promise<{ data: unknown; error: { code?: string | null } | null }>;
  const transport = createAuthenticatedBusinessRpcTransport({
    userId: context.userId,
    claims: context.claims,
    supabase: {
      supabaseUrl,
      async rpc(name, args) {
        const result = await requestRpc(name, args);
        return { data: result.data, error: result.error };
      },
      storage: {
        from(bucket) {
          return {
            async createSignedUrl(objectKey, expiresInSeconds) {
              const result = await context.supabase.storage
                .from(bucket)
                .createSignedUrl(objectKey, expiresInSeconds);
              return { data: result.data, error: result.error ? { code: null } : null };
            },
          };
        },
      },
    },
  });
  let storageOrigin: string | undefined;
  try {
    storageOrigin = new URL(supabaseUrl).origin;
  } catch {
    storageOrigin = undefined;
  }
  const privateAssetAccess = createPrivateAssetAccess();
  return createBusinessRpcAdapter(transport, {
    backendApproved: businessBackendDeploymentApproved,
    ...(storageOrigin ? { privateStorageOrigin: storageOrigin } : {}),
    ...(privateAssetAccess ? { privateAssetAccess } : {}),
  });
}

export async function resolveAccess(context: AuthContext) {
  if (
    !businessBackendDeploymentApproved ||
    !context.userId ||
    context.claims.sub !== context.userId
  )
    return null;
  const { data, error } = await context.supabase.rpc("wahaj_actor_role" as never);
  if (error) throw new Error("Unable to verify access");
  if (String(data) === "inactive") return "inactive" as const;
  return applicationRoleSchema.parse(data);
}

export async function authorizedAdapter(context: AuthContext, roles: readonly string[]) {
  const role = await resolveAccess(context);
  if (!role || role === "inactive" || !roles.includes(role)) throw new Error("Access denied");
  const adapter = adapterFor(context);
  const { missing } = await adapter.discoverCapabilities();
  return { adapter, role, missing };
}

export async function requireDesignAccess(context: AuthContext, profileOnly = false) {
  if (!businessBackendDeploymentApproved) return;
  const role = await resolveAccess(context);
  if (!role || role === "inactive" || (!profileOnly && role === "employee"))
    throw new Error("Access denied");
}
