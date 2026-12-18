import { useWebMCP } from "use-webmcp-tool";
import { runWebMCPTool } from "@/lib/webmcp-telemetry";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import type { CSSProperties } from "react";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  Users,
  MapPin,
  Wallet,
  Maximize2,
  Sparkles,
  Flower2,
  Utensils,
  Lightbulb,
  Check,
  LoaderCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { projectQuery } from "@/features/events/queries";
import { meta, remainingBudget } from "@/features/events/model";
import { supabase } from "@/integrations/supabase/client";
import { renderConcept } from "@/features/events/generation.functions";
import { z } from "zod";
import { ImageLightbox } from "@/components/ImageLightbox";
import { usePreferences } from "@/features/events/preferences-context";
import { Fulfillment } from "@/features/business/Fulfillment";
import { studioTranslations } from "@/features/events/studio-translations";

const EMPTY_SCHEMA = { type: "object", properties: {}, additionalProperties: false } as const;
const SELECT_TAB_SCHEMA = {
  type: "object",
  properties: {
    index: {
      type: "integer",
      minimum: 0,
      maximum: 2,
      description: "Zero-based concept tab index (0, 1, or 2).",
    },
  },
  required: ["index"],
  additionalProperties: false,
} as const;
const SET_CHECKLIST_SCHEMA = {
  type: "object",
  properties: {
    item_index: {
      type: "integer",
      minimum: 0,
      description: "Zero-based index of the checklist item in the active concept.",
    },
    checked: { type: "boolean", description: "True to check the item, false to uncheck it." },
  },
  required: ["item_index", "checked"],
  additionalProperties: false,
} as const;
export const Route = createFileRoute("/_authenticated/project/$id")({
  head: () =>
    meta(
      "Event concept studio",
      "Explore three event design concepts, visual previews, styling details and your interactive décor budget.",
    ),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(projectQuery(params.id)),
  component: Studio,
});
function Studio() {
  const { id } = Route.useParams();
  const { data: p } = useSuspenseQuery(projectQuery(id));
  const { language } = usePreferences();
  const t = studioTranslations[language];
  const [tab, setTab] = useState(0);
  const [lightbox, setLightbox] = useState(false);
  const parsed = z.record(z.string(), z.boolean()).safeParse(p.checked);
  const [checked, setChecked] = useState<Record<string, boolean>>(
    parsed.success ? parsed.data : {},
  );
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const client = useQueryClient();
  const render = useServerFn(renderConcept);
  const concept = p.designs[tab];
  const gallery = p.designs
    .map((item, originalIndex) => ({ item, originalIndex }))
    .filter(({ item }) => Boolean(item.image));
  const galleryIndex = gallery.findIndex(({ originalIndex }) => originalIndex === tab);
  useWebMCP({
    name: "get_active_concept",
    description:
      "Read the currently selected decoration concept, checklist items, and remaining budget on this event page.",
    inputSchema: EMPTY_SCHEMA,
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    enabled: Boolean(concept),
    execute: () =>
      runWebMCPTool("get_active_concept", () => {
        if (!concept) throw new Error("No concept is currently loaded.");
        const rem = remainingBudget(p.budget, concept.items, checked, String(tab));
        const lines = concept.items.map(
          (item, i) =>
            `${i}: ${checked[`${tab}-${i}`] ? "[x]" : "[ ]"} ${item.name} (${item.category}, ${item.method}, ${p.currency} ${item.cost.toLocaleString()})`,
        );
        return `${p.title} — Concept ${tab + 1}: ${concept.name}\nRemaining budget: ${p.currency} ${rem.toLocaleString()} of ${p.currency} ${p.budget.toLocaleString()}\n${lines.join("\n")}`;
      }),
  });
  useWebMCP({
    name: "select_concept_tab",
    description: "Switch to one of the decoration concept tabs (0, 1, or 2) on this event page.",
    inputSchema: SELECT_TAB_SCHEMA,
    annotations: { untrustedContentHint: true },
    enabled: p.designs.length > 0,
    execute: ({ index }: { index: number }) =>
      runWebMCPTool("select_concept_tab", () => {
        if (!Number.isInteger(index) || index < 0 || index >= p.designs.length)
          throw new Error(`Invalid concept index; expected 0 to ${p.designs.length - 1}.`);
        setTab(index);
        return `Switched to concept ${index + 1}: ${p.designs[index]?.name ?? ""}.`;
      }),
  });
  useWebMCP({
    name: "set_checklist_item",
    description: "Check or uncheck a décor checklist item in the currently selected concept.",
    inputSchema: SET_CHECKLIST_SCHEMA,
    annotations: { untrustedContentHint: true },
    enabled: Boolean(concept),
    execute: ({ item_index, checked: val }: { item_index: number; checked: boolean }) =>
      runWebMCPTool("set_checklist_item", async () => {
        if (!concept) throw new Error("No concept is currently loaded.");
        if (saving) throw new Error("A checklist update is already in progress; try again.");
        if (!Number.isInteger(item_index) || item_index < 0 || item_index >= concept.items.length)
          throw new Error(`Invalid item index; expected 0 to ${concept.items.length - 1}.`);
        if (typeof val !== "boolean") throw new Error("checked must be a boolean.");
        const item = concept.items[item_index];
        await toggle(`${tab}-${item_index}`, val);
        return `${val ? "Checked" : "Unchecked"} "${item?.name ?? ""}".`;
      }),
  });
  if (!concept)
    return (
      <main className="shell page-section" dir={language === "ar" ? "rtl" : "ltr"}>
        <h1 className="section-heading">{t.unavailable}</h1>
        <Button asChild className="mt-5">
          <Link to="/create">{t.create}</Link>
        </Button>
      </main>
    );
  const remaining = remainingBudget(p.budget, concept.items, checked, String(tab));
  async function toggle(key: string, value: boolean) {
    const previous = checked;
    const next = { ...checked, [key]: value };
    setChecked(next);
    if (p.is_sample) return;
    setSaving(true);
    const { error } = await supabase.from("event_projects").update({ checked: next }).eq("id", id);
    setSaving(false);
    if (error) {
      setChecked(previous);
      toast.error(t.saveError);
      throw new Error(t.saveError);
    }
  }
  async function renderMissing() {
    setBusy(true);
    try {
      await render({ data: { id, index: tab } });
      await client.invalidateQueries({ queryKey: ["project", id] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t.renderError);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="shell page-section" dir={language === "ar" ? "rtl" : "ltr"}>
      <Link to="/dashboard" className="text-xs text-muted-foreground flex items-center gap-2 mb-7">
        <ArrowLeft className="size-3" />
        {t.myDesigns}
      </Link>
      <div className="flex flex-wrap gap-5 justify-between items-center">
        <div>
          <p className="eyebrow mb-3">{t.eyebrow}</p>
          <h1 className="section-heading">{p.title}</h1>
        </div>
        {p.is_sample && (
          <span className="text-xs border border-primary/30 bg-primary/5 text-primary px-3 py-2 rounded-md">
            {t.sample}
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-6 mt-7 text-xs text-muted-foreground border-y border-border py-5">
        <span className="flex gap-2 items-center">
          <MapPin className="size-4 text-primary" />
          {p.venue}
        </span>
        <span className="flex gap-2 items-center">
          <Users className="size-4 text-primary" />
          {p.guests} {t.guests}
        </span>
        <span className="flex gap-2 items-center">
          <Wallet className="size-4 text-primary" />
          {p.currency} {p.budget.toLocaleString()} {t.budget}
        </span>
        <span>{p.event_type}</span>
      </div>
      <div className="flex gap-2 py-6 overflow-x-auto" role="tablist" aria-label={t.concepts}>
        {p.designs.map((c, i) => (
          <Button
            key={c.name}
            role="tab"
            aria-selected={tab === i}
            variant={tab === i ? "default" : "outline"}
            onClick={() => setTab(i)}
            className="text-xs"
          >
            <span className="opacity-60">0{i + 1}</span>
            {c.name}
          </Button>
        ))}
      </div>
      <Fulfillment key={id + ":" + tab} project={p} index={tab} concept={concept} />
      <div className="relative">
        {concept.image ? (
          <>
            <img className="studio-image" src={concept.image} alt={concept.name} />
            <Button
              className="absolute right-4 bottom-4"
              variant="secondary"
              size="icon"
              title={t.preview}
              aria-label={t.preview}
              onClick={() => setLightbox(true)}
            >
              <Maximize2 />
            </Button>
          </>
        ) : (
          <div className="aspect-video bg-card border border-border rounded-md flex flex-col justify-center items-center">
            <Sparkles className="size-9 text-primary mb-4" />
            <h2 className="font-display text-3xl">{t.ready}</h2>
            <Button onClick={renderMissing} disabled={busy} className="mt-5">
              {busy ? <LoaderCircle className="animate-spin" /> : <Sparkles />}
              {busy ? t.rendering : t.render}
            </Button>
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-6 justify-between items-center py-8">
        <div>
          <h2 className="font-display text-4xl">{concept.name}</h2>
          <p className="text-sm text-muted-foreground mt-2">{concept.tagline}</p>
        </div>
        <div className="flex gap-3">
          {concept.colors.map((color) => (
            <Button
              key={color}
              variant="ghost"
              size="icon"
              className="swatch size-9"
              title={`${language === "ar" ? "\u0646\u0633\u062e" : "Copy"} ${color}`}
              aria-label={`${language === "ar" ? "\u0646\u0633\u062e" : "Copy"} ${color}`}
              style={{ "--swatch": color } as CSSProperties}
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(color);
                  toast.success(`${color} ${t.copied}`);
                } catch {
                  toast.error(t.copyError);
                }
              }}
            />
          ))}
        </div>
      </div>
      <div className="grid md:grid-cols-3 gap-6 border-y border-border py-7">
        {[
          { icon: Flower2, title: t.focal, text: concept.focal },
          { icon: Utensils, title: t.tables, text: concept.tables },
          { icon: Lightbulb, title: t.lighting, text: concept.lighting },
        ].map((section) => (
          <section key={section.title}>
            <section.icon className="size-5 text-primary mb-4" strokeWidth={1.4} />
            <h3 className="font-display text-2xl">{section.title}</h3>
            <p className="text-xs text-muted-foreground leading-7 mt-3">{section.text}</p>
          </section>
        ))}
      </div>
      <div className="grid lg:grid-cols-[1fr_300px] gap-12 mt-10">
        <section>
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-3xl">{t.details}</h2>
            <span className="text-[10px] text-muted-foreground">
              {saving ? t.saving : p.is_sample ? t.sampleList : t.saved}
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-3">{t.checklist}</p>
          {["Backdrop", "Tableware", "Lighting", "Florals/Balloons"].map((category) => (
            <div key={category} className="mt-7">
              <h3 className="eyebrow border-b border-border pb-3">
                {t.categories[category as keyof typeof t.categories]}
              </h3>
              {concept.items.map((item, i) =>
                item.category === category ? (
                  <label
                    key={`${tab}-${i}`}
                    className="flex items-center gap-3 py-4 border-b border-border cursor-pointer"
                  >
                    <Checkbox
                      disabled={saving}
                      checked={!!checked[`${tab}-${i}`]}
                      onCheckedChange={(v) =>
                        toggle(`${tab}-${i}`, v === true).catch(() => undefined)
                      }
                      aria-label={item.name}
                    />
                    <span
                      className={`flex-1 text-xs ${checked[`${tab}-${i}`] ? "line-through text-muted-foreground" : ""}`}
                    >
                      {item.name}
                    </span>
                    <span
                      className={`text-[9px] border border-border rounded-sm px-2 py-1 ${item.method === "DIY" ? "text-primary" : "text-muted-foreground"}`}
                    >
                      {language === "ar"
                        ? item.method === "DIY"
                          ? t.diy
                          : t.rentBuy
                        : item.method}
                    </span>
                    <span className="text-xs w-20 text-right">
                      {p.currency} {item.cost.toLocaleString()}
                    </span>
                  </label>
                ) : null,
              )}
            </div>
          ))}
        </section>
        <aside className="lg:sticky lg:top-6 h-fit border-l border-border pl-6 py-2">
          <Wallet className="text-primary size-5 mb-4" strokeWidth={1.5} />
          <h3 className="font-display text-2xl">{t.budgetTitle}</h3>
          <div className="space-y-4 mt-7 text-xs">
            <div className="flex justify-between text-muted-foreground">
              <span>{t.total}</span>
              <span>
                {p.currency} {p.budget.toLocaleString()}
              </span>
            </div>
            <div className="flex justify-between text-muted-foreground">
              <span>{t.selected}</span>
              <span>
                {p.currency} {(p.budget - remaining).toLocaleString()}
              </span>
            </div>
            <div className="border-t border-border pt-5">
              <span className="text-muted-foreground text-[10px]">{t.remaining}</span>
              <p
                aria-label={t.remaining}
                className={`font-display text-4xl mt-2 ${remaining < 0 ? "text-destructive" : "text-primary"}`}
              >
                {p.currency} {remaining.toLocaleString()}
              </p>
              {remaining < 0 && <p className="text-xs text-destructive mt-2">{t.over}</p>}
            </div>
            <div className="border-t border-border pt-5 flex items-start gap-2 text-muted-foreground leading-6">
              <Check className="size-3 shrink-0 mt-1.5 text-primary" />
              <p>{t.estimate}</p>
            </div>
          </div>
        </aside>
      </div>
      <ImageLightbox
        images={gallery.map(({ item }) => ({ src: item.image!, alt: item.name }))}
        index={Math.max(0, galleryIndex)}
        open={lightbox}
        onOpenChange={setLightbox}
        language={language}
      />
    </main>
  );
}
