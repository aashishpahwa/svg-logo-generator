import { useMemo, useState } from "react";
import { ArrowLeft, Check, ChevronDown, Copy, Download, Loader2, PenTool, RefreshCw, Wand2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { TraceCompare } from "@/components/trace";
import { logoStyles, qualityOptions, type LogoStyle, type QualityOption } from "@shared/schema";
import { cn } from "@/lib/utils";

export type SvgOptions = {
  paletteSize: number;
  detailLevel: "low" | "medium" | "high";
  removeBackground: boolean;
  cleanSlivers: boolean;
  colorMode: "auto" | "color" | "binary";
  sliverManagement: "remove" | "color" | "merge";
};

export type Version = {
  imageUrl: string;
  prompt: string;
  style: LogoStyle;
  quality?: QualityOption;
  svgCode?: string | null;
  id?: string;
};

type Props = {
  logo: { imageUrl: string; refinedPrompt: string };
  about: string;
  style: LogoStyle;
  quality: QualityOption;
  svgCode: string | null;
  logoId: string | null;
  isConverting: boolean;
  svgOptions: SvgOptions;
  setSvgOptions: (o: SvgOptions) => void;
  canRemoveSvgBg: boolean;
  versions: Version[];
  onSelectVersion: (v: Version) => void;
  onConvert: () => void;
  onRemoveSvgBg: () => void;
  onDownloadSvg: () => void;
  onDownloadSvgPng: () => void;
  onCopySvg: () => void;
  copied: boolean;
  onOpenEditor: () => void;
  onRegenerate: () => void;
  onRegenerateWithSettings: () => void;
  onNew: () => void;
};

function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { v: T; l: string }[]; onChange: (v: T) => void }) {
  return (
    <div>
      <span className="field-label text-[0.8125rem]">{label}</span>
      <div role="radiogroup" aria-label={label} className="seg w-full">
        {options.map((o) => (
          <button key={o.v} type="button" role="radio" aria-checked={value === o.v} className="seg-item flex-1 items-center" onClick={() => onChange(o.v)}>
            {o.l}
          </button>
        ))}
      </div>
    </div>
  );
}

function Step({ n, title, done, children, active }: { n: number; title: string; done?: boolean; active?: boolean; children: React.ReactNode }) {
  return (
    <li className={cn("relative border-t border-[color:var(--hair)] px-5 py-6 sm:px-7", !active && !done && "opacity-90")}>
      <div className="mb-4 flex items-center gap-3">
        <span
          className={cn(
            "flex h-6 w-6 items-center justify-center rounded-full border text-xs font-bold t-data",
            done ? "border-ink bg-ink text-white" : active ? "border-[color:var(--anchor)] text-[color:var(--anchor)]" : "border-[color:var(--hair-strong)] text-[color:var(--muted-ink)]",
          )}
          aria-hidden="true"
        >
          {done ? <Check className="h-3.5 w-3.5" /> : n}
        </span>
        <h3 className="text-[1.0625rem] font-bold tracking-[-0.01em]">
          {title}
          {done && <span className="sr-only"> (done)</span>}
        </h3>
      </div>
      {children}
    </li>
  );
}

/** The result: canvas with the trace line on the left, a three-step panel on the right. */
export function ResultStudio(p: Props) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const credits = qualityOptions.find((q) => q.id === p.quality)?.credits ?? 4;
  const styleName = logoStyles.find((s) => s.id === p.style)?.name ?? p.style;
  const vectorSrc = useMemo(() => (p.svgCode ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(p.svgCode)}` : null), [p.svgCode]);
  const svgKb = p.svgCode ? (new Blob([p.svgCode]).size / 1024).toFixed(1) : null;
  const pathCount = useMemo(() => (p.svgCode ? (p.svgCode.match(/<path\b/g) || []).length : 0), [p.svgCode]);

  const set = <K extends keyof SvgOptions>(k: K, v: SvgOptions[K]) => p.setSvgOptions({ ...p.svgOptions, [k]: v });

  return (
    <section className="shell py-6 md:py-10" aria-labelledby="result-title">
      {/* top bar */}
      <div className="mb-6 flex flex-col gap-4 md:mb-8 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <button type="button" className="btn-quiet -ml-2.5 mb-3" onClick={p.onNew}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> New logo
          </button>
          <h2 id="result-title" className="t-l line-clamp-2 max-w-[28ch]">
            {p.about || "Your logo"}
          </h2>
          <p className="t-meta mt-2">
            {styleName} · {qualityOptions.find((q) => q.id === p.quality)?.name ?? p.quality} quality
            {p.logoId ? "" : " · saving…"}
          </p>
        </div>
        <div className="flex shrink-0">
          <button type="button" className="btn rounded-r-none" onClick={p.onRegenerate}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            <span>Try again</span>
            <span className="t-data opacity-70">· {credits} credits</span>
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button type="button" className="btn rounded-l-none border-l-0 px-3" aria-label="More ways to regenerate">
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuItem onClick={p.onRegenerateWithSettings} className="cursor-pointer py-2.5">
                Change the description or style
              </DropdownMenuItem>
              <DropdownMenuItem onClick={p.onNew} className="cursor-pointer py-2.5">
                Start a new logo
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="grid-12 gap-y-8">
        {/* canvas */}
        <div className="col-span-12 lg:col-span-7 xl:col-span-8">
          <TraceCompare
            rasterSrc={p.logo.imageUrl}
            vectorSrc={vectorSrc}
            alt={`Logo: ${p.about}`}
            onOpenEditor={p.onOpenEditor}
            className="mx-auto w-full max-w-[min(760px,calc(100svh-150px))]"
          />
        </div>

        {/* steps */}
        <aside className="col-span-12 lg:col-span-5 xl:col-span-4" aria-label="Next steps">
          <ol className="artboard lg:sticky lg:top-24 [&>li:first-child]:border-t-0">
            <Step n={1} title={p.svgCode ? "Traced to SVG" : p.isConverting || !p.logoId ? "Tracing to SVG…" : "Trace it to SVG"} done={!!p.svgCode} active={!p.svgCode}>
              {p.svgCode ? (
                <p className="t-meta">
                  <span className="t-data text-ink">{pathCount}</span> {pathCount === 1 ? "path" : "paths"} · <span className="t-data text-ink">{svgKb} KB</span>. Not happy with
                  the paths? Change the settings and trace again, free.
                </p>
              ) : p.isConverting || !p.logoId ? (
                <p className="t-meta" aria-live="polite">Turning the pixels into clean paths you can scale to a billboard and edit.</p>
              ) : (
                <p className="t-meta">The automatic trace didn't finish. Try it again, it's free.</p>
              )}

              <div className="mt-4 flex flex-col gap-2">
                <button
                  type="button"
                  className={cn("btn btn-block", !p.svgCode && !p.isConverting && "btn-primary btn-lg")}
                  onClick={p.onConvert}
                  disabled={p.isConverting || !p.logoId}
                >
                  {p.isConverting || !p.logoId ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <PenTool className="h-4 w-4" aria-hidden="true" />}
                  <span>{p.isConverting ? "Tracing…" : !p.logoId ? "Saving…" : p.svgCode ? "Trace again" : "Trace to SVG"}</span>
                  {!p.isConverting && p.logoId && <span className="t-data opacity-70">· free</span>}
                </button>
                <button
                  type="button"
                  className="btn-quiet -ml-2.5 self-start"
                  aria-expanded={settingsOpen}
                  aria-controls="trace-settings"
                  onClick={() => setSettingsOpen((o) => !o)}
                >
                  Tracing settings
                  <ChevronDown className={cn("h-4 w-4 transition-transform", settingsOpen && "rotate-180")} aria-hidden="true" />
                </button>
              </div>

              <div id="trace-settings" hidden={!settingsOpen} className="mt-3 space-y-4 rounded-[4px] bg-[#f5f5f2] p-4">
                <Seg
                  label="Detail"
                  value={p.svgOptions.detailLevel}
                  onChange={(v) => set("detailLevel", v)}
                  options={[
                    { v: "low", l: "Smooth" },
                    { v: "medium", l: "Balanced" },
                    { v: "high", l: "High" },
                  ]}
                />
                {p.svgOptions.detailLevel === "high" && (
                  <p className="t-meta -mt-2">High uses our own AI tracing engine for the most detail. It can take a few extra seconds.</p>
                )}
                <Seg
                  label="Color"
                  value={p.svgOptions.colorMode}
                  onChange={(v) => set("colorMode", v)}
                  options={[
                    { v: "auto", l: "Auto" },
                    { v: "color", l: "Full color" },
                    { v: "binary", l: "Black & white" },
                  ]}
                />
                <div className="flex items-center justify-between gap-3 pt-1">
                  <label htmlFor="opt-bg" className="text-sm font-medium">Remove background</label>
                  <Switch id="opt-bg" checked={p.svgOptions.removeBackground} onCheckedChange={(v) => set("removeBackground", v)} />
                </div>
              </div>
            </Step>

            <Step n={2} title="Download" active={!!p.svgCode}>
              {p.svgCode ? (
                <div className="flex flex-col gap-2">
                  <button type="button" className="btn btn-primary btn-block" onClick={p.onDownloadSvg}>
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>Download SVG</span>
                  </button>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" className="btn btn-sm" onClick={p.onDownloadSvgPng} aria-label="PNG, 2048 px, rendered from the SVG">
                      <span>PNG</span>
                      <span className="t-data opacity-70">2048 px</span>
                    </button>
                    <button type="button" className="btn btn-sm" onClick={p.onCopySvg}>
                      {p.copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                      <span>{p.copied ? "Copied" : "Copy code"}</span>
                    </button>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-1">
                    <button type="button" className="btn-quiet -ml-2.5" onClick={p.onOpenEditor}>
                      <PenTool className="h-4 w-4" aria-hidden="true" /> Edit colors and paths
                    </button>
                    {p.canRemoveSvgBg && (
                      <button type="button" className="btn-quiet" onClick={p.onRemoveSvgBg} disabled={p.isConverting}>
                        <Wand2 className="h-4 w-4" aria-hidden="true" /> Remove white background
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn-quiet -ml-2.5 self-start"
                    aria-expanded={codeOpen}
                    aria-controls="svg-code"
                    onClick={() => setCodeOpen((o) => !o)}
                  >
                    {codeOpen ? "Hide" : "Show"} SVG code
                    <ChevronDown className={cn("h-4 w-4 transition-transform", codeOpen && "rotate-180")} aria-hidden="true" />
                  </button>
                  {codeOpen && (
                    <pre id="svg-code" className="max-h-40 overflow-auto rounded-[4px] bg-ink p-3 text-[0.6875rem] leading-relaxed text-[#cfd0d4] t-data whitespace-pre-wrap break-all">
                      {p.svgCode}
                    </pre>
                  )}
                </div>
              ) : (
                <p className="t-meta">SVG, a sharp PNG made from the paths, and the raw code appear here once the trace is done.</p>
              )}
            </Step>
          </ol>
        </aside>
      </div>

      {/* versions from this session */}
      {p.versions.length > 1 && (
        <div className="mt-14">
          <h3 className="t-ui mb-4">
            Versions <span className="t-data muted">{p.versions.length}</span>
          </h3>
          <ul className="no-scrollbar flex gap-4 overflow-x-auto px-1.5 py-2">
            {p.versions.map((v, i) => {
              const active = (v.id && p.logoId && v.id === p.logoId) || (!v.id && p.logo.imageUrl === v.imageUrl);
              return (
                <li key={v.id ?? i} className="shrink-0">
                  <button
                    type="button"
                    className="selectable block w-28 rounded-[4px]"
                    data-selected={active ? "true" : undefined}
                    aria-current={active ? "true" : undefined}
                    aria-label={`Version ${i + 1}, ${v.style}${v.svgCode ? ", traced" : ""}`}
                    onClick={() => p.onSelectVersion(v)}
                  >
                    <span className="artboard checker block aspect-square overflow-hidden">
                      <img
                        src={v.svgCode ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(v.svgCode)}` : v.imageUrl}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-contain p-2"
                      />
                    </span>
                    <span className="mt-1.5 flex items-center justify-between t-meta">
                      <span className="t-data">v{i + 1}</span>
                      {v.svgCode && <span className="t-data text-[color:var(--anchor)]">SVG</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
