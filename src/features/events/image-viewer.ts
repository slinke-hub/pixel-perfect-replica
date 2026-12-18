export const lightboxTranslations = {
  en: {
    previous: "Previous image",
    next: "Next image",
    zoomOut: "Zoom out",
    zoomIn: "Zoom in",
    reset: "Reset view",
    description: "Design image viewer",
    loading: "Loading image…",
    thumbnails: "Image thumbnails",
    fullscreen: "Enter fullscreen",
    exitFullscreen: "Exit fullscreen",
  },
  ar: {
    previous: "\u0627\u0644\u0635\u0648\u0631\u0629 \u0627\u0644\u0633\u0627\u0628\u0642\u0629",
    next: "\u0627\u0644\u0635\u0648\u0631\u0629 \u0627\u0644\u062a\u0627\u0644\u064a\u0629",
    zoomOut: "\u062a\u0635\u063a\u064a\u0631",
    zoomIn: "\u062a\u0643\u0628\u064a\u0631",
    reset: "\u0625\u0639\u0627\u062f\u0629 \u0636\u0628\u0637 \u0627\u0644\u0639\u0631\u0636",
    description:
      "\u0639\u0627\u0631\u0636 \u0635\u0648\u0631 \u0627\u0644\u062a\u0635\u0645\u064a\u0645",
    loading:
      "\u062c\u0627\u0631\u064d \u062a\u062d\u0645\u064a\u0644 \u0627\u0644\u0635\u0648\u0631\u0629…",
    thumbnails: "\u0645\u0635\u063a\u0631\u0627\u062a \u0627\u0644\u0635\u0648\u0631",
    fullscreen:
      "\u0639\u0631\u0636 \u0628\u0643\u0627\u0645\u0644 \u0627\u0644\u0634\u0627\u0634\u0629",
    exitFullscreen:
      "\u0625\u0646\u0647\u0627\u0621 \u0627\u0644\u0639\u0631\u0636 \u0628\u0643\u0627\u0645\u0644 \u0627\u0644\u0634\u0627\u0634\u0629",
  },
} as const;
export function wrapImageIndex(index: number, imageCount: number) {
  return imageCount > 0 ? (index + imageCount) % imageCount : 0;
}
