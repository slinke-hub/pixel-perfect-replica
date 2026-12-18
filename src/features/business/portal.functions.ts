import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { z } from "zod";
import { conceptSchema } from "@/features/events/model";
import * as contract from "@/features/events/installation-contract";
import { resolveAccess, authorizedAdapter, type AuthContext } from "./business-functions.server";
import {
  checkoutInput,
  hostedCheckout,
  invoiceInput,
  invoices,
  quote,
  reportInput,
  salesReport,
  selection,
  verifiedPack,
} from "./commerce";

export const sessionAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const role = await resolveAccess(context);
    return {
      role,
      commerce: role === "customer" && process.env["WAHAJ_COMMERCE_RELEASE"] === "approved-v1",
      installation:
        role === "customer" && process.env["WAHAJ_INSTALLATION_RELEASE"] === "approved-v1",
    };
  });

export const directory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(contract.listAdministrativeUsersInputSchema.strict())
  .handler(async ({ context, data }) => {
    const { adapter } = await authorizedAdapter(context, ["administrator"]);
    const page = contract.administrativeUsersResponseSchema.parse(
      await adapter.call("listUsers", data),
    );
    if (!page.users.some((user) => user.membershipUpdatedAt === undefined)) return page;
    // The original directory RPC returns only profiles.updated_at. Membership edits
    // must use staff_memberships.updated_at, including inactive memberships.
    const result = await context.supabase
      .from("staff_memberships" as never)
      .select("user_id,updated_at")
      .in(
        "user_id",
        page.users.map((user) => user.userId),
      );
    if (result.error) return page;
    const records = z
      .array(
        z.object({ user_id: z.string().uuid(), updated_at: z.string().datetime({ offset: true }) }),
      )
      .parse(result.data);
    const timestamps = new Map(records.map((row) => [row.user_id, row.updated_at]));
    return {
      ...page,
      users: page.users.map((user) => ({
        ...user,
        membershipUpdatedAt: timestamps.get(user.userId) ?? null,
      })),
    };
  });
export const editUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.union([
      contract.setUserAccountStatusInputSchema.strict(),
      contract.updateStaffMembershipInputSchema
        .safeExtend({
          role: z.enum(["administrator", "employee"]),
          expectedUpdatedAt: z.string().datetime({ offset: true }),
        })
        .strict(),
    ]),
  )
  .handler(async ({ context, data }) => {
    const { adapter } = await authorizedAdapter(context, ["administrator"]);
    if (context.userId === data.userId) throw new Error("Self-management is not allowed here");
    await adapter.call(
      "accountStatus" in data ? "setAccountStatus" : "updateStaffMembership",
      data,
    );
    return { ok: true };
  });
export const requests = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(contract.listCustomerInstallationRequestsInputSchema.strict())
  .handler(async ({ context, data }) => {
    const { adapter, role } = await authorizedAdapter(context, [
      "customer",
      "administrator",
      "employee",
    ]);
    if (role === "customer")
      return contract.customerInstallationRequestListResponseSchema.parse(
        await adapter.call("listMyRequests", data),
      );
    const list = contract.staffInstallationRequestListResponseSchema.parse(
      await adapter.call("listStaffRequests", data),
    );
    if (
      role === "employee" &&
      list.items.some((item) => item.assignedEmployeeId !== context.userId)
    )
      throw new Error("Assignment required");
    return list;
  });
export const requestDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(contract.getInstallationRequestInputSchema.strict())
  .handler(async ({ context, data }) => {
    const { adapter, role } = await authorizedAdapter(context, [
      "administrator",
      "employee",
      "customer",
    ]);
    const detail =
      role === "customer"
        ? contract.customerInstallationRequestDetailResponseSchema.parse(
            await adapter.call("getMyRequest", data),
          )
        : contract.staffInstallationRequestDetailResponseSchema.parse(
            await adapter.call("getStaffRequest", data),
          );
    if (
      detail.requestId !== data.requestId ||
      (role === "employee" &&
        (!("assignedEmployeeId" in detail) || detail.assignedEmployeeId !== context.userId))
    )
      throw new Error("Access denied");
    const concept = conceptSchema
      .omit({ image: true })
      .safeParse(detail.design.snapshot["concept"]);
    return {
      event: detail.event,
      contact: detail.contact,
      history: detail.customerHistory,
      images: detail.design.images,
      items: concept.success ? concept.data.items.map((item) => item.name) : [],
    };
  });

export const changeRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(
    z.union([
      contract.assignInstallationRequestInputSchema.strict(),
      contract.updateInstallationRequestStatusInputSchema.strict(),
    ]),
  )
  .handler(async ({ context, data }) => {
    const assign = "employeeId" in data;
    const { adapter } = await authorizedAdapter(
      context,
      assign ? ["administrator"] : ["customer", "administrator", "employee"],
    );
    await adapter.call(assign ? "assignRequest" : "updateRequestStatus", data);
    return { ok: true };
  });
export const submitRequest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(contract.submitInstallationRequestInputSchema)
  .handler(async ({ context, data }) => {
    const { adapter, missing } = await authorizedAdapter(context, ["customer"]);
    if (
      missing.includes("wahaj_submit_installation_request") ||
      process.env["WAHAJ_INSTALLATION_RELEASE"] !== "approved-v1"
    )
      throw new Error("Installation unavailable");
    // Only the staging worker can copy validated, owner-checked private media.
    const staged = await context.supabase.functions.invoke("wahaj-stage-installation", {
      body: {
        projectId: data.projectId,
        conceptIndex: data.conceptIndex,
        submissionKey: data.submissionKey,
      },
    });
    if (staged.error || staged.data?.ready !== true) throw new Error("Installation unavailable");
    return contract.installationRequestResponseSchema.parse(
      await adapter.call("submitInstallationRequest", data),
    );
  });
export const pipeline = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(contract.getAdministrativeDashboardStatsInputSchema.strict())
  .handler(async ({ context, data }) => {
    const { adapter } = await authorizedAdapter(context, ["administrator"]);
    return contract.administrativeDashboardStatsResponseSchema.parse(
      await adapter.call("dashboardStats", data),
    );
  });

export const invoiceHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) =>
    invoices.parse(await commerceRead(context, "wahaj_my_invoices", {})),
  );
export const getQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(selection)
  .handler(async ({ context, data }) =>
    quote.parse(await commerceRead(context, "wahaj_diy_quote", data)),
  );
export const startCheckout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(checkoutInput)
  .handler(async ({ context, data }) => {
    const current = quote.parse(
      await commerceRead(context, "wahaj_diy_quote", {
        projectId: data.projectId,
        conceptIndex: data.conceptIndex,
      }),
    );
    if (
      current.status !== "available" ||
      current.quoteId !== data.quoteId ||
      !process.env["WAHAJ_CHECKOUT_ORIGIN"]
    )
      throw new Error("Quote unavailable");
    const result = await context.supabase.functions.invoke("wahaj-diy-checkout", { body: data });
    if (result.error) throw new Error("Checkout unavailable");
    return hostedCheckout(result.data?.url, process.env["WAHAJ_CHECKOUT_ORIGIN"]);
  });
export const paidPack = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(invoiceInput)
  .handler(async ({ context, data }) => {
    const pack = verifiedPack(
      await commerceRead(context, "wahaj_paid_diy_pack", data),
      context.userId,
      data.invoiceId,
    );
    const images = await Promise.all(
      pack.images.map(async (path) => {
        const signed = await context.supabase.storage
          .from("diy-purchases")
          .createSignedUrl(path, 120);
        if (signed.error || !signed.data?.signedUrl) throw new Error("Image unavailable");
        return signed.data.signedUrl;
      }),
    );
    return { images, concept: pack.concept, currency: pack.currency };
  });
export const report = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(reportInput)
  .handler(async ({ context, data }) =>
    salesReport.parse(await commerceRead(context, "wahaj_admin_sales_marketing", data)),
  );

async function commerceRead(
  context: AuthContext,
  name:
    "wahaj_my_invoices" | "wahaj_diy_quote" | "wahaj_paid_diy_pack" | "wahaj_admin_sales_marketing",
  input: unknown,
) {
  const role = await resolveAccess(context);
  if (
    process.env["WAHAJ_COMMERCE_RELEASE"] !== "approved-v1" ||
    role !== (name === "wahaj_admin_sales_marketing" ? "administrator" : "customer")
  )
    throw new Error("Commerce unavailable");
  const { data, error } = await context.supabase.rpc(name as never, { p_input: input } as never);
  if (error) throw new Error("Commerce unavailable");
  return data as unknown;
}
