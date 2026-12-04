/**
 * Renders the quality picker previews: one fixed logo prompt through each quality tier's real
 * fal model (the same `generateImages` the server uses), saved to client/public/quality/<tier>.webp.
 *
 *   npx tsx --env-file=.env scripts/generate_quality_previews.ts
 *
 * Needs FAL_KEY. Costs about $0.07 per run (see FAL_MODELS prices in server/imageGen.ts).
 * Tiers that share a model reuse the same image, so the previews never show a difference the
 * product doesn't deliver.
 */
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { generateImages, type FalModelId } from "../server/imageGen";
import { qualityOptions } from "../shared/schema";

const PROMPT =
  "Professional minimalist logo for a brand called Vela: a fox head built from a few clean flat shapes, " +
  "with the word VELA in a confident geometric sans-serif below it. Deep navy and warm orange, flat solid colors, " +
  "crisp edges, centered on a pure white background with generous padding, no gradients, no shadows, no mockup.";
const SEED = 424242;

const outDir = path.resolve(import.meta.dirname, "..", "client", "public", "quality");
fs.mkdirSync(outDir, { recursive: true });

const byModel = new Map<FalModelId, Buffer>();
for (const q of qualityOptions) {
  const model = q.model as FalModelId;
  let png = byModel.get(model);
  if (!png) {
    console.log(`generating ${q.id} with ${model}…`);
    const [dataUrl] = await generateImages({ prompt: PROMPT, model, seed: SEED });
    png = Buffer.from(dataUrl.split(",")[1], "base64");
    byModel.set(model, png);
  } else {
    console.log(`${q.id} shares ${model}; reusing that image`);
  }
  // Frame the logo: trim the white margin, then pad it back evenly so every card shows the
  // logo at a similar size. The pixels themselves are untouched.
  const flat = await sharp(png).flatten({ background: "#ffffff" }).png().toBuffer();
  const { info } = await sharp(flat).trim({ background: "#ffffff", threshold: 24 }).toBuffer({ resolveWithObject: true });
  const left = -(info.trimOffsetLeft ?? 0), top = -(info.trimOffsetTop ?? 0);
  const side = Math.round(Math.max(info.width, info.height) * 1.22);
  const cx = left + info.width / 2, cy = top + info.height / 2;
  const meta = await sharp(flat).metadata();
  const box = (s: number, ox = cx, oy = cy) => {
    const l = Math.max(0, Math.min(meta.width! - s, Math.round(ox - s / 2)));
    const t = Math.max(0, Math.min(meta.height! - s, Math.round(oy - s / 2)));
    return { left: l, top: t, width: Math.min(s, meta.width!), height: Math.min(s, meta.height!) };
  };
  await sharp(flat).extract(box(Math.min(side, meta.width!, meta.height!))).resize(480, 480).webp({ quality: 84 }).toFile(path.join(outDir, `${q.id}.webp`));
  // Detail: a native-resolution square on the mark (upper part of the logo), shown at 2x so
  // edge quality and small shapes are visible.
  const d = Math.round(Math.max(info.width, info.height) * 0.42);
  await sharp(flat).extract(box(d, cx, top + info.height * 0.32)).resize(480, 480, { kernel: "nearest" }).webp({ quality: 88 }).toFile(path.join(outDir, `${q.id}-detail.webp`));
}
console.log("wrote", fs.readdirSync(outDir).join(", "));
