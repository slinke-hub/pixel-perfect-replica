import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
// Local, authored SVG fallbacks replace Lovable-only asset URLs in standalone
// development builds. Restore the original photos when their source files are available.
export const images = [
  "/images/wahaj-illustrative/candlelit-conservatory.svg",
  "/images/wahaj-illustrative/garden-dinner.svg",
  "/images/wahaj-illustrative/sage-dinner.svg",
];
export function isIllustrativeFallbackImage(image: string) {
  return image.startsWith("/images/wahaj-illustrative/");
}
export const eventTypes = [
  "Birthday",
  "Engagement/Wedding",
  "Baby Shower",
  "Corporate Event",
  "Private Dinner",
  "Graduation",
  "Other",
];
export const venues = [
  "Living Room",
  "Hotel Ballroom",
  "Outdoor Backyard/Garden",
  "Rooftop Terrace",
  "Restaurant Private Room",
  "Empty Event Hall",
];
export const lightingOptions = [
  "Daylight",
  "Golden Hour/Sunset",
  "Dim Evening/Ambient",
  "Bright Indoor",
];
export const vibes = [
  "Modern Minimalist",
  "Luxury Floral",
  "Boho Chic",
  "Classic Elegant",
  "Rustic Garden",
  "Contemporary Glam",
];
export const palettes = [
  { name: "Champagne & ivory", colors: ["#D4AF37", "#F8F4E9", "#87927A", "#DED4C0"] },
  { name: "Blush romance", colors: ["#D9A5A5", "#772D40", "#F4E9E3", "#B79860"] },
  { name: "Sage & stone", colors: ["#8C9A7B", "#F0EDE4", "#BCAD95", "#434A3C"] },
];
export const intakeSchema = z.object({
  title: z.string().trim().min(1).max(120),
  event_type: z.enum([
    "Birthday",
    "Engagement/Wedding",
    "Baby Shower",
    "Corporate Event",
    "Private Dinner",
    "Graduation",
    "Other",
  ]),
  guests: z.number().int().min(1).max(1000),
  venue: z.string().trim().min(1).max(300),
  lighting: z.string().trim().min(1).max(120),
  vibe: z.string().max(2000),
  palette: z
    .array(z.string().regex(/^#[0-9a-fA-F]{6}$/))
    .min(1)
    .max(4),
  budget: z.number().positive().max(10000000),
  currency: z.enum(["SAR", "USD", "EUR", "AED"]),
  venue_photo: z.string().max(200).nullable(),
});
export type Intake = z.infer<typeof intakeSchema>;
export const conceptSchema = z.object({
  name: z.string().trim().min(1).max(120),
  tagline: z.string().max(280),
  colors: z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).length(4),
  focal: z.string().max(2000),
  tables: z.string().max(2000),
  lighting: z.string().max(2000),
  image_prompt: z.string().max(4000),
  image: z.string().max(14_000_000).optional(),
  items: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(120),
        category: z.enum(["Backdrop", "Tableware", "Lighting", "Florals/Balloons"]),
        cost: z.number().nonnegative().max(10_000_000),
        method: z.enum(["DIY", "Rent/Buy"]),
      }),
    )
    .max(12),
});
export type Concept = z.infer<typeof conceptSchema>;
export type Project = Database["public"]["Tables"]["event_projects"]["Row"] & {
  designs: Concept[];
};
export function remainingBudget(
  budget: number,
  items: Concept["items"],
  checked: Record<string, boolean>,
  prefix: string,
) {
  return (
    budget -
    items.reduce((total, item, i) => total + (checked[`${prefix}-${i}`] ? item.cost : 0), 0)
  );
}
export const sampleConcepts: Concept[] = [
  "Candlelit Reverie",
  "Blush in Bloom",
  "Sage & Serenity",
].map((name, i) => ({
  name,
  tagline:
    [
      "A timeless celebration, wrapped in the warmth of candlelight.",
      "Romantic florals meet the magic of golden hour.",
      "Understated textures. Sculptural florals. Effortless elegance.",
    ][i] ?? "",
  colors: palettes[i]?.colors ?? [],
  image: images[i] ?? "",
  image_prompt: "",
  focal:
    "A graceful floral installation frames the celebration. Layer ivory blooms and soft greenery around an elegant arch to create an unforgettable focal point.",
  tables:
    "Thoughtful place settings pair textured linens, polished gold flatware and crystal glassware. Low arrangements keep conversation flowing.",
  lighting:
    "Layer warm candlelight with delicate overhead lights. Keep the main table softly illuminated and the perimeter intimate.",
  items: [
    { name: "Statement arch & draping", category: "Backdrop", cost: 650, method: "Rent/Buy" },
    { name: "Personalized welcome sign", category: "Backdrop", cost: 120, method: "DIY" },
    { name: "Linen tablecloths & napkins", category: "Tableware", cost: 420, method: "Rent/Buy" },
    {
      name: "Gold flatware & crystal glasses",
      category: "Tableware",
      cost: 380,
      method: "Rent/Buy",
    },
    { name: "Taper candles & holders", category: "Lighting", cost: 240, method: "Rent/Buy" },
    { name: "Warm string lights", category: "Lighting", cost: 180, method: "DIY" },
    {
      name: "Fresh floral centerpieces",
      category: "Florals/Balloons",
      cost: 850,
      method: "Rent/Buy",
    },
    { name: "Greenery garlands", category: "Florals/Balloons", cost: 220, method: "DIY" },
  ],
}));
export function meta(title: string, description: string) {
  return {
    meta: [
      { title: `${title} | WAHAJ` },
      { name: "description", content: description },
      { property: "og:title", content: `${title} | WAHAJ` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  };
}
