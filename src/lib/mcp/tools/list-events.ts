import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_events",
  title: "List event projects",
  description: "List the signed-in user's saved WAHAJ event design projects.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_args, ctx) => {
    if (!ctx.isAuthenticated()) {
      return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    }
    const supabase = supabaseForUser(ctx);
    const { data, error } = await supabase
      .from("event_projects")
      .select("id, title, event_type, guests, venue, lighting, budget, currency, is_sample, created_at")
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) {
      return { content: [{ type: "text", text: error.message }], isError: true };
    }
    const events = (data ?? []).map((row) => ({
      id: row.id,
      title: row.title,
      event_type: row.event_type,
      guests: row.guests,
      venue: row.venue,
      lighting: row.lighting,
      budget: row.budget,
      currency: row.currency,
      is_sample: row.is_sample,
      created_at: row.created_at,
    }));
    return {
      content: [{ type: "text", text: JSON.stringify(events) }],
      structuredContent: { events },
    };
  },
});