import { useEffect, useRef, useState } from "react";
import { gsap } from "gsap";
import { Pause, Play } from "lucide-react";
import { logoStyles, type LogoStyle } from "@shared/schema";
import { STYLE_TRACES } from "@/components/home/style-traces";
import { SplitHalf, SplitLine } from "@/components/trace";
import { cn } from "@/lib/utils";
import { ART_V } from "@/components/home/art";

const GRID = 26; // the raster side: the logo as a 26 x 26 px bitmap
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Step 1's signature: real logos in each style, traced while you watch. Behind the line the
 * logo is the actual SVG our vectorizer made (public/styles/svg); ahead of it, the same logo
 * as a tiny bitmap. One variable, the line position p, drives both layers and the readout.
 * It cycles through styles at rest; pointing at it (or dragging on touch) pauses the cycle and
 * hands you the line. Letting go eases the line back into the cycle instead of jumping.
 */
export function TracePreview({
  selected,
  onUseStyle,
  compact = false,
  className,
}: {
  selected: LogoStyle;
  onUseStyle: (s: LogoStyle) => void;
  /** phones: a small stage beside the caption, no dots */
  compact?: boolean;
  className?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const readRef = useRef<HTMLSpanElement>(null);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const item = STYLE_TRACES[i];
  const name = logoStyles.find((s) => s.id === item.id)?.name ?? item.id;
  // p: drawn position. tl: where the cycle wants it. aim: the pointer. synced: p follows tl exactly.
  const state = useRef({ p: 0, tl: 0, aim: -1, hover: false, synced: true });

  const draw = (p: number) => {
    state.current.p = p;
    const root = rootRef.current;
    if (!root) return;
    // p runs across the logo's own box (7% to 93% of the card), so the line never leaves the card
    root.style.setProperty("--t", (0.07 + p * 0.86).toFixed(4));
    // a finished trace hides its line, so the resting frame never shows a stray rule on the edge
    root.style.setProperty("--line", p > 0.985 ? "0" : "1");
    if (readRef.current) {
      readRef.current.textContent = `x ${(p * GRID).toFixed(1)} px`;
      readRef.current.dataset.flip = p > 0.7 ? "1" : "0";
    }
  };

  // Draw the raster side: the same logo, shrunk to a small bitmap.
  useEffect(() => {
    const img = new Image();
    img.src = `/styles/${item.id}.png?v=${ART_V}`;
    img.onload = () => {
      const ctx = canvasRef.current?.getContext("2d");
      if (!ctx) return;
      ctx.imageSmoothingEnabled = true;
      ctx.clearRect(0, 0, GRID, GRID);
      ctx.drawImage(img, 0, 0, GRID, GRID);
    };
  }, [item.id]);

  // The trace pass for this logo, then the next one. Pointer and pause stop the cycle.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    if (reduced()) {
      draw(0.56);
      return;
    }
    const s = state.current;
    // a new logo starts from the left edge at once; nothing sweeps back across it
    s.tl = 0;
    if (!s.hover) {
      s.synced = true;
      draw(0);
    }
    const tl = gsap.timeline({ paused: true, onComplete: () => !s.hover && setI((n) => (n + 1) % STYLE_TRACES.length) });
    const t = { p: 0 };
    tl.set(root, { "--fade": 1 })
      // trace to the middle and hold, so each logo gets a clear half pixels, half paths frame
      .fromTo(t, { p: 0 }, { p: 0.5, duration: 1.4, ease: "power2.out", onUpdate: () => void (s.tl = t.p) })
      .to({}, { duration: 1.8 })
      .to(t, { p: 1, duration: 0.9, ease: "power2.in", onUpdate: () => void (s.tl = t.p) })
      .to(root, { "--fade": 0, duration: 0.35, ease: "power1.in" });
    if (!paused) tl.play();

    // Pointer: the line follows you, the cycle waits. On touch, a sideways drag does the same.
    const stage = root.querySelector<HTMLElement>("[data-stage]")!;
    let box: DOMRect | null = null;
    const aimAt = (e: PointerEvent) => {
      const r = box ?? stage.getBoundingClientRect();
      s.aim = gsap.utils.clamp(0, 1, ((e.clientX - r.left) / r.width - 0.07) / 0.86);
    };
    const enter = (e: PointerEvent) => {
      s.hover = true;
      s.synced = false;
      box = stage.getBoundingClientRect();
      tl.pause();
      gsap.set(root, { "--fade": 1 });
      if (e.pointerType !== "mouse") aimAt(e);
    };
    const leave = () => {
      s.hover = false;
      s.aim = -1;
      box = null;
      if (!paused) tl.play();
    };
    const down = (e: PointerEvent) => {
      if (!s.hover) enter(e);
      stage.setPointerCapture(e.pointerId);
      aimAt(e);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") leave();
    };
    const tick = () => {
      if (s.synced) {
        if (s.p !== s.tl) draw(s.tl);
        return;
      }
      const goal = s.hover && s.aim >= 0 ? s.aim : s.hover ? s.p : s.tl;
      const k = 1 - Math.pow(s.hover ? 0.78 : 0.86, gsap.ticker.deltaRatio());
      const next = s.p + (goal - s.p) * k;
      // after you let go, the line eases home and then rides the cycle exactly again
      if (!s.hover && Math.abs(goal - next) < 0.002) {
        s.synced = true;
        draw(s.tl);
      } else draw(next);
    };
    stage.addEventListener("pointermove", aimAt);
    stage.addEventListener("pointerenter", enter);
    stage.addEventListener("pointerleave", leave);
    stage.addEventListener("pointerdown", down);
    stage.addEventListener("pointerup", up);
    stage.addEventListener("pointercancel", leave);
    gsap.ticker.add(tick);
    return () => {
      tl.kill();
      gsap.ticker.remove(tick);
      stage.removeEventListener("pointermove", aimAt);
      stage.removeEventListener("pointerenter", enter);
      stage.removeEventListener("pointerleave", leave);
      stage.removeEventListener("pointerdown", down);
      stage.removeEventListener("pointerup", up);
      stage.removeEventListener("pointercancel", leave);
    };
  }, [i, paused]);

  return (
    <div
      ref={rootRef}
      className={cn("flex min-h-0 flex-col", className)}
      style={{ ["--t" as string]: 0.07, ["--fade" as string]: 1 }}
    >
      <figure className={cn("flex min-h-0 flex-1 items-center", compact ? "flex-row" : "flex-col justify-center")}>
        {/* one column whose width follows the stage's height, so caption and dots line up with it */}
        <div className={cn("flex", compact ? "w-full flex-row items-center gap-4" : "aspect-[0.8] [@media(min-height:820px)]:aspect-[0.86] h-full max-h-full max-w-full flex-col")}>
        <div
          data-stage
          className={cn(
            "artboard relative aspect-square shrink-0 cursor-ew-resize overflow-hidden select-none",
            compact ? "w-[104px]" : "w-full",
          )}
          style={{ touchAction: "pan-y" }}
        >
          <div className="absolute inset-0" style={{ opacity: "var(--fade)" as unknown as number }}>
            {/* ahead of the line: pixels */}
            <SplitHalf side="right">
              <canvas
                ref={canvasRef}
                width={GRID}
                height={GRID}
                aria-hidden="true"
                className="absolute inset-[7%] h-[86%] w-[86%]"
                style={{ imageRendering: "pixelated" }}
              />
            </SplitHalf>
            {/* behind the line: the real SVG */}
            <SplitHalf side="left">
              <img
                key={item.id}
                src={`/styles/svg/${item.id}.svg?v=${ART_V}`}
                alt={`${name} style logo, traced to SVG`}
                width={512}
                height={512}
                draggable={false}
                className="absolute inset-[7%] h-[86%] w-[86%]"
              />
            </SplitHalf>
          </div>
          <SplitLine className="transition-opacity duration-300" style={{ opacity: "var(--line, 1)" as unknown as number }}>
            <span className="trace-handle top-3" />
            <span
              ref={readRef}
              className={cn(
                "absolute bottom-3 left-2 whitespace-nowrap rounded-[3px] bg-[var(--anchor)] px-1.5 py-0.5 t-data text-[0.6875rem] text-white data-[flip='1']:left-auto data-[flip='1']:right-2",
                compact && "hidden",
              )}
            >
              x 0.0 px
            </span>
          </SplitLine>
          {!compact && (
            <>
              <span className="tag tag-anchor pointer-events-none absolute left-3 top-3">SVG · {item.paths} paths</span>
              <span className="tag tag-light pointer-events-none absolute right-3 top-3">
                PNG · {GRID} × {GRID}
              </span>
            </>
          )}
        </div>
        <figcaption className={cn("flex w-full", compact ? "min-w-0 flex-col items-start gap-1" : "mt-3 items-center justify-between gap-3")}>
          <span className="min-w-0 text-sm" aria-live="polite">
            <b className="font-bold">{name}</b>
            {compact ? <span className="block muted">{item.paths} paths, a {item.kb} KB SVG, traced from {GRID} px</span> : <span className="muted"> · traced to a {item.kb} KB SVG</span>}
          </span>
          <span className={cn("flex shrink-0 items-center gap-1", compact && "-ml-2")}>
            <button
              type="button"
              className="btn-quiet !min-h-9 !px-2 text-[0.8125rem]"
              onClick={() => onUseStyle(item.id as LogoStyle)}
              aria-pressed={selected === item.id}
              aria-label={selected === item.id ? `Selected (${name} style)` : `Use this style (${name})`}
            >
              {selected === item.id ? "Selected" : "Use this style"}
            </button>
            <button
              type="button"
              className="btn-quiet !min-h-9 !px-2"
              onClick={() => setPaused((v) => !v)}
              aria-pressed={paused}
              aria-label={paused ? "Play the style preview" : "Pause the style preview"}
            >
              {paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
            </button>
          </span>
        </figcaption>
        <div className={cn("mt-2 flex gap-1.5", compact && "hidden")} role="tablist" aria-label="Preview styles">
          {STYLE_TRACES.map((t, n) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={n === i}
              aria-label={logoStyles.find((s) => s.id === t.id)?.name}
              onClick={() => setI(n)}
              className="group flex h-6 min-w-6 items-center justify-center px-1"
            >
              <span className={cn("block h-[3px] rounded-full transition-all duration-200 [transition-timing-function:var(--ease-out)]", n === i ? "w-7 bg-[color:var(--anchor)]" : "w-3 bg-[color:var(--hair-strong)] group-hover:w-5 group-hover:bg-[color:var(--anchor)] group-focus-visible:w-5 group-focus-visible:bg-[color:var(--anchor)]")} />
            </button>
          ))}
        </div>
        </div>
      </figure>
    </div>
  );
}
