import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { FileDown, Hammer, PencilRuler } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { InstallationRequestDialog } from "@/components/InstallationRequestDialog";
import { usePreferences } from "@/features/events/preferences-context";
import { sampleConcepts, type Concept, type Project } from "@/features/events/model";
import { getQuote, paidPack, startCheckout } from "./portal.functions";
import { money } from "./commerce";
import { protectedQuery, usePortal } from "./use-portal";

export function DownloadButton({
  order,
}: {
  order: { invoiceId: string } | { sampleIndex: number; currency: string };
}) {
  const { language } = usePreferences();
  const ar = language === "ar";
  const download = useMutation({
    retry: false,
    mutationFn: async () => {
      const { downloadDesign } = await import("./design-pdf");
      if ("sampleIndex" in order) {
        const sample = sampleConcepts[order.sampleIndex];
        if (!sample?.image) throw new Error();
        return downloadDesign(
          { concept: sample, images: [sample.image], currency: order.currency },
          language,
          true,
        );
      }
      const pack = await paidPack({ data: { invoiceId: order.invoiceId } });
      await downloadDesign(pack, language);
    },
  });
  return (
    <div>
      <Button disabled={download.isPending} onClick={() => download.mutate()}>
        <FileDown />
        {download.isPending
          ? ar
            ? "جارٍ التجهيز…"
            : "Preparing…"
          : "sampleIndex" in order
            ? ar
              ? "تحميل نموذج PDF"
              : "Download sample PDF"
            : ar
              ? "تحميل ملف PDF"
              : "Download DIY PDF"}
      </Button>
      {download.isError && (
        <p role="alert">
          {ar
            ? "تعذّر إعداد الملف. أعد المحاولة."
            : "Unable to prepare the complete PDF. Please try again."}
        </p>
      )}
    </div>
  );
}

export function Fulfillment({
  project,
  index,
  concept,
}: {
  project: Project;
  index: number;
  concept: Concept;
}) {
  const { language } = usePreferences();
  const ar = language === "ar";
  const { permissions, user, access } = usePortal();
  const [mode, setMode] = useState<"team" | "diy" | null>(null);
  const selected = { projectId: project.id, conceptIndex: index };
  const canBuy =
    !!permissions?.commerce && !project.is_sample && !!concept.image && !!concept.items.length;
  const price = useQuery({
    ...protectedQuery,
    queryKey: ["business", "quote", user?.id, selected],
    queryFn: () => getQuote({ data: selected }),
    enabled: mode === "diy" && canBuy,
  });
  const checkout = useMutation({
    retry: false,
    mutationFn: async (quoteId: string) => {
      const url = await startCheckout({ data: { ...selected, quoteId } });
      window.location.assign(url);
    },
  });
  const offer = price.isError ? undefined : price.data;
  if (permissions?.role && permissions.role !== "customer") return null;
  return (
    <section className="mb-6 rounded-xl border bg-card p-5 sm:p-6">
      <h2 className="font-display text-2xl">
        {ar ? "كيف تود تنفيذ الفكرة؟" : "How would you like to bring this to life?"}
      </h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {(["team", "diy"] as const).map((option) => {
          const team = option === "team";
          const Icon = team ? Hammer : PencilRuler;
          return (
            <button
              key={option}
              type="button"
              aria-pressed={mode === option}
              onClick={() => setMode(option)}
              className="flex gap-3 rounded-lg border p-4 text-start hover:border-primary aria-pressed:border-primary aria-pressed:bg-primary/5"
            >
              <Icon className="mt-1 size-5 shrink-0 text-primary" />
              <span>
                <strong className="block text-sm">
                  {team
                    ? ar
                      ? "التنفيذ مع وهج"
                      : "Let Wahaj set it up"
                    : ar
                      ? "نفّذها بنفسك"
                      : "Do it yourself"}
                </strong>
                <span className="mt-1 block text-sm text-muted-foreground">
                  {team
                    ? ar
                      ? "احصل على عرض سعر لتنفيذ التصميم في موقعك."
                      : "Request a quote for on-site styling and installation."
                    : ar
                      ? "اشترِ ملف PDF للصور وخطة التنسيق وقائمة المشتريات."
                      : "Buy the PDF with concept images, styling instructions and the complete shopping list."}
                </span>
              </span>
            </button>
          );
        })}
      </div>
      {mode && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t pt-4 text-sm">
          <p className="min-w-0 break-words">
            {concept.name} · {concept.items.length} {ar ? "عناصر" : "items"}
          </p>
          {project.is_sample ? (
            mode === "diy" ? (
              <DownloadButton order={{ sampleIndex: index, currency: project.currency }} />
            ) : (
              <Link className="underline" to="/create">
                {ar ? "أنشئ تصميمك لطلب التنفيذ" : "Create your own design to request installation"}
              </Link>
            )
          ) : access.isPending ? (
            <p role="status">…</p>
          ) : mode === "team" ? (
            permissions?.installation ? (
              <InstallationRequestDialog
                designTitle={concept.name}
                projectId={project.id}
                conceptIndex={index}
                designImages={concept.image ? [concept.image] : []}
                language={language}
                prefill={{
                  name:
                    user?.user_metadata?.["display_name"] ??
                    user?.user_metadata?.["full_name"] ??
                    "",
                  email: user?.email ?? "",
                  phone: user?.phone ?? "",
                }}
              />
            ) : (
              <p role="status">
                {ar
                  ? "طلبات التنفيذ غير متاحة حاليًا."
                  : "Installation requests are currently unavailable."}
              </p>
            )
          ) : !concept.image || !concept.items.length ? (
            <p>
              {ar
                ? "يلزم توفر صورة وقائمة المشتريات."
                : "A preview image and shopping list are required."}
            </p>
          ) : !canBuy || offer?.status === "unavailable" ? (
            <p role="status">
              {ar ? "الدفع غير متاح حاليًا." : "Checkout is currently unavailable."}
            </p>
          ) : price.isError ? (
            <Button variant="outline" onClick={() => void price.refetch()}>
              {ar ? "إعادة المحاولة" : "Retry price check"}
            </Button>
          ) : offer?.status === "paid" ? (
            <DownloadButton order={{ invoiceId: offer.invoiceId }} />
          ) : offer?.status === "available" ? (
            <Button
              disabled={checkout.isPending || price.isFetching}
              onClick={() => checkout.mutate(offer.quoteId)}
            >
              {ar ? "الدفع" : "Pay"} · {money(offer.amountMinor, offer.currency, ar)}
            </Button>
          ) : (
            <p role="status">…</p>
          )}
          {checkout.isError && mode === "diy" && (
            <p role="alert">
              {ar
                ? "تعذّر فتح الدفع. حدّث الصفحة."
                : "Unable to open checkout. Refresh to check the latest price."}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
