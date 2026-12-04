import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Helmet } from "react-helmet-async";
import { Link } from "wouter";
import { AlignCenter, AlignLeft, AlignRight, ArrowRight, Check, Copy, Download, Loader2, Upload } from "lucide-react";
import type { Font } from "opentype.js";
import { FONT_GROUPS, TEXT_FONTS, previewFamily, type FontGroup } from "@/lib/svg-text/fonts";
import { MAX_CHARS, renderText, type Align, type FillKind, type GradientDir, type TextSettings } from "@/lib/svg-text/render";
import { SvgTextGeneratorSeoContent } from "@/components/svg-text-generator-seo-content";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { SITE_URL, TEXT_META as M, jsonLdText } from "@shared/route-meta";


/* ------------------------------------------------------------------------------------------ */
/* Font loading: opentype.js and each font file load only when this page needs them            */
/* ------------------------------------------------------------------------------------------ */

type OT = typeof import("opentype.js");
let otPromise: Promise<OT> | null = null;
const loadOT = () => (otPromise ??= import("opentype.js"));

const fontCache = new Map<string, Promise<Font>>();
function loadFont(id: string, url: string) {
  let p = fontCache.get(id);
  if (!p) {
    p = Promise.all([
      loadOT(),
      fetch(url).then((r) => {
        if (!r.ok) throw new Error(`Font request failed (${r.status})`);
        return r.arrayBuffer();
      }),
    ]).then(([ot, buf]) => ot.parse(buf));
    p.catch(() => fontCache.delete(id));
    fontCache.set(id, p);
  }
  return p;
}

/**
 * Registers a font with the browser the first time its picker button scrolls into view, so the
 * name can be drawn in its own face without downloading every font up front.
 */
const registered = new Set<string>();
function usePickerFonts(root: React.RefObject<HTMLElement | null>, key: string) {
  useEffect(() => {
    const el = root.current;
    if (!el || typeof FontFace === "undefined") return;
    const register = (id: string) => {
      const f = TEXT_FONTS.find((x) => x.id === id);
      if (!f || registered.has(id)) return;
      registered.add(id);
      const face = new FontFace(previewFamily(f.id), `url(${f.url}) format("woff")`, { display: "swap" });
      document.fonts.add(face);
      face.load().catch(() => registered.delete(id));
    };
    const buttons = Array.from(el.querySelectorAll<HTMLElement>("[data-font]"));
    if (typeof IntersectionObserver === "undefined") {
      buttons.forEach((b) => register(b.dataset.font!));
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          register((e.target as HTMLElement).dataset.font!);
          io.unobserve(e.target);
        }
      },
      { root: el, rootMargin: "120px 0px" },
    );
    buttons.forEach((b) => !registered.has(b.dataset.font!) && io.observe(b));
    return () => io.disconnect();
  }, [root, key]);
}

/* ------------------------------------------------------------------------------------------ */
/* Starting styles                                                                             */
/* ------------------------------------------------------------------------------------------ */

const DEFAULTS: TextSettings = {
  text: "Golden Hour",
  align: "center",
  letterSpacing: 0,
  lineHeight: 1.1,
  curve: 0,
  fill: "solid",
  color: "#111113",
  color2: "#2340ff",
  gradient: "horizontal",
  stroke: 0,
  strokeColor: "#111113",
  shadow: 0,
  shadowColor: "#2340ff",
  background: null,
};

type Preset = { name: string; font: string; s: Partial<TextSettings> };
const RESET: Partial<TextSettings> = { stroke: 0, shadow: 0, curve: 0, letterSpacing: 0, fill: "solid" };
const PRESETS: Preset[] = [
  { name: "Clean", font: "poppins", s: { ...RESET, color: "#111113", letterSpacing: -0.02 } },
  { name: "Retro shadow", font: "abril-fatface", s: { ...RESET, color: "#ff5a1f", shadow: 6, shadowColor: "#111113", letterSpacing: 0.02 } },
  { name: "Sticker", font: "fredoka", s: { ...RESET, color: "#2340ff", stroke: 7, strokeColor: "#ffffff", shadow: 5, shadowColor: "#111113", letterSpacing: 0.02 } },
  { name: "Gradient", font: "archivo-black", s: { ...RESET, fill: "gradient", color: "#2340ff", color2: "#ff3d7f", gradient: "horizontal", letterSpacing: -0.01 } },
  { name: "Outline", font: "anton", s: { ...RESET, fill: "none", stroke: 2.5, strokeColor: "#111113", letterSpacing: 0.04 } },
  { name: "Arched badge", font: "bebas-neue", s: { ...RESET, color: "#111113", curve: 45, letterSpacing: 0.12 } },
  { name: "Script", font: "pacifico", s: { ...RESET, fill: "gradient", color: "#ff5a1f", color2: "#ff3d7f", gradient: "vertical" } },
  { name: "Arcade", font: "press-start", s: { ...RESET, color: "#ffd23f", stroke: 3, strokeColor: "#111113", shadow: 6, shadowColor: "#ff3d7f", letterSpacing: 0.02 } },
];

/* ------------------------------------------------------------------------------------------ */
/* Export helpers                                                                              */
/* ------------------------------------------------------------------------------------------ */

const slug = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .slice(0, 40)
    .replace(/-+$/, "") || "svg-text";

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const PNG_LONG_SIDE = 2400;
async function svgToPng(svg: string, w: number, h: number): Promise<Blob> {
  const scale = Math.min(12, PNG_LONG_SIDE / Math.max(w, h));
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("PNG export failed"))), "image/png"));
}

const formatBytes = (n: number) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`);

/* ------------------------------------------------------------------------------------------ */
/* Small controls                                                                              */
/* ------------------------------------------------------------------------------------------ */

function Section({ title, aside, children, id }: { title: string; aside?: ReactNode; children: ReactNode; id: string }) {
  return (
    <div className="border-t border-[color:var(--hair)] px-5 py-5 sm:px-7" role="group" aria-labelledby={id}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <span id={id} className="field-label mb-0">
          {title}
        </span>
        {aside}
      </div>
      {children}
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format = (v) => String(v),
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
  disabled?: boolean;
}) {
  return (
    <label className={cn("block", disabled && "opacity-45")}>
      <span className="flex items-baseline justify-between gap-3 text-[0.8125rem] font-medium">
        {label}
        <span className="t-data muted">{format(value)}</span>
      </span>
      <input
        type="range"
        className="mt-1.5 h-8 w-full cursor-pointer accent-[#2340ff] disabled:cursor-not-allowed"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-[4px] border border-[color:var(--hair-strong)] bg-board py-1 pl-1 pr-3 hover:border-[rgba(17,17,19,0.45)] focus-within:border-[color:var(--anchor)] focus-within:shadow-[0_0_0_3px_var(--anchor-soft)]">
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-8 shrink-0 cursor-pointer rounded-[3px] border-0 bg-transparent p-0 focus:outline-none [&::-webkit-color-swatch-wrapper]:p-0 [&::-webkit-color-swatch]:rounded-[3px] [&::-webkit-color-swatch]:border [&::-webkit-color-swatch]:border-[color:var(--hair)]"
      />
      <span className="min-w-0">
        <span className="block text-[0.75rem] leading-tight muted">{label}</span>
        <span className="t-data block uppercase text-ink">{value}</span>
      </span>
    </label>
  );
}

function Seg<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="seg">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          aria-label={o.title}
          className="seg-item items-center"
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/*
 * The server writes these same tags into index.html for this route (shared/route-meta.ts).
 * Helmet repeats them with identical attributes for in-app navigation.
 */
function Head() {
  const url = `${SITE_URL}${M.path}`;
  const img = `${SITE_URL}${M.ogImage}`;
  return (
    <Helmet>
      <title>{M.title}</title>
      <meta name="description" content={M.description} />
      <link rel="canonical" href={url} />
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content="SVG Logo Generator" />
      <meta property="og:title" content={M.ogTitle} />
      <meta property="og:description" content={M.ogDescription} />
      <meta property="og:url" content={url} />
      <meta property="og:image" content={img} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content={M.ogImageAlt} />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={M.ogTitle} />
      <meta name="twitter:description" content={M.ogDescription} />
      <meta name="twitter:image" content={img} />
      <script type="application/ld+json">{jsonLdText(M)}</script>
    </Helmet>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Page                                                                                        */
/* ------------------------------------------------------------------------------------------ */

type Custom = { name: string; font: Font };

export default function SvgTextGenerator() {
  const [s, setS] = useState<TextSettings>(DEFAULTS);
  const set = <K extends keyof TextSettings>(k: K, v: TextSettings[K]) => setS((p) => ({ ...p, [k]: v }));

  const [fontId, setFontId] = useState("poppins");
  const [custom, setCustom] = useState<Custom | null>(null);
  const [font, setFont] = useState<Font | null>(null);
  const [ot, setOt] = useState<OT | null>(null);
  const [fontError, setFontError] = useState(false);
  const [loadingFont, setLoadingFont] = useState(true);
  const [busy, setBusy] = useState<"png" | null>(null);
  const [copied, setCopied] = useState(false);
  const [group, setGroup] = useState<FontGroup | "All">("All");
  const pickerRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  usePickerFonts(pickerRef, group);
  const shownFonts = group === "All" ? TEXT_FONTS : TEXT_FONTS.filter((f) => f.group === group);

  useEffect(() => {
    loadOT().then(setOt, () => setFontError(true));
  }, []);

  useEffect(() => {
    if (fontId === "custom") {
      if (custom) setFont(custom.font);
      setLoadingFont(false);
      return;
    }
    const def = TEXT_FONTS.find((f) => f.id === fontId) ?? TEXT_FONTS[0];
    let live = true;
    setLoadingFont(true);
    setFontError(false);
    loadFont(def.id, def.url).then(
      (f) => {
        if (!live) return;
        setFont(f);
        setLoadingFont(false);
      },
      () => {
        if (!live) return;
        setFontError(true);
        setLoadingFont(false);
      },
    );
    return () => {
      live = false;
    };
  }, [fontId, custom]);

  const deferred = useDeferredValue(s);
  const rendered = useMemo(() => {
    if (!font || !ot) return null;
    try {
      return renderText(font, ot.Path, deferred);
    } catch {
      return "error" as const;
    }
  }, [font, ot, deferred]);
  const renderFailed = rendered === "error";
  const result = renderFailed ? null : rendered;

  const lines = s.text.split("\n").length;
  const fontName = fontId === "custom" ? custom?.name ?? "Your font" : TEXT_FONTS.find((f) => f.id === fontId)?.name;
  const fileBase = slug(s.text);
  const ready = !!result && !result.empty;

  const applyPreset = (p: Preset) => {
    setFontId(p.font);
    setS((prev) => ({ ...prev, ...p.s }));
  };

  const onUpload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      toast({ title: "That font file is too large", description: "Pick a font under 15 MB.", variant: "destructive" });
      return;
    }
    try {
      const [mod, buf] = await Promise.all([loadOT(), file.arrayBuffer()]);
      const parsed = mod.parse(buf);
      const name = file.name.replace(/\.(ttf|otf|woff2?)$/i, "");
      setCustom({ name, font: parsed });
      setFont(parsed);
      setFontId("custom");
    } catch (e) {
      const woff2 = /woff2/i.test(file.name) || /WOFF2/.test(String(e));
      toast({
        title: "We couldn't read that font",
        description: woff2 ? "WOFF2 isn't supported yet. Convert it to TTF or WOFF and try again." : "Try a TTF, OTF or WOFF file.",
        variant: "destructive",
      });
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const downloadSvg = () => {
    if (!result || result.empty) return;
    save(new Blob([result.svg], { type: "image/svg+xml" }), `${fileBase}.svg`);
  };

  const downloadPng = async () => {
    if (!result || result.empty) return;
    setBusy("png");
    try {
      save(await svgToPng(result.svg, result.width, result.height), `${fileBase}.png`);
    } catch {
      toast({ title: "PNG export failed", description: "Download the SVG instead, or try another browser.", variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const copySvg = async () => {
    if (!result || result.empty) return;
    try {
      await navigator.clipboard.writeText(result.svg);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast({ title: "Couldn't copy", description: "Your browser blocked the clipboard. Download the SVG instead.", variant: "destructive" });
    }
  };

  const status = fontError
    ? "The font didn't load. Check your connection and pick it again."
    : renderFailed
      ? "This font couldn't be drawn. Pick another font or upload a different file."
      : !result
      ? "Loading font…"
      : result.empty
        ? "Type some text to see it here."
        : `${Math.round(result.width)} by ${Math.round(result.height)}, ${formatBytes(result.bytes)}`;


  return (
    <>
      <Head />

      {/* hero: same markup as the server's shell (shared/route-meta.ts), so nothing moves on mount */}
      <section className="shell pt-10 md:pt-16" aria-labelledby="text-title">
        <div className="grid-12 items-end gap-y-6">
          <div className="col-span-12 lg:col-span-8">
            <h1 id="text-title" className="t-xl">
              {M.shell.h1}
            </h1>
            <p className="t-m mt-5 max-w-[46ch] muted">{M.shell.lead}</p>
          </div>
        </div>
      </section>

      {/* tool */}
      <section className="shell mt-8 md:mt-12" aria-label="SVG text generator">
        <div className="grid-12 items-start gap-y-6">
          {/* preview */}
          <div className="sticky top-[4.25rem] z-20 col-span-12 lg:top-24 lg:col-span-7">
            <div className="artboard-label hidden sm:inline-flex">
              <b>Artboard 1</b> · Preview
            </div>
            <div className="artboard overflow-hidden">
              <div
                className={cn(
                  "relative flex h-[clamp(150px,26svh,220px)] items-center justify-center p-4 sm:h-[300px] sm:p-8 lg:h-[380px] lg:p-12",
                  !s.background && "checker",
                )}
                style={s.background ? { background: s.background } : undefined}
              >
                {ready ? (
                  <div
                    role="img"
                    aria-label={`Preview of “${s.text.trim()}” in ${fontName}`}
                    className={cn(
                      "h-full w-full transition-opacity duration-200 [&>svg]:h-full [&>svg]:w-full",
                      (loadingFont || deferred !== s) && "opacity-60",
                    )}
                    dangerouslySetInnerHTML={{ __html: result!.svg }}
                  />
                ) : (
                  <p className="t-ui muted flex items-center gap-2">
                    {!result && !fontError && !renderFailed && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                    {status}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-3 border-t border-[color:var(--hair)] bg-[#f7f7f4] p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
                <p className="t-data muted hidden sm:block" aria-live="polite">
                  {ready ? (
                    <>
                      {Math.round(result!.width)} × {Math.round(result!.height)} · {formatBytes(result!.bytes)} · {fontName}
                    </>
                  ) : (
                    " "
                  )}
                </p>
                <div className="grid grid-cols-[1fr_auto_auto] gap-2 sm:flex">
                  <button type="button" className="btn btn-primary btn-sm min-h-11 sm:px-5" onClick={downloadSvg} disabled={!ready}>
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>Download SVG</span>
                  </button>
                  <button type="button" className="btn btn-sm min-h-11" onClick={downloadPng} disabled={!ready || busy === "png"}>
                    {busy === "png" ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                    <span>PNG</span>
                  </button>
                  <button type="button" className="btn btn-sm min-h-11" onClick={copySvg} disabled={!ready}>
                    {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                    <span>{copied ? "Copied" : "Copy"}</span>
                    <span className="sr-only"> SVG code</span>
                  </button>
                </div>
              </div>
            </div>
            {result && result.missing.length > 0 && (
              <p className="t-meta mt-2" role="status">
                {fontName} has no {result.missing.length === 1 ? "glyph" : "glyphs"} for{" "}
                <span className="t-data text-ink">{result.missing.slice(0, 12).join(" ")}</span>. Try another font.
              </p>
            )}
          </div>

          {/* controls */}
          <div className="col-span-12 lg:col-span-5">
            <div className="artboard-label">
              <b>Artboard 2</b> · Text and style
            </div>
            <div className="artboard">
              <div className="px-5 pb-5 pt-5 sm:px-7 sm:pt-6">
                <div className="flex items-baseline justify-between gap-3">
                  <label htmlFor="svg-text-input" className="t-m font-bold tracking-[-0.015em]">
                    Your text
                  </label>
                  <span className="t-data muted">
                    {s.text.length}/{MAX_CHARS}
                  </span>
                </div>
                <textarea
                  id="svg-text-input"
                  className="field field-xl mt-3 resize-y"
                  rows={2}
                  maxLength={MAX_CHARS}
                  value={s.text}
                  onChange={(e) => set("text", e.target.value)}
                  placeholder="Type a word or a name"
                  spellCheck={false}
                  autoComplete="off"
                />
                <p className="field-hint mt-2">Press Enter for a new line.</p>
              </div>

              <Section id="svg-text-styles" title="Start from a style">
                <div className="flex flex-wrap gap-2">
                  {PRESETS.map((p) => (
                    <button key={p.name} type="button" className="chip min-h-10 px-4 text-sm" onClick={() => applyPreset(p)}>
                      {p.name}
                    </button>
                  ))}
                </div>
              </Section>

              <Section id="svg-text-font" title="Font" aside={<span className="t-meta">{fontName}</span>}>
                <div className="-mx-1 mb-3 overflow-x-auto px-1 no-scrollbar">
                  <Seg<FontGroup | "All">
                    label="Font group"
                    value={group}
                    onChange={setGroup}
                    options={(["All", ...FONT_GROUPS] as const).map((g) => ({ value: g, label: g }))}
                  />
                </div>
                <div
                  ref={pickerRef}
                  role="radiogroup"
                  aria-labelledby="svg-text-font"
                  className="grid max-h-[18.5rem] grid-cols-2 content-start gap-1.5 overflow-y-auto overscroll-contain p-px"
                >
                  {shownFonts.map((f) => (
                    <button
                      key={f.id}
                      data-font={f.id}
                      type="button"
                      role="radio"
                      aria-checked={fontId === f.id}
                      onClick={() => setFontId(f.id)}
                      className={cn(
                        "flex min-h-11 items-center justify-between gap-2 truncate rounded-[4px] border px-3 text-left text-[0.9375rem] leading-none sm:text-[1.0625rem] transition-colors",
                        fontId === f.id
                          ? "border-[color:var(--anchor)] bg-[var(--anchor-soft)] shadow-[inset_0_0_0_1px_var(--anchor)]"
                          : "border-[color:var(--hair)] bg-board hover:border-[color:var(--hair-strong)]",
                      )}
                      style={{ fontFamily: `"${previewFamily(f.id)}", var(--f-sans)` }}
                    >
                      <span className="truncate">{f.name}</span>
                    </button>
                  ))}
                </div>
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={fontId === "custom"}
                    onClick={() => (custom ? setFontId("custom") : fileRef.current?.click())}
                    className={cn(
                      "col-span-2 flex min-h-11 items-center justify-center gap-2 rounded-[4px] border border-dashed px-3 text-[0.875rem] font-medium",
                      fontId === "custom"
                        ? "border-[color:var(--anchor)] bg-[var(--anchor-soft)]"
                        : "border-[color:var(--hair-strong)] bg-board hover:border-ink",
                    )}
                  >
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    {custom ? `Your font: ${custom.name}` : "Upload a font (TTF, OTF, WOFF)"}
                  </button>
                  {custom && (
                    <button type="button" className="btn-quiet col-span-2 justify-self-center text-[color:var(--muted-ink)]" onClick={() => fileRef.current?.click()}>
                      Upload a different font
                    </button>
                  )}
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".ttf,.otf,.woff,font/ttf,font/otf,font/woff"
                    className="sr-only"
                    tabIndex={-1}
                    aria-hidden="true"
                    onChange={(e) => onUpload(e.target.files?.[0])}
                  />
                </div>
              </Section>

              <Section id="svg-text-fill" title="Fill">
                <Seg<FillKind>
                  label="Fill"
                  value={s.fill}
                  onChange={(v) => {
                    set("fill", v);
                    if (v === "none" && s.stroke === 0) set("stroke", 2);
                  }}
                  options={[
                    { value: "solid", label: "Solid" },
                    { value: "gradient", label: "Gradient" },
                    { value: "none", label: "None" },
                  ]}
                />
                {s.fill !== "none" && (
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <ColorField label={s.fill === "gradient" ? "From" : "Colour"} value={s.color} onChange={(v) => set("color", v)} />
                    {s.fill === "gradient" && <ColorField label="To" value={s.color2} onChange={(v) => set("color2", v)} />}
                  </div>
                )}
                {s.fill === "gradient" && (
                  <div className="mt-3">
                    <Seg<GradientDir>
                      label="Gradient direction"
                      value={s.gradient}
                      onChange={(v) => set("gradient", v)}
                      options={[
                        { value: "horizontal", label: "Left to right" },
                        { value: "vertical", label: "Top to bottom" },
                        { value: "diagonal", label: "Diagonal" },
                      ]}
                    />
                  </div>
                )}
                {s.fill === "none" && <p className="field-hint mt-2">Outline only. Set its thickness and colour below.</p>}
              </Section>

              <Section id="svg-text-outline" title="Outline and shadow">
                <div className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Slider label="Outline" value={s.stroke} min={0} max={14} step={0.5} onChange={(v) => set("stroke", v)} />
                    <ColorField label="Outline colour" value={s.strokeColor} onChange={(v) => set("strokeColor", v)} />
                  </div>
                  <div className="space-y-2">
                    <Slider label="Shadow" value={s.shadow} min={0} max={14} step={0.5} onChange={(v) => set("shadow", v)} />
                    <ColorField label="Shadow colour" value={s.shadowColor} onChange={(v) => set("shadowColor", v)} />
                  </div>
                </div>
              </Section>

              <Section
                id="svg-text-layout"
                title="Spacing and curve"
                aside={
                  <Seg<Align>
                    label="Alignment"
                    value={s.align}
                    onChange={(v) => set("align", v)}
                    options={[
                      { value: "left", label: <AlignLeft className="h-4 w-4" aria-hidden="true" />, title: "Align left" },
                      { value: "center", label: <AlignCenter className="h-4 w-4" aria-hidden="true" />, title: "Align centre" },
                      { value: "right", label: <AlignRight className="h-4 w-4" aria-hidden="true" />, title: "Align right" },
                    ]}
                  />
                }
              >
                <div className="grid gap-x-5 gap-y-2 sm:grid-cols-2">
                  <Slider
                    label="Letter spacing"
                    value={s.letterSpacing}
                    min={-0.1}
                    max={0.5}
                    step={0.01}
                    onChange={(v) => set("letterSpacing", v)}
                    format={(v) => `${v.toFixed(2)} em`}
                  />
                  <Slider
                    label="Line height"
                    value={s.lineHeight}
                    min={0.8}
                    max={2}
                    step={0.05}
                    onChange={(v) => set("lineHeight", v)}
                    format={(v) => v.toFixed(2)}
                    disabled={lines < 2}
                  />
                  <div className="sm:col-span-2">
                    <Slider
                      label="Curve"
                      value={s.curve}
                      min={-100}
                      max={100}
                      step={1}
                      onChange={(v) => set("curve", v)}
                      format={(v) => (v === 0 ? "Straight" : v > 0 ? `Arch ${v}` : `Smile ${-v}`)}
                      disabled={lines > 1}
                    />
                    {lines > 1 && <p className="field-hint mt-1">Curve works on one line of text.</p>}
                  </div>
                </div>
              </Section>

              <Section id="svg-text-bg" title="Background">
                <div className="flex flex-wrap items-center gap-3">
                  <Seg<"none" | "color">
                    label="Background"
                    value={s.background ? "color" : "none"}
                    onChange={(v) => set("background", v === "none" ? null : "#ffffff")}
                    options={[
                      { value: "none", label: "Transparent" },
                      { value: "color", label: "Colour" },
                    ]}
                  />
                  {s.background && <ColorField label="Background" value={s.background} onChange={(v) => set("background", v)} />}
                </div>
              </Section>

              <div className="flex items-center justify-between gap-3 rounded-b-[4px] border-t border-[color:var(--hair)] bg-[#f7f7f4] px-5 py-3 sm:px-7">
                <p className="t-meta">Every font here allows commercial use.</p>
                <button
                  type="button"
                  className="btn-quiet -mr-2.5 shrink-0"
                  onClick={() => {
                    setS((p) => ({ ...DEFAULTS, text: p.text }));
                    setFontId("poppins");
                  }}
                >
                  Reset style
                </button>
              </div>
            </div>

            <Link href="/" className="group mt-6 flex items-center justify-between gap-4 rounded-[4px] border border-[color:var(--hair)] bg-board/60 px-5 py-4 transition-colors hover:border-ink">
              <span>
                <span className="block font-medium">Need a logo, not just lettering?</span>
                <span className="t-meta">Describe your company and the AI logo generator draws one, then traces it to SVG.</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 transition-transform duration-300 group-hover:translate-x-1" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      <SvgTextGeneratorSeoContent />
    </>
  );
}
