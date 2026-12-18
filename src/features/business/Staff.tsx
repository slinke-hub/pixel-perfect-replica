import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  applicationRoleSchema,
  canTransitionInstallationRequestStatus,
  installationRequestStatusSchema,
} from "@/features/events/installation-contract";
import { changeRequest, directory, editUser, requestDetails, requests } from "./portal.functions";
import { protectedQuery } from "./use-portal";

type Props = { id: string; ar: boolean };
type Role = (typeof applicationRoleSchema.options)[number];
type Member = Awaited<ReturnType<typeof directory>>["users"][number];
const field = "rounded-md border bg-background px-3 py-2 text-sm max-w-full";
const roles = { customer: "عميل", administrator: "مدير", employee: "موظف" };
const statuses: Record<string, string> = {
  new: "جديد",
  assigned: "تم الإسناد",
  contacted: "تم التواصل",
  quotation_in_progress: "إعداد العرض",
  quotation_sent: "تم إرسال العرض",
  approved: "تم القبول",
  in_progress: "قيد التنفيذ",
  completed: "مكتمل",
  cancelled: "ملغي",
  declined: "مرفوض",
};
function label(status: string, ar: boolean) {
  return ar ? statuses[status] : status.replaceAll("_", " ");
}
export function RequestStatus({ status, ar }: { status: string; ar: boolean }) {
  return <span className="capitalize">{label(status, ar)}</span>;
}
function useFeedback(ar: boolean) {
  const client = useQueryClient();
  return {
    retry: false,
    onSuccess: () => {
      toast.success(ar ? "تم الحفظ" : "Changes saved");
      void client.invalidateQueries({ queryKey: ["business"] });
    },
    onError: () => {
      toast.error(
        ar
          ? "تعذّر تأكيد التعديل. تحقق من أحدث البيانات."
          : "Change not confirmed. Check the latest records.",
      );
      void client.invalidateQueries({ queryKey: ["business"] });
    },
  };
}
function useDirectory(id: string, employeesOnly = false, enabled = true) {
  const [search, setSearch] = useState("");
  const [after, setAfter] = useState<string>();
  const result = useQuery({
    ...protectedQuery,
    queryKey: ["business", "users", id, search, after, employeesOnly],
    enabled,
    queryFn: () =>
      directory({
        data: {
          limit: 25,
          ...(employeesOnly ? { role: "employee" as const, accountStatus: "active" as const } : {}),
          ...(search ? { search } : {}),
          ...(after ? { cursorUserId: after } : {}),
        },
      }),
  });
  return {
    result,
    search,
    after,
    setAfter,
    filter: (s: string) => {
      setSearch(s);
      setAfter(undefined);
    },
  };
}
function Search({ model, ar }: { model: ReturnType<typeof useDirectory>; ar: boolean }) {
  const { after, setAfter, filter, result } = model;
  const next = result.data?.nextCursorUserId;
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        filter(String(new FormData(e.currentTarget).get("q") ?? "").trim());
      }}
    >
      <input
        type="search"
        className={field}
        name="q"
        maxLength={120}
        placeholder={ar ? "الاسم أو البريد" : "Name or email"}
        aria-label={ar ? "البحث عن مستخدم" : "Find user"}
      />
      <Button variant="outline">{ar ? "بحث" : "Search"}</Button>
      {after && (
        <Button type="button" variant="outline" onClick={() => setAfter(undefined)}>
          {ar ? "البداية" : "First page"}
        </Button>
      )}
      {next && (
        <Button type="button" variant="outline" onClick={() => setAfter(next)}>
          {ar ? "التالي" : "Next page"}
        </Button>
      )}
      {result.isError ? (
        <Button type="button" onClick={() => void result.refetch()}>
          {ar ? "إعادة المحاولة" : "Retry"}
        </Button>
      ) : result.isPending ? (
        <span>…</span>
      ) : (
        !result.data.users.length && <span>{ar ? "لا توجد نتائج" : "No matches"}</span>
      )}
    </form>
  );
}
export function Directory({ id, ar }: Props) {
  const model = useDirectory(id);
  return (
    <>
      <Search ar={ar} model={model} />
      <div className="divide-y">
        {!model.result.isError &&
          model.result.data?.users.map((user) => (
            <MemberRow
              key={user.userId + user.updatedAt + user.membershipUpdatedAt + user.role}
              user={user}
              ar={ar}
              self={id === user.userId}
            />
          ))}
      </div>
    </>
  );
}
function MemberRow({ user, ar, self }: { user: Member; ar: boolean; self: boolean }) {
  const [open, setOpen] = useState(false);
  const feedback = useFeedback(ar);
  const save = useMutation({
    ...feedback,
    mutationFn: (data: Parameters<typeof editUser>[0]["data"]) => editUser({ data }),
    onSuccess: () => {
      setOpen(false);
      feedback.onSuccess();
    },
  });
  const canEditRole =
    user.emailVerified && user.accountStatus === "active" && user.membershipUpdatedAt !== undefined;
  return (
    <article className="py-5">
      <div className="flex flex-wrap items-center gap-4">
        <div className="me-auto min-w-0 break-all">
          <h2 className="font-medium">{user.displayName || user.email}</h2>
          {user.displayName && <p className="text-sm text-muted-foreground">{user.email}</p>}
        </div>
        <span className="text-sm capitalize">
          {ar ? roles[user.role] : user.role} ·{" "}
          {ar
            ? { active: "نشط", suspended: "موقوف", disabled: "معطّل" }[user.accountStatus]
            : user.accountStatus}
        </span>
        {self ? (
          <span>{ar ? "أنت" : "You"}</span>
        ) : (
          user.accountStatus !== "disabled" && (
            <Button variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
              {ar ? "إدارة" : "Manage"}
            </Button>
          )
        )}
      </div>
      {open && (
        <form
          className="mt-4 flex flex-wrap items-end gap-3 rounded-lg bg-muted p-4"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const action = String(form.get("action"));
            const common = { userId: user.userId, reason: String(form.get("reason")).trim() };
            if (!common.reason) return;
            if (action === "active" || action === "suspended") {
              save.mutate({ ...common, accountStatus: action, expectedUpdatedAt: user.updatedAt });
            } else if (canEditRole) {
              const role = applicationRoleSchema.parse(action);
              save.mutate({
                ...common,
                role:
                  role === "customer"
                    ? user.role === "administrator"
                      ? "administrator"
                      : "employee"
                    : role,
                active: role !== "customer",
                expectedUpdatedAt: user.membershipUpdatedAt ?? user.updatedAt,
              });
            }
          }}
        >
          <label className="grid gap-2 text-sm">
            {ar ? "التغيير" : "Change"}
            <select className={field} name="action" required defaultValue="">
              <option disabled value="">
                {ar ? "اختر إجراء" : "Choose action"}
              </option>
              {user.accountStatus === "active" ? (
                <option value="suspended">{ar ? "تعليق الحساب" : "Suspend account"}</option>
              ) : (
                <option value="active">{ar ? "إعادة تفعيل الحساب" : "Reactivate account"}</option>
              )}
              {canEditRole &&
                applicationRoleSchema.options
                  .filter((r) => r !== user.role)
                  .map((r) => (
                    <option value={r} key={r}>
                      {ar ? "تغيير الدور إلى " + roles[r] : "Change role to " + r}
                    </option>
                  ))}
            </select>
          </label>
          <label className="grid gap-2 text-sm grow">
            {ar ? "السبب" : "Audit reason"}
            <input name="reason" required maxLength={500} pattern=".*\S.*" className={field} />
          </label>
          <Button disabled={save.isPending}>{ar ? "تأكيد التعديل" : "Confirm change"}</Button>
        </form>
      )}
    </article>
  );
}

function RequestDetails({ id, ar, requestId, role }: Props & { requestId: string; role: Role }) {
  const [open, setOpen] = useState(false);
  const details = useQuery({
    ...protectedQuery,
    queryKey: ["business", "details", id, role, requestId],
    enabled: open,
    refetchInterval: open ? 240000 : false,
    queryFn: () => requestDetails({ data: { requestId } }),
  });
  const d = details.data;
  return (
    <div>
      <Button variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? (ar ? "إخفاء التفاصيل" : "Hide details") : ar ? "عرض التفاصيل" : "View details"}
      </Button>
      {open &&
        (details.isError ? (
          <Button variant="ghost" onClick={() => void details.refetch()}>
            {ar ? "إعادة المحاولة" : "Retry details"}
          </Button>
        ) : !d ? (
          <p>…</p>
        ) : (
          <div className="mt-4 grid gap-4 break-words text-sm md:grid-cols-2">
            <div className="space-y-2">
              <p>
                {d.contact.name} · {d.contact.email} · <bdi>{d.contact.phone}</bdi>
              </p>
              <p>
                {[d.event.eventDate, d.event.venue, d.contact.location].filter(Boolean).join(" · ")}
              </p>
              <p>{d.event.notes}</p>
              <ul className="list-disc ps-5">
                {d.items.map((name, i) => (
                  <li key={i}>{name}</li>
                ))}
              </ul>
              {d.history.map(
                (entry, i) =>
                  entry.message && (
                    <p className="rounded-md bg-muted p-3" key={i}>
                      {entry.toStatus && (
                        <strong>
                          <RequestStatus status={entry.toStatus} ar={ar} /> ·{" "}
                        </strong>
                      )}
                      {entry.message}
                    </p>
                  ),
              )}
            </div>
            <div>
              {d.images.map((image) => (
                <img
                  src={image.url}
                  key={image.url}
                  alt={ar ? "تصميم الطلب" : "Requested design"}
                  referrerPolicy="no-referrer"
                  className="w-full rounded-lg"
                />
              ))}
            </div>
          </div>
        ))}
    </div>
  );
}

type Cursor = { createdAt: string; requestId: string };
export function RequestList({ id, ar, role }: Props & { role: Role }) {
  const [cursor, setCursor] = useState<Cursor>();
  const [assigning, setAssigning] = useState<string>();
  const list = useQuery({
    ...protectedQuery,
    queryKey: ["business", "requests", id, role, cursor],
    queryFn: () => requests({ data: { limit: 25, ...(cursor ? { cursor } : {}) } }),
  });
  const staff = useDirectory(id, true, role === "administrator" && !!assigning);
  const feedback = useFeedback(ar);
  const save = useMutation({
    ...feedback,
    mutationFn: (data: Parameters<typeof changeRequest>[0]["data"]) => changeRequest({ data }),
    onSuccess: () => {
      setAssigning(undefined);
      feedback.onSuccess();
    },
  });
  if (list.isError)
    return (
      <Button onClick={() => void list.refetch()}>
        {ar ? "إعادة تحميل الطلبات" : "Retry loading requests"}
      </Button>
    );
  if (!list.data) return <p>…</p>;
  const { items, nextCursor } = list.data;
  return (
    <>
      {!items.length && <p>{ar ? "لا توجد طلبات." : "No installation requests yet."}</p>}
      {items.map((row) => {
        const options = installationRequestStatusSchema.options.filter(
          (to) =>
            to !== "assigned" &&
            canTransitionInstallationRequestStatus({
              role,
              from: row.status,
              to,
              isAssignedEmployee: "assignedEmployeeId" in row && row.assignedEmployeeId === id,
            }),
        );
        return (
          <article
            key={row.requestId + row.updatedAt}
            className="rounded-xl border bg-card p-5 space-y-4"
          >
            <div className="flex flex-wrap justify-between gap-3">
              <h2 className="font-display text-2xl">{row.designTitle}</h2>
              <RequestStatus status={row.status} ar={ar} />
            </div>
            <p className="text-muted-foreground text-sm">
              {new Date(row.createdAt).toLocaleDateString(ar ? "ar" : "en")}
              {"contactName" in row &&
                "eventLocation" in row &&
                " · " + row.contactName + " · " + row.eventLocation}
            </p>
            <RequestDetails id={id} ar={ar} role={role} requestId={row.requestId} />
            {role === "administrator" &&
              !["cancelled", "declined", "completed"].includes(row.status) && (
                <Button
                  variant="outline"
                  onClick={() =>
                    setAssigning(assigning === row.requestId ? undefined : row.requestId)
                  }
                >
                  {ar ? "إسناد لموظف" : "Assign employee"}
                </Button>
              )}
            {assigning === row.requestId && role === "administrator" && (
              <>
                <Search model={staff} ar={ar} />
                {!staff.result.isError && !!staff.result.data?.users.length && (
                  <form
                    className="flex flex-wrap gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const form = new FormData(e.currentTarget);
                      save.mutate({
                        requestId: row.requestId,
                        employeeId: String(form.get("employee")),
                        reason: String(form.get("reason")),
                      });
                    }}
                  >
                    <select
                      className={field}
                      name="employee"
                      required
                      defaultValue=""
                      aria-label={ar ? "الموظف" : "Employee"}
                    >
                      <option value="" disabled>
                        {ar ? "اختر موظفاً" : "Choose employee"}
                      </option>
                      {staff.result.data.users.map((u) => (
                        <option key={u.userId} value={u.userId}>
                          {u.displayName} · {u.email}
                        </option>
                      ))}
                    </select>
                    <input
                      className={field}
                      name="reason"
                      required
                      maxLength={500}
                      aria-label={ar ? "السبب" : "Reason"}
                      placeholder={ar ? "السبب" : "Reason"}
                    />
                    <Button disabled={save.isPending}>{ar ? "تأكيد" : "Confirm assignment"}</Button>
                  </form>
                )}
              </>
            )}
            {!!options.length && (
              <form
                className="flex flex-wrap gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = new FormData(e.currentTarget);
                  save.mutate({
                    requestId: row.requestId,
                    status: installationRequestStatusSchema.parse(form.get("status")),
                    expectedUpdatedAt: row.updatedAt,
                    reason: String(form.get("reason") ?? ""),
                    customerMessage: String(form.get("customerMessage") ?? ""),
                  });
                }}
              >
                <select
                  required
                  defaultValue=""
                  className={field}
                  name="status"
                  aria-label={ar ? "الحالة" : "Status"}
                >
                  <option value="" disabled>
                    {ar ? "تغيير الحالة" : "Change status"}
                  </option>
                  {options.map((s) => (
                    <option key={s} value={s}>
                      {label(s, ar)}
                    </option>
                  ))}
                </select>
                {role === "administrator" && (
                  <input
                    required
                    name="reason"
                    className={field}
                    aria-label={ar ? "السبب" : "Reason"}
                    maxLength={500}
                    placeholder={ar ? "السبب" : "Reason"}
                  />
                )}
                {role !== "customer" && (
                  <input
                    className={field}
                    name="customerMessage"
                    maxLength={1000}
                    aria-label={ar ? "رسالة للعميل" : "Message to client"}
                    placeholder={ar ? "رسالة للعميل" : "Message to client"}
                  />
                )}
                <Button disabled={save.isPending}>{ar ? "تأكيد الحالة" : "Confirm status"}</Button>
              </form>
            )}
          </article>
        );
      })}
      {cursor && (
        <Button variant="outline" onClick={() => setCursor(undefined)}>
          {ar ? "البداية" : "First page"}
        </Button>
      )}
      {nextCursor && (
        <Button onClick={() => setCursor(nextCursor)}>{ar ? "التالي" : "Next page"}</Button>
      )}
    </>
  );
}
