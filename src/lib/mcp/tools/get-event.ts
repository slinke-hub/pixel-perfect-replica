import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { conceptSchema, remainingBudget, sampleConcepts } from "@/features/events/model";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "get_event",
  title: "Get event project",
  description: "Fetch one WAHAJ event project with its decoration concepts, checklists, and remaining budget.",
  inputSchema: {
    event_id: z.string().uuid().describe("UUID of the event project to retrieve."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ event_id }, ctx) => {
    if (!ctx.isAuthenticated()) {
      return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    }
    const supabase = supabaseForUser(ctx);
    const { data, error } = await supabase
      .from("event_projects")
      .select("id, title, event_type, guests, venue, lighting, vibe, budget, currency, is_sample, concepts, checked, created_at")
      .eq("id", event_id)
      .single();
    if (error || !data) {
      return { content: [{ type: "text", text: error?.message ?? "Event project not found." }], isError: true };
    }
    const parsedConcepts = conceptSchema.array().safeParse(data.concepts);
    const designs = data.is_sample ? sampleConcepts : parsedConcepts.success ? parsedConcepts.data : [];
    const parsedChecked = z.record(z.string(), z.boolean()).safeParse(data.checked);
    const checked = parsedChecked.success ? parsedChecked.data : {};

    const concepts = designs.map((c, index) => ({
      index,
      name: c.name,
      tagline: c.tagline,
      colors: [...c.colors],
      focal: c.focal,
      tables: c.tables,
      lighting: c.lighting,
      remaining_budget: remainingBudget(data.budget, c.items, checked, String(index)),
      items: c.items.map((item, itemIndex) => ({
        index: itemIndex,
        name: item.name,
        category: item.category,
        cost: item.cost,
        method: item.method,
        checked: !!checked[`${index}-${itemIndex}`],
      })),
    }));

    const event = {
      id: data.id,
      title: data.title,
      event_type: data.event_type,
      guests: data.guests,
      venue: data.venue,
      lighting: data.lighting,
      vibe: data.vibe,
      budget: data.budget,
      currency: data.currency,
      is_sample: data.is_sample,
      created_at: data.created_at,
      concepts,
    };
    return {
      content: [{ type: "text", text: JSON.stringify(event) }],
      structuredContent: { event },
    };
  },
});