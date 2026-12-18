import { useEffect, useRef } from "react";

/** A small, non-interactive cursor accent for mouse and trackpad users. */
export function CursorEffect() {
  const effectRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLSpanElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const effect = effectRef.current;
    const ring = ringRef.current;
    const dot = dotRef.current;

    if (!effect || !ring || !dot || !finePointer.matches || reducedMotion.matches) {
      return;
    }

    document.body.classList.add("has-cursor-effect");

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;

      const position = `translate3d(${event.clientX}px, ${event.clientY}px, 0)`;
      dot.style.transform = `${position} translate(-50%, -50%)`;
      ring.style.transform = `${position} translate(-50%, -50%)`;
      effect.classList.add("is-visible");
    };

    const onPointerOver = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;

      const isInteractive = target.closest(
        'a, button, [role="button"], input, select, textarea, label, summary, [contenteditable="true"]',
      );
      ring.classList.toggle("is-hovering", Boolean(isInteractive));
    };

    const onPointerLeave = () => effect.classList.remove("is-visible");

    document.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerover", onPointerOver, { passive: true });
    document.documentElement.addEventListener("pointerleave", onPointerLeave);

    return () => {
      document.body.classList.remove("has-cursor-effect");
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerover", onPointerOver);
      document.documentElement.removeEventListener("pointerleave", onPointerLeave);
    };
  }, []);

  return (
    <div ref={effectRef} className="cursor-effect" aria-hidden="true">
      <span ref={ringRef} className="cursor-effect-ring" />
      <span ref={dotRef} className="cursor-effect-dot" />
    </div>
  );
}
