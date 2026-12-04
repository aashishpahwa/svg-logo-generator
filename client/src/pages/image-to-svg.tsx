import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { PAGE_HEAD } from "@shared/route-meta";
import { Link, useLocation } from "wouter";
import { clearDraft, loadDraft, rememberResume, saveDraft, takeResumeRun } from "@/lib/resume";
import { ArrowRight, Check, ChevronDown, Copy, Download, ImageUp, Loader2, PenTool, RefreshCw } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Switch } from "@/components/ui/switch";
import { ImageToSvgSeoContent } from "@/components/image-to-svg-seo-content";
import { HistoryList } from "@/components/history-list";
import { TraceCompare, TraceScan } from "@/components/trace";
import { MARK_HOLE, MARK_PATH } from "@/components/brand-mark";
import { supabase } from "@/lib/supabase";
import { persistLogoImage } from "@/lib/logo-images";
import { refreshCredits, useAccount } from "@/lib/account";
import { cn } from "@/lib/utils";

const SvgEditor = lazy(() => import("@/components/svg-editor").then((m) => ({ default: m.SvgEditor })));

const FIXTURES = import.meta.env.VITE_UI_FIXTURES === "1";
const MAX_BYTES = 5 * 1024 * 1024;

type DetailLevel = "low" | "medium" | "high";
type ColorMode = "auto" | "color" | "binary";
type Result = { svg: string; png: string; palette: string[] };
const TRACE_DRAFT_KEY = "vv:trace-draft";
type TraceDraft = { image: string; detailLevel: DetailLevel; colorMode: ColorMode; removeBackground: boolean };

// Helper to convert SVG string to PNG data URL
const svgToPng = (svgString: string): Promise<string> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const blob = new Blob([svgString], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);

    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.width || 800;
      canvas.height = img.height || 800;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        resolve(canvas.toDataURL("image/png"));
      } else {
        reject(new Error("Could not get canvas context"));
      }
      URL.revokeObjectURL(url);
    };

    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };

    img.src = url;
  });
};

const saveAs = async (href: string, filename: string) => {
  let url = href;
  let revoke = false;
  // Remote files (Supabase Storage) ignore `download` cross-origin, so fetch them to a blob first.
  if (!href.startsWith("data:") && !href.startsWith("blob:")) {
    try {
      url = URL.createObjectURL(await (await fetch(href)).blob());
      revoke = true;
    } catch {
      url = href;
    }
  }
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  if (revoke) URL.revokeObjectURL(url);
};

const formatBytes = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/* ------------------------------------------------------------------------------------------ */

function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { v: T; l: string }[]; onChange: (v: T) => void }) {
  const onKey = (e: React.KeyboardEvent) => {
    const i = options.findIndex((o) => o.v === value);
    let n = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") n = (i + 1) % options.length;
    if (e.key === "ArrowLeft" || e.key === "ArrowUp") n = (i - 1 + options.length) % options.length;
    if (n < 0) return;
    e.preventDefault();
    onChange(options[n].v);
    (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("[role=radio]")[n]?.focus();
  };
  return (
    <div>
      <span className="field-label text-[0.8125rem]">{label}</span>
      <div role="radiogroup" aria-label={label} className="seg flex w-full" onKeyDown={onKey}>
        {options.map((o) => (
          <button
            key={o.v}
            type="button"
            role="radio"
            aria-checked={value === o.v}
            tabIndex={value === o.v ? 0 : -1}
            className="seg-item flex-1 items-center px-2 text-center"
            onClick={() => onChange(o.v)}
          >
            {o.l}
          </button>
        ))}
      </div>
    </div>
  );
}

function Step({ n, title, done, active, children }: { n: number; title: string; done?: boolean; active?: boolean; children: React.ReactNode }) {
  return (
    <li className="relative border-t border-[color:var(--hair)] px-5 py-6 sm:px-7">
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

/* ------------------------------------------------------------------------------------------ */

export default function ImageToSvg() {
  const [file, setFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isLoadingSaved, setIsLoadingSaved] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  const [status, setStatus] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropRef = useRef<HTMLButtonElement>(null);
  const { toast } = useToast();
  const { user, ready } = useAccount();
  const [, setLocation] = useLocation();

  // Settings State
  const [detailLevel, setDetailLevel] = useState<DetailLevel>("high");
  const [colorMode, setColorMode] = useState<ColorMode>("auto"); // auto, color, binary
  const [removeBackground, setRemoveBackground] = useState(false);
  // Always on, in the server's default color-match mode. The toggle was
  // hidden on 2026-11-25: on vs off changed 0-0.035% of pixels.
  const cleanSlivers = true;
  // Advanced parameters the API still expects; not exposed in the UI.
  const [hierarchical] = useState("stacked"); // stacked, cutout
  const [pathPrecision] = useState(5);
  const [filterSpeckle] = useState(4);
  const [cornerThreshold] = useState(30);

  // Load from URL ID
  useEffect(() => {
    const isFixture = FIXTURES && !!new URLSearchParams(window.location.search).get("fixture");
    const handleLocationChange = () => {
      if (isFixture) return;
      const params = new URLSearchParams(window.location.search);
      const id = params.get("id");

      if (id) {
        const fetchLogo = async () => {
          setIsProcessing(true);
          setIsLoadingSaved(true);
          try {
            const { data, error } = await supabase.from("logos").select("*").eq("id", id).single();

            if (error) throw error;

            if (data) {
              setFile(null);
              setImagePreview(data.image_url);
              if (data.svg_code) {
                try {
                  const pngDataUrl = await svgToPng(data.svg_code);
                  setResult({ svg: data.svg_code, png: pngDataUrl, palette: [] });
                } catch (e) {
                  console.error("Error converting SVG to PNG for preview", e);
                  setResult({ svg: data.svg_code, png: "", palette: [] });
                }
              }
            }
          } catch (error) {
            console.error("Error fetching logo:", error);
            toast({
              title: "Couldn't open that conversion",
              description: "It may have been deleted, or you may need to sign in.",
              variant: "destructive",
            });
          } finally {
            setIsProcessing(false);
            setIsLoadingSaved(false);
          }
        };
        fetchLogo();
      }
    };

    handleLocationChange();

    window.addEventListener("popstate", handleLocationChange);

    const originalPushState = window.history.pushState;
    const originalReplaceState = window.history.replaceState;

    window.history.pushState = function (...args) {
      originalPushState.apply(window.history, args);
      setTimeout(handleLocationChange, 0);
    };

    window.history.replaceState = function (...args) {
      originalReplaceState.apply(window.history, args);
      setTimeout(handleLocationChange, 0);
    };

    return () => {
      window.removeEventListener("popstate", handleLocationChange);
      window.history.pushState = originalPushState;
      window.history.replaceState = originalReplaceState;
    };
  }, []);

  // The image waiting to be traced survives the sign-in round trip, and traces once they're back.
  const [resumeTrace, setResumeTrace] = useState(false);
  useEffect(() => {
    const d = new URLSearchParams(window.location.search).get("id")
      ? null
      : loadDraft<TraceDraft>(TRACE_DRAFT_KEY, 60 * 60_000);
    if (d?.image) {
      setImagePreview(d.image);
      if (d.detailLevel) setDetailLevel(d.detailLevel);
      if (d.colorMode) setColorMode(d.colorMode);
      setRemoveBackground(!!d.removeBackground);
      setStatus("Your image is back, ready to trace.");
    }
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session && takeResumeRun("/image-to-svg") && d?.image) setResumeTrace(true);
    });
  }, []);
  useEffect(() => {
    if (!resumeTrace) return;
    setResumeTrace(false);
    clearDraft(TRACE_DRAFT_KEY);
    convertToSvg();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeTrace]);

  // QA fixtures: only in builds made with VITE_UI_FIXTURES=1.
  useEffect(() => {
    if (!FIXTURES) return;
    if (new URLSearchParams(window.location.search).get("fixture") !== "result") return;
    setImagePreview("/styles/geometric.png");
    svgToPng(FIXTURE_SVG)
      .catch(() => "")
      .then((png) => setResult({ svg: FIXTURE_SVG, png, palette: ["#111113", "#2340ff", "#e4e4e0"] }));
  }, []);

  const acceptFile = (selectedFile: File | undefined | null) => {
    if (!selectedFile) return;
    if (!selectedFile.type.startsWith("image/")) {
      toast({ title: "That isn't an image", description: "Choose a JPG, PNG or WEBP file.", variant: "destructive" });
      return;
    }
    if (selectedFile.size > MAX_BYTES) {
      toast({ title: "That file is too large", description: "Choose an image smaller than 5 MB.", variant: "destructive" });
      return;
    }
    setFile(selectedFile);
    const reader = new FileReader();
    reader.onload = (event) => {
      setImagePreview(event.target?.result as string);
    };
    reader.readAsDataURL(selectedFile);
    setResult(null); // Reset result on new file
    setStatus(`${selectedFile.name} is ready to trace.`);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    acceptFile(e.target.files?.[0]);
    e.target.value = "";
  };

  const dragProps = {
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      if (!isProcessing) setIsDragging(true);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setIsDragging(false);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragging(false);
      if (isProcessing) return;
      acceptFile(e.dataTransfer.files?.[0]);
    },
  };

  const openPicker = () => fileInputRef.current?.click();

  const handleEditorSave = (newSvgCode: string, newPngDataUrl: string) => {
    if (result) {
      setResult({ ...result, svg: newSvgCode, png: newPngDataUrl });
    }
    setIsEditorOpen(false);
    toast({ title: "Changes saved" });
  };

  const convertToSvg = async () => {
    if (!imagePreview) return;

    setIsProcessing(true);
    setStatus("Tracing your image. This usually takes 5 to 20 seconds.");
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session) {
        // Images are up to 5 MB; localStorage may refuse a big one. Then it has to be added again.
        const kept = saveDraft<TraceDraft>(TRACE_DRAFT_KEY, { image: imagePreview, detailLevel, colorMode, removeBackground });
        toast({
          title: "Sign in to trace",
          description: kept
            ? "Your image is saved and traces as soon as you're in. New accounts get 10 free credits."
            : "New accounts get 10 free credits. This image is too large to keep, so you'll need to add it again.",
        });
        rememberResume("/image-to-svg", kept);
        setLocation("/auth?returnTo=/image-to-svg");
        return;
      }

      const response = await fetch("/api/convert-to-svg", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          imageUrl: imagePreview,
          detailLevel,
          colorMode,
          removeBackground,
          cleanSlivers,
          hierarchical,
          pathPrecision,
          filterSpeckle,
          cornerThreshold,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        if (response.status === 402) {
          toast({
            title: "You're out of credits",
            description: "Tracing an image costs 1 credit. Buy more from your account page.",
            variant: "destructive",
          });
          setStatus("Not enough credits to trace.");
          return;
        }
        throw new Error(errorData.error || "Conversion failed");
      }

      const data = await response.json();
      clearDraft(TRACE_DRAFT_KEY);
      setResult(data);
      setCodeOpen(false);
      refreshCredits();
      setStatus("Traced to SVG. The download options are ready.");

      // Save to history
      try {
        if (session) {
          await supabase.from("logos").insert({
            user_id: session.user.id,
            prompt: "Image to SVG Conversion",
            style: "conversion",
            image_url: await persistLogoImage(imagePreview, session.user.id),
            svg_code: data.svg,
          });
        }
      } catch (err) {
        console.error("Failed to save to history:", err);
      }

      toast({
        title: "Traced to SVG",
        description: "1 credit used. Drag the line on the canvas to compare it with your image.",
      });
    } catch (error: any) {
      console.error(error);
      setStatus("Tracing failed.");
      toast({
        title: "Tracing failed",
        description: error.message || "Something went wrong. Try again in a moment.",
        variant: "destructive",
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const stamp = () => `svg-logo-generator-${Date.now()}`;

  const downloadSvg = () => {
    if (!result) return;
    const url = URL.createObjectURL(new Blob([result.svg], { type: "image/svg+xml" }));
    saveAs(url, `${stamp()}.svg`).finally(() => URL.revokeObjectURL(url));
  };

  const downloadPng = async () => {
    if (!result) return;
    let png = result.png;
    if (!png) {
      try {
        png = await svgToPng(result.svg);
        setResult((r) => (r ? { ...r, png } : r));
      } catch {
        toast({ title: "Couldn't make a PNG", description: "Download the SVG instead.", variant: "destructive" });
        return;
      }
    }
    saveAs(png, `${stamp()}.png`);
  };

  const copySvg = () => {
    if (!result) return;
    navigator.clipboard.writeText(result.svg);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast({ description: "SVG code copied" });
  };

  const convertAnother = () => {
    setResult(null);
    setFile(null);
    setImagePreview(null);
    setCodeOpen(false);
    setStatus("Cleared. Choose another image.");
    if (new URLSearchParams(window.location.search).get("id")) {
      window.history.replaceState({}, "", "/image-to-svg");
    }
    requestAnimationFrame(() => {
      dropRef.current?.focus();
      dropRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    });
  };

  const vectorSrc = useMemo(() => (result?.svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(result.svg)}` : null), [result?.svg]);
  const svgKb = result?.svg ? (new Blob([result.svg]).size / 1024).toFixed(1) : null;
  const pathCount = useMemo(() => (result?.svg ? (result.svg.match(/<path\b/g) || []).length : 0), [result?.svg]);
  const isFixture = FIXTURES && new URLSearchParams(window.location.search).get("fixture") === "result";
  const sourceLabel = file ? file.name : imagePreview ? (isFixture ? "Sample image" : "Saved image") : null;
  const canTrace = !!file && !isProcessing;

  return (
    <div>
      <Helmet>
        <title>{PAGE_HEAD["/image-to-svg"].title}</title>
        <meta name="description" content={PAGE_HEAD["/image-to-svg"].description} />
        <meta name="keywords" content="image to svg converter, convert logo to svg, logo image to svg converter, image to vector converter, convert image to svg, logo svg generator, jpg to svg, png to svg, vectorizer" />
        <link rel="canonical" href="https://svglogogenerator.com/image-to-svg" />
        <script type="application/ld+json">
          {JSON.stringify([
            {
              "@context": "https://schema.org",
              "@type": "WebApplication",
              "name": "Image to SVG Converter",
              "url": "https://svglogogenerator.com/image-to-svg",
              "applicationCategory": "DesignApplication",
              "operatingSystem": "Web",
              "offers": {
                "@type": "Offer",
                "price": "0",
                "priceCurrency": "USD"
              },
              "description": "Professional Image to SVG Converter. Convert logo to SVG, JPG to Vector, and PNG to SVG instantly."
            },
            {
              "@context": "https://schema.org",
              "@type": "FAQPage",
              "mainEntity": [
                {
                  "@type": "Question",
                  "name": "Why convert image to SVG?",
                  "acceptedAnswer": {
                    "@type": "Answer",
                    "text": "Converting an image to SVG (Scalable Vector Graphics) makes it infinitely scalable without losing quality. This is essential for logos, icons, and graphics that need to look sharp on everything from business cards to billboards."
                  }
                },
                {
                  "@type": "Question",
                  "name": "Can I convert a logo to SVG?",
                  "acceptedAnswer": {
                    "@type": "Answer",
                    "text": "Yes! This tool is specifically optimized to convert logo to svg. It traces the shapes and text in your logo image to create clean vector paths that you can edit in software like Adobe Illustrator."
                  }
                },
                {
                  "@type": "Question",
                  "name": "What formats are supported?",
                  "acceptedAnswer": {
                    "@type": "Answer",
                    "text": "You can upload JPG, PNG, and WEBP files. Our image to vector converter works best with high-contrast images, logos, and illustrations."
                  }
                }
              ]
            }
          ])}
        </script>
      </Helmet>

      {/* hero */}
      <section className="shell pt-10 md:pt-16" aria-labelledby="its-title">
        <div className="grid-12 items-end gap-y-6">
          <div className="col-span-12 lg:col-span-8">
            <h1 id="its-title" className="t-xl">
              Image to SVG converter
            </h1>
            <p className="t-m mt-5 max-w-[46ch] muted">
              Add a JPG, PNG or WEBP of your logo. We trace it into clean vector paths you can scale, edit and print at any size.
            </p>
          </div>
          <dl className="col-span-12 flex flex-wrap gap-x-8 gap-y-2 lg:col-span-4 lg:justify-end">
            <div className="flex items-baseline gap-2">
              <dt className="t-meta">Cost</dt>
              <dd className="t-data">1 credit per trace</dd>
            </div>
            <div className="flex items-baseline gap-2">
              <dt className="t-meta">Files</dt>
              <dd className="t-data">JPG, PNG, WEBP · 5 MB</dd>
            </div>
          </dl>
        </div>
      </section>

      {/* tool */}
      <section className="shell mt-10 md:mt-14" aria-label="Image to SVG converter">
        <p className="sr-only" role="status" aria-live="polite">
          {status}
        </p>
        <input
          type="file"
          ref={fileInputRef}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          accept="image/png, image/jpeg, image/jpg, image/webp"
          onChange={handleFileChange}
        />

        <div className="grid-12 gap-y-8">
          {/* canvas */}
          <div className="col-span-12 lg:col-span-7 xl:col-span-8" {...dragProps}>
            <div className="artboard-label">
              <b>Artboard 1</b> · {result ? "Raster and vector" : imagePreview ? "Your image" : "Add an image"}
            </div>

            <div className="relative mx-auto w-full max-w-[min(760px,calc(100svh-150px))]">
              {imagePreview ? (
                <TraceCompare
                  key={imagePreview}
                  rasterSrc={imagePreview}
                  vectorSrc={vectorSrc}
                  alt={sourceLabel ? `Traced image: ${sourceLabel}` : "Traced image"}
                  onOpenEditor={result ? () => setIsEditorOpen(true) : undefined}
                />
              ) : isProcessing ? null : (
                <button
                  ref={dropRef}
                  type="button"
                  onClick={openPicker}
                  aria-describedby="its-drop-hint"
                  className={cn(
                    "artboard checker group flex aspect-square w-full flex-col items-center justify-center gap-6 p-8 text-center transition-[border-color,box-shadow] duration-300",
                    isDragging && "border-[color:var(--anchor)] shadow-[0_0_0_3px_var(--anchor-soft)]",
                  )}
                >
                  {/* a dashed artboard frame with anchor corners, waiting for pixels */}
                  <span
                    aria-hidden="true"
                    className={cn(
                      "relative flex h-28 w-28 items-center justify-center rounded-[4px] border border-dashed bg-white transition-colors duration-300 sm:h-36 sm:w-36",
                      isDragging ? "border-[color:var(--anchor)] text-[color:var(--anchor)]" : "border-[color:var(--hair-strong)] text-ink",
                    )}
                  >
                    <span className="anchor-sq absolute -left-1 -top-1" />
                    <span className="anchor-sq absolute -right-1 -top-1" />
                    <span className="anchor-sq absolute -bottom-1 -left-1" />
                    <span className="anchor-sq absolute -bottom-1 -right-1" />
                    <ImageUp className="h-8 w-8" strokeWidth={1.5} />
                  </span>
                  <span className="block">
                    <span className="t-l block">{isDragging ? "Drop it here" : "Choose an image"}</span>
                    <span id="its-drop-hint" className="t-meta mt-3 block">
                      Or drop one anywhere on this artboard. JPG, PNG or WEBP, up to 5 MB.
                    </span>
                  </span>
                  <span className="btn btn-primary pointer-events-none" aria-hidden="true">
                    <span>Browse files</span>
                    <ArrowRight className="btn-arrow h-4 w-4" />
                  </span>
                </button>
              )}

              {isProcessing && (
                <div
                  className={cn(
                    "curtain flex aspect-square w-full flex-col items-center justify-center gap-6 rounded-[4px] p-6 sm:gap-8 sm:p-12",
                    imagePreview && "absolute inset-x-0 top-0",
                  )}
                  style={imagePreview ? { background: "rgba(17,17,19,0.88)" } : undefined}
                >
                  <TraceScan className="w-[55%] max-w-[300px]" />
                  <div className="text-center">
                    <p className="t-m font-bold text-[#f2f2ee]">{isLoadingSaved ? "Opening your conversion" : "Tracing your image"}</p>
                    <p className="t-meta mt-2">
                      {isLoadingSaved
                        ? "Fetching the saved paths."
                        : detailLevel === "high"
                          ? "High detail runs our own AI tracing engine. Usually 10 to 20 seconds."
                          : "Usually a few seconds."}
                    </p>
                  </div>
                </div>
              )}

              {isDragging && imagePreview && !isProcessing && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-[4px] border border-[color:var(--anchor)] bg-white/85"
                >
                  <span className="t-l">Drop to replace</span>
                </div>
              )}
            </div>
          </div>

          {/* steps */}
          <aside className="col-span-12 lg:col-span-5 xl:col-span-4" aria-label="Convert your image">
            <div className="artboard-label">
              <b>Panel</b> · Steps
            </div>
            <ol className="artboard lg:sticky lg:top-24 [&>li:first-child]:border-t-0">
              <Step n={1} title={imagePreview ? "Image added" : "Add an image"} done={!!imagePreview} active={!imagePreview}>
                {imagePreview ? (
                  <div className="flex items-center gap-3">
                    <span className="artboard checker block h-12 w-12 shrink-0 overflow-hidden">
                      <img src={imagePreview} alt="" className="h-full w-full object-contain p-1" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{sourceLabel}</span>
                      {file && <span className="t-data muted">{formatBytes(file.size)}</span>}
                    </span>
                    <button type="button" className="btn-quiet shrink-0" onClick={openPicker} disabled={isProcessing}>
                      Replace
                    </button>
                  </div>
                ) : (
                  <>
                    <p className="t-meta">Logos, icons and flat illustrations trace best. Photos work, with more paths.</p>
                    <button type="button" className="btn btn-block mt-4" onClick={openPicker}>
                      <ImageUp className="h-4 w-4" aria-hidden="true" />
                      <span>Choose an image</span>
                    </button>
                  </>
                )}
              </Step>

              <Step n={2} title={result ? "Traced to SVG" : "Trace to SVG"} done={!!result} active={!!imagePreview && !result}>
                {result ? (
                  <p className="t-meta">
                    <span className="t-data text-ink">{pathCount}</span> {pathCount === 1 ? "path" : "paths"} ·{" "}
                    <span className="t-data text-ink">{svgKb} KB</span>.{" "}
                    {file ? "Not happy with the paths? Change the settings and trace again." : "To trace with new settings, add the original image again."}
                  </p>
                ) : (
                  <p className="t-meta">Pick how much detail and color to keep. The defaults suit most logos.</p>
                )}

                <div className="mt-4 space-y-4 rounded-[4px] bg-[#f5f5f2] p-4">
                  <Seg
                    label="Detail"
                    value={detailLevel}
                    onChange={setDetailLevel}
                    options={[
                      { v: "low", l: "Low" },
                      { v: "medium", l: "Medium" },
                      { v: "high", l: "High" },
                    ]}
                  />
                  <p className="t-meta -mt-2">
                    {detailLevel === "high"
                      ? "High uses our own AI tracing engine for the most detail. It can take a few extra seconds."
                      : detailLevel === "medium"
                        ? "Medium balances detail against a smaller file."
                        : "Low gives smoother shapes and the fewest paths."}
                  </p>
                  <Seg
                    label="Color"
                    value={colorMode}
                    onChange={setColorMode}
                    options={[
                      { v: "auto", l: "Auto" },
                      { v: "color", l: "Full color" },
                      { v: "binary", l: "Black & white" },
                    ]}
                  />
                  <div className="flex min-h-10 items-center justify-between gap-3 pt-1">
                    <label htmlFor="its-remove-bg" className="text-sm font-medium">
                      Remove background
                    </label>
                    <Switch id="its-remove-bg" checked={removeBackground} onCheckedChange={setRemoveBackground} />
                  </div>
                </div>

                <button
                  type="button"
                  className={cn("btn btn-block mt-4", !result && "btn-primary btn-lg")}
                  onClick={convertToSvg}
                  disabled={!canTrace}
                  aria-describedby={!file ? "its-trace-hint" : undefined}
                >
                  {isProcessing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : result ? <RefreshCw className="h-4 w-4" aria-hidden="true" /> : <PenTool className="h-4 w-4" aria-hidden="true" />}
                  <span>{isProcessing ? "Tracing…" : result ? "Trace again" : "Trace to SVG"}</span>
                  {!isProcessing && <span className="t-data opacity-70">· 1 credit</span>}
                </button>
                {!file && !result && (
                  <p id="its-trace-hint" className="t-meta mt-2 text-center">
                    Add an image first.
                  </p>
                )}
              </Step>

              <Step n={3} title="Download" active={!!result}>
                {result ? (
                  <div className="flex flex-col gap-2">
                    <button type="button" className="btn btn-primary btn-block" onClick={downloadSvg}>
                      <Download className="h-4 w-4" aria-hidden="true" />
                      <span>Download SVG</span>
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" className="btn btn-sm min-h-10" onClick={downloadPng}>
                        <span>PNG</span>
                      </button>
                      <button type="button" className="btn btn-sm min-h-10" onClick={copySvg}>
                        {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                        <span>{copied ? "Copied" : "Copy code"}</span>
                      </button>
                    </div>

                    {result.palette.length > 0 && (
                      <div className="mt-2 flex items-center gap-2">
                        <span className="t-meta">Colors</span>
                        <ul className="flex flex-wrap items-center gap-1.5">
                          {result.palette.slice(0, 8).map((color, i) => (
                            <li key={i} className="h-5 w-5 rounded-full border border-[color:var(--hair-strong)]" style={{ backgroundColor: color }} title={color}>
                              <span className="sr-only">{color}</span>
                            </li>
                          ))}
                        </ul>
                        {result.palette.length > 8 && <span className="t-data muted">+{result.palette.length - 8}</span>}
                      </div>
                    )}

                    <div className="mt-1 flex flex-wrap gap-x-1">
                      <button type="button" className="btn-quiet -ml-2.5" onClick={() => setIsEditorOpen(true)}>
                        <PenTool className="h-4 w-4" aria-hidden="true" /> Edit colors and paths
                      </button>
                      <button
                        type="button"
                        className="btn-quiet"
                        aria-expanded={codeOpen}
                        aria-controls="its-svg-code"
                        onClick={() => setCodeOpen((o) => !o)}
                      >
                        {codeOpen ? "Hide" : "Show"} code
                        <ChevronDown className={cn("h-4 w-4 transition-transform", codeOpen && "rotate-180")} aria-hidden="true" />
                      </button>
                    </div>
                    {codeOpen && (
                      <pre id="its-svg-code" className="max-h-40 overflow-auto rounded-[4px] bg-ink p-3 text-[0.6875rem] leading-relaxed text-[#cfd0d4] t-data whitespace-pre-wrap break-all">
                        {result.svg}
                      </pre>
                    )}
                    <p className="t-meta mt-1">The SVG opens in Illustrator, Figma, Inkscape and any browser.</p>
                    <button type="button" className="btn btn-block mt-3" onClick={convertAnother}>
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      <span>Convert another image</span>
                    </button>
                  </div>
                ) : (
                  <p className="t-meta">SVG, PNG and the raw code appear here once your image is traced.</p>
                )}
              </Step>
            </ol>
          </aside>
        </div>
      </section>

      {ready && user && (
        <section className="shell mt-24 md:mt-32" aria-labelledby="its-recent-title">
          <div className="mb-8 flex items-end justify-between gap-4">
            <h2 id="its-recent-title" className="t-l">
              Recent creations
            </h2>
            <Link href="/history" className="ilink t-ui">
              See all history
            </Link>
          </div>
          <HistoryList limit={4} />
        </section>
      )}

      <ImageToSvgSeoContent />

      {result && isEditorOpen && (
        <Suspense fallback={null}>
          <SvgEditor open={isEditorOpen} onOpenChange={setIsEditorOpen} svgCode={result.svg} onSave={handleEditorSave} />
        </Suspense>
      )}
    </div>
  );
}

const FIXTURE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="800" height="800"><path d="${MARK_PATH}" fill="#111113"/><circle cx="${MARK_HOLE.cx}" cy="${MARK_HOLE.cy}" r="${MARK_HOLE.r}" fill="#2340ff"/></svg>`;
