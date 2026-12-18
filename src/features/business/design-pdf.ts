import type { Concept } from "@/features/events/model";
import { studioTranslations } from "@/features/events/studio-translations";

const width = 1240,
  height = 1754,
  margin = 90;

// Each page is a single JPEG so Chromium's text engine handles Arabic shaping,
// bidirectional layout and local fonts. Stream lengths and xref offsets are bytes.
export function jpegPagesPdf(pages: Blob[]) {
  if (!pages.length) throw new Error("Empty document");
  const parts: Blob[] = [];
  const offsets: number[] = [];
  let size = 0;
  function append(part: string | Blob) {
    const blob = typeof part === "string" ? new Blob([part]) : part;
    size += blob.size;
    parts.push(blob);
  }
  function object(body: string, stream?: Blob) {
    offsets.push(size);
    append(offsets.length + " 0 obj\n" + body + "\n");
    if (stream) {
      append("stream\n");
      append(stream);
      append("\nendstream\n");
    }
    append("endobj\n");
  }
  append("%PDF-1.4\n%\u00ff\u00ff\u00ff\u00ff\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object(
    "<< /Type /Pages /Count " +
      pages.length +
      " /Kids [" +
      pages.map((_, i) => 3 + 3 * i + " 0 R").join(" ") +
      "] >>",
  );
  pages.forEach((jpeg, i) => {
    const base = 3 + 3 * i;
    object(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /PageImage " +
        (base + 1) +
        " 0 R >> >> /Contents " +
        (base + 2) +
        " 0 R >>",
    );
    object(
      "<< /Type /XObject /Subtype /Image /Width " +
        width +
        " /Height " +
        height +
        " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " +
        jpeg.size +
        " >>",
      jpeg,
    );
    const draw = new Blob(["q 595 0 0 842 0 0 cm /PageImage Do Q"]);
    object("<< /Length " + draw.size + " >>", draw);
  });
  const xref = size;
  append("xref\n0 " + (offsets.length + 1) + "\n0000000000 65535 f \n");
  for (const offset of offsets) append(String(offset).padStart(10, "0") + " 00000 n \n");
  append(
    "trailer\n<< /Size " +
      (offsets.length + 1) +
      " /Root 1 0 R >>\nstartxref\n" +
      xref +
      "\n%%EOF\n",
  );
  return new Blob(parts, { type: "application/pdf" });
}

export type DesignPack = { concept: Omit<Concept, "image">; images: string[]; currency: string };
export async function downloadDesign(
  { concept, images, currency }: DesignPack,
  language: "ar" | "en",
  sample = false,
) {
  if (!images.length || !concept.items.length) throw new Error("Incomplete design");
  const ar = language === "ar",
    t = studioTranslations[language];
  const pages: Blob[] = [];
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Unsupported canvas");
  const x = ar ? width - margin : margin;
  const inner = width - 2 * margin;
  let y = 0;
  const start = () => {
    ctx.fillStyle = "#fffdf8";
    ctx.fillRect(0, 0, width, height);
    ctx.direction = ar ? "rtl" : "ltr";
    ctx.textAlign = "start";
    ctx.fillStyle = "#7d5935";
    ctx.font = "bold 26px Arial";
    ctx.fillText("WAHAJ    /    " + (sample ? t.sample : t.diy), x, 90);
    ctx.fillText(String(pages.length + 1), x, height - 55);
    y = 160;
  };
  const flush = async () => {
    pages.push(
      await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (b) =>
            b && b.type === "image/jpeg"
              ? resolve(b)
              : reject(new Error("Image conversion failed")),
          "image/jpeg",
          0.94,
        ),
      ),
    );
    start();
  };
  const space = async (n: number) => {
    if (y + n > height - 100) await flush();
  };
  const text = async (value: string, heading = false) => {
    const font = heading ? "bold 38px Georgia, serif" : "30px Arial, sans-serif";
    const lineHeight = heading ? 56 : 45;
    ctx.font = font;
    let line = "";
    const draw = async () => {
      await space(lineHeight);
      ctx.font = font;
      ctx.fillStyle = heading ? "#805b38" : "#272623";
      ctx.fillText(line, x, y, inner);
      y += lineHeight;
      line = "";
    };
    for (const word of value.split(/\s+/)) {
      const next = line ? line + " " + word : word;
      if (ctx.measureText(next).width > inner && line) await draw();
      if (ctx.measureText(word).width > inner) {
        for (const char of word) {
          if (ctx.measureText(line + char).width > inner) await draw();
          line += char;
        }
      } else line = line ? line + " " + word : word;
    }
    if (line) await draw();
    y += 14;
  };
  start();
  await text(concept.name, true);
  await text(concept.tagline);
  for (const src of images) {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.referrerPolicy = "no-referrer";
    image.src = src;
    await image.decode();
    if (!image.naturalWidth || !image.naturalHeight) throw new Error("Missing image");
    const scale = Math.min(inner / image.naturalWidth, 950 / image.naturalHeight);
    const w = image.naturalWidth * scale,
      h = image.naturalHeight * scale;
    await space(h + 40);
    ctx.drawImage(image, (width - w) / 2, y, w, h);
    y += h + 70;
  }
  await space(140);
  concept.colors.forEach((color, i) => {
    const left = margin + ((ar ? 3 - i : i) * inner) / 4;
    ctx.fillStyle = color;
    ctx.fillRect(left, y, inner / 4 - 8, 50);
    ctx.fillStyle = "#272623";
    ctx.font = "25px Arial";
    ctx.fillText(color, ar ? left + inner / 4 - 8 : left, y + 84);
  });
  y += 150;
  for (const k of ["focal", "tables", "lighting"] as const) {
    await space(115);
    await text(t[k], true);
    await text(concept[k]);
  }
  await flush();
  await text(t.checklist, true);
  const format = new Intl.NumberFormat(language, { style: "currency", currency });
  for (const [i, item] of concept.items.entries()) {
    await space(215);
    await text(i + 1 + ". " + item.name);
    await text(
      [
        t.categories[item.category],
        item.method === "DIY" ? t.diy : t.rentBuy,
        format.format(item.cost),
      ].join("   ·   "),
    );
    y += 16;
  }
  await space(170);
  await text(
    (ar ? "المجموع التقديري" : "Estimated total") +
      "  " +
      format.format(concept.items.reduce((sum, item) => sum + item.cost, 0)),
    true,
  );
  await text(t.estimate);
  await flush();
  const url = URL.createObjectURL(jpegPagesPdf(pages));
  const link = document.createElement("a");
  link.href = url;
  link.download = sample ? "Wahaj-sample.pdf" : "Wahaj-DIY.pdf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
