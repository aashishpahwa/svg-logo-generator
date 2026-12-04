import { ART_V } from "@/components/home/art";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { clearDraft, loadDraft, rememberResume, saveDraft, takeResumeRun } from "@/lib/resume";
import { useMutation } from "@tanstack/react-query";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { ArrowRight, Download, Loader2, PenTool, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/lib/supabase";
import { persistLogoImage } from "@/lib/logo-images";
import { refreshCredits, useAccount } from "@/lib/account";
import { TraceScan } from "@/components/trace";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/*
 * The icon and favicon generators are the same tool with different words. Both pages are thin
 * wrappers that pass their own SEO head, copy and SEO content into this studio.
 */

export const STYLES = ["Solid", "Outline", "Color", "Flat", "Sticker"] as const;
export type IconStyle = (typeof STYLES)[number];

export const STYLE_NOTES: Record<IconStyle, string> = {
  Solid: "Filled shapes in one or two colors",
  Outline: "Even line art with no fills",
  Color: "Bright flat colors, no gradients",
  Flat: "Simple 2D geometry in solid colors",
  Sticker: "A white outline around the whole shape",
};

const FIXTURES = import.meta.env.VITE_UI_FIXTURES === "1";

type IconImage = { id?: string; imageUrl: string; isConverting?: boolean; isRemovingBg?: boolean };

type HistoryItem = {
  id: string;
  prompt: string;
  style: string;
  isGenerating: boolean;
  createdAt?: string;
  images: IconImage[];
};

export type IconStudioConfig = {
  /** Singular noun used in copy and file names: "icon" or "favicon". */
  noun: string;
  /** Plural noun: "icons" or "favicons". */
  nounPlural: string;
  /** The page's one h1, keeps the keyword. */
  title: string;
  /** Lead paragraph under the h1. */
  intro: string;
  /** Placeholder for the prompt field. */
  placeholder: string;
  /** Short starting ideas shown as chips under the field. */
  examples: string[];
  /** Where sign-in sends people back to, e.g. "/svg-icon-generator". */
  returnTo: string;
  /** The page's <Helmet> block, passed through untouched. */
  head: ReactNode;
  /** The page's SEO content component. */
  seo?: ReactNode;
  /** Optional short column beside the h1 (wide screens put it on the right). */
  aside?: ReactNode;
  /**
   * Optional landing sections under the tool. They render straight away, signed in or not, and
   * replace the "how it works" empty state. They get a handle to drive the composer.
   */
  landing?: (studio: StudioHandle) => ReactNode;
};

export type StudioHandle = {
  /** Select a style, bring the composer into view and put the cursor in the prompt field. */
  pickStyle: (style: IconStyle) => void;
  /** Bring the composer into view and focus the prompt field. */
  focusPrompt: () => void;
};

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const formatDate = (iso?: string) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "Today";

export function IconStudio({ config }: { config: IconStudioConfig }) {
  const { noun, nounPlural } = config;
  const id = useId();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const { user, credits, ready } = useAccount();
  const [prompt, setPrompt] = useState("");
  const [selectedStyle, setSelectedStyle] = useState<IconStyle>("Color");
  const [status, setStatus] = useState("");
  const composerRef = useRef<HTMLElement>(null);
  const promptRef = useRef<HTMLInputElement>(null);

  const focusPrompt = () => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    composerRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    promptRef.current?.focus({ preventScroll: true });
  };
  const studio: StudioHandle = {
    pickStyle: (style) => {
      setSelectedStyle(style);
      focusPrompt();
    },
    focusPrompt,
  };

  // Keep the prompt across the sign-in round trip, and generate once they're back.
  const draftKey = `vv:studio-draft:${config.returnTo}`;
  const draftRestored = useRef(false);
  const [resumeGenerate, setResumeGenerate] = useState(false);
  useEffect(() => {
    const d = loadDraft<{ prompt: string; style: IconStyle }>(draftKey);
    if (d) {
      setPrompt(d.prompt || "");
      if (d.style) setSelectedStyle(d.style);
    }
    draftRestored.current = true;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session && takeResumeRun(config.returnTo) && d?.prompt?.trim()) setResumeGenerate(true);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!draftRestored.current) return;
    if (prompt.trim()) saveDraft(draftKey, { prompt, style: selectedStyle });
    else clearDraft(draftKey);
  }, [prompt, selectedStyle, draftKey]);

  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [selectedImageDialog, setSelectedImageDialog] = useState<{ image: IconImage; groupId: string } | null>(null);

  const fixture = FIXTURES ? new URLSearchParams(window.location.search).get("fixture") : null;

  // QA fixtures: only in builds made with VITE_UI_FIXTURES=1.
  useEffect(() => {
    if (fixture !== "feed") return;
    const day = 24 * 60 * 60 * 1000;
    setHistory([
      { id: "fixture-generating", prompt: "A paper plane taking off", style: "Outline", isGenerating: true, createdAt: new Date().toISOString(), images: [] },
      {
        id: "fixture-done",
        prompt: "A coffee cup with a small leaf rising from it",
        style: "Color",
        isGenerating: false,
        createdAt: new Date(Date.now() - day).toISOString(),
        images: ["minimalist", "geometric", "playful", "emblem"].map((s, i) => ({ id: `fixture-${i}`, imageUrl: `/styles/${s}.png`, isConverting: i === 1 })),
      },
    ]);
    setHistoryLoaded(true);
  }, [fixture]);

  useEffect(() => {
    if (fixture === "feed" || !ready) return;
    if (!user) {
      setHistory([]);
      setHistoryLoaded(true);
      return;
    }
    fetchHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, ready, fixture]);

  const fetchHistory = async () => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      setHistoryLoaded(true);
      return;
    }

    try {
      const { data } = await supabase
        .from("logos")
        .select("*")
        .eq("user_id", session.user.id)
        .eq("quality", "zimage")
        .order("created_at", { ascending: false });

      if (data && data.length > 0) {
        const groupOrder: string[] = [];
        const grouped = data.reduce((acc: any, logo: any) => {
          const groupId = logo.group_id || logo.id;
          if (!acc[groupId]) {
            groupOrder.push(groupId);
            acc[groupId] = {
              id: groupId,
              prompt: logo.prompt,
              style: logo.style,
              isGenerating: false,
              createdAt: logo.created_at,
              images: [],
            };
          }
          acc[groupId].images.push({
            id: logo.id,
            imageUrl: logo.image_url,
            isConverting: false,
            isRemovingBg: false,
          });
          return acc;
        }, {});

        const historyArray = groupOrder.map((gid) => grouped[gid]);
        setHistory(historyArray);
      }
    } catch (err) {
      console.error("Failed to fetch history:", err);
    } finally {
      setHistoryLoaded(true);
    }
  };

  const patchImage = (groupId: string, imageUrl: string, patch: Partial<IconImage>) =>
    setHistory((prev) =>
      prev.map((item) =>
        item.id === groupId ? { ...item, images: item.images.map((img) => (img.imageUrl === imageUrl ? { ...img, ...patch } : img)) } : item,
      ),
    );

  const generateMutation = useMutation({
    mutationFn: async (data: { description: string; style: string; groupId: string }) => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;

      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/generate-icons", {
        method: "POST",
        headers,
        body: JSON.stringify(data),
      });

      if (!res.ok) {
        const text = await res.text();
        let errorMsg = text;
        try {
          const json = JSON.parse(text);
          if (json.error) errorMsg = json.error;
        } catch (e) {}
        throw new Error(errorMsg || "Generation failed");
      }

      return await res.json();
    },
    onSuccess: async (data, variables) => {
      let insertedImages: { imageUrl: string; id?: string }[] = data.imageUrls.map((url: string) => ({ imageUrl: url }));

      // Save to Supabase
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session) {
          const insertPromises = data.imageUrls.map(async (imageUrl: string) => {
            const { data: logoData } = await supabase
              .from("logos")
              .insert({
                user_id: session.user.id,
                prompt: variables.description,
                style: variables.style,
                quality: "zimage",
                image_url: await persistLogoImage(imageUrl, session.user.id),
                group_id: variables.groupId,
              })
              .select()
              .single();

            return {
              imageUrl,
              id: logoData?.id,
            };
          });

          insertedImages = await Promise.all(insertPromises);
        }
      } catch (err) {
        console.error("Failed to save to history:", err);
      }

      setHistory((prev) => prev.map((item) => (item.id === variables.groupId ? { ...item, isGenerating: false, images: insertedImages } : item)));
      setStatus(`${insertedImages.length} new ${nounPlural} are ready.`);
      refreshCredits();
    },
    onError: (error: Error, variables) => {
      setHistory((prev) => prev.filter((item) => item.id !== variables.groupId));
      setStatus(`The ${nounPlural} couldn't be generated.`);
      toast({
        title: `The ${nounPlural} couldn't be generated`,
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const convertMutation = useMutation({
    mutationFn: async ({ imageUrl, logoId, style }: { imageUrl: string; logoId?: string; groupId: string; style: string }) => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;

      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const isColor = style === "Color" || style === "Flat" || style === "Sticker";

      const res = await fetch("/api/convert-to-svg", {
        method: "POST",
        headers,
        body: JSON.stringify({
          imageUrl,
          logoId,
          paletteSize: isColor ? 16 : 8,
          detailLevel: "high",
          removeBackground: true,
          cleanSlivers: !isColor,
          colorMode: isColor ? "color" : "binary",
          sliverManagement: isColor ? "remove" : "color",
        }),
      });

      if (!res.ok) {
        const text = await res.text();
        let errorMsg = text;
        try {
          const json = JSON.parse(text);
          if (json.error) errorMsg = json.error;
        } catch (e) {}
        throw new Error(errorMsg || "Conversion failed");
      }

      return await res.json();
    },
    onSuccess: async (data, variables) => {
      patchImage(variables.groupId, variables.imageUrl, { isConverting: false });

      // Trigger Download
      const svgContent = data.svgCode || data.svg || data.result;
      if (svgContent) {
        const blob = new Blob([svgContent], { type: "image/svg+xml" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${noun}-${Date.now()}.svg`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);

        setStatus(`Your SVG ${noun} downloaded.`);
        toast({
          title: "SVG downloaded",
          description: `Your vector ${noun} is ready to use.`,
        });

        // Update Supabase record
        if (variables.logoId) {
          try {
            await supabase.from("logos").update({ svg_code: svgContent }).eq("id", variables.logoId);
          } catch (err) {
            console.error("Failed to update history with SVG:", err);
          }
        }
      } else {
        setStatus("The SVG download failed.");
        toast({
          title: "The download failed",
          description: "No SVG came back. Try again in a moment.",
          variant: "destructive",
        });
      }

      refreshCredits();
    },
    onError: (error: Error, variables) => {
      patchImage(variables.groupId, variables.imageUrl, { isConverting: false });
      setStatus("Tracing to SVG failed.");
      toast({
        title: "Tracing to SVG failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const removeBgMutation = useMutation({
    mutationFn: async ({ imageUrl, logoId }: { imageUrl: string; groupId: string; logoId?: string }) => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;

      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch("/api/remove-background", {
        method: "POST",
        headers,
        body: JSON.stringify({
          imageUrl,
          deductCredit: true,
          logoId,
        }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.error || "Background removal failed");
      }

      return await res.json();
    },
    onSuccess: (data, variables) => {
      const newImageUrl = data.imageUrl || data.png || data.result;

      setHistory((prev) =>
        prev.map((item) =>
          item.id === variables.groupId
            ? {
                ...item,
                images: item.images.map((img) =>
                  img.imageUrl === variables.imageUrl ? { ...img, isRemovingBg: false, imageUrl: newImageUrl || img.imageUrl } : img,
                ),
              }
            : item,
        ),
      );
      // Keep the open preview pointed at the same picture after its URL changes.
      setSelectedImageDialog((d) =>
        d && d.groupId === variables.groupId && d.image.imageUrl === variables.imageUrl && newImageUrl
          ? { ...d, image: { ...d.image, imageUrl: newImageUrl } }
          : d,
      );

      // Trigger Download
      if (newImageUrl) {
        const link = document.createElement("a");
        link.href = newImageUrl;
        link.download = `${noun}-transparent-${Date.now()}.png`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }

      setStatus(`Your transparent PNG ${noun} downloaded.`);
      toast({
        title: "PNG downloaded",
        description: "The background is transparent.",
      });

      refreshCredits();
    },
    onError: (error: Error, variables) => {
      patchImage(variables.groupId, variables.imageUrl, { isRemovingBg: false });
      setStatus("Making the PNG failed.");
      toast({
        title: "The PNG couldn't be made",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const deleteHistoryMutation = useMutation({
    mutationFn: async (groupId: string) => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;

      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;

      const res = await fetch(`/api/history/${groupId}`, {
        method: "DELETE",
        headers,
      });

      if (!res.ok) {
        throw new Error("Failed to delete history");
      }

      return await res.json();
    },
    onSuccess: (_, groupId) => {
      setHistory((prev) => prev.filter((item) => item.id !== groupId));
      setStatus("The set was deleted.");
      toast({
        title: "Deleted",
        description: "The set was removed from your history.",
      });
    },
    onError: (error) => {
      toast({
        title: "Couldn't delete the set",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const goSignIn = (resume = false) => {
    toast({
      title: "Sign in to continue",
      description: resume
        ? `Your description is saved and your ${nounPlural} start as soon as you're in. New accounts get 10 free credits.`
        : "New accounts get 10 free credits.",
    });
    rememberResume(config.returnTo, resume);
    setLocation(`/auth?returnTo=${config.returnTo}`);
  };

  const handleGenerate = async () => {
    if (prompt.trim().length < 3) {
      toast({
        title: `Describe the ${noun} first`,
        description: "A few words is enough, like a paper plane or a leaf in a circle.",
      });
      document.getElementById(`${id}-prompt`)?.focus();
      return;
    }

    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      goSignIn(true);
      return;
    }

    clearDraft(draftKey);
    const groupId = crypto.randomUUID();

    setHistory((prev) => [
      {
        id: groupId,
        prompt,
        style: selectedStyle,
        isGenerating: true,
        createdAt: new Date().toISOString(),
        images: [],
      },
      ...prev,
    ]);

    generateMutation.mutate({ description: prompt, style: selectedStyle, groupId });
    setPrompt("");
    setStatus(`Drawing 4 ${nounPlural}. This usually takes 10 to 20 seconds.`);
    requestAnimationFrame(() => document.getElementById(`${id}-feed`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };

  // Runs after the render that holds the restored prompt.
  useEffect(() => {
    if (!resumeGenerate) return;
    setResumeGenerate(false);
    handleGenerate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeGenerate]);

  const handleConvert = async (image: IconImage, groupId: string, style: string) => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      goSignIn();
      return;
    }

    patchImage(groupId, image.imageUrl, { isConverting: true });
    setStatus(`Tracing your ${noun} to SVG.`);
    convertMutation.mutate({ imageUrl: image.imageUrl, logoId: image.id, groupId, style });
  };

  const handleRemoveBg = async (image: IconImage, groupId: string) => {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      goSignIn();
      return;
    }

    patchImage(groupId, image.imageUrl, { isRemovingBg: true });
    setStatus("Removing the background for your PNG.");
    removeBgMutation.mutate({ imageUrl: image.imageUrl, groupId, logoId: image.id });
  };

  const handleDeleteHistory = (groupId: string) => {
    deleteHistoryMutation.mutate(groupId);
  };

  // Arrow keys move through the style radio group, as native radios do.
  const onStyleKeys = (e: React.KeyboardEvent) => {
    const i = STYLES.indexOf(selectedStyle);
    let n = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") n = (i + 1) % STYLES.length;
    if (e.key === "ArrowLeft" || e.key === "ArrowUp") n = (i - 1 + STYLES.length) % STYLES.length;
    if (n < 0) return;
    e.preventDefault();
    setSelectedStyle(STYLES[n]);
    (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("[role=radio]")[n]?.focus();
  };

  const showFeed = history.length > 0;
  const showEmpty = (ready || fixture === "feed") && historyLoaded && !showFeed;

  return (
    <MotionConfig reducedMotion="user">
      {config.head}

      {/* hero */}
      <section className="shell pt-10 md:pt-16" aria-labelledby={`${id}-title`}>
        <div className="grid-12 items-end gap-y-6">
          <div className="col-span-12 lg:col-span-8">
            <h1 id={`${id}-title`} className="t-xl">
              {config.title}
            </h1>
            <p className="t-m mt-5 max-w-[46ch] muted">{config.intro}</p>
          </div>
          {config.aside && <div className="col-span-12 lg:col-span-4">{config.aside}</div>}
        </div>
      </section>

      {/* composer */}
      <section ref={composerRef} className="shell mt-10 scroll-mt-20 md:mt-14" aria-label={`${cap(noun)} generator`}>
        <p className="sr-only" role="status" aria-live="polite">
          {status}
        </p>
        <div className="artboard-label">
          <b>Artboard 1</b> · Describe
        </div>
        <form
          className="artboard"
          aria-label={`Create ${nounPlural}`}
          onSubmit={(e) => {
            e.preventDefault();
            handleGenerate();
          }}
        >
          <div className="p-5 sm:p-7 md:p-9">
            <label htmlFor={`${id}-prompt`} className="t-m block font-bold tracking-[-0.015em]">
              What {noun} do you need?
            </label>
            <input
              ref={promptRef}
              id={`${id}-prompt`}
              type="text"
              className="field field-xl mt-3"
              placeholder={config.placeholder}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              autoComplete="off"
              enterKeyHint="go"
              aria-describedby={`${id}-ideas`}
            />
            <div id={`${id}-ideas`} className="mt-3 flex flex-wrap items-center gap-2">
              <span className="field-hint mr-1">Need a start?</span>
              {config.examples.map((ex) => (
                <button key={ex} type="button" className="chip min-h-10" onClick={() => setPrompt(ex)}>
                  {ex}
                </button>
              ))}
            </div>
          </div>

          <div className="border-t border-[color:var(--hair)] p-5 sm:p-7 md:px-9">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="field-label mb-0" id={`${id}-style`}>
                Style
              </span>
              <p className="t-meta" aria-live="polite">
                <b className="font-medium text-ink">{selectedStyle}</b> · {STYLE_NOTES[selectedStyle]}
              </p>
            </div>
            <div role="radiogroup" aria-labelledby={`${id}-style`} className="mt-3 flex flex-wrap gap-2" onKeyDown={onStyleKeys}>
              {STYLES.map((s) => {
                const on = selectedStyle === s;
                return (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    tabIndex={on ? 0 : -1}
                    className="chip min-h-10 px-4 text-sm"
                    onClick={() => setSelectedStyle(s)}
                  >
                    {s}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-4 rounded-b-[4px] border-t border-[color:var(--hair)] bg-[#f7f7f4] p-5 sm:p-7 md:flex-row md:items-center md:justify-between md:px-9">
            <p className="t-meta max-w-[52ch]">
              {user ? (
                <>
                  <span className="t-data text-ink">{credits ?? "…"}</span> {credits === 1 ? "credit" : "credits"} left. Generating is free. Each PNG or SVG
                  download is 1 credit.
                </>
              ) : (
                <>Generating is free once you sign in. Each PNG or SVG download is 1 credit, and new accounts get 10.</>
              )}
            </p>
            <button type="submit" className="btn btn-primary btn-lg w-full shrink-0 md:w-auto" disabled={generateMutation.isPending}>
              {generateMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              <span>Generate 4 {nounPlural}</span>
              <span className="t-data opacity-70">· free</span>
              <ArrowRight className="btn-arrow h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </form>
      </section>

      {/* feed */}
      {showFeed && (
        <section id={`${id}-feed`} className="shell mt-16 scroll-mt-24 md:mt-24" aria-labelledby={`${id}-feed-title`}>
          <div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
            <h2 id={`${id}-feed-title`} className="t-l">
              Your {nounPlural}
            </h2>
            <p className="t-meta">Choose a picture to see it large. Downloading the same file again is free.</p>
          </div>

          <ol className="space-y-14 md:space-y-16">
            <AnimatePresence initial={false}>
              {history.map((item) => (
                <motion.li
                  key={item.id}
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.6, ease: [0.19, 1, 0.22, 1] }}
                >
                  <article aria-labelledby={`${id}-g-${item.id}`} aria-busy={item.isGenerating || undefined}>
                    <header className="flex flex-col gap-3 border-b border-[color:var(--hair)] pb-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0">
                        <h3 id={`${id}-g-${item.id}`} className="t-m break-words font-bold tracking-[-0.015em]">
                          {item.prompt}
                        </h3>
                        <p className="mt-2 flex flex-wrap items-center gap-2">
                          <span className="tag tag-light">{item.style}</span>
                          <time className="t-data muted" dateTime={item.createdAt}>
                            {formatDate(item.createdAt)}
                          </time>
                        </p>
                      </div>
                      <AlertDialog>
                        <AlertDialogTrigger asChild>
                          <button
                            type="button"
                            className="btn-quiet -ml-2.5 shrink-0 self-start text-[color:var(--muted-ink)] sm:ml-0"
                            disabled={item.isGenerating || deleteHistoryMutation.isPending}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete
                            <span className="sr-only"> the set “{item.prompt}”</span>
                          </button>
                        </AlertDialogTrigger>
                        <AlertDialogContent className="rounded-[4px] border-[color:var(--hair)] bg-board">
                          <AlertDialogHeader>
                            <AlertDialogTitle className="t-m font-bold tracking-[-0.015em]">Delete this set?</AlertDialogTitle>
                            <AlertDialogDescription className="text-[0.9375rem] text-[color:var(--muted-ink)]">
                              The {nounPlural} for “{item.prompt}” will be removed from your history for good. This can't be undone.
                            </AlertDialogDescription>
                          </AlertDialogHeader>
                          <AlertDialogFooter className="gap-2 sm:gap-0">
                            <AlertDialogCancel className="min-h-11">Keep them</AlertDialogCancel>
                            <AlertDialogAction
                              onClick={() => handleDeleteHistory(item.id)}
                              className="min-h-11 bg-[color:var(--danger)] text-white hover:bg-[#b02316]"
                            >
                              Delete {nounPlural}
                            </AlertDialogAction>
                          </AlertDialogFooter>
                        </AlertDialogContent>
                      </AlertDialog>
                    </header>

                    {item.isGenerating ? (
                      <>
                        <ul className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-6" aria-hidden="true">
                          {[0, 1, 2, 3].map((i) => (
                            <li key={i} className="curtain aspect-square overflow-hidden rounded-[4px] p-[14%]">
                              <TraceScan className="w-full opacity-90" />
                            </li>
                          ))}
                        </ul>
                        <p className="t-meta mt-4 flex items-center gap-2">
                          <span className="anchor-sq animate-pulse" aria-hidden="true" />
                          Drawing 4 {nounPlural}. Usually 10 to 20 seconds.
                        </p>
                      </>
                    ) : (
                      <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-4 md:gap-x-6">
                        {item.images.map((img, i) => {
                          const busy = img.isConverting || img.isRemovingBg;
                          return (
                            <li key={img.id ?? `${img.imageUrl}-${i}`} className="min-w-0">
                              <button
                                type="button"
                                className="selectable block w-full rounded-[4px]"
                                onClick={() => setSelectedImageDialog({ image: img, groupId: item.id })}
                                aria-label={`Preview ${noun} ${i + 1}`}
                              >
                                <span className="artboard checker relative block aspect-square overflow-hidden">
                                  <img src={img.imageUrl} alt={`Generated ${noun} ${i + 1}: ${item.prompt}`} loading="lazy" className="h-full w-full object-contain p-[10%]" />
                                  {busy && (
                                    <span className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-white/90 px-3 py-2 t-meta text-ink">
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                      {img.isConverting ? "Tracing to SVG" : "Removing background"}
                                    </span>
                                  )}
                                </span>
                              </button>
                              <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                                <button
                                  type="button"
                                  className="btn btn-sm min-h-10 gap-1.5 px-2"
                                  disabled={img.isRemovingBg}
                                  onClick={() => handleRemoveBg(img, item.id)}
                                  aria-label={`Download ${noun} ${i + 1} as a transparent PNG, 1 credit`}
                                >
                                  {img.isRemovingBg ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
                                  <span>PNG</span>
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm min-h-10 gap-1.5 px-2"
                                  disabled={img.isConverting}
                                  onClick={() => handleConvert(img, item.id, item.style)}
                                  aria-label={`Download ${noun} ${i + 1} as an SVG, 1 credit`}
                                >
                                  {img.isConverting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <PenTool className="h-4 w-4" aria-hidden="true" />}
                                  <span>SVG</span>
                                </button>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </article>
                </motion.li>
              ))}
            </AnimatePresence>
          </ol>
        </section>
      )}

      {/* empty state: what happens, in three steps */}
      {showEmpty && !config.landing && (
        <section className="shell mt-16 md:mt-24" aria-labelledby={`${id}-how`}>
          <div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <h2 id={`${id}-how`} className="t-l">
              {user ? `Your ${nounPlural} will appear here` : `How the ${noun} generator works`}
            </h2>
            {!user && (
              <Link href={`/auth?returnTo=${config.returnTo}`} className="ilink t-ui">
                Sign in to start
              </Link>
            )}
          </div>
          <ol className="grid gap-6 md:grid-cols-3">
            <HowStep n={1} title="Describe it" text={`A few words is enough. Name the thing the ${noun} should show and pick a style.`}>
              <span className="field field-xl pointer-events-none block truncate text-[1.0625rem]" aria-hidden="true">
                {config.examples[0]}
                <span className="ml-0.5 inline-block h-[1.1em] w-px translate-y-[0.2em] bg-[color:var(--anchor)]" />
              </span>
            </HowStep>
            <HowStep n={2} title="Pick from four" text={`You get four takes on your idea in about 15 seconds. Generating ${nounPlural} is free.`}>
              <span className="grid grid-cols-4 gap-3 px-1" aria-hidden="true">
                {["minimalist", "geometric", "playful", "emblem"].map((s, i) => (
                  <span key={s} className="selectable block rounded-[4px]" data-selected={i === 1 ? "true" : undefined}>
                    <span className="artboard checker block aspect-square overflow-hidden">
                      <img src={`/styles/thumbs/${s}.webp?v=${ART_V}`} alt="" loading="lazy" className="h-full w-full object-cover" />
                    </span>
                  </span>
                ))}
              </span>
            </HowStep>
            <HowStep n={3} title="Download SVG or PNG" text="We trace your pick into clean vector paths, or cut it out as a transparent PNG. 1 credit each.">
              <span className="flex gap-2" aria-hidden="true">
                <span className="tag tag-anchor">SVG · paths</span>
                <span className="tag tag-light">PNG · transparent</span>
              </span>
            </HowStep>
          </ol>
          {!user && (
            <div className="mt-8">
              <Link href={`/auth?returnTo=${config.returnTo}`} className="btn btn-primary w-full sm:w-auto">
                <span>Sign in and get 10 free credits</span>
                <ArrowRight className="btn-arrow h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
          )}
        </section>
      )}

      {/* large preview */}
      <Dialog open={!!selectedImageDialog} onOpenChange={(open) => !open && setSelectedImageDialog(null)}>
        <DialogContent className="max-h-[92svh] w-[calc(100%-2rem)] max-w-3xl gap-0 overflow-y-auto rounded-[4px] border-[color:var(--hair)] bg-board p-0">
          {selectedImageDialog &&
            (() => {
              const currentGroup = history.find((h) => h.id === selectedImageDialog.groupId);
              const currentImage =
                currentGroup?.images.find(
                  (img) => (img.id && img.id === selectedImageDialog.image.id) || img.imageUrl === selectedImageDialog.image.imageUrl,
                ) || selectedImageDialog.image;

              return (
                <>
                  <DialogHeader className="border-b border-[color:var(--hair)] p-5 pr-12 text-left sm:p-6 sm:pr-14">
                    <DialogTitle className="t-m font-bold tracking-[-0.015em]">{cap(noun)} preview</DialogTitle>
                    <DialogDescription className="t-meta line-clamp-2">
                      {currentGroup?.prompt}
                      {currentGroup?.style ? ` · ${currentGroup.style}` : ""}
                    </DialogDescription>
                  </DialogHeader>

                  <div className="checker flex aspect-square items-center justify-center p-8 md:aspect-[16/10]">
                    <img src={currentImage.imageUrl} className="max-h-[56svh] max-w-full object-contain" alt={`Large preview: ${currentGroup?.prompt ?? noun}`} />
                  </div>

                  <div className="flex flex-col-reverse gap-2 border-t border-[color:var(--hair)] p-5 sm:flex-row sm:items-center sm:justify-end sm:p-6">
                    <button
                      type="button"
                      className="btn w-full sm:w-auto"
                      disabled={currentImage.isRemovingBg}
                      onClick={() => handleRemoveBg(currentImage, selectedImageDialog.groupId)}
                    >
                      {currentImage.isRemovingBg ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Download className="h-4 w-4" aria-hidden="true" />}
                      <span>{currentImage.isRemovingBg ? "Removing background…" : "Download PNG"}</span>
                      {!currentImage.isRemovingBg && <span className="t-data opacity-70">· 1 credit</span>}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary w-full sm:w-auto"
                      disabled={currentImage.isConverting}
                      onClick={() => handleConvert(currentImage, selectedImageDialog.groupId, currentGroup?.style || "Color")}
                    >
                      {currentImage.isConverting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <PenTool className="h-4 w-4" aria-hidden="true" />}
                      <span>{currentImage.isConverting ? "Tracing…" : "Download SVG"}</span>
                      {!currentImage.isConverting && <span className="t-data opacity-70">· 1 credit</span>}
                    </button>
                  </div>
                </>
              );
            })()}
        </DialogContent>
      </Dialog>

      {config.landing?.(studio)}
      {config.seo}
    </MotionConfig>
  );
}

function HowStep({ n, title, text, children }: { n: number; title: string; text: string; children: ReactNode }) {
  return (
    <li className="artboard flex flex-col gap-5 p-5 sm:p-7">
      <span className="flex h-7 w-7 items-center justify-center rounded-full border border-[color:var(--anchor)] t-data text-[color:var(--anchor)]" aria-hidden="true">
        {n}
      </span>
      <div className="min-h-[56px]">{children}</div>
      <div>
        <h3 className="text-[1.0625rem] font-bold tracking-[-0.01em]">
          <span className="sr-only">Step {n}: </span>
          {title}
        </h3>
        <p className="t-meta mt-1.5">{text}</p>
      </div>
    </li>
  );
}
