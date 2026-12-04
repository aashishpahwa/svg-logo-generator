import { memo, useCallback, useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { PAGE_HEAD } from "@shared/route-meta";
import { ArrowLeftRight, ArrowRight, Check, Copy, Download, Link2, Loader2, RotateCcw, Shuffle, Sparkles } from "lucide-react";
import { MAX_MOTIFS, MOTIF_LIBRARY, motifBox, type Motif } from "@shared/motifs";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  DEFAULT_STATE,
  PATTERNS,
  PATTERN_BY_ID,
  backgroundSvg,
  cssSnippet,
  fadeMask,
  fullSvg,
  isDark,
  isHex,
  normalizeHex,
  prettySvg,
  stateFromQuery,
  stateToQuery,
  tileSvg,
  toDataUri,
  type Fade,
  type Layout,
  type Turn,
  type PatternId,
  type PatternState,
} from "@/lib/patterns";
import { PATTERN_FAQ, SvgPatternGeneratorSeoContent } from "@/components/svg-pattern-generator-seo-content";

/*
 * SVG pattern generator. Describe a pattern and the AI designer (/api/pattern/design) picks or
 * draws the icons, layout and colors; everything after that runs in the browser with no
 * account and no credits. The engine (lib/patterns) draws one seamless tile; the preview shows
 * it the same way the exported CSS will, as a repeating background behind a sample hero.
 */

const URL_BASE = "https://svglogogenerator.com/svg-pattern-generator";

const PALETTES: { name: string; fg: string; bg: string; opacity: number }[] = [
  { name: "Ink on white", fg: "#111113", bg: "#ffffff", opacity: 0.22 },
  { name: "Blueprint", fg: "#2340ff", bg: "#f3f5ff", opacity: 0.3 },
  { name: "Midnight", fg: "#ffffff", bg: "#0b0d17", opacity: 0.14 },
  { name: "Sand", fg: "#9a6431", bg: "#fbf5ec", opacity: 0.28 },
  { name: "Mint", fg: "#0f766e", bg: "#ecfbf6", opacity: 0.26 },
  { name: "Grape", fg: "#c4b5fd", bg: "#1d1033", opacity: 0.3 },
];

const FADES: { id: Fade; label: string }[] = [
  { id: "none", label: "None" },
  { id: "center", label: "Center" },
  { id: "top", label: "Top" },
  { id: "bottom", label: "Bottom" },
];

const EXPORT_SIZES = [
  { id: "1440x900", w: 1440, h: 900, label: "1440 × 900" },
  { id: "1920x1080", w: 1920, h: 1080, label: "1920 × 1080" },
  { id: "2560x1440", w: 2560, h: 1440, label: "2560 × 1440" },
  { id: "1200x630", w: 1200, h: 630, label: "1200 × 630 (social)" },
] as const;

type Tab = "css" | "svg" | "uri";

const LAYOUTS: { id: Layout; label: string }[] = [
  { id: "offset", label: "Offset" },
  { id: "grid", label: "Grid" },
  { id: "scatter", label: "Scatter" },
];

const TURNS: { id: Turn; label: string }[] = [
  { id: "none", label: "Upright" },
  { id: "tilt", label: "Tilted" },
  { id: "random", label: "Random" },
];

const BRIEF_EXAMPLES = [
  "Hearts and arrows for a Valentine's sale",
  "Coffee beans for a cozy café",
  "Rockets and stars for a developer tool",
  "Paw prints for a pet shop",
  "A calm grid for a fintech homepage",
];

type Source = "traced" | "ai" | "library";
type Design = Partial<PatternState> & { title: string; pattern: string; source: Source; motifs: Motif[] };

const motifKey = (m: Motif) => m.parts.map((p) => p.mode + p.d).join("|");

const bytes = (n: number) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);
const utf8Len = (s: string) => new TextEncoder().encode(s).length;

function download(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function svgToPng(svg: string, w: number, h: number): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available");
    ctx.drawImage(img, 0, 0, w, h);
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("PNG export failed"))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}

function randomState(prev: PatternState): PatternState {
  // half the time, icons; otherwise one of the geometric patterns
  const p = Math.random() < 0.5 ? PATTERN_BY_ID.motif : PATTERNS[1 + Math.floor(Math.random() * (PATTERNS.length - 1))];
  const pickOne = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
  const pal = PALETTES[Math.floor(Math.random() * PALETTES.length)];
  const pick = (r: { min: number; max: number; def: number; step: number }, spread = 0.35) => {
    const lo = Math.max(r.min, r.def * (1 - spread));
    const hi = Math.min(r.max, r.def * (1 + spread));
    return Math.round((lo + Math.random() * (hi - lo)) / r.step) * r.step;
  };
  return {
    ...prev,
    id: p.id,
    size: pick(p.size),
    weight: p.weight ? pick(p.weight) : prev.weight,
    fg: pal.fg,
    bg: pal.bg,
    transparent: false,
    opacity: pal.opacity,
    angle: Math.random() < 0.25 ? [15, 30, 45, 60][Math.floor(Math.random() * 4)] : 0,
    seed: 1 + Math.floor(Math.random() * 9999),
    fade: FADES[Math.floor(Math.random() * FADES.length)].id,
    motifs: p.id === "motif" ? Array.from(new Set([pickOne(MOTIF_LIBRARY), pickOne(MOTIF_LIBRARY)])) : prev.motifs,
    layout: p.id === "motif" ? pickOne(LAYOUTS).id : prev.layout,
    turn: p.id === "motif" ? pickOne(TURNS).id : prev.turn,
  };
}

/** A motif as a small inline icon, fitted to its own bounds. */
const MotifGlyph = memo(function MotifGlyph({ m, className }: { m: Motif; className?: string }) {
  const vb = useMemo(() => {
    const [x, y, w, h] = motifBox(m);
    const side = Math.max(w, h);
    return `${x + w / 2 - side / 2} ${y + h / 2 - side / 2} ${side} ${side}`;
  }, [m]);
  return (
    <svg viewBox={vb} className={className} aria-hidden="true">
      {m.parts.map((p, i) =>
        p.mode === "stroke" ? (
          <path key={i} d={p.d} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        ) : (
          <path key={i} d={p.d} fill="currentColor" fillRule={p.mode === "cutout" ? "evenodd" : undefined} />
        ),
      )}
    </svg>
  );
});

function Seg<T extends string>({ label, value, items, onChange }: { label: string; value: T; items: { id: T; label: string }[]; onChange: (v: T) => void }) {
  const id = useId();
  return (
    <div>
      <span className="t-ui" id={id}>
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={id} className="seg mt-2.5 flex w-full">
        {items.map((it) => (
          <button key={it.id} type="button" role="radio" aria-checked={value === it.id} className="seg-item flex-1 items-center" onClick={() => onChange(it.id)}>
            {it.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Small controls                                                                               */
/* ------------------------------------------------------------------------------------------ */

function Range({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (v: number) => void;
}) {
  const id = useId();
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="t-ui">
          {label}
        </label>
        <output htmlFor={id} className="t-data muted">
          {Number.isInteger(value) ? value : value.toFixed(2).replace(/0$/, "")}
          {unit}
        </output>
      </div>
      <input
        id={id}
        type="range"
        className="pg-range mt-2"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ ["--pct" as string]: `${pct}%` }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

function ColorField({ label, value, onChange, disabled }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const id = useId();
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = () => {
    if (isHex(text)) onChange(normalizeHex(text));
    else setText(value);
  };
  return (
    <div className={cn("min-w-0", disabled && "opacity-45")}>
      <label htmlFor={`${id}-hex`} className="t-ui block">
        {label}
      </label>
      <div className="mt-2 flex items-center gap-2 rounded-[4px] border border-[color:var(--hair-strong)] bg-board p-1.5 pr-2 transition-colors focus-within:border-anchor focus-within:shadow-[0_0_0_3px_var(--anchor-soft)]">
        <input
          type="color"
          aria-label={`${label}, color picker`}
          className="pg-swatch"
          value={normalizeHex(value)}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
        <input
          id={`${id}-hex`}
          type="text"
          inputMode="text"
          spellCheck={false}
          autoComplete="off"
          maxLength={7}
          className="t-data w-full min-w-0 bg-transparent text-[0.8125rem] uppercase text-ink outline-none"
          value={text}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            }
          }}
        />
      </div>
    </div>
  );
}

/** One thumbnail per pattern, drawn in the current colors. Memoized: it only redraws on color changes. */
const PatternPicker = memo(function PatternPicker({
  value,
  fg,
  bg,
  transparent,
  motifs,
  onPick,
}: {
  value: PatternId;
  fg: string;
  bg: string;
  transparent: boolean;
  motifs: Motif[];
  onPick: (id: PatternId) => void;
}) {
  const id = useId();
  const thumbs = useMemo(
    () =>
      PATTERNS.map((p) => {
        // thumbnails use each pattern's own defaults, a touch stronger so they read at 64px
        const st: PatternState = {
          ...DEFAULT_STATE,
          id: p.id,
          size: p.seeded ? Math.round(p.size.def * 0.5) : Math.max(p.size.min, Math.round(p.size.def * 0.7)),
          weight: p.weight?.def ?? 1,
          fg,
          opacity: 0.75,
          motifs,
          layout: "offset",
          turn: "none",
          ...(p.id === "motif" ? { size: 28, weight: 11 } : {}),
        };
        return { id: p.id, name: p.name, uri: `url("${toDataUri(tileSvg(st))}")` };
      }),
    [fg, motifs],
  );

  const onKeys = (e: React.KeyboardEvent) => {
    const i = PATTERNS.findIndex((p) => p.id === value);
    const cols = 5;
    const move: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols };
    if (!(e.key in move)) return;
    e.preventDefault();
    const n = (i + move[e.key] + PATTERNS.length) % PATTERNS.length;
    onPick(PATTERNS[n].id);
    (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("[role=radio]")[n]?.focus();
  };

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span id={`${id}-l`} className="t-ui">
          Pattern
        </span>
        <span className="t-meta truncate">{PATTERN_BY_ID[value].note}</span>
      </div>
      <div role="radiogroup" aria-labelledby={`${id}-l`} className="mt-3 grid grid-cols-5 gap-x-2.5 gap-y-3" onKeyDown={onKeys}>
        {thumbs.map((t) => {
          const on = t.id === value;
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              className="tile group flex min-w-0 flex-col items-center gap-1.5 outline-none"
              onClick={() => onPick(t.id)}
            >
              <span className={cn("tile-frame relative block aspect-square w-full rounded-[4px]", transparent && "checker")}>
                <span
                  className="absolute inset-0 rounded-[4px] border border-[color:var(--hair)]"
                  style={{ backgroundColor: transparent ? undefined : bg, backgroundImage: t.uri }}
                />
              </span>
              <span className={cn("w-full truncate text-center text-[0.6875rem] leading-tight", on ? "font-medium text-ink" : "muted")}>{t.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
});

/* ------------------------------------------------------------------------------------------ */
/* Preview                                                                                      */
/* ------------------------------------------------------------------------------------------ */

const Preview = memo(function Preview({ st, uri, showPage }: { st: PatternState; uri: string; showPage: boolean }) {
  const mask = fadeMask(st.fade) ?? undefined;
  const darkBg = !st.transparent && isDark(st.bg);
  const ink = darkBg ? "#f4f4f1" : "#111113";
  const soft = darkBg ? "rgba(244,244,241,.68)" : "rgba(17,17,19,.62)";
  const accent = normalizeHex(st.fg) === normalizeHex(st.transparent ? "#ffffff" : st.bg) ? ink : st.fg;
  const accentInk = isDark(accent) ? "#fff" : "#111113";

  return (
    <div
      className={cn("relative aspect-[4/3] w-full overflow-hidden rounded-[3px] sm:aspect-[16/10]", st.transparent && "checker")}
      style={{ backgroundColor: st.transparent ? undefined : st.bg }}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0"
        style={{ backgroundImage: `url("${uri}")`, WebkitMaskImage: mask, maskImage: mask }}
      />
      {showPage && (
        <div aria-hidden="true" className="absolute inset-0 flex select-none flex-col px-[5%] py-[3.5%]" style={{ color: ink }}>
          <div className="flex items-center justify-between gap-4 text-[clamp(0.5625rem,0.45rem+0.4vw,0.8125rem)] font-medium">
            <span className="flex items-center gap-2 font-bold tracking-[-0.02em]">
              <span className="block h-[1.1em] w-[1.1em] rounded-[3px]" style={{ background: accent }} />
              Northwind
            </span>
            <span className="hidden gap-[2.2em] sm:flex" style={{ color: soft }}>
              <span>Product</span>
              <span>Pricing</span>
              <span>Docs</span>
            </span>
            <span className="rounded-full px-[1.1em] py-[.45em]" style={{ background: ink, color: darkBg ? "#111113" : "#fff" }}>
              Get started
            </span>
          </div>
          <div className="m-auto flex max-w-[34ch] flex-col items-center text-center">
            <span
              className="rounded-full border px-[0.9em] py-[0.25em] text-[clamp(0.5625rem,0.45rem+0.35vw,0.75rem)] font-medium backdrop-blur-[2px]"
              style={{ borderColor: soft, color: soft }}
            >
              New · Version 2 is here
            </span>
            <span className="mt-[0.6em] text-[clamp(1.25rem,0.6rem+2.6vw,3rem)] font-extrabold leading-[1] tracking-[-0.04em]">
              Ship the next idea before lunch
            </span>
            <span className="mt-[0.9em] max-w-[40ch] text-[clamp(0.625rem,0.5rem+0.45vw,0.9375rem)] leading-snug" style={{ color: soft }}>
              The calm way to plan, build and launch. Your background pattern sits right behind this copy.
            </span>
            <span className="mt-[1.3em] flex gap-[0.6em] text-[clamp(0.5625rem,0.45rem+0.4vw,0.8125rem)] font-medium">
              <span className="rounded-[4px] px-[1.2em] py-[0.65em]" style={{ background: accent, color: accentInk }}>
                Start free
              </span>
              <span className="rounded-[4px] border px-[1.2em] py-[0.65em]" style={{ borderColor: soft }}>
                Watch demo
              </span>
            </span>
          </div>
        </div>
      )}
    </div>
  );
});

/* ------------------------------------------------------------------------------------------ */
/* Page                                                                                         */
/* ------------------------------------------------------------------------------------------ */

export default function SvgPatternGenerator() {
  const id = useId();
  const { toast } = useToast();
  const [st, setSt] = useState<PatternState>(() => (typeof window === "undefined" ? DEFAULT_STATE : stateFromQuery(window.location.search)));
  const [showPage, setShowPage] = useState(true);
  const [tab, setTab] = useState<Tab>("css");
  const [sizeId, setSizeId] = useState<(typeof EXPORT_SIZES)[number]["id"]>("1440x900");
  const [copied, setCopied] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [brief, setBrief] = useState("");
  const [designing, setDesigning] = useState(false);
  const [designed, setDesigned] = useState<{ title: string; source: Source } | null>(null);
  const [aiMotifs, setAiMotifs] = useState<Motif[]>([]);
  const touched = useRef(false);

  // Sliders update `st` at input speed; the drawing follows on the deferred copy, so a heavy
  // pattern (topography) never makes the slider stutter.
  const live = useDeferredValue(st);
  const def = PATTERN_BY_ID[st.id];

  const set = useCallback((patch: Partial<PatternState>) => {
    touched.current = true;
    setSt((s) => ({ ...s, ...patch }));
  }, []);

  const pick = useCallback(
    (pid: PatternId) => {
      const p = PATTERN_BY_ID[pid];
      set({ id: pid, size: p.size.def, weight: p.weight?.def ?? 1 });
    },
    [set],
  );

  const applyDesign = (d: Design) => {
    const target = PATTERN_BY_ID[d.pattern as PatternId] ?? PATTERN_BY_ID.motif;
    const clamp = (v: number | undefined, r: { min: number; max: number; def: number }) => Math.min(r.max, Math.max(r.min, v ?? r.def));
    const base = { fg: d.fg ?? st.fg, bg: d.bg ?? st.bg, opacity: d.opacity ?? st.opacity, fade: d.fade ?? st.fade, transparent: false, angle: 0 };
    if (target.id === "motif" && d.motifs?.length) {
      set({
        ...base,
        id: "motif",
        motifs: d.motifs,
        layout: d.layout ?? "offset",
        turn: d.turn ?? "none",
        size: clamp(d.size, target.size),
        weight: clamp(d.weight, target.weight!),
        seed: 1 + Math.floor(Math.random() * 99998),
      });
      setAiMotifs((prev) => {
        const keys = new Set(d.motifs.map(motifKey));
        return [...d.motifs, ...prev.filter((m) => !keys.has(motifKey(m)))].slice(0, 9);
      });
    } else {
      set({ ...base, id: target.id, size: clamp(d.size, target.size), weight: target.weight?.def ?? 1 });
    }
    setDesigned({ title: d.title, source: d.source });
  };

  const design = async (text = brief) => {
    const b = text.trim();
    if (b.length < 2) {
      document.getElementById(`${id}-brief`)?.focus();
      toast({ title: "Describe the pattern first", description: "A few words is enough, like hearts and arrows or a calm grid." });
      return;
    }
    setDesigning(true);
    try {
      const res = await fetch("/api/pattern/design", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ brief: b }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "The designer couldn't make that pattern.");
      applyDesign(data as Design);
      if (window.matchMedia("(max-width: 1023px)").matches) document.getElementById(`${id}-preview`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (e) {
      toast({ title: "No pattern this time", description: (e as Error).message, variant: "destructive" });
    } finally {
      setDesigning(false);
    }
  };

  const toggleMotif = (m: Motif) => {
    const k = motifKey(m);
    const has = st.motifs.some((x) => motifKey(x) === k);
    if (has) {
      if (st.motifs.length > 1) set({ motifs: st.motifs.filter((x) => motifKey(x) !== k) });
      return;
    }
    if (st.motifs.length >= MAX_MOTIFS) {
      // full: the newest pick replaces the last one
      set({ id: "motif", motifs: [...st.motifs.slice(0, MAX_MOTIFS - 1), m] });
      return;
    }
    set({ id: "motif", motifs: [...st.motifs, m] });
  };

  const out = useMemo(() => {
    const svg = backgroundSvg(live);
    const uri = toDataUri(svg);
    const css = cssSnippet(live);
    return { svg, uri, css, tileBytes: utf8Len(svg), uriBytes: utf8Len(uri), b64Bytes: Math.ceil(utf8Len(svg) / 3) * 4 + 26 };
  }, [live]);

  // Keep the settings in the address bar (after the first change) so a link reopens them.
  useEffect(() => {
    if (!touched.current) return;
    const t = setTimeout(() => window.history.replaceState(window.history.state, "", `${window.location.pathname}?${stateToQuery(live)}`), 250);
    return () => clearTimeout(t);
  }, [live]);

  const code = tab === "css" ? out.css : tab === "svg" ? prettySvg(out.svg) : out.uri;

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied((c) => (c === what ? null : c)), 1600);
    } catch {
      toast({ title: "Couldn't copy", description: "Select the code and copy it by hand.", variant: "destructive" });
    }
  };

  const exportSize = EXPORT_SIZES.find((s) => s.id === sizeId)!;
  const fileBase = `${st.id}-pattern`;

  const downloadSvg = () => {
    const svg = fullSvg(st, { width: exportSize.w, height: exportSize.h, background: true, fade: true });
    download(`${fileBase}-${exportSize.w}x${exportSize.h}.svg`, new Blob([svg], { type: "image/svg+xml" }));
  };
  const downloadTile = () => download(`${fileBase}-tile.svg`, new Blob([tileSvg(st)], { type: "image/svg+xml" }));
  const downloadPng = async () => {
    setBusy(true);
    try {
      const svg = fullSvg(st, { width: exportSize.w, height: exportSize.h, background: true, fade: true });
      download(`${fileBase}-${exportSize.w}x${exportSize.h}.png`, await svgToPng(svg, exportSize.w, exportSize.h));
    } catch (e) {
      toast({ title: "The PNG couldn't be made", description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const tabs: { id: Tab; label: string; size: number }[] = [
    { id: "css", label: "CSS", size: utf8Len(out.css) },
    { id: "svg", label: "SVG", size: out.tileBytes },
    { id: "uri", label: "Data URI", size: out.uriBytes },
  ];

  return (
    <>
      <Helmet>
        <title>{PAGE_HEAD["/svg-pattern-generator"].title}</title>
        <meta name="description" content={PAGE_HEAD["/svg-pattern-generator"].description} />
        <meta
          name="keywords"
          content="svg pattern generator, ai pattern generator, background pattern generator, icon pattern generator, css background pattern, seamless pattern generator, svg background, hero background pattern, landing page background"
        />
        <link rel="canonical" href={URL_BASE} />
        <meta property="og:title" content="AI SVG Pattern Generator: seamless backgrounds from any icon" />
        <meta property="og:description" content="Describe a pattern, see it behind a real hero section and copy the CSS. Hearts, arrows, coffee beans, anything. Free, no sign-up." />
        <meta property="og:url" content={URL_BASE} />
        <meta name="twitter:title" content="AI SVG Pattern Generator: seamless backgrounds from any icon" />
        <script type="application/ld+json">
          {JSON.stringify([
            {
              "@context": "https://schema.org",
              "@type": "WebApplication",
              name: "SVG Pattern Generator",
              url: URL_BASE,
              applicationCategory: "DesignApplication",
              operatingSystem: "Web",
              isAccessibleForFree: true,
              offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
              description: "Describe a background pattern in words and get a seamless SVG built from any icon, for landing pages. Export as CSS, SVG or PNG.",
              featureList: ["AI pattern design from a text brief", "Patterns from any icon", ...PATTERNS.slice(1).map((p) => `${p.name} pattern`)].join(", "),
            },
            {
              "@context": "https://schema.org",
              "@type": "FAQPage",
              mainEntity: PATTERN_FAQ.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
            },
          ])}
        </script>
      </Helmet>

      {/* hero */}
      <section className="shell pt-10 md:pt-16" aria-labelledby={`${id}-title`}>
        <div className="grid-12 items-end gap-y-6">
          <div className="col-span-12 lg:col-span-8">
            <h1 id={`${id}-title`} className="t-xl">
              AI SVG pattern generator
            </h1>
            <p className="t-m mt-5 max-w-[50ch] muted">
              Describe the pattern you want, hearts, arrows, coffee beans, anything, and AI draws a seamless background for your
              landing page. Tune it behind a sample hero, then copy a few hundred bytes of CSS. Free, no sign-up.
            </p>
          </div>
        </div>
      </section>

      {/* describe: the AI designer */}
      <section className="shell mt-10 md:mt-14" aria-label="Describe your pattern">
        <div className="artboard-label">
          <b>Step 1</b> · Describe
        </div>
        <form
          className="artboard"
          aria-busy={designing || undefined}
          onSubmit={(e) => {
            e.preventDefault();
            design();
          }}
        >
          <div className="p-5 sm:p-7">
            <label htmlFor={`${id}-brief`} className="t-m block font-bold tracking-[-0.015em]">
              What should the pattern show?
            </label>
            <div className="mt-3 flex flex-col gap-3 md:flex-row">
              <input
                id={`${id}-brief`}
                type="text"
                className="field field-xl min-w-0 flex-1"
                placeholder="For example: hearts and arrows for a Valentine's sale"
                value={brief}
                maxLength={300}
                onChange={(e) => setBrief(e.target.value)}
                autoComplete="off"
                enterKeyHint="go"
                aria-describedby={`${id}-brief-ideas`}
              />
              <button type="submit" className="btn btn-primary btn-lg shrink-0" disabled={designing}>
                {designing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}
                <span>{designing ? "Designing" : "Design my pattern"}</span>
                {!designing && <ArrowRight className="btn-arrow h-4 w-4" aria-hidden="true" />}
              </button>
            </div>
            <div id={`${id}-brief-ideas`} className="mt-3 flex flex-wrap items-center gap-2">
              <span className="field-hint mr-1">Try:</span>
              {BRIEF_EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  className="chip min-h-10"
                  disabled={designing}
                  onClick={() => {
                    setBrief(ex);
                    design(ex);
                  }}
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
          <p className="t-meta rounded-b-[4px] border-t border-[color:var(--hair)] bg-[#f7f7f4] px-5 py-3 sm:px-7" aria-live="polite">
            {designing ? (
              "Designing the pattern, then drawing and tracing each icon. This takes about 20 seconds."
            ) : designed ? (
              <>
                <b className="font-medium text-ink">{designed.title}</b>
                {designed.source === "library" ? " · matched from the icon library. Tune anything below." : " · designed by AI. Tune anything below."}
              </>
            ) : (
              "Name the things to repeat, the mood or the kind of site. AI draws the icons and picks a layout and colors. Free, no sign-up."
            )}
          </p>
        </form>
      </section>

      {/* studio */}
      <section className="shell mt-10 md:mt-12" aria-label="Pattern generator">
        <div className="grid-12 gap-y-8">
          {/* preview: stays in view while the settings scroll */}
          <div className="col-span-12 lg:col-span-8">
            <div className="lg:sticky lg:top-20">
              <div className="flex items-end justify-between gap-4">
                <div className="artboard-label" id={`${id}-preview`}>
                  <b>Step 2</b> · Preview
                </div>
                <label className="mb-2 inline-flex cursor-pointer items-center gap-2 text-[0.8125rem] font-medium">
                  <input type="checkbox" className="pg-check" checked={showPage} onChange={(e) => setShowPage(e.target.checked)} />
                  Show sample page
                </label>
              </div>
              <div className={cn("artboard p-2 transition-opacity sm:p-3", designing && "opacity-60")}>
                <Preview st={live} uri={out.uri} showPage={showPage} />
              </div>

            </div>
          </div>

          {/* controls */}
          <div className="col-span-12 lg:col-span-4">
            <div className="flex items-end justify-between gap-4">
              <div className="artboard-label">
                <b>Panel</b> · Settings
              </div>
              <div className="mb-1 flex items-center gap-1">
                <button type="button" className="btn-quiet" onClick={() => set(randomState(st))}>
                  <Sparkles className="h-4 w-4" aria-hidden="true" /> Surprise me
                </button>
                <button
                  type="button"
                  className="btn-quiet"
                  onClick={() => {
                    set(DEFAULT_STATE);
                    setShowPage(true);
                  }}
                  aria-label="Reset all settings"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="artboard divide-y divide-[color:var(--hair)]">
              <div className="p-4 sm:p-5">
                <PatternPicker value={st.id} fg={st.fg} bg={st.bg} transparent={st.transparent} motifs={st.motifs} onPick={pick} />
              </div>

              {st.id === "motif" && (
                <div className="space-y-5 p-4 sm:p-5">
                  <div>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="t-ui" id={`${id}-icons`}>
                        Icons
                      </span>
                      <span className="t-meta">
                        <span className="t-data text-ink">{st.motifs.length}</span> of {MAX_MOTIFS} · {st.motifs.map((m) => m.name).join(", ")}
                      </span>
                    </div>
                    <div role="group" aria-labelledby={`${id}-icons`} className="mt-3 grid grid-cols-6 gap-1.5 sm:grid-cols-8 lg:grid-cols-6">
                      {[...aiMotifs, ...MOTIF_LIBRARY.filter((l) => !aiMotifs.some((a) => motifKey(a) === motifKey(l)))].map((m) => {
                        const on = st.motifs.some((x) => motifKey(x) === motifKey(m));
                        const fromAi = aiMotifs.includes(m);
                        return (
                          <button
                            key={motifKey(m)}
                            type="button"
                            aria-pressed={on}
                            aria-label={`${m.name}${fromAi ? " (drawn by AI)" : ""}`}
                            title={m.name}
                            className={cn(
                              "selectable flex aspect-square items-center justify-center rounded-[4px] border bg-board transition-colors",
                              on ? "border-transparent text-anchor" : "border-[color:var(--hair)] text-ink-2 hover:text-ink",
                              fromAi && !on && "bg-[color:var(--anchor-soft)]",
                            )}
                            onClick={() => toggleMotif(m)}
                          >
                            <MotifGlyph m={m} className="h-[55%] w-[55%]" />
                          </button>
                        );
                      })}
                    </div>
                    <p className="t-meta mt-2.5">Pick up to {MAX_MOTIFS}; they take turns across the pattern. Icons drawn from your brief come first.</p>
                  </div>
                  <Seg label="Layout" value={st.layout} items={LAYOUTS} onChange={(v) => set({ layout: v })} />
                  <Seg label="Turn" value={st.turn} items={TURNS} onChange={(v) => set({ turn: v })} />
                </div>
              )}

              <div className="space-y-5 p-4 sm:p-5">
                <Range label="Size" value={st.size} {...def.size} unit="px" onChange={(v) => set({ size: v })} />
                {def.weight && (
                  <Range
                    label={def.weight.label}
                    value={st.weight}
                    min={def.weight.min}
                    max={def.weight.max}
                    step={def.weight.step}
                    unit="px"
                    onChange={(v) => set({ weight: v })}
                  />
                )}
                <Range label="Rotation" value={st.angle} min={0} max={179} step={1} unit="°" onChange={(v) => set({ angle: v })} />
                <Range
                  label="Opacity"
                  value={Math.round(st.opacity * 100)}
                  min={2}
                  max={100}
                  step={1}
                  unit="%"
                  onChange={(v) => set({ opacity: v / 100 })}
                />
                {(def.seeded || (st.id === "motif" && (st.layout === "scatter" || st.turn === "random"))) && (
                  <button type="button" className="btn btn-sm w-full" onClick={() => set({ seed: 1 + Math.floor(Math.random() * 99998) })}>
                    <Shuffle className="h-4 w-4" aria-hidden="true" />
                    <span>{st.id === "motif" ? "Shuffle the icons" : `Shuffle the ${def.name.toLowerCase()}`}</span>
                    <span className="t-data opacity-60">#{st.seed}</span>
                  </button>
                )}
              </div>

              <div className="space-y-4 p-4 sm:p-5">
                <div>
                  <span className="t-ui" id={`${id}-pal`}>
                    Colors
                  </span>
                  <div className="mt-2.5 flex flex-wrap gap-2" role="group" aria-labelledby={`${id}-pal`}>
                    {PALETTES.map((p) => {
                      const on = !st.transparent && normalizeHex(st.fg) === p.fg && normalizeHex(st.bg) === p.bg;
                      return (
                        <button
                          key={p.name}
                          type="button"
                          title={p.name}
                          aria-label={p.name}
                          aria-pressed={on}
                          className="selectable h-9 w-9 rounded-full"
                          onClick={() => set({ fg: p.fg, bg: p.bg, opacity: p.opacity, transparent: false })}
                        >
                          <span className="absolute inset-0 overflow-hidden rounded-full border border-[color:var(--hair-strong)]" style={{ background: p.bg }}>
                            <span className="absolute inset-[30%] rounded-full" style={{ background: p.fg }} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                  <ColorField label="Pattern" value={st.fg} onChange={(v) => set({ fg: v })} />
                  <button
                    type="button"
                    className="btn-quiet mb-[3px] px-2"
                    aria-label="Swap pattern and background colors"
                    title="Swap colors"
                    onClick={() => set({ fg: st.bg, bg: st.fg, transparent: false })}
                  >
                    <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <ColorField label="Background" value={st.bg} onChange={(v) => set({ bg: v })} disabled={st.transparent} />
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 text-[0.875rem] font-medium">
                  <input type="checkbox" className="pg-check" checked={st.transparent} onChange={(e) => set({ transparent: e.target.checked })} />
                  Transparent background
                </label>
              </div>

              <div className="p-4 sm:p-5">
                <span className="t-ui" id={`${id}-fade`}>
                  Fade out
                </span>
                <div role="radiogroup" aria-labelledby={`${id}-fade`} className="seg mt-2.5 flex w-full">
                  {FADES.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      role="radio"
                      aria-checked={st.fade === f.id}
                      className="seg-item flex-1 items-center"
                      onClick={() => set({ fade: f.id })}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <p className="t-meta mt-2.5">A CSS mask fades the pattern so headlines stay readable. The background color stays solid.</p>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-b-[4px] bg-[#f7f7f4] p-4 sm:px-5">
                <p className="t-meta">Settings live in the page address.</p>
                <button type="button" className="btn-quiet" onClick={() => copy(`${URL_BASE}?${stateToQuery(st)}`, "link")}>
                  {copied === "link" ? <Check className="h-4 w-4" aria-hidden="true" /> : <Link2 className="h-4 w-4" aria-hidden="true" />}
                  {copied === "link" ? "Copied" : "Copy link"}
                </button>
              </div>
            </div>
          </div>
        </div>
        {/* export */}
        <div className="artboard-label mt-10">
          <b>Step 3</b> · Export
        </div>
        <div className="artboard">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[color:var(--hair)] p-3 sm:px-4">
            <div role="tablist" aria-label="Code format" className="seg">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  id={`${id}-tab-${t.id}`}
                  aria-selected={tab === t.id}
                  aria-controls={`${id}-code`}
                  className="seg-item"
                  onClick={() => setTab(t.id)}
                >
                  {t.label}
                  <small>{bytes(t.size)}</small>
                </button>
              ))}
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => copy(code, tab)}>
              {copied === tab ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
              <span>{copied === tab ? "Copied" : `Copy ${tabs.find((t) => t.id === tab)!.label}`}</span>
            </button>
          </div>
          <pre
            id={`${id}-code`}
            role="tabpanel"
            aria-labelledby={`${id}-tab-${tab}`}
            tabIndex={0}
            className="t-data max-h-[260px] overflow-auto whitespace-pre-wrap break-all bg-[#f7f7f4] p-4 text-[0.75rem] leading-[1.6] text-ink-2 sm:px-5"
          >
            {code}
          </pre>
          <div className="flex flex-col gap-4 rounded-b-[4px] border-t border-[color:var(--hair)] p-3 sm:px-4 md:flex-row md:items-center md:justify-between">
            <p className="t-meta max-w-[46ch]">
              {live.angle % 180 ? "Rotated patterns ship as one full-size SVG. " : "The tile repeats itself, so the browser draws it once. "}
              URL-encoded, it is{" "}
              <span className="t-data text-ink">{Math.max(0, Math.round((1 - out.uriBytes / out.b64Bytes) * 100))}%</span> smaller than base64.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor={`${id}-size`}>
                Download size
              </label>
              <select
                id={`${id}-size`}
                className="field t-data min-h-[38px] w-auto py-1.5 pl-2.5 pr-8 text-[0.8125rem]"
                value={sizeId}
                onChange={(e) => setSizeId(e.target.value as typeof sizeId)}
              >
                {EXPORT_SIZES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
              <button type="button" className="btn btn-sm" onClick={downloadSvg}>
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>SVG</span>
              </button>
              <button type="button" className="btn btn-sm" onClick={downloadPng} disabled={busy}>
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>PNG</span>
              </button>
              <button type="button" className="btn-quiet" onClick={downloadTile}>
                Tile only
              </button>
            </div>
          </div>
        </div>

        <p className="sr-only" role="status" aria-live="polite">
          {copied ? "Copied to the clipboard." : ""}
        </p>
      </section>

      <SvgPatternGeneratorSeoContent />
    </>
  );
}

