import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { DashboardHub } from "./DashboardHub";
import { Fulfillment } from "./Fulfillment";
import { sampleConcepts, type Project } from "@/features/events/model";
import { hostedCheckout, verifiedPack, salesReport } from "./commerce";

const userId = "10000000-0000-4000-8000-000000000001";
const invoiceId = "20000000-0000-4000-8000-000000000002";
const rpc = vi.hoisted(() => ({
  sessionAccess: vi.fn(),
  directory: vi.fn(),
  editUser: vi.fn(),
  requests: vi.fn(),
  requestDetails: vi.fn(),
  changeRequest: vi.fn(),
  invoiceHistory: vi.fn(),
  getQuote: vi.fn(),
  startCheckout: vi.fn(),
  paidPack: vi.fn(),
  submitRequest: vi.fn(),
  report: vi.fn(),
  pipeline: vi.fn(),
}));
vi.mock("./portal.functions", () => rpc);
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/features/events/preferences-context", () => ({
  usePreferences: () => ({ language: "en" }),
}));
vi.mock("@/features/events/auth-context", () => ({
  useAccount: () => ({ user: { id: userId, email: "client@example.test" } }),
}));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
function mount(role: string | null, view: string, content?: ReactNode) {
  rpc.sessionAccess.mockResolvedValue({
    role,
    commerce: role === "customer",
    installation: role === "customer",
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      {content ?? (
        <DashboardHub view={view}>
          <div>Customer designs</div>
        </DashboardHub>
      )}
    </QueryClientProvider>,
  );
}
const concept = sampleConcepts[0]!;
const studio = (
  <Fulfillment
    project={{ id: invoiceId, currency: "SAR", is_sample: false } as Project}
    index={1}
    concept={concept}
  />
);
describe("dashboard access and checkout", () => {
  it("keeps client account actions available before release", async () => {
    mount(null, "account");
    expect(await screen.findByText("Edit profile")).toBeVisible();
    expect(screen.getByText("Email password reset link")).toBeVisible();
    expect(screen.queryByText("Manage users")).toBeNull();
  });
  it.each(["customer", "employee", "inactive"])("never mounts admin data for %s", async (role) => {
    mount(role, "users");
    expect(await screen.findByRole("alert")).toBeVisible();
    expect(rpc.directory).not.toHaveBeenCalled();
  });
  it("sends an employee only to assignments", async () => {
    rpc.requests.mockResolvedValue({ items: [], nextCursor: null });
    mount("employee", "designs");
    expect(await screen.findByText("No installation requests yet.")).toBeVisible();
    expect(screen.queryByText("Customer designs")).toBeNull();
    expect(screen.queryByText("Invoices")).toBeNull();
    expect(rpc.directory).not.toHaveBeenCalled();
  });
  it("sends the audited membership version when changing roles", async () => {
    const version = "2026-01-01T00:00:00.123456+00:00";
    rpc.directory.mockResolvedValue({
      users: [
        {
          userId: invoiceId,
          accountStatus: "active",
          role: "customer",
          emailVerified: true,
          email: "test@example.test",
          membershipUpdatedAt: version,
          updatedAt: "2025-05-01T00:00:00Z",
        },
      ],
      nextCursorUserId: null,
    });
    rpc.editUser.mockResolvedValue({ ok: true });
    mount("administrator", "users");
    fireEvent.click(await screen.findByText("Manage"));
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "employee" } });
    fireEvent.change(screen.getByLabelText("Audit reason"), {
      target: { value: "Installation team" },
    });
    fireEvent.click(screen.getByText("Confirm change"));
    await waitFor(() =>
      expect(rpc.editUser).toHaveBeenCalledWith({
        data: {
          userId: invoiceId,
          role: "employee",
          active: true,
          reason: "Installation team",
          expectedUpdatedAt: version,
        },
      }),
    );
  });
  it("keeps checkout disabled when the service is unavailable", async () => {
    mount(null, "designs", studio);
    fireEvent.click(screen.getByText("Do it yourself"));
    expect(await screen.findByText("Checkout is currently unavailable.")).toBeVisible();
    expect(rpc.getQuote).not.toHaveBeenCalled();
    expect(rpc.startCheckout).not.toHaveBeenCalled();
  });
  it("requests the chosen concept price and does not unlock a pending order", async () => {
    rpc.getQuote.mockResolvedValue({
      status: "available",
      quoteId: invoiceId,
      currency: "USD",
      amountMinor: 3500,
    });
    mount("customer", "designs", studio);
    fireEvent.click(screen.getByText("Do it yourself"));
    expect(await screen.findByText(/Pay ·/)).toHaveTextContent("$35.00");
    expect(rpc.getQuote).toHaveBeenCalledWith({ data: { projectId: invoiceId, conceptIndex: 1 } });
    expect(screen.queryByText("Download DIY PDF")).toBeNull();
    expect(rpc.startCheckout).not.toHaveBeenCalled();
  });
  it("offers a PDF only on paid DIY invoices", async () => {
    rpc.invoiceHistory.mockResolvedValue(
      ["open", "refunded", "paid", "paid"].map((status, i) => ({
        invoiceId: String(i),
        number: "A" + i,
        status,
        kind: i === 3 ? "installation" : "diy",
        title: "Dinner",
        issuedAt: "2025-05-01T00:00:00Z",
        amountMinor: 1400,
        currency: "USD",
      })),
    );
    mount("customer", "invoices");
    expect(await screen.findAllByText("Download DIY PDF")).toHaveLength(1);
    expect(rpc.paidPack).not.toHaveBeenCalled();
  });
  it("shows marketing conversion and separates currencies", async () => {
    rpc.report.mockResolvedValue({
      channels: [{ channel: "Referral", leads: 4, customers: 1 }],
      sales: ["USD", "EUR"].map((currency) => ({
        currency,
        orders: 2,
        paidMinor: 4000,
        refundedMinor: 500,
      })),
    });
    rpc.pipeline.mockResolvedValue({ requestCountByStatus: { new: 2 } });
    mount("administrator", "sales");
    expect(await screen.findByText("25.0%")).toBeVisible();
    expect(screen.getByText("$35.00")).toBeVisible();
    expect(screen.getByText("€35.00")).toBeVisible();
  });
});
describe("installation", () => {
  it("sends the selected concept with a submission key and shows confirmation only after receipt", async () => {
    mount("customer", "designs", studio);
    fireEvent.click(screen.getByText("Let Wahaj set it up"));
    fireEvent.click(await screen.findByText("Request installation"));
    const dialog = await screen.findByRole("dialog");
    const form = dialog.querySelector("form")!;
    for (const [name, value] of Object.entries({
      name: "Test Client",
      phone: "12345678",
      location: "Hall B",
    })) {
      fireEvent.change(form.querySelector('[name="' + name + '"]')!, { target: { value } });
    }
    rpc.submitRequest.mockResolvedValue({ requestId: userId });
    fireEvent.submit(form);
    expect(await screen.findByText(/Request received/)).toBeVisible();
    expect(rpc.submitRequest.mock.calls[0]?.[0].data).toMatchObject({
      projectId: invoiceId,
      conceptIndex: 1,
      submissionKey: expect.any(String),
    });
    expect(rpc.startCheckout).not.toHaveBeenCalled();
  });
  it("shows only the transitions allowed for an assigned employee", async () => {
    rpc.requests.mockResolvedValue({
      items: [
        {
          requestId: invoiceId,
          designTitle: "Dinner",
          status: "assigned",
          assignedEmployeeId: userId,
          createdAt: "2026-01-01T12:00:00Z",
          updatedAt: "2026-01-01T12:00:00Z",
        },
      ],
      nextCursor: null,
    });
    mount("employee", "requests");
    expect(await screen.findByText("Dinner")).toBeVisible();
    expect(screen.getByRole("option", { name: "contacted" })).toBeVisible();
    expect(screen.queryByText("Assign employee")).toBeNull();
    expect(screen.queryByRole("option", { name: "approved" })).toBeNull();
  });
});
describe("purchase boundaries", () => {
  it("checks ownership, invoice, private path, items and payment", () => {
    const input = {
      invoiceId,
      ownerId: userId,
      kind: "diy",
      status: "paid",
      currency: "SAR",
      concept,
      images: [userId + "/" + invoiceId + "/0.jpg"],
    };
    expect(verifiedPack(input, userId, invoiceId).concept.items).toHaveLength(concept.items.length);
    for (const patch of [
      { ownerId: invoiceId },
      { invoiceId: userId },
      { status: "refunded" },
      { images: [userId + "/" + invoiceId + "/../0.jpg"] },
      { kind: "installation" },
      { concept: { ...concept, items: [] } },
    ]) {
      expect(() => verifiedPack({ ...input, ...patch }, userId, invoiceId)).toThrow();
    }
  });
  it("rejects unapproved checkout origins and bogus channel counts", () => {
    const origin = "https://checkout.example.test";
    expect(hostedCheckout(origin + "/order", origin)).toBe(origin + "/order");
    for (const url of [
      origin + ".other.test",
      "http://checkout.example.test",
      "https://u@checkout.example.test/",
    ])
      expect(() => hostedCheckout(url, origin)).toThrow();
    expect(
      salesReport.safeParse({ sales: [], channels: [{ channel: "a", customers: 5, leads: 2 }] })
        .success,
    ).toBe(false);
  });
});
