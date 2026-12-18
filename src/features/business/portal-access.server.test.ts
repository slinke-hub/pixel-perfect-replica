import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AuthContext } from "./business-functions.server";
const actor = "10000000-0000-4000-8000-000000000001";
const member = "20000000-0000-4000-8000-000000000002";
function fakeContext(role: string) {
  const rpc = vi.fn(async (name: string) => {
    const timestamp = "2026-01-01T00:00:00.123456+00:00";
    const data =
      name === "wahaj_actor_role"
        ? role
        : name === "wahaj_business_capabilities"
          ? { schemaVersion: 1, operations: ["wahaj_admin_list_users"] }
          : {
              users: [
                {
                  userId: member,
                  role: "employee",
                  accountStatus: "active",
                  email: "member@example.test",
                  verified: true,
                  displayName: null,
                  createdAt: timestamp,
                  updatedAt: timestamp,
                },
              ],
              nextCursorUserId: null,
            };
    return { data, error: null };
  });
  const context = {
    userId: actor,
    claims: { sub: actor, user_metadata: { role: "administrator" } },
    supabase: { rpc },
  } as unknown as AuthContext;
  return { rpc, context };
}
beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("WAHAJ_BUSINESS_RELEASE", "approved-v1");
  vi.stubEnv("SUPABASE_URL", "https://nvkyobpixmsxvvakzhxz.supabase.co");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});
it.each(["inactive", "customer", "employee"])(
  "rejects admin access for %s despite metadata",
  async (role) => {
    const { authorizedAdapter } = await import("./business-functions.server");
    const { context, rpc } = fakeContext(role);
    await expect(authorizedAdapter(context, ["administrator"])).rejects.toThrow();
    expect(rpc).toHaveBeenCalledTimes(1);
  },
);
it("restricts employee design generation and preserves profile settings", async () => {
  const { requireDesignAccess } = await import("./business-functions.server");
  const { context } = fakeContext("employee");
  await expect(requireDesignAccess(context)).rejects.toThrow();
  await expect(requireDesignAccess(context, true)).resolves.toBeUndefined();
});
it("does not query the business system on an unapproved host", async () => {
  vi.stubEnv("SUPABASE_URL", "https://local.example.test");
  const { authorizedAdapter } = await import("./business-functions.server");
  const { context, rpc } = fakeContext("administrator");
  await expect(authorizedAdapter(context, ["administrator"])).rejects.toThrow();
  expect(rpc).not.toHaveBeenCalled();
});
it("discovers capabilities before reading the directory, accepts the SQL email flag and refuses disabled writes", async () => {
  const { authorizedAdapter } = await import("./business-functions.server");
  const { context, rpc } = fakeContext("administrator");
  const { adapter } = await authorizedAdapter(context, ["administrator"]);
  await expect(adapter.call("listUsers", {})).resolves.toMatchObject({
    users: [{ emailVerified: true, userId: member }],
  });
  await expect(adapter.call("updateStaffMembership", {})).rejects.toThrow();
  expect(rpc.mock.calls.map(([name]) => name)).toEqual([
    "wahaj_actor_role",
    "wahaj_business_capabilities",
    "wahaj_admin_list_users",
  ]);
});
