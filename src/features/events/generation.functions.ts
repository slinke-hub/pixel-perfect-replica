import { requireDesignAccess } from "@/features/business/business-functions.server";
import { imageDataUrlToBlob } from "./image-validation";
import { isSafeAvatarObjectPath } from "./safe-storage-path";
import { assertServerImageProcessingAvailable } from "./image-security.server";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { generateResponse, generateImage, editImage } from "@lovable.dev/ai-gateway";
import { z } from "zod";
import { intakeSchema, conceptSchema } from "./model";
export const createConcepts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(intakeSchema)
  .handler(async ({ data, context }) => {
    await requireDesignAccess(context);
    const response = await generateResponse({
      model: "openai/gpt-6.1-terra",
      input: `You are WAHAJ, a luxury event stylist. Return JSON only with a concepts array of EXACTLY 3 genuinely distinct and realistic event decoration concepts for these details: ${JSON.stringify(data)}. Every concept must use this shape: {name,tagline,colors:[4 six-digit hex colors],focal,tables,lighting,image_prompt,items:[{name,category,cost,method}]}. category must be Backdrop,Tableware,Lighting, or Florals/Balloons. method must be DIY or Rent/Buy. List every physical component used in each concept in 1 to 12 shopping lines. Include quantities in the item names, grouping related items if needed. Each cost is the full line estimate. Use realistic total estimated costs below the submitted budget in the submitted currency. The image_prompt describes a photorealistic 16:9 editorial architectural event setup matching the venue, guest count, lighting, palette and budget, without people or words. Descriptions should be short, actionable and tailored.`,
      text: { format: { type: "json_object" } },
    });
    const text = response.output
      .flatMap((item) =>
        item.type === "message"
          ? item.content.filter((c) => c.type === "output_text").map((c) => c.text)
          : [],
      )
      .join("");
    const parsed = z
      .object({
        concepts: z
          .array(conceptSchema.extend({ items: conceptSchema.shape.items.min(1) }))
          .length(3),
      })
      .parse(JSON.parse(text));
    const { data: project, error } = await context.supabase
      .from("event_projects")
      .insert({ ...data, user_id: context.userId, concepts: parsed.concepts })
      .select("id")
      .single();
    if (error) throw error;
    return project.id;
  });
export const renderConcept = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ id: z.string().uuid(), index: z.number().int().min(0).max(2) }))
  .handler(async ({ data, context }) => {
    await requireDesignAccess(context);
    const { data: project, error } = await context.supabase
      .from("event_projects")
      .select("*")
      .eq("id", data.id)
      .eq("user_id", context.userId)
      .single();
    if (error || !project) throw new Error("Project unavailable");
    const concepts = z.array(conceptSchema).length(3).parse(project.concepts);
    const concept = concepts[data.index];
    if (!concept) throw new Error("Concept unavailable");
    if (concept.image) return { ok: true };
    const prompt = `${concept.image_prompt} Photorealistic event styling, visible realistic details, wide 16:9 frame. ${project.venue_photo ? "Retain the supplied venue architecture and spatial layout; restyle only decorations." : ""}`;
    let response;
    if (project.venue_photo) {
      const { data: photo, error: photoError } = await context.supabase.storage
        .from("event-media")
        .download(project.venue_photo);
      if (photoError || !photo) throw new Error("Venue photo unavailable");
      response = await editImage({
        model: "openai/gpt-image-2.5-sunburst",
        prompt,
        image: photo,
        size: "1536x1024",
        output_format: "jpeg",
      });
    } else {
      response = await generateImage({
        model: "openai/gpt-image-2.5-sunburst",
        prompt,
        size: "1536x1024",
        output_format: "jpeg",
      });
    }
    const image = response.data?.[0];
    if (!image) throw new Error("No preview returned");
    let blob: Blob;
    if (image.b64_json) {
      blob = new Blob([Uint8Array.from(atob(image.b64_json), (c) => c.charCodeAt(0))], {
        type: "image/jpeg",
      });
    } else if (image.url) {
      const r = await fetch(image.url);
      if (!r.ok) throw new Error("Preview download failed");
      blob = await r.blob();
    } else throw new Error("No preview returned");
    const path = `${context.userId}/${project.id}/concept-${data.index}.jpg`;
    const { error: uploadError } = await context.supabase.storage
      .from("event-media")
      .upload(path, blob, { contentType: "image/jpeg", upsert: true });
    if (uploadError) throw uploadError;
    concepts[data.index] = { ...concept, image: path };
    const { error: saveError } = await context.supabase
      .from("event_projects")
      .update({ concepts })
      .eq("id", data.id);
    if (saveError) throw saveError;
    return { ok: true };
  });

export const uploadProfilePhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ imageDataUrl: z.string().max(7_200_000) }))
  .handler(async ({ data, context }) => {
    await requireDesignAccess(context, true);
    assertServerImageProcessingAvailable();
    const image = imageDataUrlToBlob(data.imageDataUrl, 5 * 1024 * 1024);
    const extension = image.type === "image/jpeg" ? "jpg" : image.type.split("/")[1];
    const path = `${context.userId}/profile/avatar-${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await context.supabase.storage
      .from("event-media")
      .upload(path, image, { contentType: image.type, upsert: false });
    if (uploadError) throw new Error("Unable to store the profile photo.");
    const { data: signed, error: signedError } = await context.supabase.storage
      .from("event-media")
      .createSignedUrl(path, 3600);
    if (signedError || !signed?.signedUrl) {
      await context.supabase.storage.from("event-media").remove([path]);
      throw new Error("Unable to prepare the profile photo.");
    }
    return { path, signedUrl: signed.signedUrl };
  });

export const deleteProfilePhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator(z.object({ path: z.string().max(160) }))
  .handler(async ({ data, context }) => {
    await requireDesignAccess(context, true);
    if (!isSafeAvatarObjectPath(context.userId, data.path)) {
      throw new Error("Profile photo unavailable.");
    }
    const { error } = await context.supabase.storage.from("event-media").remove([data.path]);
    if (error) throw new Error("Unable to remove the profile photo.");
    return { ok: true };
  });
