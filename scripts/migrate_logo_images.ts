/**
 * One-off backfill: move base64 data URLs out of `logos.image_url` into the
 * `logo-assets` Storage bucket and store the public URL instead.
 *
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npx tsx scripts/migrate_logo_images.ts
 *
 * Safe to re-run: files are named by content hash (duplicates share one
 * file), and a row is only rewritten after its upload is verified.
 * Afterwards run `VACUUM FULL public.logos;` to give the space back.
 */
import { createHash } from "crypto";
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

const admin = createClient(url, key, { auth: { persistSession: false } });
const BUCKET = "logo-assets";

function decode(dataUrl: string) {
  const m = /^data:([^;,]+)?;base64,(.*)$/s.exec(dataUrl);
  if (!m) throw new Error("not a base64 data URL");
  return { type: m[1] || "image/png", bytes: Buffer.from(m[2], "base64") };
}

async function migrateRow(id: string) {
  // Fetch one row at a time; each image_url is ~0.5 MB
  const { data: row, error } = await admin.from("logos").select("user_id, image_url").eq("id", id).single();
  if (error) throw error;

  const { type, bytes } = decode(row.image_url);
  const hash = createHash("sha256").update(bytes).digest("hex");
  const ext = (type.split("/")[1] || "png").replace("svg+xml", "svg").replace("jpeg", "jpg");
  const path = `${row.user_id ?? "anon"}/${hash}.${ext}`;

  const { error: upErr } = await admin.storage
    .from(BUCKET)
    .upload(path, bytes, { contentType: type, cacheControl: "31536000", upsert: true });
  if (upErr) throw upErr;

  const publicUrl = admin.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  const check = await fetch(publicUrl, { method: "HEAD" });
  if (!check.ok || Number(check.headers.get("content-length")) !== bytes.length) {
    throw new Error(`upload verification failed (${check.status})`);
  }

  const { error: updErr } = await admin.from("logos").update({ image_url: publicUrl }).eq("id", id);
  if (updErr) throw updErr;
  return bytes.length;
}

async function main() {
  const { data: rows, error } = await admin.from("logos").select("id").like("image_url", "data:%");
  if (error) throw error;
  console.log(`${rows.length} rows to migrate`);

  let done = 0, failed = 0, total = 0;
  for (const { id } of rows) {
    try {
      total += await migrateRow(id);
      done++;
    } catch (e: any) {
      failed++;
      console.error(`  ${id}: ${e.message || e}`);
    }
    if ((done + failed) % 25 === 0) console.log(`  ${done + failed}/${rows.length}`);
  }
  console.log(`Migrated ${done} rows (${(total / 1048576).toFixed(1)} MB), ${failed} failed`);
  if (failed) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
