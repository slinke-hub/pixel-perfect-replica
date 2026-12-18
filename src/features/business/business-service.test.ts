import { describe, expect, it } from "vitest";
import {
  BusinessError,
  createBusinessService,
  resolveBusinessActor,
  unavailableBusinessRepository,
  type BusinessActor,
  type BusinessRepository,
  type BusinessRequest,
  type BusinessTransaction,
  type BusinessUser,
} from "./business-service";

const customerId = "11111111-1111-4111-8111-111111111111";
const otherCustomerId = "22222222-2222-4222-8222-222222222222";
const employeeId = "33333333-3333-4333-8333-333333333333";
const adminId = "44444444-4444-4444-8444-444444444444";
const projectId = "55555555-5555-4555-8555-555555555555";
const requestId = "66666666-6666-4666-8666-666666666666";
const submissionKey = "77777777-7777-4777-8777-777777777777";
const at = "2026-11-30T10:00:00.000Z";

async function trustedActor(
  userId: string,
  role: BusinessActor["role"],
  accountStatus: BusinessActor["accountStatus"],
) {
  return resolveBusinessActor(userId, {
    async loadActorRecord(id) {
      return {
        userId: id,
        accountStatus,
        staffRole: role === "customer" ? null : role,
        staffActive: role !== "customer",
      };
    },
  });
}

const customer = (await trustedActor(customerId, "customer", "active"))!;
const admin = (await trustedActor(adminId, "administrator", "active"))!;
const employee = (await trustedActor(employeeId, "employee", "active"))!;
const payload = {
  projectId,
  conceptIndex: 0,
  submissionKey,
  name: "Customer Name",
  phone: "+966555555555",
  email: "customer@example.test",
  location: "Riyadh",
};

function makeRequest(overrides: Partial<BusinessRequest> = {}): BusinessRequest {
  return {
    requestId,
    customerId,
    projectId,
    submissionKey,
    payload,
    status: "new",
    assignedEmployeeId: null,
    updatedAt: at,
    createdAt: at,
    version: 1,
    designSnapshot: { title: "Test design" },
    ...overrides,
  };
}

function fixture(overrides: Partial<BusinessRepository> = {}, initialRequest = makeRequest()) {
  let current = initialRequest;
  const users = new Map<string, BusinessUser>([
    [
      customerId,
      {
        userId: customerId,
        verified: true,
        accountStatus: "active",
        role: "customer",
        updatedAt: at,
      },
    ],
    [
      adminId,
      {
        userId: adminId,
        verified: true,
        accountStatus: "active",
        role: "administrator",
        updatedAt: at,
      },
    ],
  ]);
  const events: Array<{ customerVisible: boolean; message: string | null }> = [];
  const tx: BusinessTransaction = {
    async lockSubmissionKey() {},
    async lockAdministratorSet() {},
    async findBySubmissionKey(owner, key) {
      return current.customerId === owner && current.submissionKey === key ? current : null;
    },
    async verifyOwnedProjectSnapshot(owner, project, concept) {
      return owner === customerId && project === projectId && concept === 0
        ? { title: "Test design" }
        : null;
    },
    async insertRequest(input) {
      current = { ...input, requestId, version: 1 };
      return current;
    },
    async getRequest(id) {
      return id === current.requestId ? current : null;
    },
    async appendEvent(event) {
      events.push(event);
    },
    async appendAdministrativeAudit() {},
    async notifyRequestParticipants() {},
    async listRequests() {
      return [current];
    },
    async replaceAssignment(id, assigned, expected) {
      if (id !== current.requestId || expected !== current.version) return null;
      current = {
        ...current,
        assignedEmployeeId: assigned,
        status: "assigned",
        version: current.version + 1,
        updatedAt: "2026-11-30T10:01:00.000Z",
      };
      return current;
    },
    async replaceStatus(id, status, expected) {
      if (id !== current.requestId || expected !== current.version) return null;
      current = {
        ...current,
        status,
        version: current.version + 1,
        updatedAt: "2026-11-30T10:02:00.000Z",
      };
      return current;
    },
    async isVerifiedActiveEmployee(id) {
      return id === employeeId;
    },
    async getUser(id) {
      return users.get(id) ?? null;
    },
    async updateAccountStatus(id, status) {
      const user = users.get(id);
      if (!user) return null;
      const updated = { ...user, accountStatus: status, updatedAt: "2026-11-30T10:03:00.000Z" };
      users.set(id, updated);
      return updated;
    },
    async updateMembership(id, role, active) {
      const user = users.get(id);
      if (!user) return null;
      const updated: BusinessUser = { ...user, role: active ? (role ?? "customer") : "customer" };
      users.set(id, updated);
      return updated;
    },
    async countActiveAdministrators() {
      return [...users.values()].filter(
        (user) => user.role === "administrator" && user.accountStatus === "active",
      ).length;
    },
    async appendInternalNote(id, author, note) {
      events.push({ customerVisible: false, message: `${id}:${author}:${note}` });
    },
    async getCustomerEvents() {
      return events.map((event) => ({
        ...event,
        requestId,
        actorId: adminId,
        kind: "internal_note" as const,
        createdAt: at,
        fromStatus: null,
        toStatus: null,
      }));
    },
    async getInternalDocument(id) {
      return id === requestId ? { id } : null;
    },
  };
  const repository = {
    async transaction(run) {
      return run(tx);
    },
    async listCustomerRequests(owner) {
      return owner === customerId ? [current] : [];
    },
    async readRequest(id) {
      return id === current.requestId ? current : null;
    },
    async readEvents() {
      return events.map((event) => ({
        ...event,
        requestId,
        actorId: adminId,
        kind: "internal_note" as const,
        createdAt: at,
        fromStatus: null,
        toStatus: null,
      }));
    },
    async listUsers() {
      return {
        users: [
          {
            userId: customerId,
            email: "customer@example.test",
            displayName: "Customer",
            accountStatus: "active",
            role: "customer",
            emailVerified: true,
            createdAt: at,
            updatedAt: at,
          },
        ],
        nextCursorUserId: null,
      };
    },
    async getAuthorizedPdf(id) {
      return id === requestId
        ? {
            deliverableId: id,
            downloadUrl: "https://files.example.test/private.pdf",
            expiresAt: new Date(Date.now() + 4 * 60_000).toISOString(),
          }
        : null;
    },
    async getAuthorizedPrivateImages(id) {
      return { requestId: id, images: [] };
    },
    async listOwnNotifications() {
      return { items: [] };
    },
    async markOwnNotificationRead() {
      return true;
    },
    async persistPdf(id) {
      return { deliverableId: id, createdAt: at };
    },
    async getUserFacingDetails() {
      return {
        requestId,
        status: "new",
        createdAt: at,
        updatedAt: at,
        contact: {
          name: "Customer Name",
          phone: "+966555555555",
          email: "customer@example.test",
          location: "Riyadh",
        },
        event: {
          company: null,
          eventDate: null,
          venue: null,
          estimatedBudget: null,
          preferredContact: null,
          notes: null,
        },
        design: { title: "Design", snapshot: {}, images: [] },
        customerHistory: [],
      };
    },
    async getStaffFacingDetails() {
      return {
        requestId,
        status: "new",
        createdAt: at,
        updatedAt: at,
        contact: {
          name: "Customer Name",
          phone: "+966555555555",
          email: "customer@example.test",
          location: "Riyadh",
        },
        event: {
          company: null,
          eventDate: null,
          venue: null,
          estimatedBudget: null,
          preferredContact: null,
          notes: null,
        },
        design: { title: "Design", snapshot: {}, images: [] },
        customerHistory: [],
        customer: { userId: customerId, name: "Customer Name", email: "customer@example.test" },
        assignedEmployeeId: null,
        staffHistory: [],
        internalNotes: [],
      };
    },
    async aggregateDashboard() {
      return { customers: 1 };
    },
    ...overrides,
  } as BusinessRepository;
  return {
    service: createBusinessService(repository, {
      privateStorageOrigin: "https://files.example.test",
    }),
    getRequest: () => current,
    users,
    events,
  };
}

async function expectCode(operation: Promise<unknown>, code: BusinessError["code"]) {
  await expect(operation).rejects.toMatchObject({ code });
}

describe("business service authorization and persistence boundaries", () => {
  it("derives role and account status from the authenticated user record", async () => {
    const resolved = await resolveBusinessActor(adminId, {
      async loadActorRecord(userId) {
        return { userId, accountStatus: "active", staffRole: "administrator", staffActive: true };
      },
    });
    expect(resolved).toEqual(admin);
    const mismatch = await resolveBusinessActor(adminId, {
      async loadActorRecord() {
        return {
          userId: customerId,
          accountStatus: "active",
          staffRole: "administrator",
          staffActive: true,
        };
      },
    });
    expect(mismatch).toBeNull();
  });

  it("rejects unauthenticated and suspended actors", async () => {
    const { service } = fixture();
    await expectCode(service.listMyRequests(null, 20), "UNAUTHENTICATED");
    await expectCode(
      service.listMyRequests({ ...customer, accountStatus: "suspended" }, 20),
      "FORBIDDEN",
    );
  });

  it("does not allow customers to invoke staff management", async () => {
    const { service } = fixture();
    await expectCode(service.listAdministrativeUsers(customer, { limit: 20 }), "FORBIDDEN");
    await expectCode(service.administratorDashboard(customer), "FORBIDDEN");
  });

  it("returns only the strict administrative user projection to administrators", async () => {
    const { service } = fixture();
    await expect(service.listAdministrativeUsers(admin, { limit: 25 })).resolves.toMatchObject({
      users: [{ userId: customerId, emailVerified: true }],
      nextCursorUserId: null,
    });
  });

  it("hides another customer's detail as NOT_FOUND", async () => {
    const { service } = fixture();
    await expectCode(
      service.getMyRequestDetail({ ...customer, userId: otherCustomerId }, requestId),
      "NOT_FOUND",
    );
  });

  it("limits staff detail to an assigned employee or administrator", async () => {
    const { service } = fixture();
    await expectCode(service.getStaffRequestDetail(employee, requestId), "NOT_FOUND");
    expect(await service.getStaffRequestDetail(admin, requestId)).toMatchObject({
      requestId,
      customer: { userId: customerId },
      internalNotes: [],
    });
  });

  it("creates a snapshot only for a server-verified owned design", async () => {
    const { service, getRequest } = fixture();
    const result = await service.submitInstallationRequest(customer, payload);
    expect(result).toMatchObject({ requestId, status: "new" });
    expect(getRequest().designSnapshot).toEqual({ title: "Test design" });
    const otherFixture = fixture();
    await expectCode(
      otherFixture.service.submitInstallationRequest(customer, {
        ...payload,
        projectId: otherCustomerId,
        submissionKey: "88888888-8888-4888-8888-888888888888",
      }),
      "NOT_FOUND",
    );
  });

  it("returns the existing submission for identical idempotency payloads", async () => {
    const { service } = fixture();
    await service.submitInstallationRequest(customer, payload);
    const duplicate = await service.submitInstallationRequest(customer, payload);
    expect(duplicate.requestId).toBe(requestId);
  });

  it("rejects a conflicting payload for a reused submission key", async () => {
    const { service } = fixture({}, makeRequest({ payload }));
    await expectCode(
      service.submitInstallationRequest(customer, { ...payload, location: "Jeddah" }),
      "CONFLICT",
    );
  });

  it("requires administrator assignment to a verified active employee", async () => {
    const { service } = fixture();
    await expectCode(
      service.assignRequest(customer, { requestId, employeeId, reason: "Assign" }),
      "FORBIDDEN",
    );
    await expectCode(
      service.assignRequest(admin, { requestId, employeeId: otherCustomerId, reason: "Assign" }),
      "VALIDATION_ERROR",
    );
    await expect(
      service.assignRequest(admin, { requestId, employeeId, reason: "Assign" }),
    ).resolves.toMatchObject({ assignedEmployeeId: employeeId, status: "assigned" });
  });

  it("enforces status transitions, assignment and optimistic versions", async () => {
    const { service } = fixture();
    await expectCode(
      service.changeRequestStatus(employee, {
        requestId,
        status: "contacted",
        expectedUpdatedAt: at,
      }),
      "FORBIDDEN",
    );
    await expectCode(
      service.changeRequestStatus(admin, { requestId, status: "completed", expectedUpdatedAt: at }),
      "FORBIDDEN",
    );
    await expectCode(
      service.changeRequestStatus(admin, {
        requestId,
        status: "assigned",
        expectedUpdatedAt: "2026-11-29T10:00:00.000Z",
      }),
      "CONFLICT",
    );
    await expect(
      service.changeRequestStatus(admin, { requestId, status: "assigned", expectedUpdatedAt: at }),
    ).resolves.toMatchObject({ status: "assigned" });
  });

  it("does not expose internal history to customer details", async () => {
    const { service } = fixture({
      async readEvents() {
        return [
          {
            requestId,
            actorId: adminId,
            kind: "status_changed",
            customerVisible: true,
            message: "Update",
            createdAt: at,
          },
          {
            requestId,
            actorId: adminId,
            kind: "internal_note",
            customerVisible: false,
            message: "Private",
            createdAt: at,
            fromStatus: null,
            toStatus: null,
          },
        ];
      },
    });
    const result = (await service.getMyRequestDetail(customer, requestId)) as {
      customerHistory: Array<{ message: string | null }>;
    };
    expect(result.customerHistory.map((event) => event.message)).toEqual(["Update"]);
  });

  it("protects the last active administrator from suspension and demotion", async () => {
    const { service } = fixture();
    await expectCode(
      service.changeAccountStatus(admin, {
        userId: adminId,
        accountStatus: "suspended",
        reason: "test",
        expectedUpdatedAt: at,
      }),
      "CONFLICT",
    );
    await expectCode(
      service.changeStaffMembership(admin, {
        userId: adminId,
        role: "employee",
        active: true,
        reason: "test",
        expectedUpdatedAt: at,
      }),
      "CONFLICT",
    );
  });

  it("rejects unverified user membership provisioning", async () => {
    const { service } = fixture();
    await expectCode(
      service.changeStaffMembership(admin, {
        userId: otherCustomerId,
        role: "employee",
        active: true,
        reason: "test",
      }),
      "NOT_FOUND",
    );
  });

  it("provisions an employee only by upgrading an existing verified account", async () => {
    const { service } = fixture();
    await expect(
      service.provisionEmployee(admin, { userId: customerId, reason: "Staff onboarding" }),
    ).resolves.toMatchObject({
      userId: customerId,
      role: "employee",
    });
  });

  it("allows only administrators to access internal PDFs", async () => {
    const { service } = fixture();
    await expectCode(service.generateInternalPdf(employee, { requestId }), "FORBIDDEN");
    await expectCode(service.getInternalPdf(customer, { deliverableId: requestId }), "FORBIDDEN");
    await expect(service.generateInternalPdf(admin, { requestId })).resolves.toEqual({
      deliverableId: requestId,
      createdAt: at,
    });
  });

  it("rejects private image URLs outside the configured storage origin", async () => {
    const { service } = fixture({
      async getAuthorizedPrivateImages() {
        return {
          requestId,
          images: [
            {
              assetId: projectId,
              url: "https://attacker.example/private",
              expiresAt: new Date(Date.now() + 60_000).toISOString(),
            },
          ],
        };
      },
    });
    await expectCode(service.getPrivateRequestImages(admin, requestId), "INTERNAL");
  });

  it("fails closed when no database adapter is configured", async () => {
    const service = createBusinessService(unavailableBusinessRepository);
    await expectCode(service.listMyRequests(customer, 10), "STORAGE_UNAVAILABLE");
  });

  it("maps adapter diagnostics to a secret-safe public error", async () => {
    const service = createBusinessService({
      async transaction() {
        throw new Error("duplicate email=user@private.test password=secret");
      },
      async listCustomerRequests() {
        throw new Error("private path /bucket/user/object");
      },
      async readRequest() {
        return null;
      },
      async readEvents() {
        return [];
      },
      async listUsers() {
        return [];
      },
      async getAuthorizedPdf() {
        return null;
      },
      async persistPdf() {
        throw new Error("database details");
      },
      async getAuthorizedPrivateImages() {
        return { requestId, images: [] };
      },
      async listOwnNotifications() {
        return { items: [], nextCursor: null };
      },
      async markOwnNotificationRead() {
        return false;
      },
      async getUserFacingDetails() {
        return {};
      },
      async getStaffFacingDetails() {
        return null;
      },
      async aggregateDashboard() {
        return {};
      },
    });
    const error = await service
      .submitInstallationRequest(customer, payload)
      .catch((reason: unknown) => reason);
    expect(error).toMatchObject({ code: "STORAGE_UNAVAILABLE", message: "STORAGE_UNAVAILABLE" });
    expect(String(error)).not.toContain("private.test");
    expect(String(error)).not.toContain("secret");
  });
});
