import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import { ArrowRight, Download, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/hooks/use-toast";
import { logoStyles } from "@shared/schema";

export interface Logo {
  id: string;
  prompt: string;
  style: string;
  quality?: string;
  image_url: string;
  svg_code: string | null;
  created_at: string;
}

const FIXTURES = import.meta.env.VITE_UI_FIXTURES === "1";
const isHistoryFixture = () => FIXTURES && new URLSearchParams(window.location.search).get("fixture") === "history";

const FIXTURE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect x="18" y="18" width="64" height="64" rx="6" fill="#111113"/><circle cx="50" cy="50" r="14" fill="#2340ff"/></svg>`;
const FIXTURE_LOGOS: Logo[] = (() => {
  const t = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString();
  return [
    { id: "fx-1", prompt: 'About: A small-batch coffee roaster in Portland that delivers by bike. Company Name: "Northline" (Include text in logo).', style: "minimalist", quality: "best", image_url: "/styles/minimalist.png", svg_code: FIXTURE_SVG, created_at: t(1) },
    { id: "fx-2", prompt: "About: A cybersecurity startup that protects hospitals. (Do not include any text in the logo).", style: "geometric", quality: "better", image_url: "/styles/geometric.png", svg_code: null, created_at: t(5) },
    { id: "fx-3", prompt: "Uploaded image", style: "conversion", image_url: "/styles/emblem.png", svg_code: FIXTURE_SVG, created_at: t(26) },
    { id: "fx-4", prompt: "A paper plane for a travel newsletter", style: "Outline", quality: "zimage", image_url: "/styles/abstract.png", svg_code: null, created_at: t(50) },
    { id: "fx-5", prompt: "About: A yoga studio by the sea, calm and warm. (Do not include any text in the logo). Design Specs: sand and teal, a wave.", style: "organic", quality: "ultra", image_url: "/styles/organic.png", svg_code: FIXTURE_SVG, created_at: t(98) },
    { id: "fx-6", prompt: "About: A kids' bookshop with a reading nook. (Do not include any text in the logo).", style: "playful", quality: "good", image_url: "/styles/playful.png", svg_code: null, created_at: t(200) },
  ];
})();

const titleCase = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** "Logo · Minimalist", "Image to SVG", "Icon · Outline". */
export function kindLabel(logo: Logo) {
  if (logo.style === "conversion") return "Image to SVG";
  if (logo.quality === "zimage") return logo.style ? `Icon · ${titleCase(logo.style)}` : "Icon";
  const name = logoStyles.find((s) => s.id === logo.style)?.name ?? titleCase(logo.style);
  return name ? `Logo · ${name}` : "Logo";
}

/** Stored logo prompts carry the generator's scaffolding ("About: …. Company Name: …"); show just the sentence. */
function displayPrompt(prompt: string) {
  let s = prompt || "";
  const cut = s.search(/\s+(Company Name:|\(Do not include any text|Design Specs:)/);
  if (cut !== -1) s = s.slice(0, cut);
  s = s.replace(/^About:\s*/i, "").trim();
  if (s.endsWith(".")) s = s.slice(0, -1);
  return s;
}

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

const GRID = "grid grid-cols-1 gap-x-[var(--gutter)] gap-y-12 px-1.5 sm:grid-cols-2 lg:grid-cols-3";

export function HistoryList({ limit, onLogoClick }: { limit?: number; onLogoClick?: (logo: Logo) => void }) {
  const [logos, setLogos] = useState<Logo[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [noSession, setNoSession] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [page, setPage] = useState(0);
  const { toast } = useToast();
  const [, setLocation] = useLocation();

  const PAGE_SIZE = 12;

  const fetchLogos = async (pageIndex = 0, append = false) => {
    try {
      if (!append) setLoading(true);
      else setLoadingMore(true);
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        // Signed out: render nothing rather than an empty state or a spinner.
        setNoSession(true);
        return;
      }
      setNoSession(false);

      let query = supabase
        .from("logos")
        .select("*")
        .eq("user_id", session.user.id)
        .order("created_at", { ascending: false });

      if (limit) {
        query = query.limit(limit);
      } else {
        const from = pageIndex * PAGE_SIZE;
        const to = from + PAGE_SIZE - 1;
        query = query.range(from, to);
      }

      const { data, error } = await query;

      if (error) throw error;

      const newLogos = data || [];

      if (limit) {
        setLogos(newLogos);
        setHasMore(false);
      } else {
        if (newLogos.length < PAGE_SIZE) {
          setHasMore(false);
        } else {
          setHasMore(true);
        }

        if (append) {
          setLogos(prev => [...prev, ...newLogos]);
        } else {
          setLogos(newLogos);
        }
      }
    } catch (error) {
      console.error("Error fetching history:", error);
      toast({ title: "Couldn't load your history", description: "Check your connection and refresh the page.", variant: "destructive" });
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    if (isHistoryFixture()) {
      setLogos(limit ? FIXTURE_LOGOS.slice(0, limit) : FIXTURE_LOGOS);
      setHasMore(false);
      setLoading(false);
      return;
    }

    setPage(0);
    fetchLogos(0, false);

    // Subscribe to realtime changes
    const channel = supabase
      .channel('logos_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'logos' }, () => {
        // When new data comes, we refresh the first page
        setPage(0);
        fetchLogos(0, false);
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [limit]);

  const handleLoadMore = () => {
    const nextPage = page + 1;
    setPage(nextPage);
    fetchLogos(nextPage, true);
  };

  const downloadImage = async (url: string, filename: string) => {
    // Images now live in Supabase Storage; browsers ignore `download` on
    // cross-origin links, so fetch to a same-origin blob URL first.
    try {
      const blobUrl = URL.createObjectURL(await (await fetch(url)).blob());
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
    } catch (error) {
      console.error("Download failed:", error);
      toast({ title: "Download failed", description: "Open the logo and try again from there.", variant: "destructive" });
    }
  };

  if (noSession) return null;

  // Skeletons only on first load; realtime refreshes keep the current cards on screen.
  if (loading && logos.length === 0) {
    const n = limit ?? 6;
    return (
      <div role="status" aria-label="Loading your history">
        <ul className={GRID} aria-hidden="true">
          {Array.from({ length: n }, (_, i) => (
            <li key={i} className="motion-safe:animate-pulse">
              <span className="artboard block aspect-square bg-[#f1f1ee]" />
              <span className="mt-4 block h-3.5 w-1/3 rounded-[3px] bg-[color:var(--paste-2)]" />
              <span className="mt-3 block h-3 w-4/5 rounded-[3px] bg-[color:var(--paste-2)]" />
              <span className="mt-2 block h-3 w-3/5 rounded-[3px] bg-[color:var(--paste-2)]" />
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (logos.length === 0) {
    return (
      <div className="artboard flex flex-col items-start gap-3 p-6 sm:p-10">
        <p className="t-m font-bold">Nothing here yet</p>
        <p className="muted max-w-[46ch]">
          Logos, icons and traced images you make are saved here automatically, so you can come back and download them any time.
        </p>
        <Link href="/" className="btn btn-primary mt-3">
          <span>Make your first logo</span>
          <ArrowRight className="btn-arrow h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    );
  }

  const handleLogoClick = (logo: Logo) => {
    if (onLogoClick) {
      onLogoClick(logo);
    } else {
      // Check if it's an image-to-svg conversion
      if (logo.style === "conversion") {
          setLocation(`/image-to-svg?id=${logo.id}`);
      } else {
          setLocation(`/?id=${logo.id}`);
      }
    }
  };

  return (
    <div>
      <ul className={GRID}>
        {logos.map((logo) => {
          const kind = kindLabel(logo);
          const text = displayPrompt(logo.prompt);
          return (
            <li key={logo.id} className="flex flex-col">
              <button
                type="button"
                onClick={() => handleLogoClick(logo)}
                className="selectable group block w-full rounded-[4px] text-left"
                aria-label={`Open ${kind}${text ? `: ${text}` : ""}`}
              >
                <span className="artboard checker relative block aspect-square overflow-hidden">
                  <img
                    src={logo.image_url}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-contain p-5 transition-transform duration-500 [transition-timing-function:var(--ease-out)] group-hover:scale-[1.03]"
                  />
                  {logo.svg_code && <span className="tag absolute left-3 top-3">SVG ready</span>}
                </span>
              </button>

              <div className="mt-4 flex items-baseline justify-between gap-3">
                <p className="t-ui">{kind}</p>
                <time dateTime={logo.created_at} className="t-data muted shrink-0">
                  {formatDate(logo.created_at)}
                </time>
              </div>
              {text && (
                <p className="mt-1.5 line-clamp-2 text-[0.9375rem] leading-snug text-[color:var(--muted-ink)]" title={text}>
                  {text}
                </p>
              )}

              <div className="mt-4 flex gap-2">
                <button
                  type="button"
                  className="btn btn-sm min-h-10 flex-1"
                  onClick={() => downloadImage(logo.image_url, `logo-${logo.id}.png`)}
                  aria-label={`Download PNG, ${kind}`}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>PNG</span>
                </button>
                {logo.svg_code && (
                  <button
                    type="button"
                    className="btn btn-sm min-h-10 flex-1"
                    onClick={() => {
                      const blob = new Blob([logo.svg_code!], { type: "image/svg+xml" });
                      const url = URL.createObjectURL(blob);
                      downloadImage(url, `logo-${logo.id}.svg`);
                    }}
                    aria-label={`Download SVG, ${kind}`}
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    <span>SVG</span>
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {!limit && hasMore && (
        <div className="flex justify-center pt-14">
          <button type="button" className="btn min-w-[220px]" onClick={handleLoadMore} disabled={loadingMore}>
            {loadingMore ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            <span>{loadingMore ? "Loading…" : "Load more"}</span>
          </button>
        </div>
      )}
      <p className="sr-only" aria-live="polite">
        {loadingMore ? "Loading more" : ""}
      </p>
    </div>
  );
}
