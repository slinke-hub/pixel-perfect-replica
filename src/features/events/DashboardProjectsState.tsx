import { Button } from "@/components/ui/button";
import { isProjectsSchemaMissingError } from "./dashboardProjectsError";

type DashboardProjectsStateKind = "loading" | "error" | "empty";

type DashboardProjectsStateProps = {
  kind: DashboardProjectsStateKind;
  error?: unknown;
  language: "en" | "ar";
  retrying?: boolean;
  onRetry?: () => void;
};

export function DashboardProjectsState({
  kind,
  error,
  language,
  retrying = false,
  onRetry,
}: DashboardProjectsStateProps) {
  const copy =
    language === "ar"
      ? {
          loading: "جارٍ تحميل تصاميمك…",
          empty: "مناسبة جديدة بانتظارك",
          schemaError:
            "تعذر تحميل تصاميمك لأن خدمة المشاريع غير جاهزة. حاول مرة أخرى، أو تواصل مع الدعم إذا استمرت المشكلة.",
          loadError: "تعذر تحميل تصاميمك. تحقق من الاتصال ثم حاول مرة أخرى.",
          retry: "إعادة المحاولة",
          retrying: "جارٍ إعادة المحاولة…",
        }
      : {
          loading: "Loading your designs…",
          empty: "A new celebration awaits",
          schemaError:
            "Your designs are unavailable because the projects service is not ready. Try again, or contact support if the problem continues.",
          loadError: "We couldn’t load your designs. Check your connection and try again.",
          retry: "Try again",
          retrying: "Retrying…",
        };

  if (kind === "loading") {
    return (
      <div
        className="mt-8 rounded-lg border border-border p-10 text-center text-muted-foreground"
        role="status"
      >
        {copy.loading}
      </div>
    );
  }

  if (kind === "empty") {
    return (
      <div className="mt-8 rounded-lg border border-dashed border-border p-10 text-center text-muted-foreground">
        <p>{copy.empty}</p>
      </div>
    );
  }

  return (
    <section
      className="mt-8 rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-center"
      role="alert"
    >
      <p>{isProjectsSchemaMissingError(error) ? copy.schemaError : copy.loadError}</p>
      <Button
        className="mt-4"
        variant="outline"
        type="button"
        disabled={retrying}
        onClick={onRetry}
      >
        {retrying ? copy.retrying : copy.retry}
      </Button>
    </section>
  );
}
