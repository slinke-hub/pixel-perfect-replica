import { useMutation, useQueryClient } from "@tanstack/react-query";
import { submitRequest } from "@/features/business/portal.functions";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { submitInstallationRequestInputSchema } from "@/features/events/installation-contract";
import { installationTranslations } from "@/features/events/installation-translations";

type Props = {
  designTitle: string;
  projectId: string;
  conceptIndex: number;
  designImages?: string[];
  language?: "en" | "ar";
  prefill?: { name?: string; email?: string; phone?: string };
};

export function InstallationRequestDialog({
  designTitle,
  projectId,
  conceptIndex,
  designImages = [],
  language = "en",
  prefill,
}: Props) {
  const [open, setOpen] = useState(false);
  const [submissionKey, setSubmissionKey] = useState("");
  const t = installationTranslations[language];
  const [errors, setErrors] = useState<string[]>([]);
  const client = useQueryClient();
  const send = useMutation({
    mutationFn: submitRequest,
    retry: false,
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["business", "requests"] });
    },
  });
  function validate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    const result = submitInstallationRequestInputSchema.safeParse({ ...data, conceptIndex });
    if (result.success && !send.isPending && !send.isSuccess) send.mutate({ data: result.data });
    setErrors(result.success ? [] : result.error.issues.map((issue) => issue.path.join(".")));
  }
  const field = (
    key: keyof typeof installationTranslations.en,
    name: string,
    type = "text",
    required = false,
    value?: string,
  ) => (
    <label className="grid gap-1.5 text-sm" key={name}>
      <span>
        {t[key]}
        {required ? " *" : ""}
      </span>
      <input
        className="h-10 rounded-md border border-input bg-background px-3 text-sm"
        name={name}
        type={type}
        required={required}
        defaultValue={value}
        aria-invalid={errors.includes(name)}
      />
      {errors.includes(name) && <span className="text-xs text-destructive">{t.invalid}</span>}
    </label>
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen && !submissionKey) setSubmissionKey(crypto.randomUUID());
        setOpen(nextOpen);
      }}
    >
      <DialogTrigger asChild>
        <Button>{t.open}</Button>
      </DialogTrigger>
      <DialogContent
        dir={language === "ar" ? "rtl" : "ltr"}
        className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
      >
        <DialogTitle>{t.title}</DialogTitle>
        <DialogDescription>
          {language === "ar"
            ? "أرسل تفاصيل المناسبة للحصول على عرض سعر من فريق وهج."
            : "Share your event details for a quote from the Wahaj team."}
        </DialogDescription>
        {send.isSuccess ? (
          <p role="status">
            {language === "ar"
              ? "استلمنا طلبك. تابعه في لوحة التحكم."
              : "Request received. Track it on your dashboard."}
          </p>
        ) : (
          <form onSubmit={validate} className="grid gap-5">
            <input type="hidden" name="projectId" value={projectId} />
            <input type="hidden" name="conceptIndex" value={conceptIndex} />
            <input type="hidden" name="submissionKey" value={submissionKey} />
            <section className="grid gap-3 sm:grid-cols-2">
              <h3 className="sm:col-span-2 text-sm font-semibold">{t.required}</h3>
              {field("name", "name", "text", true, prefill?.name)}
              {field("phone", "phone", "tel", true, prefill?.phone)}
              {field("email", "email", "email", true, prefill?.email)}
              {field("location", "location", "text", true)}
            </section>
            <section className="grid gap-3 sm:grid-cols-2">
              <h3 className="sm:col-span-2 text-sm font-semibold">{t.optional}</h3>
              {field("company", "company")}
              {field("eventDate", "eventDate", "date")}
              {field("venue", "venue")}
              {field("budget", "budget", "number")}
              <label className="grid gap-1.5 text-sm">
                <span>{t.contact}</span>
                <select
                  name="contact"
                  className="h-10 rounded-md border border-input bg-background px-3"
                >
                  <option value="">{t.select}</option>
                  <option value="phone">{t.phoneContact}</option>
                  <option value="email">{t.emailContact}</option>
                  <option value="whatsapp">{t.whatsapp}</option>
                </select>
              </label>
              <label className="grid gap-1.5 text-sm sm:col-span-2">
                <span>{t.notes}</span>
                <textarea
                  name="notes"
                  className="min-h-20 rounded-md border border-input bg-background p-3"
                />
              </label>
            </section>
            <div className="rounded-md border border-border bg-muted/40 p-3 text-xs leading-5">
              <p>
                <strong>{t.design}:</strong> {designTitle}
              </p>
              <p>
                {t.images}: {designImages.length}
              </p>
              <p className="mt-2">{t.privacy}</p>
              {send.isError && (
                <p role="alert">
                  {language === "ar"
                    ? "تعذّر تأكيد الطلب. تحقق من طلباتك قبل المحاولة مجدداً."
                    : "We couldn't confirm your request. Check your dashboard before trying again."}
                </p>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                {t.close}
              </Button>
              <Button type="submit" disabled={send.isPending}>
                {t.submit}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
