import { describe, expect, it } from "vitest";
import {
  accountStatusSchema,
  applicationRoleSchema,
  assignInstallationRequestInputSchema,
  canAccessInstallationRequest,
  canAccessInternalInstallationPdf,
  canTransitionInstallationRequestStatus,
  customerInstallationRequestDetailResponseSchema,
  customerInstallationRequestListResponseSchema,
  generateInstallationPdfInputSchema,
  installationApiErrorCodeSchema,
  installationBackendReady,
  installationOperations,
  installationRequestStatusSchema,
  listAdministrativeUsersInputSchema,
  sameInstallationSubmissionPayload,
  setUserAccountStatusInputSchema,
  submitInstallationRequestInputSchema,
  updateStaffMembershipInputSchema,
  provisionEmployeeInputSchema,
  updateInstallationRequestStatusInputSchema,
} from "@/features/events/installation-contract";

const validSubmission = {
  name: "Noor Ahmed",
  phone: "+966 50 123 4567",
  email: "noor@example.com",
  location: "Jeddah, Saudi Arabia",
  projectId: "a6a3f9b4-6b31-4f35-b9c2-67393af9e058",
  conceptIndex: 1,
  submissionKey: "64a292cc-a115-49bc-82ed-6755b6bd0415",
  contact: "whatsapp",
};

describe("installation backend contract", () => {
  it("validates customer submission fields and selected project references", () => {
    expect(submitInstallationRequestInputSchema.safeParse(validSubmission).success).toBe(true);
    expect(
      submitInstallationRequestInputSchema.safeParse({ ...validSubmission, conceptIndex: 3 })
        .success,
    ).toBe(false);
    expect(
      submitInstallationRequestInputSchema.safeParse({ ...validSubmission, phone: "call me" })
        .success,
    ).toBe(false);
    expect(
      submitInstallationRequestInputSchema.safeParse({
        ...validSubmission,
        projectId: "not-a-uuid",
      }).success,
    ).toBe(false);
    expect(
      submitInstallationRequestInputSchema.safeParse({
        ...validSubmission,
        customerId: "64a292cc-a115-49bc-82ed-6755b6bd0415",
      }).success,
    ).toBe(false);
    expect(
      submitInstallationRequestInputSchema.safeParse({ ...validSubmission, budget: "-500" })
        .success,
    ).toBe(false);
  });

  it("validates assignment and optimistic status updates", () => {
    const requestId = "a6a3f9b4-6b31-4f35-b9c2-67393af9e058";
    const employeeId = "64a292cc-a115-49bc-82ed-6755b6bd0415";
    expect(
      assignInstallationRequestInputSchema.safeParse({
        requestId,
        employeeId,
        reason: "Initial assignment",
      }).success,
    ).toBe(true);
    expect(assignInstallationRequestInputSchema.safeParse({ requestId, employeeId }).success).toBe(
      false,
    );
    expect(
      updateInstallationRequestStatusInputSchema.safeParse({
        requestId,
        status: "in_progress",
        expectedUpdatedAt: "2026-11-25T12:00:00.000Z",
      }).success,
    ).toBe(true);
    expect(installationRequestStatusSchema.safeParse("quotation_sent").success).toBe(true);
    expect(installationRequestStatusSchema.safeParse("paid").success).toBe(false);
  });

  it("enforces status transitions by role and current assignment", () => {
    expect(
      canTransitionInstallationRequestStatus({
        role: "administrator",
        isAssignedEmployee: false,
        from: "new",
        to: "assigned",
      }),
    ).toBe(true);
    expect(
      canTransitionInstallationRequestStatus({
        role: "employee",
        isAssignedEmployee: true,
        from: "assigned",
        to: "contacted",
      }),
    ).toBe(true);
    expect(
      canTransitionInstallationRequestStatus({
        role: "employee",
        isAssignedEmployee: false,
        from: "assigned",
        to: "contacted",
      }),
    ).toBe(false);
    expect(
      canTransitionInstallationRequestStatus({
        role: "customer",
        isAssignedEmployee: false,
        from: "quotation_sent",
        to: "approved",
      }),
    ).toBe(true);
    expect(
      canTransitionInstallationRequestStatus({
        role: "customer",
        isAssignedEmployee: false,
        from: "new",
        to: "completed",
      }),
    ).toBe(false);
    expect(
      canTransitionInstallationRequestStatus({
        role: "administrator",
        isAssignedEmployee: false,
        from: "completed",
        to: "in_progress",
      }),
    ).toBe(false);
  });

  it("reuses same-key payloads only when validated normalized data matches", () => {
    expect(
      sameInstallationSubmissionPayload(validSubmission, {
        ...validSubmission,
        name: " Noor Ahmed ",
      }),
    ).toBe(true);
    expect(
      sameInstallationSubmissionPayload(validSubmission, { ...validSubmission, company: "" }),
    ).toBe(true);
    expect(
      sameInstallationSubmissionPayload(validSubmission, {
        ...validSubmission,
        projectId: validSubmission.projectId.toUpperCase(),
        email: validSubmission.email.toUpperCase(),
      }),
    ).toBe(true);
    expect(
      sameInstallationSubmissionPayload(validSubmission, {
        ...validSubmission,
        location: "Riyadh",
      }),
    ).toBe(false);
    expect(
      sameInstallationSubmissionPayload(validSubmission, {
        ...validSubmission,
        projectId: "2e9cbcc0-a5b9-4ea1-99d5-e21a95614543",
      }),
    ).toBe(false);
    expect(
      sameInstallationSubmissionPayload(validSubmission, { ...validSubmission, conceptIndex: 2 }),
    ).toBe(false);
  });

  it("models active ownership, assignment and administrator-only PDF access", () => {
    expect(
      canAccessInstallationRequest({
        role: "customer",
        accountIsActive: true,
        ownsRequest: true,
        isAssignedEmployee: false,
      }),
    ).toBe(true);
    expect(
      canAccessInstallationRequest({
        role: "customer",
        accountIsActive: true,
        ownsRequest: false,
        isAssignedEmployee: false,
      }),
    ).toBe(false);
    expect(
      canAccessInstallationRequest({
        role: "employee",
        accountIsActive: true,
        ownsRequest: false,
        isAssignedEmployee: false,
      }),
    ).toBe(false);
    expect(
      canAccessInstallationRequest({
        role: "employee",
        accountIsActive: true,
        ownsRequest: false,
        isAssignedEmployee: true,
      }),
    ).toBe(true);
    expect(
      canAccessInstallationRequest({
        role: "administrator",
        accountIsActive: false,
        ownsRequest: false,
        isAssignedEmployee: false,
      }),
    ).toBe(false);
    expect(canAccessInternalInstallationPdf({ role: "administrator", accountIsActive: true })).toBe(
      true,
    );
    expect(canAccessInternalInstallationPdf({ role: "employee", accountIsActive: true })).toBe(
      false,
    );
    expect(canAccessInternalInstallationPdf({ role: "customer", accountIsActive: true })).toBe(
      false,
    );
  });

  it("keeps user administration and PDF inputs inside the approved boundaries", () => {
    const userId = "a6a3f9b4-6b31-4f35-b9c2-67393af9e058";
    expect(
      listAdministrativeUsersInputSchema.safeParse({ search: "noor", limit: 20 }).success,
    ).toBe(true);
    expect(
      setUserAccountStatusInputSchema.safeParse({
        userId,
        accountStatus: "suspended",
        reason: "Policy review",
        expectedUpdatedAt: "2026-11-25T12:00:00.000Z",
      }).success,
    ).toBe(true);
    expect(
      provisionEmployeeInputSchema.safeParse({ userId, reason: "Verified employee account" })
        .success,
    ).toBe(true);
    expect(
      updateStaffMembershipInputSchema.safeParse({
        userId,
        role: "employee",
        active: true,
        reason: "Provision",
      }).success,
    ).toBe(true);
    expect(
      updateStaffMembershipInputSchema.safeParse({
        userId,
        role: null,
        active: true,
        reason: "Invalid removal",
      }).success,
    ).toBe(false);
    expect(generateInstallationPdfInputSchema.safeParse({ requestId: userId }).success).toBe(true);
    expect(
      generateInstallationPdfInputSchema.safeParse({ requestId: userId, kind: "design_snapshot" })
        .success,
    ).toBe(false);
  });

  it("rejects customer detail payloads containing private internal notes", () => {
    const detail = {
      requestId: "a6a3f9b4-6b31-4f35-b9c2-67393af9e058",
      status: "assigned",
      createdAt: "2026-11-25T12:00:00.000Z",
      updatedAt: "2026-11-25T12:00:00.000Z",
      contact: {
        name: "Noor",
        phone: "+966 50 123 4567",
        email: "noor@example.com",
        location: "Jeddah",
      },
      event: {
        company: null,
        eventDate: null,
        venue: null,
        estimatedBudget: null,
        preferredContact: null,
        notes: null,
      },
      design: { title: "Garden evening", snapshot: {}, images: [] },
      customerHistory: [],
    };
    expect(customerInstallationRequestDetailResponseSchema.safeParse(detail).success).toBe(true);
    expect(
      customerInstallationRequestListResponseSchema.safeParse({
        items: [
          {
            requestId: detail.requestId,
            status: detail.status,
            createdAt: detail.createdAt,
            updatedAt: detail.updatedAt,
            designTitle: "Garden evening",
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(true);
    expect(
      customerInstallationRequestListResponseSchema.safeParse({
        items: [
          {
            requestId: detail.requestId,
            status: detail.status,
            createdAt: detail.createdAt,
            updatedAt: detail.updatedAt,
            designTitle: "Garden evening",
            contactName: "Noor",
          },
        ],
        nextCursor: null,
      }).success,
    ).toBe(false);
    expect(
      customerInstallationRequestDetailResponseSchema.safeParse({
        ...detail,
        internalNotes: ["private"],
      }).success,
    ).toBe(false);
  });

  it("declares the required server operations and normalized security errors", () => {
    expect(installationBackendReady).toBe(false);
    expect(applicationRoleSchema.safeParse("customer").success).toBe(true);
    expect(applicationRoleSchema.safeParse("owner").success).toBe(false);
    expect(accountStatusSchema.safeParse("suspended").success).toBe(true);
    expect(installationOperations).toContain("submitInstallationRequest");
    expect(installationOperations).toContain("listAdministrativeInstallationRequests");
    expect(installationOperations).toContain("listAdministrativeUsers");
    expect(installationOperations).toContain("getPrivateInstallationRequestImages");
    expect(installationOperations).toContain("generateInstallationPdf");
    expect(installationOperations).not.toContain("bootstrapFirstAdministrator");
    expect(installationApiErrorCodeSchema.safeParse("FORBIDDEN").success).toBe(true);
    expect(installationApiErrorCodeSchema.safeParse("PAYMENT_REQUIRED").success).toBe(false);
  });
});
