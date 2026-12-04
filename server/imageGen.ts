/**
 * Text-to-image through fal.ai (https://fal.ai).
 *
 * Config:
 *   FAL_KEY             required
 *   FAL_TIMEOUT_MS      default 120000
 *
 * Each quality tier in shared/schema.ts names a key of FAL_MODELS below, so
 * swapping a tier's model is a one-line change here. Prices are fal's
 * published per-megapixel rates at 1024x1024 (about 1 MP), checked 2026-11-24.
 */

export interface FalModel {
  endpoint: string;
  /** Extra input fields this endpoint takes (e.g. Ideogram's rendering_speed). */
  extra?: Record<string, unknown>;
  label: string;
}

export const FAL_MODELS = {
  // ~$0.008 per 1024px image
  "krea-2-turbo": { endpoint: "fal-ai/krea-2/turbo", label: "Krea 2 Turbo" },
  // ~$0.0075 / $0.015 / $0.025 per 1024px image (TURBO / BALANCED / QUALITY)
  "ideogram-v4-turbo": { endpoint: "ideogram/v4", extra: { rendering_speed: "TURBO" }, label: "Ideogram V4 Turbo" },
  "ideogram-v4-balanced": { endpoint: "ideogram/v4", extra: { rendering_speed: "BALANCED" }, label: "Ideogram V4 Balanced" },
  "ideogram-v4-quality": { endpoint: "ideogram/v4", extra: { rendering_speed: "QUALITY" }, label: "Ideogram V4 Quality" },
  // ~$0.05 per 1024px image; strong text rendering and layout control
  "moss-image": { endpoint: "fal-ai/moss-image", label: "MOSS Image" },
  // ~$0.005 per 1024px image (third-party figure, not on fal's page)
  "z-image-turbo": { endpoint: "fal-ai/z-image/turbo", label: "Z-Image Turbo" },
} satisfies Record<string, FalModel>;

export type FalModelId = keyof typeof FAL_MODELS;

export interface GenerateOptions {
  prompt: string;
  model: FalModelId;
  numImages?: number;
  seed?: number;
}

/** Returns one data: URL per image. Throws on any failure. */
export async function generateImages({ prompt, model, numImages = 1, seed }: GenerateOptions): Promise<string[]> {
  const key = process.env.FAL_KEY;
  if (!key) throw new Error("FAL_KEY is not set");
  const m: FalModel = FAL_MODELS[model];
  const timeoutMs = Number(process.env.FAL_TIMEOUT_MS) || 120000;
  const started = Date.now();

  // FAL_BASE_URL only exists so a local stand-in can be used in tests
  const base = (process.env.FAL_BASE_URL || "https://fal.run").replace(/\/+$/, "");
  const res = await fetch(`${base}/${m.endpoint}`, {
    method: "POST",
    headers: { Authorization: `Key ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      prompt,
      image_size: { width: 1024, height: 1024 },
      num_images: numImages,
      output_format: "png",
      // return data URIs and keep the images out of fal's request history
      sync_mode: true,
      ...(seed !== undefined ? { seed } : {}),
      ...m.extra,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });

  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    throw new Error(`fal ${m.endpoint} HTTP ${res.status}: ${detail}`);
  }
  const data: any = await res.json();
  const images: any[] = Array.isArray(data?.images) ? data.images : [];
  if (!images.length) throw new Error(`fal ${m.endpoint} returned no images`);

  const urls = await Promise.all(images.map((img) => toDataUrl(img?.url, img?.content_type)));
  console.log(`fal ${m.label}: ${urls.length} image(s) in ${Date.now() - started}ms`);
  return urls;
}

async function toDataUrl(url: unknown, contentType: unknown): Promise<string> {
  if (typeof url !== "string" || !url) throw new Error("fal image has no url");
  if (url.startsWith("data:")) return url;
  // sync_mode should give data URIs; fall back to downloading a hosted URL
  const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`fal image download HTTP ${r.status}`);
  const type = r.headers.get("content-type") || (typeof contentType === "string" ? contentType : "image/png");
  return `data:${type};base64,${Buffer.from(await r.arrayBuffer()).toString("base64")}`;
}
