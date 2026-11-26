import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { conceptSchema, remainingBudget } from "@/features/events/model";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "update_checklist_item",
  title: "Update checklist item",
  description: "Mark a décor checklist item checked or unchecked on one of the signed-in user's event projects.",
  inputSchema: {
    event_id: z.string().uuid().describe("UUID of the event project."),
    concept_index: z.number().int().min(0).max(2).describe("Zero-based concept index (0, 1, or 2)."),
    item_index: z.number().int().min(0).describe("Zero-based checklist item index within the concept."),
    checked: z.boolean().describe("True to mark the item selected, false to uncheck it."),
  },
  annotations: { readOnlyHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ event_id, concept_index, item_index, checked }, ctx) => {
    if (!ctx.isAuthenticated()) {
      return { content: [{ type: "text", text: "Not authenticated." }], isError: true };
    }
    const supabase = supabaseForUser(ctx);
    const { data: project, error } = await supabase
      .from("event_projects")
      .select("id, title, budget, currency, is_sample, concepts, checked")
      .eq("id", event_id)
      .single();
    if (error || !project) {
      return { content: [{ type: "text", text: error?.message ?? "Event project not found." }], isError: true };
    }
    if (project.is_sample) {
      return { content: [{ type: "text", text: "Sample event designs cannot be modified." }], isError: true };
    }
    const parsedConcepts = conceptSchema.array().safeParse(project.concepts);
    const concept = parsedConcepts.success ? parsedConcepts.data[concept_index] : undefined;
    if (!concept) {
      return { content: [{ type: "text", text: `Concept index ${concept_index} not found.` }], isError: true };
    }
    const item = concept.items[item_index];
    if (!item) {
      return { content: [{ type: "text", text: `Checklist item index ${item_index} not found.` }], isError: true };
    }
    const parsedChecked = z.record(z.string(), z.boolean()).safeParse(project.checked);
    const nextChecked = { ...(parsedChecked.success ? parsedChecked.data : {}), [`${concept_index}-${item_index}`]: checked };
    const { error: updateError } = await supabase
      .from("event_projects")
      .update({ checked: nextChecked })
      .eq("id", event_id);
    if (updateError) {
      return { content: [{ type: "text", text: updateError.message }], isError: true };
    }
    const remaining = remainingBudget(project.budget, concept.items, nextChecked, String(concept_index));
    const result = {
      event_id,
      concept_index,
      item_index,
      item_name: item.name,
      checked,
      remaining_budget: remaining,
      currency: project.currency,
    };
    return {
      content: [{ type: "text", text: JSON.stringify(result) }],
      structuredContent: result,
    };
  },
});