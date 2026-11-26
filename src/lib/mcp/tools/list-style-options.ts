import { defineTool } from "@lovable.dev/mcp-js";
import { eventTypes, lightingOptions, palettes, venues, vibes } from "@/features/events/model";

export default defineTool({
  name: "list_style_options",
  title: "List style options",
  description: "Return WAHAJ's supported event types, venues, lighting options, style vibes, and curated color palettes.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: () => {
    const options = {
      event_types: [...eventTypes],
      venues: [...venues],
      lighting_options: [...lightingOptions],
      vibes: [...vibes],
      palettes: palettes.map((p) => ({ name: p.name, colors: [...p.colors] })),
    };
    return {
      content: [{ type: "text", text: JSON.stringify(options) }],
      structuredContent: options,
    };
  },
});