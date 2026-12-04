import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { gsap } from "gsap";
import { ZoomIn, ZoomOut } from "lucide-react";
import { MARK_ANCHORS, MARK_HOLE, MARK_PATH } from "@/components/brand-mark";
import { cn } from "@/lib/utils";

/*
 * The trace line. Behind the line (left) everything is already vector; ahead of it (right) it
 * is still pixels. One variable, the line position p in 0..1, drives every layer.
 */

const prefersReduced = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Writes the split position t (0..1 of the box) for SplitHalf and SplitLine to read. */
function applyTrace(root: HTMLElement | null, t: number) {
  root?.style.setProperty("--t", t.toFixed(4));
}

/*
 * Moving the split must never repaint the logo, or a big SVG re-rasterizes on every frame and
 * the drag stutters. So each half is a window that slides by var(--t) while its content slides
 * back by the same amount: two GPU transforms that cancel, clipped by the window's own box.
 */
export function SplitHalf({ side, className, children }: { side: "left" | "right"; className?: string; children: ReactNode }) {
  const left = side === "left";
  return (
    <div
      className="absolute inset-0 overflow-hidden"
      style={{ transform: left ? "translate3d(calc((var(--t) - 1) * 100%),0,0)" : "translate3d(calc(var(--t) * 100%),0,0)", willChange: "transform" }}
    >
      <div
        className={cn("absolute inset-0", className)}
        style={{ transform: left ? "translate3d(calc((1 - var(--t)) * 100%),0,0)" : "translate3d(calc(var(--t) * -100%),0,0)", willChange: "transform" }}
      >
        {children}
      </div>
    </div>
  );
}

/** The trace line, moved by transform (never by `left`, which would re-layout every frame). */
export function SplitLine({ className, style, children, hidden = true }: { className?: string; style?: CSSProperties; children?: ReactNode; hidden?: boolean }) {
  return (
    <div className="pointer-events-none absolute inset-0" style={{ transform: "translate3d(calc(var(--t) * 100%),0,0)", willChange: "transform" }} aria-hidden={hidden || undefined}>
      <div className={cn("trace-line left-0", className)} style={style}>
        {children}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Hero specimen: the mark, half traced. Idles on GSAP's ticker; the pointer steers it.        */
/* ------------------------------------------------------------------------------------------ */

const GRID = 22;

export function TraceSpecimen({ className }: { className?: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const readoutRef = useRef<HTMLSpanElement>(null);

  // Rasterise the mark into a 22 x 22 bitmap: the "before" the product starts from.
  useEffect(() => {
    const c = canvasRef.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    ctx.clearRect(0, 0, GRID, GRID);
    ctx.save();
    ctx.scale(GRID / 200, GRID / 200);
    ctx.fillStyle = "#111113";
    ctx.fill(new Path2D(MARK_PATH));
    ctx.fillStyle = "#2340ff";
    ctx.beginPath();
    ctx.arc(MARK_HOLE.cx, MARK_HOLE.cy, MARK_HOLE.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const set = (p: number) => {
      applyTrace(root, p);
      if (readoutRef.current) readoutRef.current.textContent = `x ${(p * 200).toFixed(1)}`;
    };
    if (prefersReduced()) {
      set(0.52);
      return;
    }

    const state = { p: 0.5, aim: -1 as number, inView: true };
    const onMove = (e: PointerEvent) => {
      const r = root.getBoundingClientRect();
      state.aim = gsap.utils.clamp(0.04, 0.96, (e.clientX - r.left) / r.width);
    };
    const onLeave = () => (state.aim = -1);
    root.addEventListener("pointermove", onMove);
    root.addEventListener("pointerleave", onLeave);

    const io = new IntersectionObserver(([entry]) => (state.inView = entry.isIntersecting));
    io.observe(root);

    // Intro: the first pass traces the whole mark, then it settles into its idle drift.
    const intro = gsap.fromTo(state, { p: 0 }, { p: 0.5, duration: 1.6, ease: "expo.out", delay: 0.2 });

    const tick = (time: number) => {
      if (!state.inView || intro.isActive()) {
        if (intro.isActive()) set(state.p);
        return;
      }
      const idle = 0.5 + Math.sin(time * 0.42) * 0.3 + Math.sin(time * 0.17) * 0.06;
      const target = state.aim >= 0 ? state.aim : idle;
      const k = 1 - Math.pow(state.aim >= 0 ? 0.82 : 0.93, gsap.ticker.deltaRatio());
      state.p += (target - state.p) * k;
      set(state.p);
    };
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      intro.kill();
      io.disconnect();
      root.removeEventListener("pointermove", onMove);
      root.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <figure
      ref={rootRef}
      className={cn("relative select-none", className)}
      style={{ ["--t" as string]: 0.5 }}
      aria-label="A logo mark split by a trace line: crisp vector paths on the left, pixels on the right"
    >
      <div className="artboard checker relative aspect-square overflow-hidden">
        {/* ahead of the line: pixels, with their grid */}
        <SplitHalf side="right">
          <canvas
            ref={canvasRef}
            width={GRID}
            height={GRID}
            aria-hidden="true"
            className="absolute inset-[12%] h-[76%] w-[76%]"
            style={{ imageRendering: "pixelated" }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-[12%] h-[76%] w-[76%]"
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(35,64,255,.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(35,64,255,.16) 1px, transparent 1px)",
              backgroundSize: `calc(100% / ${GRID}) calc(100% / ${GRID})`,
            }}
          />
        </SplitHalf>
        {/* behind the line: paths, anchors and handles */}
        <SplitHalf side="left">
          <svg viewBox="0 0 200 200" aria-hidden="true" className="absolute inset-[12%] h-[76%] w-[76%] overflow-visible">
            <path d={MARK_PATH} fill="#111113" />
            <circle cx={MARK_HOLE.cx} cy={MARK_HOLE.cy} r={MARK_HOLE.r} fill="#2340ff" />
            <g fill="none" stroke="#2340ff" strokeWidth="0.9" vectorEffect="non-scaling-stroke">
              <path d={MARK_PATH} />
              {MARK_ANCHORS.map((a, i) =>
                a.h.map(([hx, hy], j) => <line key={`${i}-${j}`} x1={a.x} y1={a.y} x2={hx} y2={hy} />),
              )}
            </g>
            {MARK_ANCHORS.map((a, i) => (
              <g key={i}>
                {a.h.map(([hx, hy], j) => (
                  <circle key={j} cx={hx} cy={hy} r={2.6} fill="#fff" stroke="#2340ff" strokeWidth="1" />
                ))}
                <rect x={a.x - 3.6} y={a.y - 3.6} width={7.2} height={7.2} fill="#fff" stroke="#2340ff" strokeWidth="1.2" />
              </g>
            ))}
          </svg>
        </SplitHalf>

        <SplitLine>
          <span className="trace-handle top-3" />
          <span
            ref={readoutRef}
            className="absolute top-8 left-2 whitespace-nowrap rounded-[3px] bg-[var(--anchor)] px-1.5 py-0.5 text-white t-data text-[0.6875rem]"
          >
            x 100.0
          </span>
        </SplitLine>
      </div>
      <figcaption className="mt-3 flex items-center justify-between t-meta">
        <span>Vector · 4 anchors</span>
        <span>Raster · 22 × 22 px</span>
      </figcaption>
    </figure>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Result canvas: drag the line across your own logo. Zoom shows the difference honestly.      */
/* ------------------------------------------------------------------------------------------ */

const ZOOM = 6;

export function TraceCompare({
  rasterSrc,
  vectorSrc,
  alt,
  className,
  onOpenEditor,
}: {
  rasterSrc: string;
  vectorSrc: string | null;
  alt: string;
  className?: string;
  onOpenEditor?: () => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const sliderRef = useRef<HTMLSpanElement>(null);
  const [zoomed, setZoomed] = useState(false);
  const hadVector = useRef(!!vectorSrc);
  const hasVector = useRef(!!vectorSrc);
  hasVector.current = !!vectorSrc;

  // target: where the pointer or keys put the line. shown: where it is drawn, easing toward the target.
  const target = useRef(vectorSrc ? 0.5 : 1);
  const shown = useRef({ p: target.current, ox: 50, oy: 50 });
  const quick = useRef<{ p: gsap.QuickToFunc; ox: gsap.QuickToFunc; oy: gsap.QuickToFunc } | null>(null);
  const rect = useRef<DOMRect | null>(null);
  const intro = useRef<gsap.core.Timeline | null>(null);

  const paint = useCallback(() => {
    const root = rootRef.current;
    if (!root) return;
    applyTrace(root, hasVector.current ? shown.current.p : 0);
    root.style.setProperty("--ox", `${shown.current.ox.toFixed(2)}%`);
    root.style.setProperty("--oy", `${shown.current.oy.toFixed(2)}%`);
  }, []);

  useEffect(() => {
    const s = shown.current;
    const d = prefersReduced() ? 0 : 0.22;
    quick.current = {
      p: gsap.quickTo(s, "p", { duration: d, ease: "power3.out", onUpdate: paint }),
      ox: gsap.quickTo(s, "ox", { duration: d * 1.6, ease: "power3.out", onUpdate: paint }),
      oy: gsap.quickTo(s, "oy", { duration: d * 1.6, ease: "power3.out", onUpdate: paint }),
    };
    return () => void gsap.killTweensOf(s);
  }, [paint]);

  /** Move the line. Eased by default; `instant` for scripted passes that bring their own easing. */
  const setP = useCallback(
    (p: number, instant = false) => {
      target.current = gsap.utils.clamp(0, 1, p);
      const pct = Math.round(target.current * 100);
      // Straight to the DOM: a React render per pointer event is what made the drag stutter.
      sliderRef.current?.setAttribute("aria-valuenow", String(pct));
      sliderRef.current?.setAttribute("aria-valuetext", `${pct}% vector`);
      if (instant || !quick.current) {
        // Pause, never kill: a killed quickTo tween is dead for good, and the drag stops moving the line.
        quick.current?.p.tween.pause();
        shown.current.p = target.current;
        paint();
        // Ease from where the line is drawn, not from where the paused tween last was.
      } else quick.current.p(target.current, shown.current.p);
    },
    [paint],
  );

  useEffect(() => paint(), [vectorSrc, paint]);

  // A new vector arrives: the line makes one full tracing pass, then rests past the middle.
  useEffect(() => {
    if (!vectorSrc) {
      hadVector.current = false;
      return;
    }
    if (hadVector.current) return;
    hadVector.current = true;
    if (prefersReduced()) return setP(0.5, true);
    const s = { p: 0 };
    const tl = gsap.timeline();
    tl.to(s, { p: 1, duration: 1.1, ease: "power2.inOut", onUpdate: () => setP(s.p, true) })
      .to(s, { p: 0.5, duration: 0.9, ease: "expo.out", onUpdate: () => setP(s.p, true) });
    intro.current = tl;
    return () => void tl.kill();
  }, [vectorSrc, setP]);

  // Dragging the handle (or pressing anywhere on the canvas) moves the line.
  const dragging = useRef(false);
  const fraction = (clientX: number, clientY: number) => {
    const r = rect.current ?? rootRef.current!.getBoundingClientRect();
    return { x: (clientX - r.left) / r.width, y: (clientY - r.top) / r.height };
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if (!vectorSrc || e.button !== 0) return;
    e.preventDefault(); // no text or image selection while dragging
    intro.current?.kill(); // the hand takes over from the intro pass
    rect.current = rootRef.current!.getBoundingClientRect();
    dragging.current = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    sliderRef.current?.focus({ preventScroll: true });
    setP(fraction(e.clientX, e.clientY).x);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const f = fraction(e.clientX, e.clientY);
    if (dragging.current) setP(f.x);
    if (zoomed && quick.current) {
      quick.current.ox(gsap.utils.clamp(0, 1, f.x) * 100);
      quick.current.oy(gsap.utils.clamp(0, 1, f.y) * 100);
    }
  };
  const onPointerUp = () => {
    dragging.current = false;
    rect.current = null;
  };

  const onKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 0.1 : 0.02;
    if (e.key === "ArrowLeft" || e.key === "ArrowDown") setP(target.current - step);
    else if (e.key === "ArrowRight" || e.key === "ArrowUp") setP(target.current + step);
    else if (e.key === "Home") setP(0);
    else if (e.key === "End") setP(1);
    else return;
    e.preventDefault();
  };

  const zoomLayer = (children: ReactNode) => (
    <div
      className="absolute inset-0 transition-transform duration-500"
      style={{ transform: zoomed ? `scale(${ZOOM})` : "none", transformOrigin: "var(--ox, 50%) var(--oy, 50%)", transitionTimingFunction: "var(--ease-out)" }}
    >
      {children}
    </div>
  );
  const pct0 = Math.round(target.current * 100);

  return (
    <div className={cn("relative", className)}>
      <div
        ref={rootRef}
        className={cn("artboard checker relative aspect-square select-none overflow-hidden", vectorSrc && "cursor-ew-resize")}
        style={{ touchAction: "pan-y" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDragStart={(e) => e.preventDefault()}
      >
        {/* raster, ahead of the line */}
        <SplitHalf side="right">
          {zoomLayer(
            <img
              src={rasterSrc}
              alt={vectorSrc ? "" : alt}
              draggable={false}
              className="absolute inset-0 h-full w-full object-contain p-[6%]"
              style={{ imageRendering: zoomed ? "pixelated" : "auto" }}
            />,
          )}
        </SplitHalf>
        {/* vector, behind the line */}
        {vectorSrc && (
          <SplitHalf side="left">
            {zoomLayer(<img src={vectorSrc} alt={alt} draggable={false} className="absolute inset-0 h-full w-full object-contain p-[6%]" />)}
          </SplitHalf>
        )}

        {vectorSrc && (
          <SplitLine hidden={false}>
            <span
              ref={sliderRef}
              role="slider"
              tabIndex={0}
              aria-label="Trace line: vector on the left, raster on the right"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct0}
              aria-valuetext={`${pct0}% vector`}
              onKeyDown={onKey}
              className="pointer-events-auto absolute top-1/2 -translate-y-1/2 -ml-[22px] flex h-11 w-11 items-center justify-center rounded-full focus-visible:outline-offset-0"
              style={{ touchAction: "none" }}
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full border-[1.5px] border-[color:var(--anchor)] bg-white shadow-[0_2px_8px_rgba(17,17,19,0.18)]">
                <svg width="14" height="10" viewBox="0 0 14 10" fill="none" stroke="var(--anchor)" strokeWidth="1.6" aria-hidden="true">
                  <path d="M4.5 1 1 5l3.5 4M9.5 1 13 5l-3.5 4" />
                </svg>
              </span>
            </span>
          </SplitLine>
        )}

        <div className="pointer-events-none absolute inset-x-3 top-3 flex items-start justify-between">
          {vectorSrc ? (
            <>
              <span className="tag tag-anchor">Vector · SVG</span>
              <span className="tag tag-light">Raster · PNG</span>
            </>
          ) : (
            <span className="tag tag-light">Raster preview</span>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="t-meta">
          {vectorSrc
            ? "Drag the line to compare. Zoom in: the pixels blur, the paths stay sharp."
            : "This is the raster image. Trace it to get an SVG you can scale and edit."}
        </p>
        <div className="flex items-center gap-1">
          <button type="button" className="btn-quiet" onClick={() => setZoomed((z) => !z)} aria-pressed={zoomed}>
            {zoomed ? <ZoomOut className="h-4 w-4" aria-hidden="true" /> : <ZoomIn className="h-4 w-4" aria-hidden="true" />}
            {zoomed ? "Fit" : `Zoom ${ZOOM}×`}
          </button>
          {onOpenEditor && vectorSrc && (
            <button type="button" className="btn-quiet" onClick={onOpenEditor}>
              Edit paths
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Generating: a pixel field the line keeps scanning while the model draws.                     */
/* ------------------------------------------------------------------------------------------ */

const SCAN_N = 14;

export function TraceScan({ className }: { className?: string }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const cells = useRef(
    Array.from({ length: SCAN_N * SCAN_N }, (_, i) => {
      const x = (i % SCAN_N) / (SCAN_N - 1) - 0.5;
      const y = Math.floor(i / SCAN_N) / (SCAN_N - 1) - 0.5;
      const d = Math.sqrt(x * x + y * y);
      const v = Math.max(0, 1 - d * 2.1) * (0.55 + ((i * 7919) % 97) / 220);
      return Math.min(1, v);
    }),
  ).current;

  useEffect(() => {
    const root = rootRef.current;
    if (!root || prefersReduced()) {
      applyTrace(root, 0.5);
      return;
    }
    const s = { p: 0 };
    const tw = gsap.to(s, {
      p: 1,
      duration: 2.4,
      ease: "power1.inOut",
      repeat: -1,
      yoyo: true,
      onUpdate: () => applyTrace(root, s.p),
    });
    return () => void tw.kill();
  }, []);

  return (
    <div ref={rootRef} className={cn("relative aspect-square", className)} style={{ ["--t" as string]: 0 }} aria-hidden="true">
      <div className="absolute inset-0 grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${SCAN_N}, 1fr)` }}>
        {cells.map((v, i) => (
          <span key={i} className="rounded-[1px]" style={{ background: `rgba(242,242,238,${0.06 + v * 0.5})` }} />
        ))}
      </div>
      <SplitHalf side="left">
        <div className="absolute inset-0 grid gap-[3px]" style={{ gridTemplateColumns: `repeat(${SCAN_N}, 1fr)` }}>
          {cells.map((v, i) => (
            <span key={i} className="rounded-full" style={{ background: v > 0.35 ? "#8f93ff" : "transparent", transform: "scale(0.42)" }} />
          ))}
        </div>
      </SplitHalf>
      <SplitLine style={{ borderColor: "#8f93ff" }}>
        <span className="trace-handle top-0" style={{ borderColor: "#8f93ff", background: "#111113" }} />
      </SplitLine>
    </div>
  );
}
