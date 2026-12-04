import { lazy, Suspense, useState, useEffect, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocation, Link } from "wouter";
import { Helmet } from "react-helmet-async";
import { PAGE_HEAD } from "@shared/route-meta";
import { Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { type LogoStyle, type QualityOption } from "@shared/schema";
import { supabase } from "@/lib/supabase";
import { persistLogoImage } from "@/lib/logo-images";
import { refreshCredits, useAccount } from "@/lib/account";
import { clearDraft, loadDraft, rememberResume, saveDraft, takeResumeRun } from "@/lib/resume";
import { PublicGallery } from "@/components/public-gallery";
import { HistoryList } from "@/components/history-list";
import { HOME_FAQ, HomeSEOContent } from "@/components/home-seo-content";
import { TraceSpecimen } from "@/components/trace";
import { MARK_HOLE, MARK_PATH } from "@/components/brand-mark";
import { Composer, ConverterNudge } from "@/components/home/composer";
import { GeneratingStage } from "@/components/home/generating-stage";
import { ResultStudio, type SvgOptions, type Version } from "@/components/home/result-studio";

const SvgEditor = lazy(() => import("@/components/svg-editor").then((m) => ({ default: m.SvgEditor })));

// Helper to download image
const downloadImage = async (url: string, filename: string) => {
  try {
    const response = await fetch(url);
    const blob = await response.blob();
    const blobUrl = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = blobUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.URL.revokeObjectURL(blobUrl);
  } catch (error) {
    console.error("Download failed:", error);
  }
};

const svgToPng = (svgString: string): Promise<string> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const blob = new Blob([svgString], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    
    img.onload = () => {
      let imgW = img.width;
      let imgH = img.height;

      // Fallback if image dimensions are missing (common with SVG blobs)
      if (!imgW || !imgH) {
         const parser = new DOMParser();
         const doc = parser.parseFromString(svgString, "image/svg+xml");
         const svgEl = doc.documentElement;
         const wAttr = svgEl.getAttribute("width");
         const hAttr = svgEl.getAttribute("height");
         const vb = svgEl.getAttribute("viewBox");
         
         if (wAttr) imgW = parseFloat(wAttr);
         if (hAttr) imgH = parseFloat(hAttr);
         
         if ((!imgW || !imgH) && vb) {
             const parts = vb.split(/[\s,]+/).map(parseFloat);
             if (parts.length === 4) {
                 imgW = parts[2];
                 imgH = parts[3];
             }
         }
      }
      
      // Default fallback
      if (!imgW || !imgH) {
          imgW = 800;
          imgH = 800;
      }

      // Render the paths at print size: the long side is at least 2048 px, so the PNG is sharp.
      const scale = Math.max(1, 2048 / Math.max(imgW, imgH));
      const outW = Math.round(imgW * scale);
      const outH = Math.round(imgH * scale);
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
          ctx.drawImage(img, 0, 0, outW, outH);
          const pngUrl = canvas.toDataURL('image/png');
          resolve(pngUrl);
      } else {
          reject(new Error("Canvas context not available"));
      }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Failed to load SVG image"));
    }
    img.src = url;
  });
};

const removeSvgBackground = (svgString: string): string => {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgString, "image/svg+xml");
  const svg = doc.documentElement as unknown as SVGSVGElement;
  
  // Parse viewBox manually
  const viewBoxAttr = svg.getAttribute("viewBox");
  let width = 512;
  let height = 512;
  
  if (viewBoxAttr) {
      const parts = viewBoxAttr.split(/[\s,]+/).map(parseFloat);
      if (parts.length === 4) {
          width = parts[2];
          height = parts[3];
      }
  }

  const children = Array.from(svg.children);
  
  // Look at the first few elements
  for (let i = 0; i < Math.min(children.length, 3); i++) {
    const el = children[i] as SVGElement;
    if (['rect', 'path'].includes(el.tagName)) {
       const fill = el.getAttribute('fill')?.toLowerCase();
       // Check if white or very light
       if (fill && (fill === '#ffffff' || fill === 'white' || fill === 'rgb(255, 255, 255)' || fill === '#fff')) {
          if (el.tagName === 'rect') {
             const elWidth = el.getAttribute('width');
             // If it covers most of the viewbox or is 100%
             if (elWidth === '100%' || (parseFloat(elWidth || '0') >= width * 0.9)) {
                el.remove();
                i--;
             }
          } 
          else if (el.tagName === 'path' && i === 0) {
              // Heuristic: if it's the very first element and white, remove it
              el.remove();
              i--;
          }
       }
    }
  }
  
  return new XMLSerializer().serializeToString(svg);
};

const hasWhiteBackground = (svgString: string): boolean => {
  const parser = new DOMParser();
  const doc = parser.parseFromString(svgString, "image/svg+xml");
  const svg = doc.documentElement as unknown as SVGSVGElement;
  
  // Parse viewBox manually
  const viewBoxAttr = svg.getAttribute("viewBox");
  let width = 512;
  let height = 512;
  
  if (viewBoxAttr) {
      const parts = viewBoxAttr.split(/[\s,]+/).map(parseFloat);
      if (parts.length === 4) {
          width = parts[2];
          height = parts[3];
      }
  }

  const children = Array.from(svg.children);
  
  // Look at the first few elements
  for (let i = 0; i < Math.min(children.length, 3); i++) {
    const el = children[i] as SVGElement;
    if (['rect', 'path'].includes(el.tagName)) {
       const fill = el.getAttribute('fill')?.toLowerCase();
       // Check if white or very light
       if (fill && (fill === '#ffffff' || fill === 'white' || fill === 'rgb(255, 255, 255)' || fill === '#fff')) {
          if (el.tagName === 'rect') {
             const elWidth = el.getAttribute('width');
             // If it covers most of the viewbox or is 100%
             if (elWidth === '100%' || (parseFloat(elWidth || '0') >= width * 0.9)) {
                return true;
             }
          } 
          else if (el.tagName === 'path' && i === 0) {
              return true;
          }
       }
    }
  }
  return false;
};

const FIXTURES = import.meta.env.VITE_UI_FIXTURES === "1";
const DRAFT_KEY = "vv:composer-draft";
type ComposerDraft = {
  prompt: string;
  companyName: string;
  includeName: boolean;
  designSpecs: string;
  style: LogoStyle;
  quality: QualityOption;
};

export default function Home() {
  const { toast } = useToast();
  const { user } = useAccount();
  const skipPngUpdateRef = useRef(false);
  const [, setLocation] = useLocation();
  const [prompt, setPrompt] = useState("");
  const [selectedStyle, setSelectedStyle] = useState<LogoStyle>("minimalist");
  const [selectedQuality, setSelectedQuality] = useState<QualityOption>("best");
  const [view, setView] = useState<"landing" | "generating" | "result" | "loading">(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("id") ? "loading" : "landing";
  });

  const [companyName, setCompanyName] = useState("");
  const [includeName, setIncludeName] = useState(false);
  const [designSpecs, setDesignSpecs] = useState("");
  const [nameError, setNameError] = useState(false);

  const [generatedLogo, setGeneratedLogo] = useState<{ imageUrl: string; refinedPrompt: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [svgOptions, setSvgOptions] = useState<SvgOptions>({
    paletteSize: 8,
    detailLevel: "high",
    removeBackground: true,
    cleanSlivers: true,
    colorMode: "auto",
    sliverManagement: "color",
  });

  const [svgCode, setSvgCode] = useState<string | null>(null);
  // The image on screen. A trace that finishes after you moved on never lands on another logo.
  const shownImageRef = useRef<string | null>(null);
  shownImageRef.current = generatedLogo?.imageUrl ?? null;
  const [isConverting, setIsConverting] = useState(false);
  const [currentLogoId, setCurrentLogoId] = useState<string | null>(null);
  const [currentGroupId, setCurrentGroupId] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [pngPreview, setPngPreview] = useState<string | null>(null);
  const [versionHistory, setVersionHistory] = useState<Version[]>([]);

  const parseAndSetPromptState = (fullPrompt: string) => {
    let about = fullPrompt;
    let name = "";
    let include = false;
    let specs = "";

    // 1. Extract Design Specs (check for " Design Specs: " at the end)
    const specsIndex = about.lastIndexOf(" Design Specs: ");
    if (specsIndex !== -1) {
      specs = about.substring(specsIndex + " Design Specs: ".length);
      if (specs.endsWith(".")) specs = specs.slice(0, -1);
      about = about.substring(0, specsIndex);
    }

    // 2. Extract Name configuration
    // Check for explicit name
    const nameMatch = about.match(/ Company Name: "(.*)" \(Include text in logo\)\.?$/);
    if (nameMatch) {
      include = true;
      name = nameMatch[1];
      about = about.substring(0, nameMatch.index);
    } else {
      // Check for negative match (using regex to be robust against optional dots/spaces)
      const noTextMatch = about.match(/\s+\(Do not include any text in the logo\)\.?$/);
      if (noTextMatch) {
        include = false;
        about = about.substring(0, noTextMatch.index);
      }
    }

    // 3. Extract About
    // Remove "About:" prefix (case-insensitive, handles optional space)
    about = about.replace(/^About:\s*/i, "");

    // Remove trailing dot if it exists (and wasn't part of the original prompt, but we added it)
    if (about.endsWith(".")) {
      about = about.slice(0, -1);
    }

    setPrompt(about);
    setCompanyName(name);
    setIncludeName(include);
    setDesignSpecs(specs);
  };

  useEffect(() => {
    if (skipPngUpdateRef.current) {
      skipPngUpdateRef.current = false;
      return;
    }
    setPngPreview(null);
    if (svgCode) {
      svgToPng(svgCode).then(setPngPreview).catch(console.error);
    }
  }, [svgCode]);

  // Keep the composer draft across the sign-in round trip (Google, or the email link in a new tab).
  const draftRestored = useRef(false);
  const [resumeGenerate, setResumeGenerate] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("id")) {
      draftRestored.current = true;
      return;
    }
    const d = loadDraft<ComposerDraft>(DRAFT_KEY);
    if (d) {
      setPrompt(d.prompt || "");
      setCompanyName(d.companyName || "");
      setIncludeName(!!d.includeName);
      setDesignSpecs(d.designSpecs || "");
      if (d.style) setSelectedStyle(d.style);
      if (d.quality) setSelectedQuality(d.quality);
    }
    draftRestored.current = true;
    // They clicked Generate, then signed in: generate now instead of making them click again.
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session && takeResumeRun("/") && d?.prompt?.trim()) setResumeGenerate(true);
    });
  }, []);
  useEffect(() => {
    if (view !== "landing" || !draftRestored.current) return;
    saveDraft<ComposerDraft>(DRAFT_KEY, {
      prompt,
      companyName,
      includeName,
      designSpecs,
      style: selectedStyle,
      quality: selectedQuality,
    });
  }, [prompt, companyName, includeName, designSpecs, selectedStyle, selectedQuality, view]);

  useEffect(() => {
    if (nameError && companyName.trim()) setNameError(false);
  }, [companyName, nameError]);

  // Load from URL ID
  useEffect(() => {
    const handleLocationChange = () => {
      const params = new URLSearchParams(window.location.search);
      const id = params.get("id");
      if (id) {
        if (currentLogoId !== id) {
          setView("loading");
        }

        const fetchLogo = async () => {
          const { data, error } = await supabase.from("logos").select("*").eq("id", id).single();

          if (error) {
            console.error("Error fetching logo:", error);
            toast({ title: "Couldn't open that logo", description: "It may have been deleted, or you may need to sign in.", variant: "destructive" });
            setView("landing");
          } else if (data) {
            setGeneratedLogo({ imageUrl: data.image_url, refinedPrompt: data.prompt });
            parseAndSetPromptState(data.prompt);
            setSelectedStyle(data.style as any);
            setSelectedQuality((data.quality as QualityOption) || "best");
            setSvgCode(data.svg_code);
            setCurrentLogoId(data.id);
            if (data.group_id) {
              setCurrentGroupId(data.group_id);
              const { data: siblings } = await supabase
                .from("logos")
                .select("*")
                .eq("group_id", data.group_id)
                .order("created_at", { ascending: true });

              if (siblings) {
                setVersionHistory(
                  siblings.map((s) => ({
                    imageUrl: s.image_url,
                    prompt: s.prompt,
                    style: s.style as LogoStyle,
                    quality: s.quality as QualityOption,
                    svgCode: s.svg_code,
                    id: s.id,
                  })),
                );
              }
            }
            setView("result");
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
      if (!args[2]?.toString().includes("?id=")) {
        handleLocationChange();
      }
    };

    return () => {
      window.removeEventListener("popstate", handleLocationChange);
      window.history.pushState = originalPushState;
      window.history.replaceState = originalReplaceState;
    };
  }, []);

  // QA fixtures: only in builds made with VITE_UI_FIXTURES=1.
  useEffect(() => {
    if (!FIXTURES) return;
    const f = new URLSearchParams(window.location.search).get("fixture");
    if (!f) return;
    const about = "A small-batch coffee roaster in Portland that delivers by bike";
    if (f === "generating") {
      setPrompt(about);
      setView("generating");
      setProgress(48);
      return;
    }
    if (f.startsWith("result")) {
      makeFixtureRaster().then((raster) => {
        const svg = f === "result-svg" ? FIXTURE_SVG : null;
        setPrompt(about);
        setSelectedStyle("minimalist");
        setGeneratedLogo({ imageUrl: raster, refinedPrompt: about });
        setSvgCode(svg);
        setCurrentLogoId("fixture");
        setVersionHistory([
          { imageUrl: raster, prompt: about, style: "minimalist", svgCode: svg, id: "fixture" },
          { imageUrl: "/styles/geometric.png", prompt: about, style: "geometric", id: "fixture-2" },
        ]);
        setView("result");
      });
    }
  }, []);

  // Mutations
  const generateMutation = useMutation({
    mutationFn: async (data: { description: string; style: string; quality: string }) => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };

      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }

      const res = await fetch("/api/generate-logo", {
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
      const newLogo = {
        imageUrl: data.imageUrl,
        refinedPrompt: data.refinedPrompt || variables.description,
        prompt: variables.description,
        style: variables.style as LogoStyle,
        quality: variables.quality as QualityOption,
      };

      setGeneratedLogo(newLogo);
      setVersionHistory((prev) => [...prev, newLogo]);
      setView("result");
      setProgress(100);
      refreshCredits();
      clearDraft(DRAFT_KEY);

      // Save to Supabase
      let savedId: string | null = null;
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session) {
          const insertData: any = {
            user_id: session.user.id,
            prompt: variables.description,
            style: variables.style,
            quality: variables.quality,
            image_url: await persistLogoImage(data.imageUrl, session.user.id),
          };

          if (currentGroupId) {
            insertData.group_id = currentGroupId;
          }

          const { data: logoData } = await supabase.from("logos").insert(insertData).select().single();

          if (logoData) {
            savedId = logoData.id;
            setCurrentLogoId(logoData.id);
            if (!currentGroupId && logoData.group_id) {
              setCurrentGroupId(logoData.group_id);
            }

            setVersionHistory((prev) => prev.map((item) => (item.imageUrl === data.imageUrl ? { ...item, id: logoData.id } : item)));

            window.history.pushState({}, "", `/?id=${logoData.id}`);
          }
        }
      } catch (err) {
        console.error("Failed to save to history:", err);
      }

      // Trace it straight away. The first trace of a new logo is free (the token proves it).
      setIsConverting(true);
      convertMutation.mutate({ imageUrl: data.imageUrl, logoId: savedId, traceToken: data.traceToken });
    },
    onError: (error: Error) => {
      toast({
        title: "The logo couldn't be generated",
        description: error.message,
        variant: "destructive",
      });
      setView("landing");
    },
  });

  const convertMutation = useMutation({
    mutationFn: async ({
      imageUrl,
      optionsOverride = {},
      logoId,
      traceToken,
    }: {
      imageUrl: string;
      optionsOverride?: Partial<typeof svgOptions>;
      logoId?: string | null;
      traceToken?: string;
    }) => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const token = session?.access_token;

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };

      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }

      const res = await fetch("/api/convert-to-svg", {
        method: "POST",
        headers,
        body: JSON.stringify({
          imageUrl,
          ...svgOptions,
          ...optionsOverride,
          logoId,
          traceToken,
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
    onSuccess: async (data, vars) => {
      refreshCredits();
      if (shownImageRef.current === vars.imageUrl) setSvgCode(data.svg);
      setVersionHistory((prev) => prev.map((item) => (item.imageUrl === vars.imageUrl ? { ...item, svgCode: data.svg } : item)));

      if (vars.logoId) {
        try {
          await supabase.from("logos").update({ svg_code: data.svg }).eq("id", vars.logoId);
        } catch (err) {
          console.error("Failed to update history with SVG:", err);
        }
      }
    },
    onError: (error: Error) => {
      toast({
        title: "Tracing failed",
        description: error.message,
        variant: "destructive",
      });
    },
    onSettled: () => {
      setIsConverting(false);
    },
  });

  const handleConvertToSvg = () => {
    if (generatedLogo?.imageUrl) {
      setIsConverting(true);
      convertMutation.mutate({
        imageUrl: generatedLogo.imageUrl,
        logoId: currentLogoId,
      });
    }
  };

  const handleRemoveBackground = async () => {
    if (svgCode && generatedLogo && currentLogoId) {
      try {
        const newSvg = removeSvgBackground(svgCode);

        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session) {
          const { data: currentRecord } = await supabase.from("logos").select("*").eq("id", currentLogoId).single();

          if (currentRecord) {
            const { id, created_at, ...recordData } = currentRecord;

            const { data: newLogoData } = await supabase
              .from("logos")
              .insert({
                ...recordData,
                svg_code: newSvg,
              })
              .select()
              .single();

            if (newLogoData) {
              const newHistoryItem = {
                imageUrl: newLogoData.image_url,
                refinedPrompt: newLogoData.prompt,
                prompt: newLogoData.prompt,
                style: newLogoData.style as LogoStyle,
                quality: newLogoData.quality as QualityOption,
                svgCode: newSvg,
                id: newLogoData.id,
              };

              setVersionHistory((prev) => [...prev, newHistoryItem]);
              setGeneratedLogo(newHistoryItem);
              setSvgCode(newSvg);
              setCurrentLogoId(newLogoData.id);
              window.history.pushState({}, "", `/?id=${newLogoData.id}`);

              toast({ title: "Background removed", description: "Saved as a new version." });
            }
          }
        }
      } catch (err) {
        console.error("Error removing background:", err);
        toast({ title: "Couldn't remove the background", variant: "destructive" });
      }
    }
  };

  const handleStartOver = () => {
    setPrompt("");
    setCompanyName("");
    setIncludeName(false);
    setDesignSpecs("");
    setVersionHistory([]);
    setGeneratedLogo(null);
    setSvgCode(null);
    setCurrentGroupId(null);
    setCurrentLogoId(null);
    setView("landing");
    window.history.pushState({}, "", "/");
  };

  // The header logo and "Logo" nav item reset to a blank composer.
  useEffect(() => {
    const onHome = () => {
      if (window.location.pathname === "/") handleStartOver();
    };
    window.addEventListener("vv:home", onHome);
    return () => window.removeEventListener("vv:home", onHome);
  });

  const handleSubmit = async () => {
    if (!prompt.trim()) {
      toast({ title: "Describe your company first", description: "One sentence about what you do is enough." });
      document.querySelector<HTMLTextAreaElement>("form textarea")?.focus();
      return;
    }
    if ((selectedStyle === "wordmark" || selectedStyle === "lettermark") && !companyName.trim()) {
      setNameError(true);
      setIncludeName(true);
      return;
    }

    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session) {
      toast({
        title: "Sign in to generate",
        description: "Your description is saved and your logo starts as soon as you're in. New accounts get 10 free credits.",
      });
      rememberResume("/", true);
      setLocation("/auth?returnTo=/");
      return;
    }

    handleGenerate();
  };

  // Runs after the render that holds the restored draft, so handleSubmit reads the real values.
  useEffect(() => {
    if (!resumeGenerate) return;
    setResumeGenerate(false);
    toast({ title: "You're signed in", description: "Generating your logo now." });
    handleSubmit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resumeGenerate]);

  const handleGenerate = async () => {
    let fullDescription = `About: ${prompt}.`;

    const isTextBased = selectedStyle === "wordmark" || selectedStyle === "lettermark";

    if ((includeName || isTextBased) && companyName) {
      if (isTextBased) {
        fullDescription += ` Company Name: "${companyName}" (CRITICAL: This is a ${selectedStyle} logo, the text "${companyName}" MUST be the main element).`;
      } else {
        fullDescription += ` Company Name: "${companyName}" (Include text in logo).`;
      }
    } else {
      fullDescription += ` (Do not include any text in the logo).`;
    }

    if (designSpecs.trim()) {
      fullDescription += ` Design Specs: ${designSpecs}.`;
    }

    setView("generating");
    setProgress(0);
    setCurrentLogoId(null);
    setSvgCode(null);

    const interval = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 90) return prev;
        return prev + 5;
      });
    }, 500);

    generateMutation.mutate(
      { description: fullDescription, style: selectedStyle, quality: selectedQuality },
      {
        onSettled: () => clearInterval(interval),
      },
    );
  };

  useEffect(() => {
    if (view === "result" && currentLogoId) {
      window.scrollTo(0, 0);
    }
  }, [currentLogoId, view]);

  const handleRegenerateWithSettings = () => {
    setGeneratedLogo(null);
    setCurrentLogoId(null);
    setSvgCode(null);
    setView("landing");
    window.history.pushState({}, "", "/");
    window.scrollTo({ top: 0 });
  };

  const selectVersion = (version: Version) => {
    setGeneratedLogo({ imageUrl: version.imageUrl, refinedPrompt: version.prompt });
    parseAndSetPromptState(version.prompt);
    setSelectedStyle(version.style);
    setSelectedQuality(version.quality || "best");
    setSvgCode(version.svgCode || null);
    setCurrentLogoId(version.id || null);
    if (version.id) {
      window.history.pushState({}, "", `/?id=${version.id}`);
    }
  };

  const downloadSvg = () => {
    if (!svgCode) return;
    const blob = new Blob([svgCode], { type: "image/svg+xml" });
    const url = URL.createObjectURL(blob);
    downloadImage(url, `svg-logo-generator-${Date.now()}.svg`);
  };

  const downloadSvgPng = () => {
    if (!svgCode) return;
    if (pngPreview) {
      downloadImage(pngPreview, `svg-logo-generator-${Date.now()}.png`);
    } else {
      svgToPng(svgCode).then((url) => {
        downloadImage(url, `svg-logo-generator-${Date.now()}.png`);
        setPngPreview(url);
      });
    }
  };

  const copySvg = () => {
    if (!svgCode) return;
    navigator.clipboard.writeText(svgCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast({ description: "SVG code copied" });
  };

  const openFromHistory = (logo: { image_url: string; prompt: string; style: string; quality?: string; svg_code: string | null; id: string }) => {
    setGeneratedLogo({ imageUrl: logo.image_url, refinedPrompt: logo.prompt });
    parseAndSetPromptState(logo.prompt);
    setSelectedStyle(logo.style as any);
    setSelectedQuality((logo.quality as QualityOption) || "best");
    setSvgCode(logo.svg_code);
    setCurrentLogoId(logo.id);
    setView("result");
    window.history.pushState({}, "", `/?id=${logo.id}`);
  };

  return (
    <div>
      <Helmet>
        <title>{PAGE_HEAD["/"].title}</title>
        <meta name="description" content={PAGE_HEAD["/"].description} />
        <meta name="keywords" content="svg logo generator, ai logo generator, ai svg generator, ai svg vector, ai svg icon, ai favicon generator, svg favicon generator, logo maker, vector graphics, svg converter" />
        <link rel="canonical" href="https://svglogogenerator.com/" />
        <script type="application/ld+json">
          {JSON.stringify([
            {
              "@context": "https://schema.org",
              "@type": "WebApplication",
              "name": "SVG Logo Generator",
              "url": "https://svglogogenerator.com/",
              "applicationCategory": "DesignApplication",
              "operatingSystem": "Web",
              "offers": {
                "@type": "Offer",
                "price": "0",
                "priceCurrency": "USD"
              },
              "description": "Free AI SVG Logo Generator. Create professional logos, favicons, and vector icons instantly."
            },
            {
              "@context": "https://schema.org",
              "@type": "FAQPage",
              "mainEntity": HOME_FAQ.map((f) => ({
                "@type": "Question",
                "name": f.q,
                "acceptedAnswer": { "@type": "Answer", "text": f.a },
              })),
            }
          ])}
        </script>
      </Helmet>

      {view === "loading" && (
        <div className="shell flex min-h-[60vh] flex-col items-center justify-center gap-4" role="status">
          <Loader2 className="h-8 w-8 animate-spin" aria-hidden="true" />
          <p className="muted">Opening your logo…</p>
        </div>
      )}

      {view === "landing" && (
        <>
          <section
            className="shell flex h-[calc(100svh-4rem)] min-h-[560px] flex-col pb-3 pt-4 lg:min-h-[600px] lg:pb-4 lg:pt-5"
            aria-labelledby="hero-title"
          >
            <div className="mb-3 flex flex-wrap items-end justify-between gap-x-8 gap-y-1.5 lg:mb-4">
              <h1 id="hero-title" className="hero-title">
                Type a sentence. Get an SVG logo.
              </h1>
              <p className="hidden max-w-[54ch] sm:block text-[0.9375rem] leading-snug muted">
                An AI logo generator that draws your logo, then traces it into clean vector paths you can edit and scale.
              </p>
            </div>
            <Composer
              className="min-h-0 flex-1"
              prompt={prompt}
              setPrompt={setPrompt}
              companyName={companyName}
              setCompanyName={setCompanyName}
              includeName={includeName}
              setIncludeName={setIncludeName}
              designSpecs={designSpecs}
              setDesignSpecs={setDesignSpecs}
              style={selectedStyle}
              setStyle={setSelectedStyle}
              quality={selectedQuality}
              setQuality={setSelectedQuality}
              busy={generateMutation.isPending}
              nameError={nameError}
              onSubmit={handleSubmit}
            />
            <ConverterNudge className="mt-2" />
          </section>

          <section className="shell mt-24 md:mt-32" aria-labelledby="trace-title">
            <div className="grid-12 items-center gap-y-10">
              <div className="col-span-12 md:col-span-6 lg:col-span-5">
                <h2 id="trace-title" className="t-l">
                  Pixels in.
                  <br />
                  Paths out.
                </h2>
                <p className="t-m mt-6 max-w-[40ch] muted">
                  Every logo starts as pixels. We trace it into clean vector paths the moment it is drawn: an SVG that stays sharp on a
                  business card or a billboard, and that you can recolor and edit right here.
                </p>
              </div>
              <div className="col-span-12 md:col-span-5 md:col-start-8 lg:col-span-4 lg:col-start-8">
                <div className="mx-auto max-w-[420px]">
                  <TraceSpecimen />
                </div>
              </div>
            </div>
          </section>
        </>
      )}

      {view === "generating" && <GeneratingStage progress={progress} about={prompt} />}

      {view === "result" && generatedLogo && (
        <ResultStudio
          logo={generatedLogo}
          about={prompt}
          style={selectedStyle}
          quality={selectedQuality}
          svgCode={svgCode}
          logoId={currentLogoId}
          isConverting={isConverting}
          svgOptions={svgOptions}
          setSvgOptions={setSvgOptions}
          canRemoveSvgBg={!!svgCode && hasWhiteBackground(svgCode)}
          versions={versionHistory}
          onSelectVersion={selectVersion}
          onConvert={handleConvertToSvg}
          onRemoveSvgBg={handleRemoveBackground}
          onDownloadSvg={downloadSvg}
          onDownloadSvgPng={downloadSvgPng}
          onCopySvg={copySvg}
          copied={copied}
          onOpenEditor={() => setIsEditorOpen(true)}
          onRegenerate={handleGenerate}
          onRegenerateWithSettings={handleRegenerateWithSettings}
          onNew={handleStartOver}
        />
      )}

      {user && view !== "generating" && (
        <section className="shell mt-24 md:mt-32" aria-labelledby="recent-title">
          <div className="mb-8 flex items-end justify-between gap-4">
            <h2 id="recent-title" className="t-l">
              Your recent logos
            </h2>
            <Link href="/history" className="ilink t-ui">
              See all history
            </Link>
          </div>
          <HistoryList limit={3} onLogoClick={openFromHistory} />
        </section>
      )}

      <section className="mt-24 md:mt-32" aria-label="Made by other people">
        <PublicGallery />
      </section>

      {view === "landing" && <HomeSEOContent />}

      {isEditorOpen && (
        <Suspense fallback={null}>
          <SvgEditor
            open={isEditorOpen}
            onOpenChange={setIsEditorOpen}
            svgCode={svgCode || ""}
            onSave={async (newSvg, newPng) => {
              if (newPng) {
                skipPngUpdateRef.current = true;
                setPngPreview(newPng);
              }
              setSvgCode(newSvg);
              if (generatedLogo) {
                setVersionHistory((prev) => prev.map((item) => (item.imageUrl === generatedLogo.imageUrl ? { ...item, svgCode: newSvg } : item)));

                if (currentLogoId) {
                  try {
                    await supabase.from("logos").update({ svg_code: newSvg }).eq("id", currentLogoId);
                  } catch (err) {
                    console.error("Failed to update logo with edits:", err);
                  }
                }
              }
              setIsEditorOpen(false);
              toast({ title: "Changes saved" });
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

const FIXTURE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><path d="${MARK_PATH}" fill="#111113"/><circle cx="${MARK_HOLE.cx}" cy="${MARK_HOLE.cy}" r="${MARK_HOLE.r}" fill="#2340ff"/></svg>`;

/** A low-resolution raster of the specimen mark, so the fixture shows a real before/after. */
function makeFixtureRaster(): Promise<string> {
  return new Promise((resolve) => {
    const small = document.createElement("canvas");
    small.width = small.height = 96;
    const ctx = small.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 96, 96);
    ctx.scale(96 / 200, 96 / 200);
    ctx.fillStyle = "#111113";
    ctx.fill(new Path2D(MARK_PATH));
    ctx.fillStyle = "#2340ff";
    ctx.beginPath();
    ctx.arc(MARK_HOLE.cx, MARK_HOLE.cy, MARK_HOLE.r, 0, Math.PI * 2);
    ctx.fill();
    resolve(small.toDataURL("image/png"));
  });
}
