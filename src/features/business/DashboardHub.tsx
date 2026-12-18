import { type ReactNode, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { usePreferences } from "@/features/events/preferences-context";
import { protectedQuery, usePortal } from "./use-portal";
import { DownloadButton } from "./Fulfillment";
import { Directory, RequestList, RequestStatus } from "./Staff";
import { invoiceHistory, pipeline, report } from "./portal.functions";
import { money } from "./commerce";

export function DashboardHub({ view, children }: { view: string; children: ReactNode }) {
  const { language } = usePreferences();
  const ar = language === "ar";
  const { access, user, permissions } = usePortal();
  const role = permissions?.role;
  const admin = role === "administrator",
    employee = role === "employee";
  const staff = admin || employee;
  const current = employee && view === "designs" ? "requests" : view;
  const tabs = [
    ...(!employee ? [["designs", ar ? "تصاميمي" : "My designs"]] : []),
    [
      "requests",
      employee ? (ar ? "مهامي" : "My assignments") : ar ? "طلبات التنفيذ" : "Installations",
    ],
    ...(!staff ? [["invoices", ar ? "الفواتير" : "Invoices"]] : []),
    ...(admin
      ? [
          ["users", ar ? "المستخدمون" : "Manage users"],
          ["sales", ar ? "المبيعات والتسويق" : "Sales & marketing"],
        ]
      : []),
    ["account", ar ? "حسابي" : "My account"],
  ] as [string, string][];
  const title = tabs.find(([id]) => id === current)?.[1];
  const unavailable = (
    <p role="status">
      {ar ? "هذه الخدمة غير متاحة حاليًا." : "This service is currently unavailable."}
    </p>
  );
  return (
    <main className="shell page-section" dir={ar ? "rtl" : "ltr"}>
      {access.isPending ? (
        <p role="status">{ar ? "جارٍ التحميل…" : "Loading your dashboard…"}</p>
      ) : access.isError ? (
        <div role="alert">
          {ar ? "تعذّر التحقق من صلاحيات الحساب." : "Unable to verify your account permissions."}{" "}
          <Button onClick={() => void access.refetch()}>{ar ? "إعادة المحاولة" : "Retry"}</Button>
        </div>
      ) : !user || role === "inactive" ? (
        <p role="alert">{ar ? "الحساب غير نشط." : "This account is inactive."}</p>
      ) : (
        <>
          {staff && (
            <p className="eyebrow mb-3">
              {admin
                ? ar
                  ? "لوحة الإدارة"
                  : "Administrator dashboard"
                : ar
                  ? "مساحة الموظف"
                  : "Employee workspace"}
            </p>
          )}
          <nav
            aria-label={ar ? "لوحة التحكم" : "Dashboard"}
            className="flex flex-wrap gap-2 border-b pb-5 mb-9"
          >
            {tabs.map(([id, label]) => (
              <Button key={id} asChild variant={current === id ? "default" : "outline"} size="sm">
                <Link
                  aria-current={current === id ? "page" : undefined}
                  to="/dashboard"
                  search={{ view: id }}
                >
                  {label}
                </Link>
              </Button>
            ))}
          </nav>
          {!title ? (
            <p role="alert">
              {ar ? "لا تملك صلاحية الوصول إلى هذه الصفحة." : "You don’t have access to this page."}
            </p>
          ) : current === "designs" ? (
            children
          ) : (
            <section className="space-y-6" key={user.id + current + role}>
              <h1 className="section-heading">{title}</h1>
              {current === "account" && <Account email={user.email ?? ""} ar={ar} />}
              {current === "invoices" &&
                (permissions?.commerce ? <Invoices id={user.id} ar={ar} /> : unavailable)}
              {current === "users" && admin && <Directory id={user.id} ar={ar} />}
              {current === "sales" && admin && <Sales id={user.id} ar={ar} />}
              {current === "requests" &&
                (role ? <RequestList id={user.id} ar={ar} role={role} /> : unavailable)}
            </section>
          )}
        </>
      )}
    </main>
  );
}
function Account({ ar, email }: { ar: boolean; email: string }) {
  const reset = useMutation({
    retry: false,
    mutationFn: async () => {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + "/reset-password",
      });
      if (error) throw new Error();
    },
  });
  return (
    <div className="rounded-xl border bg-card p-6 space-y-5">
      <p className="break-all" dir="auto">
        {email}
      </p>
      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link to="/profile">{ar ? "تعديل الملف الشخصي" : "Edit profile"}</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link to="/profile" hash="security">
            {ar ? "تغيير كلمة المرور" : "Change password"}
          </Link>
        </Button>
        <Button
          variant="outline"
          disabled={!email || reset.isPending || reset.isSuccess}
          onClick={() => reset.mutate()}
        >
          {ar ? "إرسال رابط إعادة التعيين" : "Email password reset link"}
        </Button>
      </div>
      {reset.isSuccess && (
        <p role="status">
          {ar ? "تحقق من بريدك الإلكتروني." : "Check your inbox for a reset link."}
        </p>
      )}
      {reset.isError && (
        <p role="alert">{ar ? "تعذّر إرسال الرابط." : "Couldn't send the reset link."}</p>
      )}
    </div>
  );
}
function Invoices({ ar, id }: { ar: boolean; id: string }) {
  const list = useQuery({
    ...protectedQuery,
    queryKey: ["business", "invoices", id],
    queryFn: () => invoiceHistory(),
  });
  if (list.isError)
    return (
      <Button onClick={() => void list.refetch()}>
        {ar ? "إعادة تحميل الفواتير" : "Retry loading invoices"}
      </Button>
    );
  if (!list.data) return <p role="status">…</p>;
  if (!list.data.length) return <p>{ar ? "لا توجد فواتير بعد." : "No invoices yet."}</p>;
  return (
    <ul className="divide-y">
      {list.data.map((row) => (
        <li key={row.invoiceId} className="flex items-center flex-wrap gap-5 py-5">
          <div className="me-auto">
            <h2 className="font-display text-xl">{row.title}</h2>
            <p className="text-sm text-muted-foreground">
              {row.number} · {new Date(row.issuedAt).toLocaleDateString(ar ? "ar" : "en")}
            </p>
          </div>
          <p>
            {money(row.amountMinor, row.currency, ar)} ·{" "}
            {ar
              ? { open: "مفتوحة", paid: "مدفوعة", void: "ملغاة", refunded: "مستردة" }[row.status]
              : row.status}
          </p>
          {row.kind === "diy" && row.status === "paid" && (
            <DownloadButton order={{ invoiceId: row.invoiceId }} />
          )}
        </li>
      ))}
    </ul>
  );
}
function Sales({ id, ar }: { id: string; ar: boolean }) {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const stats = useQuery({
    ...protectedQuery,
    queryKey: ["business", "pipeline", id, days],
    queryFn: () =>
      pipeline({
        data: {
          from: new Date(Date.now() - days * 86400000).toISOString(),
          to: new Date().toISOString(),
        },
      }),
  });
  const sales = useQuery({
    ...protectedQuery,
    queryKey: ["business", "report", id, days],
    queryFn: () => report({ data: { days } }),
  });
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {([7, 30, 90] as const).map((n) => (
          <Button
            key={n}
            aria-pressed={days === n}
            variant={n === days ? "default" : "outline"}
            onClick={() => setDays(n)}
          >
            {ar ? "آخر " + n + " أيام" : "Last " + n + " days"}
          </Button>
        ))}
        <Button
          variant="ghost"
          onClick={() => {
            void stats.refetch();
            void sales.refetch();
          }}
        >
          {ar ? "تحديث" : "Refresh"}
        </Button>
      </div>
      <h2 className="font-display text-2xl">
        {ar ? "طلبات التنفيذ حسب الحالة" : "Installation requests by status"}
      </h2>
      {stats.isError ? (
        <p role="alert">{ar ? "تعذّر تحميل الطلبات." : "Requests unavailable."}</p>
      ) : stats.data ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {Object.entries(stats.data.requestCountByStatus).map(([key, n]) => (
            <div key={key} className="rounded-lg border bg-card p-4">
              <p className="text-sm">
                <RequestStatus status={key} ar={ar} />
              </p>
              <strong className="text-2xl">{n}</strong>
            </div>
          ))}
        </div>
      ) : (
        <p>…</p>
      )}
      {sales.isError ? (
        <p role="status">
          {ar
            ? "بيانات المدفوعات والتسويق غير متاحة."
            : "Payment and marketing reports are unavailable."}
        </p>
      ) : sales.data ? (
        <>
          <h2 className="font-display text-2xl">{ar ? "صافي المبيعات" : "Net sales"}</h2>
          {!sales.data.sales.length && <p>{ar ? "لا توجد مبيعات." : "No sales in this period."}</p>}
          {sales.data.sales.map((row) => (
            <div className="rounded-lg border bg-card p-5" key={row.currency}>
              <strong className="font-display text-3xl">
                {money(row.paidMinor - row.refundedMinor, row.currency, ar)}
              </strong>
              <p>
                {row.orders} {ar ? "طلبات مدفوعة" : "paid orders"} ·{" "}
                {money(row.refundedMinor, row.currency, ar)} {ar ? "مستردة" : "refunded"}
              </p>
            </div>
          ))}
          <h2 className="font-display text-2xl">{ar ? "مصادر العملاء" : "Marketing channels"}</h2>
          {!sales.data.channels.length ? (
            <p>{ar ? "لا توجد بيانات تسويقية." : "No channel data in this period."}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    {(ar
                      ? ["المصدر", "المهتمون", "العملاء", "التحويل"]
                      : ["Channel", "Leads", "Customers", "Conversion"]
                    ).map((h) => (
                      <th className="p-2 text-start" key={h}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {sales.data.channels.map((row) => (
                    <tr key={row.channel} className="border-t">
                      {[
                        row.channel,
                        row.leads,
                        row.customers,
                        row.leads ? ((100 * row.customers) / row.leads).toFixed(1) + "%" : "—",
                      ].map((v, i) => (
                        <td className="p-2" key={i}>
                          {v}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : (
        <p>…</p>
      )}
    </>
  );
}
