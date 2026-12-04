import type { Express } from "express";
import { createServer, type Server } from "http";
import sharp from "sharp";
import { z } from "zod";
import { optimize } from "svgo";
import { generateLogoSchema, generateIconSchema, svgOptionsSchema, detailPresets, qualityOptions } from "@shared/schema";
import { requireAuth, AuthenticatedRequest } from "./middleware/auth";
import { rateLimit } from "./middleware/rateLimit";
import { registerPrivateRoutes } from "./private_api";
import { registerPatternRoutes } from "./patternDesigner";
import { createClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "./supabase";
import { refinePrompt } from "./promptRefiner";
import { generateImages, FAL_MODELS, type FalModelId } from "./imageGen";
import Stripe from "stripe";
import { createHmac, timingSafeEqual } from "node:crypto";
import { INDEXABLE_PATHS } from "@shared/route-meta";

/**
 * A new logo is traced to SVG automatically, and that trace is free. The generate response
 * carries a token signed over (user, image), so only the image this server just drew for this
 * user gets the free trace; any other image still costs a credit.
 */
const TRACE_SECRET = process.env.TRACE_TOKEN_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const traceTokenFor = (userId: string, imageUrl: string) =>
  createHmac("sha256", TRACE_SECRET).update(`trace:${userId}:`).update(imageUrl).digest("base64url");
const validTraceToken = (userId: string, imageUrl: string, token: unknown) => {
  if (!TRACE_SECRET || typeof token !== "string") return false;
  const want = Buffer.from(traceTokenFor(userId, imageUrl));
  const got = Buffer.from(token);
  return want.length === got.length && timingSafeEqual(want, got);
};

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "", {
  // apiVersion: "2025-12-15.clover", // Removing weird version
});

const CREDIT_PACKAGES = [
  { id: "pack_basic", name: "Basic", credits: 50, price: 500 }, // $5
  { id: "pack_pro", name: "Pro", credits: 110, price: 1000 }, // $10 (10% extra)
  { id: "pack_ultra", name: "Ultra", credits: 250, price: 2000 }, // $20 (25% extra)
  { id: "pack_mega", name: "Mega", credits: 750, price: 5000 }, // $50 (50% extra)
  { id: "pack_promo_30", name: "30 Credits Promo", credits: 30, price: 3000 }, // $30 (Hidden promo package)
];


const stylePromptMap: Record<string, string> = {
  minimalist: "minimalist logo design, vector art, flat design, simple shapes, clean lines, negative space, less is more, monochromatic or limited color palette, professional, sleek",
  vintage: "vintage logo design, retro aesthetic, distressed texture, classic typography, badge style, ornamental details, nostalgic feel, old-school, hand-drawn elements, muted colors",
  modern: "modern logo design, contemporary style, bold typography, abstract shapes, gradients, vibrant colors, innovative, future-forward, sleek, dynamic composition",
  playful: "playful logo design, mascot character, rounded soft shapes, bright vivid colors, friendly, approachable, fun, cartoon style, energetic, whimsical",
  elegant: "elegant logo design, luxury brand identity, serif typography, fine lines, gold or metallic accents, sophisticated, refined, minimalism, high-end, premium feel",
  tech: "tech logo design, futuristic, digital, circuit board patterns, neon glow, cyber aesthetic, geometric nodes, data visualization elements, modern sans-serif fonts, innovative",
  organic: "organic logo design, nature-inspired, fluid lines, botanical elements, earth tones, hand-drawn style, eco-friendly, sustainable, soft curves, natural aesthetic",
  geometric: "geometric logo design, mathematical precision, symmetry, polygons, sacred geometry, tessellations, bold lines, structured, abstract, architectural",
  wordmark: "wordmark logo design, custom typography, focus on text, creative font manipulation, negative space in letters, bold lettering, clean and legible, brand name as logo",
  lettermark: "lettermark logo design, monogram, initials, typographic symbol, interwoven letters, creative glyphs, bold initials, minimalist text, distinctive character design",
  mascot: "mascot logo design, character illustration, brand ambassador, friendly face, expressive, vector illustration, bold outlines, personality-driven, iconic character",
  emblem: "emblem logo design, badge style, shield or crest, text inside shape, traditional, authoritative, academic, seal, sticker style, unified composition",
  abstract: "abstract logo design, conceptual symbol, non-literal representation, artistic interpretation, unique shape, metaphoric, creative geometry, modern art style",
  pictorial: "pictorial mark logo, literal icon, recognized object, stylized illustration, symbolic representation, visual storytelling, clear silhouette, graphic symbol",
  monoline: "monoline logo design, single continuous line of uniform stroke weight, rounded line ends, no fills, line art, one color, light and precise, elegant simplicity",
  "negative-space": "negative space logo design, clever hidden second image formed by the white space inside a solid shape, optical double meaning, one or two solid colors, smart and minimal",
  bauhaus: "Bauhaus style logo design, composed only of circles, semicircles, squares and triangles, primary colors red yellow blue with black, modernist, flat geometric construction",
  "art-deco": "Art Deco logo design, symmetrical, stepped forms, sunburst rays, fan motifs, 1920s glamour, black and gold as solid flat colors, geometric elegance",
  isometric: "isometric logo design, small 3D block form in isometric projection, three flat tones per face, crisp facets, no gradients, clean and modern",
  pixel: "pixel art logo design, drawn on a small square pixel grid, large crisp square pixels, retro 8-bit game look, limited palette, no anti-aliasing",
};

/**
 * Returns a Supabase client that can act on behalf of the user if a token is provided.
 * If the server has a valid Service Role Key, supabaseAdmin can bypass RLS.
 * However, if the Service Role Key is missing/invalid (e.g. falling back to Anon key),
 * we MUST use the user's auth token to perform writes that are protected by RLS (auth.uid() = id).
 */
function getUserSupabase(token?: string) {
  if (token && process.env.SUPABASE_URL && process.env.VITE_SUPABASE_ANON_KEY) {
    return createClient(process.env.SUPABASE_URL, process.env.VITE_SUPABASE_ANON_KEY, {
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    });
  }
  return supabaseAdmin;
}

/**
 * Saved logos keep their image in Supabase Storage (logos.image_url is a
 * public URL), but the Python backend only decodes base64. Turn a
 * `logo-assets` URL back into a data URL; anything else that isn't already a
 * data URL is rejected, so this can't be used to make the server fetch
 * arbitrary hosts.
 */
async function resolveImageData(imageUrl: string): Promise<string> {
  if (imageUrl.startsWith("data:")) return imageUrl;
  const prefix = `${process.env.SUPABASE_URL}/storage/v1/object/public/logo-assets/`;
  if (!process.env.SUPABASE_URL || !imageUrl.startsWith(prefix)) {
    throw new Error("Unsupported image URL");
  }
  const res = await fetch(imageUrl);
  if (!res.ok) throw new Error(`Failed to fetch stored image: ${res.status}`);
  const type = res.headers.get("content-type") || "image/png";
  return `data:${type};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}`;
}

async function getOrCreateProfile(userId: string, email?: string, token?: string) {
  const supabase = getUserSupabase(token);
  
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .single();

  if (error && error.code === 'PGRST116') {
    console.log(`Profile not found for user ${userId}, creating one...`);
    const { data: newProfile, error: createError } = await supabase
      .from("profiles")
      .insert({
        id: userId,
        email: email || "",
        credits: 10
      })
      .select()
      .single();

    if (createError) {
      console.error("Failed to create profile:", createError);
      throw createError;
    }
    return newProfile;
  }

  if (error) {
    throw error;
  }

  return profile;
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {
  // Owner-only tracing route; a no-op unless PRIVATE_API_KEY is configured.
  registerPrivateRoutes(app);
  registerPatternRoutes(app);

  app.get("/health", async (_req, res) => {
    try {
      // Check python backend status
      const pyRes = await fetch("http://127.0.0.1:5001/health", { 
        signal: AbortSignal.timeout(2000) 
      });
      
      if (pyRes.ok) {
        res.json({ status: "ok", python: "connected" });
      } else {
        res.status(503).json({ status: "degraded", python: "error", code: pyRes.status });
      }
    } catch (e) {
      console.error("Health check failed:", e);
      res.status(503).json({ status: "degraded", python: "disconnected" });
    }
  });

  app.get("/sitemap.xml", (_req, res) => {
    const baseUrl = "https://svglogogenerator.com";
    // Every indexable route in shared/route-meta.ts; /auth, /dashboard and /history are noindex.
    const weight: Record<string, { priority: string; changefreq: string }> = {
      "/": { priority: "1.0", changefreq: "daily" },
      "/privacy": { priority: "0.3", changefreq: "yearly" },
      "/terms": { priority: "0.3", changefreq: "yearly" },
    };
    const pages = INDEXABLE_PATHS.map((url) => ({ url, ...(weight[url] ?? { priority: "0.8", changefreq: "weekly" }) }));

    const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages
  .map(
    (page) => `  <url>
    <loc>${baseUrl}${page.url}</loc>
    <changefreq>${page.changefreq}</changefreq>
    <priority>${page.priority}</priority>
  </url>`
  )
  .join("\n")}
</urlset>`;

    res.header("Content-Type", "application/xml");
    res.send(sitemap);
  });

  app.post("/api/generate-logo", requireAuth as any, rateLimit({ windowMs: 60 * 1000, max: 5, message: "Too many generation requests. Please wait a minute." }), async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.user!.id;
      const userEmail = req.user!.email;
      const token = req.headers.authorization?.replace("Bearer ", "");
      const userSupabase = getUserSupabase(token);

      const parseResult = generateLogoSchema.safeParse(req.body);
      if (!parseResult.success) {
        return res.status(400).json({ 
          error: "Invalid input", 
          details: parseResult.error.flatten() 
        });
      }

      const { description, style, quality } = parseResult.data;
      const selectedQuality = qualityOptions.find(q => q.id === quality) || qualityOptions.find(q => q.id === "best")!;
      const creditCost = selectedQuality.credits;
      const model = selectedQuality.model;

      // Check credits
      let profile;
      try {
        profile = await getOrCreateProfile(userId, userEmail, token);
      } catch (profileError) {
        console.error("Profile fetch error:", profileError);
        return res.status(500).json({ error: "Failed to fetch user profile" });
      }

      if (profile.credits < creditCost) {
        return res.status(402).json({ error: `Insufficient credits. You need ${creditCost} credits for ${selectedQuality.name} quality.` });
      }

      // Deduct credits
      const { error: updateError } = await supabaseAdmin
        .from("profiles")
        .update({ credits: profile.credits - creditCost, updated_at: new Date().toISOString() })
        .eq("id", userId);

      if (updateError) {
        console.error("Credit deduction error:", updateError);
        return res.status(500).json({ error: "Failed to update credits" });
      }

      // Log transaction
      const { error: txError } = await supabaseAdmin.from("credit_transactions").insert({
        user_id: userId,
        amount: -creditCost,
        description: `Logo Generation (${selectedQuality.name} Quality)`
      });

      if (txError) {
        console.error("Transaction logging error:", txError);
        // Note: We don't fail the request if logging fails, but we should know about it
      }

      const styleDescription = stylePromptMap[style] || stylePromptMap.minimalist;

      const refinedPrompt = await refinePrompt(
        `You are an expert logo designer and prompt engineer. Your task is to transform user logo descriptions into optimized prompts for AI image generation.

Create prompts that will generate professional, clean logos suitable for business use. The logo should:
- Be on a pure white background
- Have clean, crisp edges
- Be centered and well-composed
- Work well as both a large and small image
- Be suitable for vectorization

Always include: "professional logo design, centered composition, pure white background, high contrast, clean edges, vector-style artwork"

Keep your response concise - just the refined prompt, no explanation.`,
        `Create an optimized logo generation prompt for: "${description}"

Style requirements: ${styleDescription}

Generate a detailed prompt that will create a stunning, professional logo.`,
        `Professional logo design: ${description}, ${styleDescription}, centered composition, pure white background, high contrast, clean edges`
      );

      try {
        console.log(`Generating logo with fal.ai (${FAL_MODELS[model as FalModelId].label})...`);
        const [imageDataUrl] = await generateImages({ prompt: refinedPrompt, model: model as FalModelId });
        res.json({
          imageUrl: imageDataUrl,
          refinedPrompt,
          traceToken: traceTokenFor(userId, imageDataUrl),
        });
      } catch (fetchError) {
        console.error("fal.ai failed, trying ImageRouter fallback:", fetchError);
        
        // --- ImageRouter Fallback ---
        const imageRouterKey = process.env.IMAGEROUTER_API_KEY;
        if (!imageRouterKey) {
           console.error("No IMAGEROUTER_API_KEY provided, cannot use fallback.");
           return res.status(500).json({ 
             error: "Primary image generation failed and no fallback is configured." 
           });
        }

        try {
           console.log("Generating image with ImageRouter API (Fallback)...");
           const imageRouterResponse = await fetch('https://api.imagerouter.io/v1/openai/images/generations', {
             method: 'POST',
             headers: {
               'Authorization': `Bearer ${imageRouterKey}`,
               'Content-Type': 'application/json',
               'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
             },
             body: JSON.stringify({
               prompt: refinedPrompt,
               model: "Tongyi-MAI/Z-Image-Turbo",
               quality: "auto",
               size: "auto",
               output_format: "png"
             }),
             signal: AbortSignal.timeout(120000)
           });

           if (!imageRouterResponse.ok) {
             const errText = await imageRouterResponse.text();
             throw new Error(`ImageRouter failed: ${imageRouterResponse.status} - ${errText}`);
           }

           const routerData = await imageRouterResponse.json();
           // OpenAI compatible format returns: { data: [ { url: "..." } ] }
           const imageUrl = routerData.data?.[0]?.url;

           if (!imageUrl) {
             throw new Error("ImageRouter response missing image URL");
           }
           
           // Fetch the actual image to convert to base64 (to match existing flow)
           const finalImageRes = await fetch(imageUrl);
           const finalBuffer = await finalImageRes.arrayBuffer();
           const finalBase64 = Buffer.from(finalBuffer).toString('base64');
           const finalDataUrl = `data:image/png;base64,${finalBase64}`;

           console.log("Image generated successfully with ImageRouter");

           res.json({
             imageUrl: finalDataUrl,
             refinedPrompt,
             traceToken: traceTokenFor(userId, finalDataUrl),
           });

        } catch (fallbackError) {
           console.error("ImageRouter fallback also failed:", fallbackError);
           return res.status(500).json({ 
             error: "Failed to generate logo image. Both primary and fallback services are unavailable." 
           });
        }
      }

    } catch (error) {
      console.error("Logo generation error:", error);

      // Refund credits if it was a user request
      if (req.user?.id) {
        try {
            const { data: currentProfile } = await supabaseAdmin.from("profiles").select("credits").eq("id", req.user.id).single();
            if (currentProfile) {
                let refundAmount = 4;
                try {
                     const parseResult = generateLogoSchema.safeParse(req.body);
                     if (parseResult.success) {
                         const { quality } = parseResult.data;
                         const selectedQuality = qualityOptions.find(q => q.id === quality) || qualityOptions.find(q => q.id === "best")!;
                         refundAmount = selectedQuality.credits;
                     }
                } catch (e) {}

                await supabaseAdmin.from("profiles").update({ credits: currentProfile.credits + refundAmount }).eq("id", req.user.id);
                await supabaseAdmin.from("credit_transactions").insert({
                    user_id: req.user.id,
                    amount: refundAmount,
                    description: "Refund: Generation Failed"
                });
            }
        } catch (refundError) {
            console.error("Failed to refund credits:", refundError);
        }
      }

      res.status(500).json({ 
        error: "Failed to generate logo. Please try again." 
      });
    }
  });

  app.post("/api/generate-icons", requireAuth as any, rateLimit({ windowMs: 60 * 1000, max: 5, message: "Too many generation requests. Please wait a minute." }), async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.user!.id;
      const userEmail = req.user!.email;
      const token = req.headers.authorization?.replace("Bearer ", "");

      const parseResult = generateIconSchema.safeParse(req.body);
      if (!parseResult.success) {
        return res.status(400).json({ 
          error: "Invalid input", 
          details: parseResult.error.flatten() 
        });
      }

      const { description, style } = parseResult.data;

      // Note: No credit deduction for generation per user request.

      const refinedPrompt = await refinePrompt(
        `You are an expert icon designer and prompt engineer. Your task is to transform user icon descriptions into optimized prompts for AI image generation. 

Create prompts that will generate professional, clean icons suitable for business use. The icon should:
- Be on a pure white background
- Have clean, crisp edges
- Be centered and well-composed
- Work well as both a large and small image
- Be suitable for vectorization

For style "${style}", apply these specific constraints:
- Solid: monochromatic or minimal colors, filled shapes, bold silhouettes.
- Outline: line art style, uniform stroke width, no fills, minimalist.
- Color: vibrant flat colors, no complex gradients or shading.
- Flat: 2D flat design, simple geometry, solid colors.
- Sticker: cute vector sticker style with a white outline border around the entire shape.

Always include: "professional icon design, centered composition, pure white background, high contrast, clean edges, flat vector-style artwork, no shading"

Keep your response concise - just the refined prompt, no explanation.`,
        `Create an optimized icon generation prompt for: "${description}" in ${style} style.`,
        `Professional icon design: ${description}, ${style} style, centered composition, pure white background, high contrast, clean edges, flat vector-style artwork`
      );

      const ICON_MODEL: FalModelId = "krea-2-turbo";
      console.log(`Generating 4 icons with fal.ai (${FAL_MODELS[ICON_MODEL].label})...`);

      try {
        // 4 images in parallel with different seeds
        const seeds = Array.from({ length: 4 }, () => Math.floor(Math.random() * 1000000));
        const imageUrls = (
          await Promise.all(seeds.map((seed) => generateImages({ prompt: refinedPrompt, model: ICON_MODEL, seed })))
        ).flat();

        res.json({
          imageUrls,
          refinedPrompt,
          style,
        });
      } catch (fetchError) {
        console.error("fal.ai failed for icons:", fetchError);
        throw fetchError;
      }

    } catch (error) {
      console.error("Icon generation error:", error);

      res.status(500).json({ 
        error: "Failed to generate icons. Please try again." 
      });
    }
  });

  app.post("/api/convert-to-svg", requireAuth as any, rateLimit({ windowMs: 60 * 1000, max: 10, message: "Too many conversion requests. Please wait a minute." }), async (req: AuthenticatedRequest, res) => {
    let shouldDeductCredits = true;
    try {
      const userId = req.user!.id;
      const userEmail = req.user!.email;
      const token = req.headers.authorization?.replace("Bearer ", "");
      const userSupabase = getUserSupabase(token);

      // Check credits
      let profile;
      try {
        profile = await getOrCreateProfile(userId, userEmail, token);
      } catch (profileError) {
        console.error("Profile fetch error:", profileError);
        return res.status(500).json({ error: "Failed to fetch user profile" });
      }

      // Parse input first to check for logoId and validate
      const parseResult = svgOptionsSchema.safeParse(req.body);
      if (!parseResult.success) {
        return res.status(400).json({ 
          error: "Invalid input", 
          details: parseResult.error.flatten() 
        });
      }

      const { 
        imageUrl, 
        paletteSize = 8, 
        detailLevel = "high", 
        removeBackground = true,
        cleanSlivers = true,
        colorMode = "auto",
        sliverManagement = "color",
        logoId
      } = parseResult.data;

      // Resolve before charging, so a bad URL never costs a credit
      let imageData: string;
      try {
        imageData = await resolveImageData(imageUrl);
      } catch (e: any) {
        return res.status(400).json({ error: e.message || "Invalid image" });
      }

      // Check if we should deduct credits. The automatic first trace of a new logo is free.
      if (validTraceToken(userId, imageUrl, req.body?.traceToken)) {
          shouldDeductCredits = false;
      } else if (logoId) {
          const { data: existingTx } = await supabaseAdmin
             .from("credit_transactions")
             .select("id")
             .eq("user_id", userId)
             .ilike("description", `%LogoID: ${logoId}%`)
             .limit(1);
          
          if (existingTx && existingTx.length > 0) {
              shouldDeductCredits = false;
              console.log(`Free regeneration for logo ${logoId} (found transaction)`);
          } else {
              // Also check if the logo already has SVG code in the logos table
              // This handles cases where the transaction description might not match
              // or if the conversion was done before we started logging IDs
              try {
                const { data: logoRecord } = await supabaseAdmin
                   .from("logos")
                   .select("svg_code")
                   .eq("id", logoId)
                   .eq("user_id", userId)
                   .single();
                   
                if (logoRecord && logoRecord.svg_code) {
                    shouldDeductCredits = false;
                    console.log(`Free regeneration for logo ${logoId} (found existing SVG code, regenerating fresh output)`);
                }
              } catch (err) {
                console.error("Error checking logos table:", err);
                // Continue with shouldDeduct = true if check fails, or maybe false to be safe?
                // Let's stick to true (deduct) to prevent abuse if DB check fails, 
                // but realistically if DB fails, everything fails.
              }
          }
      }

          if (shouldDeductCredits) {
          // Atomic deduction
          const { data: rpcResult, error: rpcError } = await supabaseAdmin.rpc('deduct_credits', {
             p_user_id: userId,
             p_amount: 1,
             p_description: logoId ? `SVG Conversion (LogoID: ${logoId})` : "SVG Conversion"
          });

          if (rpcError) {
             console.error("Credit deduction error:", rpcError);
             return res.status(500).json({ error: "Failed to process credit transaction" });
          }

          if (!rpcResult || !rpcResult.success) {
             return res.status(402).json({ error: "Insufficient credits. Please purchase more." });
          }
      } else {
          // Log free transaction for usage history
          await supabaseAdmin.from("credit_transactions").insert({
            user_id: userId,
            amount: 0,
            description: logoId ? `SVG Regeneration (LogoID: ${logoId})` : "SVG Regeneration (Free)"
          });
      }

      console.log(`Converting to SVG using Python backend (${detailLevel} detail, upscaling enabled)...`);
      
      let pythonResponse;
      let retries = 2;
      while (retries > 0) {
        try {
          pythonResponse = await fetch("http://localhost:5001/vectorize", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              imageData,
              detailLevel,
              useUpscale: true,
              removeBackground,
              colorMode,
              cleanSlivers,
              sliverManagement,
              paletteSize,
              // High traces at a full 2x upscale (small text needs it);
              // Low/Medium stay capped at 2560 for speed
              maxVectorSize: detailLevel === "high" ? 4096 : 2560,
            }),
            signal: AbortSignal.timeout(900000), // Increased timeout to 15 minutes
          });
          
          if (pythonResponse.ok) break;
          
          // If 500, maybe retry?
          if (pythonResponse.status === 500) {
             const errText = await pythonResponse.text().catch(() => "");
             console.warn(`Python backend returned 500 (attempt ${3-retries}): ${errText}`);
          }
          
        } catch (e) {
          console.warn(`Failed to connect to Python backend (attempt ${3-retries}):`, e);
        }
        
        retries--;
        if (retries > 0) await new Promise(r => setTimeout(r, 1000));
      }

      if (!pythonResponse || !pythonResponse.ok) {
        const errorData = pythonResponse ? await pythonResponse.json().catch(() => ({})) : {};
        throw new Error(errorData.error || `Python backend error: ${pythonResponse ? pythonResponse.status : 'Connection failed'}`);
      }

      const result = await pythonResponse.json();

      if (!result.success || !result.svg) {
        throw new Error(result.error || "Failed to generate SVG");
      }

      let svgString = result.svg;

      // Extract all colors from SVG
      const colorRegex = /#([0-9a-fA-F]{6})/g;
      const allColors = new Set<string>();
      let match;
      while ((match = colorRegex.exec(svgString)) !== null) {
        allColors.add(`#${match[1].toLowerCase()}`);
      }

      // Helper to convert hex to RGB
      const hexToRgb = (hex: string): [number, number, number] => {
        const r = parseInt(hex.slice(1, 3), 16);
        const g = parseInt(hex.slice(3, 5), 16);
        const b = parseInt(hex.slice(5, 7), 16);
        return [r, g, b];
      };

      // Convert sRGB channel to linear light
      const toLinear = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };

      // sRGB → CIE L*a*b* (D65)
      const hexToLab = (hex: string): [number, number, number] => {
        const [r, g, b] = hexToRgb(hex);
        const rl = toLinear(r), gl = toLinear(g), bl = toLinear(b);
        const x = (rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375) / 0.95047;
        const y = (rl * 0.2126729 + gl * 0.7151522 + bl * 0.0721750) / 1.00000;
        const z = (rl * 0.0193339 + gl * 0.1191920 + bl * 0.9503041) / 1.08883;
        const f = (t: number) => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
        return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
      };

      // CIE76 perceptual color distance
      const colorDistance = (color1: string, color2: string): number => {
        const [l1, a1, b1l] = hexToLab(color1);
        const [l2, a2, b2l] = hexToLab(color2);
        return Math.sqrt((l1-l2)**2 + (a1-a2)**2 + (b1l-b2l)**2);
      };

      // Merge perceptually similar colors (CIE76 ≈12 is ~5× just-noticeable difference)
      const mergedColors: string[] = [];
      const colorTolerance = 12;

      for (const color of Array.from(allColors)) {
        let foundSimilar = false;
        for (const existing of mergedColors) {
          if (colorDistance(color, existing) < colorTolerance) {
            foundSimilar = true;
            break;
          }
        }
        if (!foundSimilar) {
          mergedColors.push(color);
        }
      }

      const paletteHex = mergedColors.slice(0, paletteSize);

      console.log(`Final SVG has ${paletteHex.length} distinct colors (merged from ${allColors.size})`);

      // Convert SVG to PNG for preview
      console.log("Converting generated SVG to PNG preview...");
      console.log("SVG String length:", svgString.length);
      try {
        const pngBuffer = await sharp(Buffer.from(svgString))
          .png()
          .toBuffer();
        console.log("PNG Buffer generated, length:", pngBuffer.length);
        const pngUrl = `data:image/png;base64,${pngBuffer.toString('base64')}`;
        console.log("PNG URL generated (start):", pngUrl.substring(0, 50));

        res.json({ 
          svg: svgString,
          png: pngUrl,
          palette: paletteHex,
          upscaledImage: result.upscaledImage
        });
      } catch (sharpError) {
        console.error("Error converting SVG to PNG with Sharp:", sharpError);
        // Fallback to sending just SVG if PNG fails
        res.json({ 
          svg: svgString,
          palette: paletteHex,
          upscaledImage: result.upscaledImage
        });
      }

    } catch (error) {
      console.error("SVG conversion error:", error);

      // Refund credits if it was a user request AND we actually deducted them
      if (req.user?.id && shouldDeductCredits) {
        try {
             // Atomic refund via RPC
             const { error: rpcError } = await supabaseAdmin.rpc('add_credits', {
                 p_user_id: req.user.id,
                 p_amount: 1,
                 p_description: "Refund: Conversion Failed"
             });

             if (rpcError) {
                console.error("Failed to refund credits via RPC:", rpcError);
             }
        } catch (refundError) {
            console.error("Failed to refund credits:", refundError);
        }
      }

      res.status(500).json({ 
        error: "Failed to convert image to SVG. Please try again." 
      });
    }
  });

  app.get("/api/recent-logos", async (_req, res) => {
    try {
      // Fetch recent logos from free users (is_paid = false or null)
      // We select distinct on group_id to show only the latest iteration of a concept
      // Order by group_id (required for distinct) and then created_at desc
      
      const { data: logos, error } = await supabaseAdmin
        .from("logos")
        .select(`
          id, 
          style, 
          quality, 
          prompt, 
          image_url, 
          group_id,
          created_at,
          profiles!inner(
            is_paid
          )
        `)
        .eq("profiles.is_paid", false)
        .order("created_at", { ascending: false })
        .limit(50); // Fetch more to deduplicate

      if (error) {
        console.error("Error fetching recent logos:", error);
        throw error;
      }

      // Client-side deduplication by group_id (keep first/newest occurrence)
      const seenGroups = new Set();
      const uniqueLogos = logos.filter(logo => {
        if (logo.group_id) {
          if (seenGroups.has(logo.group_id)) return false;
          seenGroups.add(logo.group_id);
        }
        return true;
      }).slice(0, 24); // Limit to 24 after filtering

      res.json(uniqueLogos);
    } catch (error) {
      console.error("Recent logos API error:", error);
      res.status(500).json({ error: "Failed to fetch recent logos" });
    }
  });

  app.delete("/api/history/:groupId", requireAuth as any, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.user!.id;
      const { groupId } = req.params;
      
      // Since groupId is either group_id or id in logos table
      const { data: deleted, error } = await supabaseAdmin
        .from("logos")
        .delete()
        .eq("user_id", userId)
        .or(`group_id.eq.${groupId},id.eq.${groupId}`)
        .select("image_url");

      if (error) throw error;

      // Drop the stored images too. Rows copied by "remove background" share
      // one file, so only remove paths no remaining row still points at.
      const marker = "/storage/v1/object/public/logo-assets/";
      const urls = (deleted || []).map(r => r.image_url).filter((u): u is string => !!u && u.includes(marker));
      if (urls.length) {
        const { data: stillUsed } = await supabaseAdmin.from("logos").select("image_url").in("image_url", urls);
        const keep = new Set((stillUsed || []).map(r => r.image_url));
        const paths = Array.from(new Set(urls.filter(u => !keep.has(u)).map(u => u.split(marker)[1])));
        if (paths.length) {
          const { error: rmError } = await supabaseAdmin.storage.from("logo-assets").remove(paths);
          if (rmError) console.error("Failed to delete stored images:", rmError);
        }
      }
      
      res.json({ success: true });
    } catch (error) {
      console.error("Failed to delete history:", error);
      res.status(500).json({ error: "Failed to delete history" });
    }
  });

  app.post("/api/remove-background", async (req, res) => {
    try {
      const { imageUrl, deductCredit, logoId } = req.body;
      if (!imageUrl) {
        return res.status(400).json({ error: "Image URL is required" });
      }

      let imageData: string;
      try {
        imageData = await resolveImageData(imageUrl);
      } catch (e: any) {
        return res.status(400).json({ error: e.message || "Invalid image" });
      }

      let userId;
      if (deductCredit) {
        const authHeader = req.headers.authorization;
        if (!authHeader) return res.status(401).json({ error: "Unauthorized" });
        const token = authHeader.replace("Bearer ", "");
        const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token);
        if (authError || !user) return res.status(401).json({ error: "Unauthorized" });
        userId = user.id;

        // Check if already deducted for this logo (optional, but good for UX if they retry)
        let shouldDeduct = true;
        if (logoId) {
          const { data: existingTx } = await supabaseAdmin
             .from("credit_transactions")
             .select("id")
             .eq("user_id", userId)
             .ilike("description", `%PNG Download (LogoID: ${logoId})%`)
             .limit(1);
          
          if (existingTx && existingTx.length > 0) {
              shouldDeduct = false;
          }
        }

        if (shouldDeduct) {
          const { data: rpcResult, error: rpcError } = await supabaseAdmin.rpc('deduct_credits', {
             p_user_id: userId,
             p_amount: 1,
             p_description: logoId ? `PNG Download (LogoID: ${logoId})` : "PNG Download"
          });

          if (rpcError || !rpcResult || !rpcResult.success) {
             return res.status(402).json({ error: "Insufficient credits. Please purchase more." });
          }
        }
      }

      console.log("Requesting background removal from Python backend...");
      let pythonResponse;
      try {
        pythonResponse = await fetch("http://localhost:5001/remove-bg", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageData }),
        });
      } catch (fetchError: any) {
        console.error("Failed to connect to Python backend:", fetchError);
        throw new Error("Background removal service is offline. Please check if the Python backend is running.");
      }

      if (!pythonResponse.ok) {
        throw new Error(`Python backend error: ${pythonResponse.statusText}`);
      }

      const pythonData = await pythonResponse.json();
      
      if (!pythonData.success) {
        throw new Error(pythonData.error || "Background removal failed");
      }

      return res.json(pythonData);
    } catch (error) {
      console.error("Background removal error:", error);
      res.status(500).json({ 
        error: "Failed to remove background. Please try again." 
      });
    }
  });

  // --- Credit System Routes ---

  app.get("/api/credit-packages", (_req, res) => {
    res.json(CREDIT_PACKAGES);
  });

  app.post("/api/create-checkout-session", requireAuth as any, async (req: AuthenticatedRequest, res) => {
    try {
      const { packageId } = req.body;
      const userId = req.user!.id;
      const userEmail = req.user!.email;

      const selectedPackage = CREDIT_PACKAGES.find(p => p.id === packageId);

      if (!selectedPackage) {
        return res.status(400).json({ error: "Invalid package selected" });
      }

      if (!process.env.STRIPE_SECRET_KEY) {
        return res.status(500).json({ error: "Stripe is not configured" });
      }

      const session = await stripe.checkout.sessions.create({
        payment_method_types: ["card"],
        line_items: [
          {
            price_data: {
              currency: "usd",
              product_data: {
                name: `${selectedPackage.credits} Credits`,
                description: `${selectedPackage.name} Pack - ${selectedPackage.credits} Credits for Logo Generation`,
              },
              unit_amount: selectedPackage.price,
            },
            quantity: 1,
          },
        ],
        mode: "payment",
        success_url: `${req.headers.origin}/dashboard?payment=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${req.headers.origin}/dashboard?payment=cancelled`,
        allow_promotion_codes: true,
        customer_email: userEmail,
        metadata: {
          userId: userId,
          credits: selectedPackage.credits.toString(),
          packageId: selectedPackage.id,
        },
      });

      res.json({ url: session.url });
    } catch (error) {
      console.error("Stripe checkout error:", error);
      res.status(500).json({ error: "Failed to create checkout session" });
    }
  });

  const syncRateLimits = new Map<string, number>();

  app.post("/api/sync-credits", requireAuth as any, async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.user!.id;
      const userEmail = req.user!.email;

      // Rate limit check: 1 request per 60 seconds
      const lastSync = syncRateLimits.get(userId) || 0;
      const now = Date.now();
      if (now - lastSync < 60000) {
        return res.status(429).json({ error: "Please wait a minute before syncing again." });
      }
      syncRateLimits.set(userId, now);

      console.log(`[Sync] Starting credit sync for user ${userId} (${userEmail})`);

      if (!process.env.STRIPE_SECRET_KEY) {
        return res.status(500).json({ error: "Stripe not configured" });
      }

      // 1. Fetch recent successful checkout sessions for this user using Search API
      // Note: We search for sessions where metadata['userId'] matches the current user
      // and status is complete. This is much more reliable than listing global sessions.
      // @ts-ignore - search is available but types might be outdated
      const sessions = await stripe.checkout.sessions.search({
        query: `status:'complete' AND metadata['userId']:'${userId}'`,
        limit: 100, 
      });
      
      const userSessions = sessions.data;

      console.log(`[Sync] Found ${userSessions.length} recent sessions for user`);

      let addedCredits = 0;
      let processedSessions = 0;

      for (const session of userSessions) {
        const sessionId = session.id;
        const creditsStr = session.metadata?.credits;
        
        if (!creditsStr) continue;
        
        const creditsAmount = parseInt(creditsStr, 10);

        // 2. Check if we already have a transaction for this session
        const { data: existingTx } = await supabaseAdmin
          .from("credit_transactions")
          .select("id")
          .eq("user_id", userId)
          .ilike("description", `%${sessionId}%`)
          .limit(1);

        if (existingTx && existingTx.length > 0) {
           // Already processed
           continue;
        }

        console.log(`[Sync] Found missing transaction for session ${sessionId}: ${creditsAmount} credits`);

        // 3. Add credits if missing
        const { data: profile } = await supabaseAdmin
          .from("profiles")
          .select("credits")
          .eq("id", userId)
          .single();

        if (profile) {
            await supabaseAdmin
              .from("profiles")
              .update({ 
                credits: profile.credits + creditsAmount, 
                updated_at: new Date().toISOString(),
                is_paid: true
              })
              .eq("id", userId);

            await supabaseAdmin.from("credit_transactions").insert({
              user_id: userId,
              amount: creditsAmount,
              description: `Purchased ${creditsAmount} Credits (Ref: ${sessionId}) [Synced]`,
            });
            
            addedCredits += creditsAmount;
            processedSessions++;
        }
      }

      res.json({ 
        success: true, 
        addedCredits, 
        processedSessions, 
        message: `Synced ${processedSessions} missing transactions. Added ${addedCredits} credits.` 
      });

    } catch (error: any) {
      console.error("[Sync] Error syncing credits:", error);
      res.status(500).json({ error: "Failed to sync credits" });
    }
  });

  app.post("/api/webhook", async (req, res) => {
    const sig = req.headers["stripe-signature"];
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

    console.log(`[Webhook] Received webhook. Signature present: ${!!sig}, Secret configured: ${!!webhookSecret}`);

    if (!webhookSecret || !sig) {
      console.warn("[Webhook] Missing config or signature");
      return res.status(400).send("Webhook Error: Missing config");
    }

    let event: Stripe.Event;

    try {
      if (!req.rawBody) {
        console.error("[Webhook] req.rawBody is missing. Check express.json configuration.");
        return res.status(400).send("Webhook Error: No raw body");
      }
      event = stripe.webhooks.constructEvent(req.rawBody as Buffer, sig as string, webhookSecret);
      console.log(`[Webhook] Event constructed successfully: ${event.type}`);
    } catch (err: any) {
      console.error(`[Webhook] Signature Verification Failed: ${err.message}`);
      return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const userId = session.metadata?.userId;
      const creditsStr = session.metadata?.credits;

      console.log(`[Webhook] checkout.session.completed for User: ${userId}, Credits: ${creditsStr}`);

      if (userId && creditsStr) {
        const creditsAmount = parseInt(creditsStr, 10);
        
        try {
          // Get current profile
          /* const { data: profile, error: profileError } = await supabaseAdmin
            .from("profiles")
            .select("credits")
            .eq("id", userId)
            .single();

          if (profileError) {
             console.error(`[Webhook] Profile fetch error for ${userId}:`, profileError);
          } */

          // Atomic update via RPC
          const { data: rpcResult, error: rpcError } = await supabaseAdmin.rpc('add_credits', {
              p_user_id: userId,
              p_amount: creditsAmount,
              p_description: `Purchased ${creditsAmount} Credits (Ref: ${session.id})`
          });

          if (rpcError) {
             console.error(`[Webhook] Failed to add credits via RPC for ${userId}:`, rpcError);
             return res.status(500).send("Database Update Failed");
          }

          if (rpcResult && rpcResult.success) {
              console.log(`[Webhook] Successfully added ${creditsAmount} credits to user ${userId} (Balance: ${rpcResult.new_balance})`);
              
              // Mark user as paid
              await supabaseAdmin
                .from("profiles")
                .update({ is_paid: true })
                .eq("id", userId);
          } else {
              console.error(`[Webhook] add_credits RPC returned failure for ${userId}:`, rpcResult);
              return res.status(500).send("Database Update Failed (User not found?)");
          }
        } catch (error) {
          console.error("[Webhook] Unexpected error updating credits:", error);
          return res.status(500).send("Database Update Failed");
        }
      } else {
         console.warn("[Webhook] Missing metadata (userId or credits) in session");
      }
    } else {
        console.log(`[Webhook] Unhandled event type: ${event.type}`);
    }

    res.json({ received: true });
  });

  app.get("/.well-known/api-catalog", (req, res) => {
    res.setHeader("Content-Type", "application/api-catalog+json");
    res.json({
      "api-catalog": "1.0",
      "publisher": {
        "name": "Vector Vision",
        "url": "https://svglogogenerator.com"
      },
      "apis": [
        {
          "id": "vector-vision-api",
          "name": "Vector Vision API",
          "description": "API for generating and converting logos to SVG.",
          "links": [
            {
              "rel": "service-desc",
              "href": "/api",
              "type": "application/json"
            }
          ]
        }
      ]
    });
  });

  return httpServer;
}
