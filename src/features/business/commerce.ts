import { z } from "zod";
import { conceptSchema } from "@/features/events/model";

export const selection = z
  .object({
    projectId: z.string().uuid(),
    conceptIndex: z.number().int().min(0).max(2),
  })
  .strict();

const amount = z.number().int().positive().safe();
const currency = z.enum(["SAR", "AED", "USD", "EUR"]);
export const quote = z.discriminatedUnion("status", [
  z.object({ status: z.literal("unavailable") }),
  z.object({ status: z.literal("paid"), invoiceId: z.string().uuid() }),
  z.object({
    status: z.literal("available"),
    quoteId: z.string().uuid(),
    amountMinor: amount,
    currency,
  }),
]);
export const checkoutInput = selection.extend({ quoteId: z.string().uuid() });
export const invoiceInput = z.object({ invoiceId: z.string().uuid() }).strict();
export const invoices = z.array(
  z.object({
    invoiceId: z.string().uuid(),
    number: z.string().min(1),
    title: z.string().min(1),
    kind: z.enum(["installation", "diy"]),
    issuedAt: z.string().datetime({ offset: true }),
    status: z.enum(["open", "paid", "refunded", "void"]),
    amountMinor: amount,
    currency,
  }),
);
export const purchasedDesign = z.object({
  invoiceId: z.string().uuid(),
  ownerId: z.string().uuid(),
  status: z.literal("paid"),
  kind: z.literal("diy"),
  currency,
  concept: conceptSchema.omit({ image: true }).extend({ items: conceptSchema.shape.items.min(1) }),
  // Private, immutable order media. Never sign a path supplied by a browser.
  images: z.array(z.string()).min(1).max(3),
});
export function verifiedPack(raw: unknown, actor: string, invoiceId: string) {
  const pack = purchasedDesign.parse(raw);
  if (
    pack.ownerId !== actor ||
    pack.invoiceId !== invoiceId ||
    !pack.images.every(
      (path) =>
        path.startsWith(actor + "/" + invoiceId + "/") &&
        /^[a-zA-Z0-9_-]+\.(?:jpg|jpeg|png|webp)$/.test(
          path.slice((actor + "/" + invoiceId + "/").length),
        ),
    )
  )
    throw new Error("Unavailable purchase");
  return pack;
}
export function hostedCheckout(raw: unknown, allowedOrigin: string | undefined) {
  const url = new URL(z.string().parse(raw));
  if (url.protocol !== "https:" || url.username || url.password || url.origin !== allowedOrigin)
    throw new Error("Invalid payment destination");
  return url.href;
}
export const reportInput = z
  .object({ days: z.union([z.literal(7), z.literal(30), z.literal(90)]) })
  .strict();
const count = z.number().int().nonnegative().safe();
export const salesReport = z.object({
  sales: z.array(z.object({ currency, orders: count, paidMinor: count, refundedMinor: count })),
  channels: z.array(
    z
      .object({ channel: z.string().min(1).max(100), leads: count, customers: count })
      .refine((row) => row.customers <= row.leads),
  ),
});
export function money(minor: number, code: string, ar: boolean) {
  return new Intl.NumberFormat(ar ? "ar" : "en", { style: "currency", currency: code }).format(
    minor / 100,
  );
}
