import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { conceptSchema, sampleConcepts, type Project } from "./model";
async function hydrate(row: Omit<Project, "designs">): Promise<Project> {
  const parsed = conceptSchema.array().safeParse(row.concepts);
  const designs = row.is_sample ? sampleConcepts : parsed.success ? parsed.data : [];
  return {
    ...row,
    designs: await Promise.all(
      designs.map(async (c) => {
        if (!c.image || c.image.startsWith("/") || c.image.startsWith("https:")) return c;
        const { data } = await supabase.storage.from("event-media").createSignedUrl(c.image, 3600);
        return { ...c, image: data?.signedUrl ?? "" };
      }),
    ),
  };
}
export const projectsQuery = () =>
  queryOptions({
    queryKey: ["projects"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("event_projects")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return Promise.all((data ?? []).map(hydrate));
    },
  });
export const projectQuery = (id: string) =>
  queryOptions({
    queryKey: ["project", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("event_projects")
        .select("*")
        .eq("id", id)
        .single();
      if (error) throw error;
      return hydrate(data);
    },
  });
