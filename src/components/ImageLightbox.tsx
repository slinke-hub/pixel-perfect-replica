import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Expand, Minimize, Minus, Plus, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { lightboxTranslations, wrapImageIndex } from "@/features/events/image-viewer";

export type LightboxImage = { src: string; alt: string };

type ImageLightboxProps = {
  images: LightboxImage[];
  index: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  language?: "en" | "ar";
};

export function ImageLightbox({
  images,
  index,
  open,
  onOpenChange,
  language = "en",
}: ImageLightboxProps) {
  const [activeIndex, setActiveIndex] = useState(index);
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [loading, setLoading] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const dragStart = useRef<{
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
    scale: number;
  } | null>(null);
  const startDistance = useRef(0);
  const startScale = useRef(1);
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const image = images[activeIndex];
  const isArabic = language === "ar";
  const t = lightboxTranslations[language];

  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement === stageRef.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, [setFullscreen]);

  useEffect(() => {
    if (open) {
      setActiveIndex(index);
      setScale(1);
      setOffset({ x: 0, y: 0 });
      setLoading(true);
    }
  }, [index, open]);

  const resetView = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const changeImage = useCallback(
    (next: number) => {
      if (images.length < 2) return;
      setActiveIndex(wrapImageIndex(next, images.length));
      resetView();
      setLoading(true);
    },
    [images.length, resetView],
  );

  const changeScale = useCallback((next: number) => {
    const bounded = Math.min(3, Math.max(1, Number(next.toFixed(2))));
    setScale(bounded);
    if (bounded === 1) setOffset({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") {
        event.preventDefault();
        changeImage(activeIndex + (isArabic ? -1 : 1));
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        changeImage(activeIndex + (isArabic ? 1 : -1));
      }
      if (event.key === "+" || event.key === "=") {
        event.preventDefault();
        changeScale(scale + 0.25);
      }
      if (event.key === "-") {
        event.preventDefault();
        changeScale(scale - 0.25);
      }
      if (event.key === "0") {
        event.preventDefault();
        resetView();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, changeImage, changeScale, isArabic, open, resetView, scale]);

  function pointerDown(event: React.PointerEvent<HTMLDivElement>) {
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    event.currentTarget.setPointerCapture(event.pointerId);
    if (pointers.current.size === 1) {
      swipeStart.current = { x: event.clientX, y: event.clientY };
      dragStart.current = {
        x: event.clientX,
        y: event.clientY,
        offsetX: offset.x,
        offsetY: offset.y,
        scale,
      };
    } else if (pointers.current.size === 2) {
      const pts = [...pointers.current.values()];
      const first = pts[0];
      const second = pts[1];
      if (!first || !second) return;
      startDistance.current = Math.hypot(first.x - second.x, first.y - second.y);
      startScale.current = scale;
      dragStart.current = null;
    }
  }

  function pointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2 && startDistance.current > 0) {
      const pts = [...pointers.current.values()];
      const first = pts[0];
      const second = pts[1];
      if (!first || !second) return;
      const distance = Math.hypot(first.x - second.x, first.y - second.y);
      changeScale((startScale.current * distance) / startDistance.current);
    } else if (scale > 1 && dragStart.current) {
      setOffset({
        x: dragStart.current.offsetX + event.clientX - dragStart.current.x,
        y: dragStart.current.offsetY + event.clientY - dragStart.current.y,
      });
    }
  }

  function pointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const start = swipeStart.current;
    const dx = start ? event.clientX - start.x : 0;
    const dy = start ? event.clientY - start.y : 0;
    pointers.current.delete(event.pointerId);
    if (pointers.current.size === 0) {
      if (scale === 1 && Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy))
        changeImage(activeIndex + (dx < 0 ? (isArabic ? -1 : 1) : isArabic ? 1 : -1));
      swipeStart.current = null;
      dragStart.current = null;
      startDistance.current = 0;
    } else if (pointers.current.size === 1) {
      const remaining = [...pointers.current.values()][0];
      if (!remaining) return;
      dragStart.current = {
        x: remaining.x,
        y: remaining.y,
        offsetX: offset.x,
        offsetY: offset.y,
        scale,
      };
    }
  }

  if (!image) return null;
  const previousLabel = t.previous;
  const nextLabel = t.next;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent ref={stageRef} className="lightbox-content" dir={isArabic ? "rtl" : "ltr"}>
        <DialogTitle className="sr-only">{image.alt}</DialogTitle>
        <DialogDescription className="sr-only">{t.description}</DialogDescription>
        <div className="lightbox-toolbar">
          <span aria-live="polite" className="lightbox-counter">
            {activeIndex + 1} / {images.length}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="secondary"
              size="icon"
              aria-label={t.zoomOut}
              title={t.zoomOut}
              onClick={() => changeScale(scale - 0.25)}
              disabled={scale <= 1}
            >
              <Minus />
            </Button>
            <span className="lightbox-zoom" aria-live="polite">
              {Math.round(scale * 100)}%
            </span>
            <Button
              variant="secondary"
              size="icon"
              aria-label={fullscreen ? t.exitFullscreen : t.fullscreen}
              title={fullscreen ? t.exitFullscreen : t.fullscreen}
              onClick={async () => {
                if (!stageRef.current) return;
                if (document.fullscreenElement) await document.exitFullscreen();
                else await stageRef.current.requestFullscreen?.();
              }}
            >
              {fullscreen ? <Minimize /> : <Expand />}
            </Button>
            <Button
              variant="secondary"
              size="icon"
              aria-label={t.zoomIn}
              title={t.zoomIn}
              onClick={() => changeScale(scale + 0.25)}
              disabled={scale >= 3}
            >
              <Plus />
            </Button>
            <Button
              variant="secondary"
              size="icon"
              aria-label={t.reset}
              title={t.reset}
              onClick={resetView}
            >
              <RotateCcw />
            </Button>
          </div>
        </div>
        <div
          className="lightbox-stage"
          onPointerDown={pointerDown}
          onPointerMove={pointerMove}
          onPointerUp={pointerUp}
          onPointerCancel={pointerUp}
        >
          {images.length > 1 && (
            <Button
              className="lightbox-nav lightbox-prev"
              variant="secondary"
              size="icon"
              aria-label={t.previous}
              onClick={() => changeImage(activeIndex + (isArabic ? 1 : -1))}
            >
              <ChevronLeft />
            </Button>
          )}
          {loading && (
            <span className="lightbox-loading" role="status">
              {isArabic ? "جارٍ تحميل الصورة…" : "Loading image…"}
            </span>
          )}
          <img
            key={image.src}
            src={image.src}
            alt={image.alt}
            loading="eager"
            decoding="async"
            fetchPriority="high"
            draggable={false}
            onLoad={() => setLoading(false)}
            onError={() => setLoading(false)}
            className={`lightbox-image ${scale > 1 ? "is-zoomed" : ""}`}
            style={{
              transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
              opacity: loading ? 0 : 1,
            }}
          />
          {images.length > 1 && (
            <Button
              className="lightbox-nav lightbox-next"
              variant="secondary"
              size="icon"
              aria-label={t.next}
              onClick={() => changeImage(activeIndex + (isArabic ? -1 : 1))}
            >
              <ChevronRight />
            </Button>
          )}
        </div>
        {images.length > 1 && (
          <div className="lightbox-thumbnails" aria-label={t.thumbnails}>
            {images.map((entry, itemIndex) => (
              <button
                key={`${entry.src}-${itemIndex}`}
                type="button"
                className={`lightbox-thumbnail ${itemIndex === activeIndex ? "is-active" : ""}`}
                aria-label={`${itemIndex + 1}: ${entry.alt}`}
                aria-current={itemIndex === activeIndex ? "true" : undefined}
                onClick={() => changeImage(itemIndex)}
              >
                <img src={entry.src} alt="" />
              </button>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
