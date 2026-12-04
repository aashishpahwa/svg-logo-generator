import { supabase } from "./supabase";

const BUCKET = "logo-assets";

/**
 * Store a generated image in Supabase Storage and return its public URL.
 *
 * Images used to be saved straight into `logos.image_url` as base64 data
 * URLs, which filled the free-tier database (~0.5 MB per row). Only the URL
 * belongs in Postgres. Inputs that are already http(s) URLs pass through.
 * Files go under `<userId>/`, which is what the bucket's RLS policies allow.
 */
export async function persistLogoImage(imageUrl: string, userId: string): Promise<string> {
  if (!imageUrl.startsWith("data:")) return imageUrl;

  const blob = await (await fetch(imageUrl)).blob();
  const ext = (blob.type.split("/")[1] || "png").replace("svg+xml", "svg").replace("jpeg", "jpg");
  const path = `${userId}/${crypto.randomUUID()}.${ext}`;

  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, blob, { contentType: blob.type || "image/png", cacheControl: "31536000" });
  if (error) throw error;

  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}
