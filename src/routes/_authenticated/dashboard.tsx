import { useWebMCP } from "use-webmcp-tool";
import { runWebMCPTool } from "@/lib/webmcp-telemetry";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, CalendarDays, Plus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { projectsQuery } from "@/features/events/queries";
import { useAccount } from "@/features/events/auth-context";
import { usePreferences } from "@/features/events/preferences-context";
import { images, isIllustrativeFallbackImage, meta } from "@/features/events/model";
import { DashboardProjectsState } from "@/features/events/DashboardProjectsState";
import { DashboardHub } from "@/features/business/DashboardHub";

// Exported so localization tests can assert the dashboard's actual rendered copy.
// eslint-disable-next-line react-refresh/only-export-components
export const dashboardTranslations = {
  en: {
    eyebrow: "YOUR PERSONAL DESIGN COLLECTION",
    hello: "Hello",
    subtitle: "Something wonderful is taking shape.",
    create: "New event design",
    events: "Your events",
    recent: "Recently created",
    sample: "Sample design",
    illustrative: "Illustrative fallback",
    guests: "guests",
    empty: "A new celebration awaits",
  },
  ar: {
    eyebrow:
      "\u0645\u062c\u0645\u0648\u0639\u062a\u0643 \u0627\u0644\u062e\u0627\u0635\u0629 \u0645\u0646 \u0627\u0644\u062a\u0635\u0627\u0645\u064a\u0645",
    hello: "\u0645\u0631\u062d\u0628\u0627\u064b",
    subtitle:
      "\u0647\u0646\u0627 \u062a\u0628\u062f\u0623 \u0645\u0646\u0627\u0633\u0628\u062a\u0643 \u0627\u0644\u0645\u0645\u064a\u0632\u0629.",
    create:
      "\u062a\u0635\u0645\u064a\u0645 \u0645\u0646\u0627\u0633\u0628\u0629 \u062c\u062f\u064a\u062f\u0629",
    events: "\u0645\u0646\u0627\u0633\u0628\u0627\u062a\u0643",
    recent: "\u0627\u0644\u0623\u062d\u062f\u062b",
    sample: "\u062a\u0635\u0645\u064a\u0645 \u062a\u062c\u0631\u064a\u0628\u064a",
    illustrative:
      "\u0631\u0633\u0645 \u062a\u0648\u0636\u064a\u062d\u064a \u0645\u0624\u0642\u062a",
    guests: "\u0636\u064a\u0641\u0627\u064b",
    empty:
      "\u0645\u0646\u0627\u0633\u0628\u0629 \u062c\u062f\u064a\u062f\u0629 \u0628\u0627\u0646\u062a\u0638\u0627\u0631\u0643",
  },
} as const;

const EMPTY_SCHEMA = { type: "object", properties: {}, additionalProperties: false } as const;
export const Route = createFileRoute("/_authenticated/dashboard")({
  validateSearch: (search: Record<string, unknown>): { view?: string } =>
    typeof search["view"] === "string" ? { view: search["view"] } : {},
  head: () =>
    meta("My event designs", "Your saved event styling concepts, budgets and decor checklists."),
  component: Dashboard,
});

function Dashboard() {
  const { view } = Route.useSearch();
  return (
    <DashboardHub view={view ?? "designs"}>
      <Designs />
    </DashboardHub>
  );
}

function Designs() {
  const projectsQueryState = useQuery({ ...projectsQuery(), retry: false });
  const projects = projectsQueryState.data ?? [];
  const { user } = useAccount();
  const { language } = usePreferences();
  const ar = language === "ar";
  const t = dashboardTranslations[language];
  useWebMCP({
    name: "list_visible_events",
    description: "List the event design projects currently shown on the WAHAJ dashboard.",
    inputSchema: EMPTY_SCHEMA,
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: () =>
      runWebMCPTool("list_visible_events", () =>
        projects.length === 0
          ? "No event projects are currently shown."
          : projects
              .map(
                (p) =>
                  `${p.id}: ${p.title} (${p.event_type}, ${p.guests} guests, ${p.currency} ${p.budget.toLocaleString()}${p.is_sample ? ", sample" : ""})`,
              )
              .join("\n"),
      ),
  });
  const name =
    user?.user_metadata["display_name"] || user?.user_metadata["full_name"] || (ar ? "" : "there");
  return (
    <div>
      <div className="flex flex-wrap justify-between items-end gap-6">
        <div>
          <p className="eyebrow mb-3">{t.eyebrow}</p>
          <h1 className="section-heading">
            {t.hello}
            {name ? `, ${name}` : ""}.
          </h1>
          <p className="text-sm text-muted-foreground mt-3">{t.subtitle}</p>
        </div>
        <Button asChild size="lg">
          <Link to="/create">
            <Plus />
            {t.create}
          </Link>
        </Button>
      </div>
      <div className="flex justify-between border-b border-border pb-4 mt-12">
        <h2 className="font-display text-2xl">
          {t.events}{" "}
          <span className="text-sm text-muted-foreground font-sans ml-2">{projects.length}</span>
        </h2>
        <span className="text-xs text-muted-foreground">{t.recent}</span>
      </div>
      {projectsQueryState.isPending ? (
        <DashboardProjectsState kind="loading" language={language} />
      ) : projectsQueryState.isError && !projectsQueryState.data ? (
        <DashboardProjectsState
          kind="error"
          error={projectsQueryState.error}
          language={language}
          retrying={projectsQueryState.isFetching}
          onRetry={() => void projectsQueryState.refetch()}
        />
      ) : projectsQueryState.data?.length ? (
        <>
          {projectsQueryState.isError && (
            <DashboardProjectsState
              kind="error"
              error={projectsQueryState.error}
              language={language}
              retrying={projectsQueryState.isFetching}
              onRetry={() => void projectsQueryState.refetch()}
            />
          )}
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6 mt-7">
            {projects.map((p, i) => (
              <Link key={p.id} to="/project/$id" params={{ id: p.id }} className="concept-card">
                <div className="relative">
                  <img src={p.designs[0]?.image || images[i % 3]} alt={p.title} />
                  {(!p.designs[0]?.image || isIllustrativeFallbackImage(p.designs[0].image)) && (
                    <span className="absolute bottom-3 left-3 px-2 py-1 text-[10px] bg-background/80 rounded-sm">
                      {t.illustrative}
                    </span>
                  )}
                  {p.is_sample && (
                    <span className="absolute top-3 left-3 px-2 py-1 text-[10px] bg-background/80 rounded-sm">
                      {t.sample}
                    </span>
                  )}
                </div>
                <div className="p-5">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] text-primary">{p.event_type}</span>
                    <ArrowUpRight className="size-4 text-primary" />
                  </div>
                  <h2 className="font-display text-2xl mt-2">{p.title}</h2>
                  <div className="flex justify-between text-[11px] text-muted-foreground mt-4">
                    <span className="flex items-center gap-2">
                      <Users className="size-3" />
                      {p.guests} {t.guests}
                    </span>
                    <span>
                      {p.currency} {p.budget.toLocaleString(ar ? "ar-SA" : "en-SA")}
                    </span>
                  </div>
                  <div className="border-t border-border mt-4 pt-3 text-[10px] text-muted-foreground flex gap-2 items-center">
                    <CalendarDays className="size-3" />
                    {new Date(p.created_at).toLocaleDateString(ar ? "ar-SA" : "en-GB", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                  </div>
                </div>
              </Link>
            ))}
            <Link
              to="/create"
              className="border border-dashed border-border rounded-md min-h-72 flex flex-col items-center justify-center gap-4 text-muted-foreground hover:border-primary hover:text-primary"
            >
              <Plus className="size-8" strokeWidth={1} />
              <span className="text-sm">{t.empty}</span>
            </Link>
          </div>
        </>
      ) : projectsQueryState.isError ? (
        <DashboardProjectsState
          kind="error"
          error={projectsQueryState.error}
          language={language}
          retrying={projectsQueryState.isFetching}
          onRetry={() => void projectsQueryState.refetch()}
        />
      ) : (
        <DashboardProjectsState kind="empty" language={language} />
      )}
    </div>
  );
}
