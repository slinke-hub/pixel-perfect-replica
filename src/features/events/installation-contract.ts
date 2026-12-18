import { z } from "zod";

export const applicationRoleSchema = z.enum(["administrator", "employee", "customer"]);
export const accountStatusSchema = z.enum(["active", "suspended", "disabled"]);

/** Shared request validation for the frontend and future authenticated server functions. */
export const installationRequestFormSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z
    .string()
    .trim()
    .min(7)
    .max(32)
    .regex(/^\+?[0-9()\s.-]+$/),
  email: z.string().trim().email().max(254),
  location: z.string().trim().min(2).max(300),
  company: z.string().trim().max(200).optional().or(z.literal("")),
  eventDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal("")),
  venue: z.string().trim().max(200).optional().or(z.literal("")),
  budget: z
    .string()
    .max(32)
    .optional()
    .or(z.literal(""))
    .refine((value) => !value || (/^\d+(\.\d{1,2})?$/.test(value) && Number(value) <= 10_000_000)),
  contact: z.enum(["phone", "email", "whatsapp"]).optional().or(z.literal("")),
  notes: z.string().trim().max(2000).optional().or(z.literal("")),
});

export const submitInstallationRequestInputSchema = installationRequestFormSchema
  .extend({
    projectId: z.string().uuid(),
    conceptIndex: z.number().int().min(0).max(2),
    submissionKey: z.string().uuid(),
  })
  .strict();

export const getInstallationRequestInputSchema = z.object({
  requestId: z.string().uuid(),
});

export const installationRequestStatusSchema = z.enum([
  "new",
  "assigned",
  "contacted",
  "quotation_in_progress",
  "quotation_sent",
  "approved",
  "in_progress",
  "completed",
  "cancelled",
  "declined",
]);

export const installationActorRoleSchema = z.enum(["customer", "employee", "administrator"]);

/** Reference policy only; server handlers must derive role, active status and ownership from auth/database state. */
export function canAccessInstallationRequest(input: {
  role: z.infer<typeof installationActorRoleSchema>;
  accountIsActive: boolean;
  ownsRequest: boolean;
  isAssignedEmployee: boolean;
}) {
  if (!input.accountIsActive) return false;
  if (input.role === "administrator") return true;
  if (input.role === "employee") return input.isAssignedEmployee;
  return input.ownsRequest;
}

/** Current-phase PDFs are internal and can only be accessed by active administrators. */
export function canAccessInternalInstallationPdf(input: {
  role: z.infer<typeof installationActorRoleSchema>;
  accountIsActive: boolean;
}) {
  return input.accountIsActive && input.role === "administrator";
}

const installationTransitions: Record<
  InstallationRequestStatus,
  readonly InstallationRequestStatus[]
> = {
  new: ["assigned", "cancelled", "declined"],
  assigned: ["contacted", "cancelled", "declined"],
  contacted: ["quotation_in_progress", "cancelled", "declined"],
  quotation_in_progress: ["quotation_sent", "cancelled", "declined"],
  quotation_sent: ["approved", "cancelled", "declined"],
  approved: ["in_progress", "cancelled"],
  in_progress: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
  declined: [],
};

/** Pure transition guard. The database must repeat this check transactionally with auth checks. */
export function canTransitionInstallationRequestStatus(input: {
  role: z.infer<typeof installationActorRoleSchema>;
  isAssignedEmployee: boolean;
  from: InstallationRequestStatus;
  to: InstallationRequestStatus;
}) {
  const { role, isAssignedEmployee, from, to } = input;
  if (!installationTransitions[from].includes(to)) return false;
  if (role === "administrator") return true;
  if (role === "customer") {
    return (
      (from === "new" && to === "cancelled") ||
      (from === "quotation_sent" && (to === "approved" || to === "declined" || to === "cancelled"))
    );
  }
  if (!isAssignedEmployee) return false;
  return (
    (from === "assigned" && to === "contacted") ||
    (from === "contacted" && to === "quotation_in_progress") ||
    (from === "quotation_in_progress" && to === "quotation_sent") ||
    (from === "approved" && to === "in_progress") ||
    (from === "in_progress" && to === "completed")
  );
}

export const listCustomerInstallationRequestsInputSchema = z.object({
  limit: z.number().int().min(1).max(100).default(25),
  cursor: z
    .object({ createdAt: z.string().datetime({ offset: true }), requestId: z.string().uuid() })
    .optional(),
});

export const listAdministrativeInstallationRequestsInputSchema = z.object({
  status: installationRequestStatusSchema.optional(),
  assignedEmployeeId: z.string().uuid().optional(),
  customerId: z.string().uuid().optional(),
  search: z.string().trim().max(120).optional(),
  limit: z.number().int().min(1).max(100).default(25),
  cursor: z
    .object({ createdAt: z.string().datetime({ offset: true }), requestId: z.string().uuid() })
    .optional(),
});

export const getAuthorizedInstallationRequestDetailInputSchema = z.object({
  requestId: z.string().uuid(),
});
export const getPrivateInstallationRequestImagesInputSchema = z.object({
  requestId: z.string().uuid(),
});

export const listAdministrativeUsersInputSchema = z.object({
  search: z.string().trim().max(120).optional(),
  accountStatus: accountStatusSchema.optional(),
  role: applicationRoleSchema.optional(),
  limit: z.number().int().min(1).max(100).default(25),
  cursorUserId: z.string().uuid().optional(),
});

export const setUserAccountStatusInputSchema = z.object({
  userId: z.string().uuid(),
  accountStatus: z.enum(["active", "suspended"]),
  reason: z.string().trim().min(1).max(500),
  expectedUpdatedAt: z.string().datetime({ offset: true }),
});

export const provisionEmployeeInputSchema = z.object({
  userId: z.string().uuid(),
  reason: z.string().trim().min(1).max(500),
});

export const updateStaffMembershipInputSchema = z
  .object({
    userId: z.string().uuid(),
    role: z.enum(["administrator", "employee"]).nullable(),
    active: z.boolean(),
    reason: z.string().trim().min(1).max(500),
    expectedUpdatedAt: z.string().datetime({ offset: true }).optional(),
  })
  .refine((input) => input.role !== null || !input.active, {
    message: "A removed staff membership cannot be active",
    path: ["active"],
  });

export const getAdministrativeDashboardStatsInputSchema = z.object({
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
});

export const assignInstallationRequestInputSchema = z.object({
  requestId: z.string().uuid(),
  employeeId: z.string().uuid(),
  reason: z.string().trim().min(1).max(500),
});

export const updateInstallationRequestStatusInputSchema = z.object({
  requestId: z.string().uuid(),
  status: installationRequestStatusSchema,
  expectedUpdatedAt: z.string().datetime({ offset: true }),
  reason: z.string().trim().max(500).optional(),
  customerMessage: z.string().trim().max(1000).optional(),
});

export const addInternalInstallationNoteInputSchema = z.object({
  requestId: z.string().uuid(),
  note: z.string().trim().min(1).max(4000),
});

export const createInstallationNotificationInputSchema = z.object({
  recipientId: z.string().uuid(),
  requestId: z.string().uuid().optional(),
  kind: z.enum(["request_submitted", "request_assigned", "status_changed", "pdf_ready"]),
  message: z.string().trim().min(1).max(500),
});

export const listInstallationNotificationsInputSchema = z.object({
  limit: z.number().int().min(1).max(100).default(25),
  unreadOnly: z.boolean().default(false),
  cursor: z
    .object({ createdAt: z.string().datetime({ offset: true }), notificationId: z.string().uuid() })
    .optional(),
});

export const markInstallationNotificationReadInputSchema = z.object({
  notificationId: z.string().uuid(),
});

/** Current phase is administrator-only internal PDFs; customer/commercial PDFs are excluded. */
export const generateInstallationPdfInputSchema = z
  .object({ requestId: z.string().uuid() })
  .strict();

export const getInstallationPdfInputSchema = z
  .object({
    deliverableId: z.string().uuid(),
  })
  .strict();

export const installationNotificationListResponseSchema = z
  .object({
    items: z
      .array(
        z.object({
          notificationId: z.string().uuid(),
          kind: z.enum(["request_submitted", "request_assigned", "status_changed", "pdf_ready"]),
          message: z.string(),
          requestId: z.string().uuid().nullable(),
          createdAt: z.string().datetime({ offset: true }),
          readAt: z.string().datetime({ offset: true }).nullable(),
        }),
      )
      .min(0),
    nextCursor: z
      .object({
        createdAt: z.string().datetime({ offset: true }),
        notificationId: z.string().uuid(),
      })
      .nullable(),
  })
  .strict();

export const customerInstallationRequestListResponseSchema = z
  .object({
    items: z.array(
      z
        .object({
          requestId: z.string().uuid(),
          status: installationRequestStatusSchema,
          createdAt: z.string().datetime({ offset: true }),
          updatedAt: z.string().datetime({ offset: true }),
          designTitle: z.string(),
        })
        .strict(),
    ),
    nextCursor: z
      .object({ createdAt: z.string().datetime({ offset: true }), requestId: z.string().uuid() })
      .nullable(),
  })
  .strict();

export const staffInstallationRequestListResponseSchema = z
  .object({
    items: z.array(
      z
        .object({
          requestId: z.string().uuid(),
          status: installationRequestStatusSchema,
          createdAt: z.string().datetime({ offset: true }),
          updatedAt: z.string().datetime({ offset: true }),
          contactName: z.string(),
          eventLocation: z.string(),
          designTitle: z.string(),
          assignedEmployeeId: z.string().uuid().nullable(),
        })
        .strict(),
    ),
    nextCursor: z
      .object({ createdAt: z.string().datetime({ offset: true }), requestId: z.string().uuid() })
      .nullable(),
  })
  .strict();

export const installationPdfDownloadResponseSchema = z
  .object({
    deliverableId: z.string().uuid(),
    downloadUrl: z.string().url(),
    expiresAt: z.string().datetime({ offset: true }),
  })
  .strict();

/** Compare normalized validated request bodies after a (customerId, submissionKey) collision. */
export function sameInstallationSubmissionPayload(left: unknown, right: unknown) {
  const normalize = (input: unknown) => {
    const { submissionKey: _submissionKey, ...payload } =
      submitInstallationRequestInputSchema.parse(input);
    payload.projectId = payload.projectId.toLowerCase();
    payload.email = payload.email.toLowerCase();
    for (const key of ["company", "eventDate", "venue", "budget", "contact", "notes"] as const) {
      if (payload[key] === "") delete payload[key];
    }
    return payload;
  };
  const a = normalize(left);
  const b = normalize(right);
  const canonical = (value: typeof a) =>
    JSON.stringify(
      Object.fromEntries(Object.entries(value).sort(([aKey], [bKey]) => aKey.localeCompare(bKey))),
    );
  return canonical(a) === canonical(b);
}

export const installationRequestResponseSchema = z.object({
  requestId: z.string().uuid(),
  status: installationRequestStatusSchema,
  createdAt: z.string().datetime({ offset: true }),
});

export const customerInstallationRequestDetailResponseSchema = z
  .object({
    requestId: z.string().uuid(),
    status: installationRequestStatusSchema,
    createdAt: z.string().datetime({ offset: true }),
    updatedAt: z.string().datetime({ offset: true }),
    contact: z
      .object({ name: z.string(), phone: z.string(), email: z.string(), location: z.string() })
      .strict(),
    event: z
      .object({
        company: z.string().nullable(),
        eventDate: z.string().nullable(),
        venue: z.string().nullable(),
        estimatedBudget: z.string().nullable(),
        preferredContact: z.enum(["phone", "email", "whatsapp"]).nullable(),
        notes: z.string().nullable(),
      })
      .strict(),
    design: z
      .object({
        title: z.string(),
        snapshot: z.record(z.string(), z.unknown()),
        images: z.array(
          z
            .object({ url: z.string().url(), expiresAt: z.string().datetime({ offset: true }) })
            .strict(),
        ),
      })
      .strict(),
    customerHistory: z.array(
      z
        .object({
          kind: z.string(),
          fromStatus: installationRequestStatusSchema.nullable(),
          toStatus: installationRequestStatusSchema.nullable(),
          message: z.string().nullable(),
          createdAt: z.string().datetime({ offset: true }),
        })
        .strict(),
    ),
  })
  .strict();

export const staffInstallationRequestDetailResponseSchema = z
  .object({
    ...customerInstallationRequestDetailResponseSchema.shape,
    customer: z
      .object({ userId: z.string().uuid(), name: z.string(), email: z.string().email() })
      .strict(),
    assignedEmployeeId: z.string().uuid().nullable(),
    staffHistory: z.array(
      z
        .object({
          activityId: z.string().uuid(),
          kind: z.enum(["status_changed", "assigned", "reassigned", "internal_note"]),
          fromStatus: installationRequestStatusSchema.nullable(),
          toStatus: installationRequestStatusSchema.nullable(),
          fromAssigneeId: z.string().uuid().nullable(),
          toAssigneeId: z.string().uuid().nullable(),
          message: z.string().nullable(),
          createdAt: z.string().datetime({ offset: true }),
        })
        .strict(),
    ),
    internalNotes: z.array(
      z
        .object({
          activityId: z.string().uuid(),
          note: z.string(),
          authorId: z.string().uuid(),
          createdAt: z.string().datetime({ offset: true }),
        })
        .strict(),
    ),
  })
  .strict();

export const privateInstallationRequestImagesResponseSchema = z
  .object({
    requestId: z.string().uuid(),
    images: z.array(
      z
        .object({
          assetId: z.string().uuid(),
          url: z.string().url(),
          expiresAt: z.string().datetime({ offset: true }),
        })
        .strict(),
    ),
  })
  .strict();

export const administrativeUsersResponseSchema = z
  .object({
    users: z.array(
      z
        .object({
          userId: z.string().uuid(),
          email: z.string().email(),
          displayName: z.string().nullable(),
          accountStatus: accountStatusSchema,
          role: applicationRoleSchema,
          emailVerified: z.boolean(),
          membershipUpdatedAt: z.string().datetime({ offset: true }).nullable().optional(),
          createdAt: z.string().datetime({ offset: true }),
          updatedAt: z.string().datetime({ offset: true }),
        })
        .strict(),
    ),
    nextCursorUserId: z.string().uuid().nullable(),
  })
  .strict();

export const administrativeDashboardStatsResponseSchema = z
  .object({
    generatedAt: z.string().datetime({ offset: true }),
    customerCount: z.number().int().nonnegative(),
    activeEmployeeCount: z.number().int().nonnegative(),
    activeAdministratorCount: z.number().int().min(1),
    requestCountByStatus: z.record(installationRequestStatusSchema, z.number().int().nonnegative()),
  })
  .strict();

export const installationApiErrorCodeSchema = z.enum([
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "VALIDATION_ERROR",
  "CONFLICT",
  "RATE_LIMITED",
  "STORAGE_UNAVAILABLE",
  "INTERNAL",
]);

export type InstallationRequestStatus = z.infer<typeof installationRequestStatusSchema>;
export type SubmitInstallationRequestInput = z.infer<typeof submitInstallationRequestInputSchema>;
export type InstallationApiErrorCode = z.infer<typeof installationApiErrorCodeSchema>;

/** Keep client submission closed until real server persistence and authorization are verified. */
export const installationBackendReady = false;

/** Operation names stay stable when the Lovable-managed backend is added. */
export const installationOperations = [
  "submitInstallationRequest",
  "listMyInstallationRequests",
  "getMyInstallationRequestDetail",
  "listAdministrativeInstallationRequests",
  "getAuthorizedInstallationRequestDetail",
  "getPrivateInstallationRequestImages",
  "assignInstallationRequest",
  "updateInstallationRequestStatus",
  "listMyEmployeeAssignments",
  "addInternalInstallationNote",
  "listAdministrativeUsers",
  "setUserAccountStatus",
  "provisionEmployee",
  "updateStaffMembership",
  "getAdministrativeDashboardStats",
  "createInstallationNotification",
  "listMyNotifications",
  "markMyNotificationRead",
  "generateInstallationPdf",
  "getInstallationPdfDownload",
] as const;
