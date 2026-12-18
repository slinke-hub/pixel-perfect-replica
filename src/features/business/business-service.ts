import {
  canAccessInternalInstallationPdf,
  canAccessInstallationRequest,
  canTransitionInstallationRequestStatus,
  listAdministrativeInstallationRequestsInputSchema,
  listCustomerInstallationRequestsInputSchema,
  sameInstallationSubmissionPayload,
  submitInstallationRequestInputSchema,
  updateInstallationRequestStatusInputSchema,
  assignInstallationRequestInputSchema,
  addInternalInstallationNoteInputSchema,
  setUserAccountStatusInputSchema,
  updateStaffMembershipInputSchema,
  installationRequestStatusSchema,
  customerInstallationRequestDetailResponseSchema,
  staffInstallationRequestDetailResponseSchema,
  privateInstallationRequestImagesResponseSchema,
  installationNotificationListResponseSchema,
  generateInstallationPdfInputSchema,
  getInstallationPdfInputSchema,
  installationPdfDownloadResponseSchema,
  getAdministrativeDashboardStatsInputSchema,
  listInstallationNotificationsInputSchema,
  markInstallationNotificationReadInputSchema,
  listAdministrativeUsersInputSchema,
  administrativeUsersResponseSchema,
  type InstallationRequestStatus,
} from "@/features/events/installation-contract";
import { z } from "zod";

const uuid = z.string().uuid();
const trustedBusinessActor: unique symbol = Symbol("trustedBusinessActor");

export type BusinessRole = "customer" | "employee" | "administrator";
export type BusinessActor = Readonly<{
  userId: string;
  role: BusinessRole;
  accountStatus: "active" | "suspended" | "disabled";
  [trustedBusinessActor]: true;
}>;

export interface BusinessActorRecordSource {
  /** Resolve only by the user ID supplied by verified server auth middleware. */
  loadActorRecord(userId: string): Promise<{
    userId: string;
    accountStatus: BusinessActor["accountStatus"];
    staffRole: "administrator" | "employee" | null;
    staffActive: boolean;
  } | null>;
}

/** Never accept role/status from request JSON; this binds them to authenticated session identity. */
export async function resolveBusinessActor(
  authenticatedUserId: string | null,
  source: BusinessActorRecordSource,
): Promise<BusinessActor | null> {
  if (!authenticatedUserId) return null;
  const record = await adapterCall(() => source.loadActorRecord(authenticatedUserId));
  if (!record || record.userId !== authenticatedUserId) return null;
  const role = record.staffActive && record.staffRole ? record.staffRole : "customer";
  return Object.freeze({
    userId: authenticatedUserId,
    accountStatus: record.accountStatus,
    role,
    [trustedBusinessActor]: true as const,
  });
}

export const unavailableBusinessActorSource: BusinessActorRecordSource = {
  async loadActorRecord() {
    throw new BusinessError("STORAGE_UNAVAILABLE");
  },
};

export type BusinessErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_ERROR"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "STORAGE_UNAVAILABLE"
  | "INTERNAL";

export class BusinessError extends Error {
  constructor(readonly code: BusinessErrorCode) {
    super(code);
    this.name = "BusinessError";
  }
}

export type BusinessRequest = {
  requestId: string;
  customerId: string;
  projectId: string;
  submissionKey: string;
  payload: z.infer<typeof submitInstallationRequestInputSchema>;
  status: InstallationRequestStatus;
  assignedEmployeeId: string | null;
  updatedAt: string;
  createdAt: string;
  version: number;
  designSnapshot: Readonly<Record<string, unknown>>;
};

export type BusinessUser = {
  userId: string;
  email?: string;
  displayName?: string | null;
  verified: boolean;
  accountStatus: "active" | "suspended" | "disabled";
  role: BusinessRole;
  updatedAt: string;
};

export type BusinessEvent = {
  requestId: string;
  actorId: string;
  kind: "submitted" | "assigned" | "reassigned" | "status_changed" | "internal_note";
  customerVisible: boolean;
  message: string | null;
  createdAt: string;
  fromStatus?: InstallationRequestStatus | null;
  toStatus?: InstallationRequestStatus | null;
  fromAssigneeId?: string | null;
  toAssigneeId?: string | null;
};

/** Implemented only by a trusted server persistence adapter. Methods run within one DB transaction. */
export interface BusinessTransaction {
  /** Must serialize same-customer submission retries before checking idempotency. */
  lockSubmissionKey(customerId: string, key: string): Promise<void>;
  /** Must serialize membership/account changes that could remove an active administrator. */
  lockAdministratorSet(): Promise<void>;
  findBySubmissionKey(customerId: string, key: string): Promise<BusinessRequest | null>;
  /** Re-read owned project/concept from the database and stage private copies of its images. */
  verifyOwnedProjectSnapshot(
    customerId: string,
    projectId: string,
    conceptIndex: number,
  ): Promise<Readonly<Record<string, unknown>> | null>;
  insertRequest(request: Omit<BusinessRequest, "requestId" | "version">): Promise<BusinessRequest>;
  getRequest(requestId: string): Promise<BusinessRequest | null>;
  appendEvent(event: Omit<BusinessEvent, "createdAt">): Promise<void>;
  appendAdministrativeAudit(input: {
    actorId: string;
    action: string;
    subjectId: string;
    reason: string;
  }): Promise<void>;
  notifyRequestParticipants(
    requestId: string,
    kind: "request_submitted" | "request_assigned" | "status_changed",
  ): Promise<void>;
  listRequests(filter: {
    customerId?: string;
    assignedEmployeeId?: string;
    requestId?: string;
    status?: InstallationRequestStatus;
    customerFilterId?: string;
    assignedFilterId?: string;
    limit?: number;
    cursor?: { createdAt: string; requestId: string };
  }): Promise<BusinessRequest[]>;
  /** Atomically assign/reassign and promote `new` to `assigned` under version check. */
  replaceAssignment(
    requestId: string,
    employeeId: string,
    expectedVersion: number,
  ): Promise<BusinessRequest | null>;
  replaceStatus(
    requestId: string,
    status: InstallationRequestStatus,
    expectedVersion: number,
  ): Promise<BusinessRequest | null>;
  isVerifiedActiveEmployee(userId: string): Promise<boolean>;
  getUser(userId: string): Promise<BusinessUser | null>;
  updateAccountStatus(
    userId: string,
    status: "active" | "suspended",
    expectedUpdatedAt: string,
  ): Promise<BusinessUser | null>;
  updateMembership(
    userId: string,
    role: "administrator" | "employee" | null,
    active: boolean,
    expectedUpdatedAt?: string,
  ): Promise<BusinessUser | null>;
  countActiveAdministrators(): Promise<number>;
  appendInternalNote(requestId: string, actorId: string, note: string): Promise<void>;
  getCustomerEvents(requestId: string): Promise<BusinessEvent[]>;
  getInternalDocument(requestId: string): Promise<unknown | null>;
}

export interface BusinessRepository {
  transaction<T>(run: (tx: BusinessTransaction) => Promise<T>): Promise<T>;
  listCustomerRequests(
    customerId: string,
    limit: number,
    cursor?: { createdAt: string; requestId: string },
  ): Promise<BusinessRequest[]>;
  readRequest(requestId: string): Promise<BusinessRequest | null>;
  readEvents(requestId: string): Promise<BusinessEvent[]>;
  listUsers(input: z.infer<typeof listAdministrativeUsersInputSchema>): Promise<unknown>;
  getAuthorizedPdf(deliverableId: string): Promise<unknown | null>;
  persistPdf(requestId: string, actorId: string): Promise<unknown>;
  getAuthorizedPrivateImages(requestId: string): Promise<unknown>;
  listOwnNotifications(
    userId: string,
    input: z.infer<typeof listInstallationNotificationsInputSchema>,
  ): Promise<unknown>;
  markOwnNotificationRead(userId: string, notificationId: string): Promise<boolean>;
  getUserFacingDetails(request: BusinessRequest): Promise<Readonly<Record<string, unknown>>>;
  getStaffFacingDetails(
    request: BusinessRequest,
  ): Promise<Readonly<Record<string, unknown>> | null>;
  aggregateDashboard(
    input?: z.infer<typeof getAdministrativeDashboardStatsInputSchema>,
  ): Promise<Readonly<Record<string, number>>>;
}

function immutableSnapshot(value: Readonly<Record<string, unknown>>) {
  const clone = structuredClone(value) as Record<string, unknown>;
  const freeze = (item: unknown): unknown => {
    if (item && typeof item === "object") {
      Object.freeze(item);
      Object.values(item).forEach(freeze);
    }
    return item;
  };
  return freeze(clone) as Readonly<Record<string, unknown>>;
}

function assertPrivateUrl(value: string, expectedOrigin: string | undefined) {
  if (!expectedOrigin) throw new BusinessError("STORAGE_UNAVAILABLE");
  try {
    const actual = new URL(value);
    const expected = new URL(expectedOrigin);
    if (
      expected.protocol !== "https:" ||
      actual.protocol !== "https:" ||
      actual.origin !== expected.origin ||
      actual.username ||
      actual.password
    ) {
      throw new BusinessError("INTERNAL");
    }
  } catch (error) {
    if (error instanceof BusinessError) throw error;
    throw new BusinessError("INTERNAL");
  }
}

export type BusinessService = ReturnType<typeof createBusinessService>;

function requireActiveActor(actor: BusinessActor | null): asserts actor is BusinessActor {
  if (!actor) throw new BusinessError("UNAUTHENTICATED");
  if (actor.accountStatus !== "active") throw new BusinessError("FORBIDDEN");
}

function requireRole(actor: BusinessActor, ...roles: BusinessRole[]) {
  if (!roles.includes(actor.role)) throw new BusinessError("FORBIDDEN");
}

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new BusinessError("VALIDATION_ERROR");
  return result.data;
}

async function adapterCall<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof BusinessError) throw error;
    // Driver messages may contain SQL, user values, keys, or private paths.
    throw new BusinessError("STORAGE_UNAVAILABLE");
  }
}

function protectRepository(repository: BusinessRepository): BusinessRepository {
  const protectTransaction = (transaction: BusinessTransaction): BusinessTransaction =>
    new Proxy(transaction, {
      get(target, property, receiver) {
        const value = Reflect.get(target, property, receiver) as unknown;
        if (typeof value !== "function") return value;
        return (...args: unknown[]) =>
          adapterCall(() => value.apply(target, args) as Promise<unknown>);
      },
    });

  return new Proxy(repository, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver) as unknown;
      if (typeof value !== "function") return value;
      if (property === "transaction") {
        return <T>(run: (tx: BusinessTransaction) => Promise<T>) =>
          adapterCall(
            () =>
              value.call(target, (tx: BusinessTransaction) =>
                run(protectTransaction(tx)),
              ) as Promise<T>,
          );
      }
      return (...args: unknown[]) =>
        adapterCall(() => value.apply(target, args) as Promise<unknown>);
    },
  });
}

/** Pure policy-backed service. It has no default in-memory implementation or privileged client. */
export function createBusinessService(
  repositoryInput: BusinessRepository,
  options: { privateStorageOrigin?: string } = {},
) {
  const repository = protectRepository(repositoryInput);
  return {
    async submitInstallationRequest(actorInput: BusinessActor | null, input: unknown) {
      const actor = actorInput;
      requireActiveActor(actor);
      requireRole(actor, "customer");
      const payload = parse(submitInstallationRequestInputSchema, input);
      return repository.transaction(async (tx) => {
        await tx.lockSubmissionKey(actor.userId, payload.submissionKey);
        const existing = await tx.findBySubmissionKey(actor.userId, payload.submissionKey);
        if (existing) {
          if (!sameInstallationSubmissionPayload(existing.payload, payload))
            throw new BusinessError("CONFLICT");
          return {
            requestId: existing.requestId,
            status: existing.status,
            createdAt: existing.createdAt,
          };
        }
        const designSnapshot = await tx.verifyOwnedProjectSnapshot(
          actor.userId,
          payload.projectId,
          payload.conceptIndex,
        );
        if (!designSnapshot) throw new BusinessError("NOT_FOUND");
        const request = await tx.insertRequest({
          customerId: actor.userId,
          projectId: payload.projectId,
          submissionKey: payload.submissionKey,
          payload,
          status: "new",
          assignedEmployeeId: null,
          updatedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
          designSnapshot: immutableSnapshot(designSnapshot),
        });
        await tx.appendEvent({
          requestId: request.requestId,
          actorId: actor.userId,
          kind: "submitted",
          customerVisible: true,
          message: null,
        });
        await tx.notifyRequestParticipants(request.requestId, "request_submitted");
        return {
          requestId: request.requestId,
          status: request.status,
          createdAt: request.createdAt,
        };
      });
    },

    async listMyRequests(
      actorInput: BusinessActor | null,
      limit: number,
      cursor?: { createdAt: string; requestId: string },
    ) {
      const actor = actorInput;
      requireActiveActor(actor);
      requireRole(actor, "customer");
      const input = parse(listCustomerInstallationRequestsInputSchema, { limit, cursor });
      const rows = await repository.listCustomerRequests(actor.userId, input.limit, input.cursor);
      return rows.map((request) => ({
        requestId: request.requestId,
        status: request.status,
        createdAt: request.updatedAt,
        updatedAt: request.updatedAt,
        designTitle:
          typeof request.designSnapshot["title"] === "string"
            ? request.designSnapshot["title"]
            : "",
      }));
    },

    async listEmployeeAssignments(actorInput: BusinessActor | null, input: unknown = {}) {
      const actor = actorInput;
      requireActiveActor(actor);
      requireRole(actor, "employee");
      const parsed = parse(listAdministrativeInstallationRequestsInputSchema, input);
      return repository.transaction(async (tx) => {
        const rows = await tx.listRequests({
          assignedFilterId: actor.userId,
          ...(parsed.status ? { status: parsed.status } : {}),
          limit: parsed.limit,
          ...(parsed.cursor ? { cursor: parsed.cursor } : {}),
        });
        return rows.slice(0, parsed.limit).map((request) => ({
          requestId: request.requestId,
          status: request.status,
          updatedAt: request.updatedAt,
          designTitle:
            typeof request.designSnapshot["title"] === "string"
              ? request.designSnapshot["title"]
              : "",
        }));
      });
    },

    async listAdministrativeRequests(actorInput: BusinessActor | null, input: unknown) {
      const actor = actorInput;
      requireActiveActor(actor);
      requireRole(actor, "administrator");
      const parsed = parse(listAdministrativeInstallationRequestsInputSchema, input);
      return repository.transaction(async (tx) => {
        const rows = await tx.listRequests({
          ...(parsed.status ? { status: parsed.status } : {}),
          ...(parsed.assignedEmployeeId ? { assignedFilterId: parsed.assignedEmployeeId } : {}),
          ...(parsed.customerId ? { customerFilterId: parsed.customerId } : {}),
          limit: parsed.limit,
          ...(parsed.cursor ? { cursor: parsed.cursor } : {}),
        });
        return rows.map((request) => ({
          requestId: request.requestId,
          customerId: request.customerId,
          status: request.status,
          updatedAt: request.updatedAt,
          assignedEmployeeId: request.assignedEmployeeId,
          contactName: request.payload.name,
          eventLocation: request.payload.location,
          designTitle:
            typeof request.designSnapshot["title"] === "string"
              ? request.designSnapshot["title"]
              : "",
        }));
      });
    },

    async getMyRequestDetail(actorInput: BusinessActor | null, requestIdInput: unknown) {
      const actor = actorInput;
      requireActiveActor(actor);
      requireRole(actor, "customer");
      const requestId = parse(uuid, requestIdInput);
      const request = await repository.readRequest(requestId);
      if (!request || request.customerId !== actor.userId) throw new BusinessError("NOT_FOUND");
      const [details, events] = await Promise.all([
        repository.getUserFacingDetails(request),
        repository.readEvents(requestId),
      ]);
      const filtered = {
        ...details,
        customerHistory: events
          .filter((event) => event.customerVisible)
          .map((event) => ({
            kind: event.kind,
            fromStatus: event.fromStatus ?? null,
            toStatus: event.toStatus ?? null,
            message: event.message,
            createdAt: event.createdAt,
          })),
      };
      return parse(customerInstallationRequestDetailResponseSchema, filtered);
    },

    async getStaffRequestDetail(actorInput: BusinessActor | null, requestIdInput: unknown) {
      const actor = actorInput;
      requireActiveActor(actor);
      requireRole(actor, "employee", "administrator");
      const requestId = parse(uuid, requestIdInput);
      const request = await repository.readRequest(requestId);
      if (
        !request ||
        !canAccessInstallationRequest({
          role: actor.role,
          accountIsActive: true,
          ownsRequest: false,
          isAssignedEmployee: request.assignedEmployeeId === actor.userId,
        })
      )
        throw new BusinessError("NOT_FOUND");
      const details = await repository.getStaffFacingDetails(request);
      if (!details) throw new BusinessError("NOT_FOUND");
      return parse(staffInstallationRequestDetailResponseSchema, details);
    },

    async getPrivateRequestImages(actorInput: BusinessActor | null, requestIdInput: unknown) {
      const actor = actorInput;
      requireActiveActor(actor);
      requireRole(actor, "employee", "administrator");
      const requestId = parse(uuid, requestIdInput);
      const request = await repository.readRequest(requestId);
      if (
        !request ||
        !canAccessInstallationRequest({
          role: actor.role,
          accountIsActive: true,
          ownsRequest: false,
          isAssignedEmployee: request.assignedEmployeeId === actor.userId,
        })
      )
        throw new BusinessError("NOT_FOUND");
      const response = parse(
        privateInstallationRequestImagesResponseSchema,
        await repository.getAuthorizedPrivateImages(requestId),
      );
      const now = Date.now();
      for (const image of response.images) {
        const expiry = Date.parse(image.expiresAt);
        if (!Number.isFinite(expiry) || expiry <= now || expiry > now + 5 * 60_000)
          throw new BusinessError("INTERNAL");
        assertPrivateUrl(image.url, options.privateStorageOrigin);
      }
      return response;
    },

    async assignRequest(actorInput: BusinessActor | null, input: unknown) {
      const actor = actorInput;
      requireActiveActor(actor);
      requireRole(actor, "administrator");
      const data = parse(assignInstallationRequestInputSchema, input);
      return repository.transaction(async (tx) => {
        if (!(await tx.isVerifiedActiveEmployee(data.employeeId)))
          throw new BusinessError("VALIDATION_ERROR");
        const current = await tx.getRequest(data.requestId);
        if (!current) throw new BusinessError("NOT_FOUND");
        if (current.status !== "new" && current.status !== "assigned")
          throw new BusinessError("CONFLICT");
        if (
          current.status === "new" &&
          !canTransitionInstallationRequestStatus({
            role: "administrator",
            isAssignedEmployee: false,
            from: "new",
            to: "assigned",
          })
        )
          throw new BusinessError("CONFLICT");
        const updated = await tx.replaceAssignment(
          data.requestId,
          data.employeeId,
          current.version,
        );
        if (!updated) throw new BusinessError("CONFLICT");
        if (updated.status !== "assigned") throw new BusinessError("INTERNAL");
        await tx.appendEvent({
          requestId: data.requestId,
          actorId: actor.userId,
          kind: current.assignedEmployeeId ? "reassigned" : "assigned",
          customerVisible: false,
          message: data.reason,
          fromStatus: current.status,
          toStatus: "assigned",
          fromAssigneeId: current.assignedEmployeeId,
          toAssigneeId: data.employeeId,
        });
        await tx.notifyRequestParticipants(data.requestId, "request_assigned");
        return updated;
      });
    },

    async changeRequestStatus(actorInput: BusinessActor | null, input: unknown) {
      const actor = actorInput;
      requireActiveActor(actor);
      const data = parse(updateInstallationRequestStatusInputSchema, input);
      return repository.transaction(async (tx) => {
        const current = await tx.getRequest(data.requestId);
        if (!current || (actor.role === "customer" && current.customerId !== actor.userId))
          throw new BusinessError("NOT_FOUND");
        const assigned = current.assignedEmployeeId === actor.userId;
        if (
          !canTransitionInstallationRequestStatus({
            role: actor.role,
            isAssignedEmployee: assigned,
            from: current.status,
            to: data.status,
          })
        )
          throw new BusinessError("FORBIDDEN");
        if (
          actor.role === "administrator" &&
          (data.status === "cancelled" || data.status === "declined") &&
          !data.reason?.trim()
        )
          throw new BusinessError("VALIDATION_ERROR");
        if (current.updatedAt !== data.expectedUpdatedAt) throw new BusinessError("CONFLICT");
        const updated = await tx.replaceStatus(data.requestId, data.status, current.version);
        if (!updated) throw new BusinessError("CONFLICT");
        await tx.appendEvent({
          requestId: data.requestId,
          actorId: actor.userId,
          kind: "status_changed",
          customerVisible: true,
          message: data.customerMessage?.trim() || null,
          fromStatus: current.status,
          toStatus: data.status,
        });
        if (actor.role === "administrator" && data.reason) {
          await tx.appendAdministrativeAudit({
            actorId: actor.userId,
            action: "request_status_changed",
            subjectId: data.requestId,
            reason: data.reason,
          });
        }
        await tx.notifyRequestParticipants(data.requestId, "status_changed");
        return updated;
      });
    },

    async addInternalNote(actorInput: BusinessActor | null, input: unknown) {
      const actor = actorInput;
      requireActiveActor(actor);
      requireRole(actor, "administrator", "employee");
      const data = parse(addInternalInstallationNoteInputSchema, input);
      return repository.transaction(async (tx) => {
        const request = await tx.getRequest(data.requestId);
        if (!request || (actor.role === "employee" && request.assignedEmployeeId !== actor.userId))
          throw new BusinessError("NOT_FOUND");
        await tx.appendInternalNote(data.requestId, actor.userId, data.note);
      });
    },

    async listAdministrativeUsers(actorInput: BusinessActor | null, input: unknown) {
      const actor = actorInput;
      requireActiveActor(actor);
      requireRole(actor, "administrator");
      const parsed = parse(listAdministrativeUsersInputSchema, input);
      return parse(administrativeUsersResponseSchema, await repository.listUsers(parsed));
    },

    async changeAccountStatus(actorInput: BusinessActor | null, input: unknown) {
      const actor = actorInput;
      requireActiveActor(actor);
      requireRole(actor, "administrator");
      const data = parse(setUserAccountStatusInputSchema, input);
      return repository.transaction(async (tx) => {
        await tx.lockAdministratorSet();
        if (data.userId === actor.userId && data.accountStatus !== "active")
          throw new BusinessError("CONFLICT");
        const target = await tx.getUser(data.userId);
        if (!target) throw new BusinessError("NOT_FOUND");
        if (
          target.role === "administrator" &&
          target.accountStatus === "active" &&
          data.accountStatus !== "active" &&
          (await tx.countActiveAdministrators()) <= 1
        )
          throw new BusinessError("CONFLICT");
        const updated = await tx.updateAccountStatus(
          data.userId,
          data.accountStatus,
          data.expectedUpdatedAt,
        );
        if (!updated) throw new BusinessError("CONFLICT");
        await tx.appendAdministrativeAudit({
          actorId: actor.userId,
          action: "account_status_changed",
          subjectId: data.userId,
          reason: data.reason,
        });
        return updated;
      });
    },

    async changeStaffMembership(actorInput: BusinessActor | null, input: unknown) {
      const actor = actorInput;
      requireActiveActor(actor);
      requireRole(actor, "administrator");
      const data = parse(updateStaffMembershipInputSchema, input);
      return repository.transaction(async (tx) => {
        await tx.lockAdministratorSet();
        const target = await tx.getUser(data.userId);
        if (!target || !target.verified) throw new BusinessError("NOT_FOUND");
        const removesActiveAdmin =
          target.role === "administrator" &&
          target.accountStatus === "active" &&
          (!data.active || data.role !== "administrator");
        if (removesActiveAdmin && (await tx.countActiveAdministrators()) <= 1)
          throw new BusinessError("CONFLICT");
        const updated = await tx.updateMembership(
          data.userId,
          data.role,
          data.active,
          data.expectedUpdatedAt,
        );
        if (!updated) throw new BusinessError("CONFLICT");
        await tx.appendAdministrativeAudit({
          actorId: actor.userId,
          action: "staff_membership_changed",
          subjectId: data.userId,
          reason: data.reason,
        });
        return updated;
      });
    },

    async provisionEmployee(actorInput: BusinessActor | null, input: unknown) {
      const parsed = parse(
        z.object({ userId: uuid, reason: z.string().trim().min(1).max(500) }),
        input,
      );
      return this.changeStaffMembership(actorInput, {
        ...parsed,
        role: "employee",
        active: true,
      });
    },

    async administratorDashboard(actorInput: BusinessActor | null, input: unknown = {}) {
      const actor = actorInput;
      requireActiveActor(actor);
      requireRole(actor, "administrator");
      const parsed = parse(getAdministrativeDashboardStatsInputSchema, input);
      return repository.aggregateDashboard(parsed);
    },

    async generateInternalPdf(actorInput: BusinessActor | null, input: unknown) {
      const actor = actorInput;
      requireActiveActor(actor);
      if (!canAccessInternalInstallationPdf({ role: actor.role, accountIsActive: true }))
        throw new BusinessError("FORBIDDEN");
      const { requestId } = parse(generateInstallationPdfInputSchema, input);
      if (!(await repository.readRequest(requestId))) throw new BusinessError("NOT_FOUND");
      const generated = await repository.persistPdf(requestId, actor.userId);
      return parse(
        z.object({ deliverableId: uuid, createdAt: z.string().datetime() }).strict(),
        generated,
      );
    },

    async getInternalPdf(actorInput: BusinessActor | null, input: unknown) {
      const actor = actorInput;
      requireActiveActor(actor);
      if (!canAccessInternalInstallationPdf({ role: actor.role, accountIsActive: true }))
        throw new BusinessError("FORBIDDEN");
      const { deliverableId } = parse(getInstallationPdfInputSchema, input);
      const pdf = await repository.getAuthorizedPdf(deliverableId);
      if (!pdf) throw new BusinessError("NOT_FOUND");
      const download = parse(installationPdfDownloadResponseSchema, pdf);
      const expiresAt = Date.parse(download.expiresAt);
      if (
        download.deliverableId !== deliverableId ||
        expiresAt <= Date.now() ||
        expiresAt > Date.now() + 5 * 60_000
      )
        throw new BusinessError("INTERNAL");
      assertPrivateUrl(download.downloadUrl, options.privateStorageOrigin);
      return download;
    },

    async listMyNotifications(actorInput: BusinessActor | null, input: unknown = {}) {
      const actor = actorInput;
      requireActiveActor(actor);
      const parsed = parse(listInstallationNotificationsInputSchema, input);
      return parse(
        installationNotificationListResponseSchema,
        await repository.listOwnNotifications(actor.userId, parsed),
      );
    },

    async markMyNotificationRead(actorInput: BusinessActor | null, notificationIdInput: unknown) {
      const actor = actorInput;
      requireActiveActor(actor);
      const { notificationId } = parse(markInstallationNotificationReadInputSchema, {
        notificationId: notificationIdInput,
      });
      if (!(await repository.markOwnNotificationRead(actor.userId, notificationId)))
        throw new BusinessError("NOT_FOUND");
      return { notificationId, read: true };
    },
  };
}

/** Runtime deliberately has no fallback repository; bind only a verified server database adapter. */
export const unavailableBusinessRepository: BusinessRepository = {
  async transaction() {
    throw new BusinessError("STORAGE_UNAVAILABLE");
  },
  async listCustomerRequests() {
    throw new BusinessError("STORAGE_UNAVAILABLE");
  },
  async readRequest() {
    throw new BusinessError("STORAGE_UNAVAILABLE");
  },
  async readEvents() {
    throw new BusinessError("STORAGE_UNAVAILABLE");
  },
  async listUsers() {
    throw new BusinessError("STORAGE_UNAVAILABLE");
  },
  async getAuthorizedPrivateImages() {
    throw new BusinessError("STORAGE_UNAVAILABLE");
  },
  async listOwnNotifications() {
    throw new BusinessError("STORAGE_UNAVAILABLE");
  },
  async markOwnNotificationRead() {
    throw new BusinessError("STORAGE_UNAVAILABLE");
  },
  async getAuthorizedPdf() {
    throw new BusinessError("STORAGE_UNAVAILABLE");
  },
  async persistPdf() {
    throw new BusinessError("STORAGE_UNAVAILABLE");
  },
  async getUserFacingDetails() {
    throw new BusinessError("STORAGE_UNAVAILABLE");
  },
  async getStaffFacingDetails() {
    throw new BusinessError("STORAGE_UNAVAILABLE");
  },
  async aggregateDashboard() {
    throw new BusinessError("STORAGE_UNAVAILABLE");
  },
};

export const businessStatusSchema = installationRequestStatusSchema;
