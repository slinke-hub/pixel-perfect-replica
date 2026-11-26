import { auth, defineMcp } from "@lovable.dev/mcp-js";
import listEventsTool from "./tools/list-events";
import getEventTool from "./tools/get-event";
import updateChecklistItemTool from "./tools/update-checklist-item";
import listStyleOptionsTool from "./tools/list-style-options";

const projectRef = import.meta.env["VITE_SUPABASE_PROJECT_ID"] ?? "project-ref-unset";

export default defineMcp({
  name: "pixel-perfect-replica",
  title: "Pixel Perfect Replica",
  version: "0.1.0",
  instructions:
    "Tools for WAHAJ event design projects. List the signed-in user's saved events, inspect their 3 decoration concepts and budgets, update décor checklist items, and browse WAHAJ's style options.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools: [listEventsTool, getEventTool, updateChecklistItemTool, listStyleOptionsTool],
});