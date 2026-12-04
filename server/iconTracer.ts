/**
 * Draws pattern icons with an image model and traces them into compact vector paths.
 *
 * MiMo is good at choosing what a pattern should show but can't reliably draw complex shapes
 * as raw path data (a croissant came out as a blob). So for each icon the image model paints one
 * black silhouette on white, and this module turns it into a single even-odd "cutout" path in
 * the 24 x 24 box the pattern engine uses. Everything runs in Node: sharp for the bitmap,
 * vtracer (@neplex/vectorizer) for the outline, then our own simplification, because at the
 * 12 to 28 px a pattern icon is drawn at, a tidy polygon looks the same as a curve and is a
 * fraction of the size.
 */
import sharp from "sharp";
import { vectorize, ColorMode, Hierarchical, PathSimplifyMode } from "@neplex/vectorizer";
import { generateImages, type FalModelId } from "./imageGen";
import type { MotifPart } from "@shared/motifs";

/** The bitmap is traced at this size; plenty for an icon drawn at 28 px. */
const TRACE_PX = 192;
/** Simplification tolerance in 24-box units (about 0.15 px at 28 px). */
const EPS = 0.13;
/** Pieces smaller than this share of the icon's area are specks, not features. */
const MIN_AREA_SHARE = 0.004;

export const ICON_MODEL: FalModelId = (process.env.PATTERN_ICON_MODEL as FalModelId) || "krea-2-turbo";

export function silhouettePrompt(name: string, features: string): string {
  const what = features ? `${name} (${features})` : name;
  return [
    `A flat black glyph icon of ${what}.`,
    "One solid pure black silhouette on a plain pure white background, centered, filling most of the frame.",
    "Bold simple pictogram like a road sign symbol, with white negative-space details cut into the black shape where they help it read.",
    "No text, no letters, no shading, no gradient, no outline stroke, no border, no frame, no ground shadow, nothing else in the image.",
  ].join(" ");
}

/** Paint one icon with the image model and trace it. Null when the result isn't usable. */
export async function drawTracedIcon(name: string, features: string, seed?: number): Promise<MotifPart | null> {
  const [dataUrl] = await generateImages({ prompt: silhouettePrompt(name, features), model: ICON_MODEL, numImages: 1, seed });
  const b64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  return traceSilhouette(Buffer.from(b64, "base64"));
}

/** Black-on-white bitmap (any size, any format) to one cutout path in the 24 box. */
export async function traceSilhouette(image: Buffer): Promise<MotifPart | null> {
  // greyscale on white, and flip it if the model painted white on black
  const grey = sharp(image).flatten({ background: "#ffffff" }).greyscale().resize(TRACE_PX, TRACE_PX, { fit: "contain", background: "#ffffff" });
  const { data, info } = await grey.clone().raw().toBuffer({ resolveWithObject: true });
  let edge = 0;
  let n = 0;
  for (let x = 0; x < info.width; x++) {
    edge += data[x] + data[(info.height - 1) * info.width + x];
    n += 2;
  }
  for (let y = 0; y < info.height; y++) {
    edge += data[y * info.width] + data[y * info.width + info.width - 1];
    n += 2;
  }
  const inverted = edge / n < 110;
  const bin = await (inverted ? grey.negate() : grey).threshold(140).png().toBuffer();

  const svg = await vectorize(bin, {
    colorMode: ColorMode.Binary,
    hierarchical: Hierarchical.Cutout,
    mode: PathSimplifyMode.Polygon,
    filterSpeckle: 10,
    colorPrecision: 6,
    layerDifference: 16,
    cornerThreshold: 60,
    lengthThreshold: 4,
    maxIterations: 10,
    spliceThreshold: 45,
    pathPrecision: 2,
  });

  // every <path d=... transform="translate(x,y)"> -> rings of absolute points
  const rings: [number, number][][] = [];
  const tagRe = /<path\b[^>]*\bd="([^"]+)"[^>]*>/g;
  for (let m = tagRe.exec(svg); m; m = tagRe.exec(svg)) {
    const tag = m[0];
    const t = /translate\(\s*([-\d.e]+)[ ,]+([-\d.e]+)\s*\)/.exec(tag);
    const tx = t ? Number(t[1]) : 0;
    const ty = t ? Number(t[2]) : 0;
    rings.push(...parseRings(m[1], tx, ty));
  }
  if (!rings.length) return null;

  // drop specks, then fit what's left into the 24 box with a 1-unit margin
  const areas = rings.map((r) => Math.abs(signedArea(r)));
  const total = areas.reduce((a, b) => a + b, 0);
  const kept = rings.filter((_, i) => areas[i] >= total * MIN_AREA_SHARE && rings[i].length >= 3);
  if (!kept.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const r of kept) for (const [x, y] of r) {
    x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
  }
  const side = Math.max(x1 - x0, y1 - y0);
  if (side < TRACE_PX * 0.08) return null; // nearly empty image
  const s = 22 / side;
  const ox = 12 - ((x0 + x1) / 2) * s;
  const oy = 12 - ((y0 + y1) / 2) * s;

  let d = "";
  for (const r of kept) {
    const pts = simplifyRing(r.map(([x, y]) => [x * s + ox, y * s + oy] as [number, number]), EPS);
    if (pts.length >= 3) d += ringPath(pts);
  }
  return d ? { mode: "cutout", d } : null;
}

/* ---------- path helpers ---------- */

function parseRings(d: string, tx: number, ty: number): [number, number][][] {
  const tokens = d.match(/[MLZmlz]|-?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/g) ?? [];
  const rings: [number, number][][] = [];
  let cur: [number, number][] = [];
  let cmd = "";
  let x = 0;
  let y = 0;
  for (let i = 0; i < tokens.length; ) {
    const t = tokens[i];
    if (/[MLZmlz]/.test(t)) {
      cmd = t;
      i++;
      if (cmd === "Z" || cmd === "z") {
        if (cur.length) rings.push(cur);
        cur = [];
      }
      continue;
    }
    const a = Number(tokens[i]);
    const b = Number(tokens[i + 1]);
    i += 2;
    const rel = cmd === "m" || cmd === "l";
    x = rel ? x + a : a;
    y = rel ? y + b : b;
    if ((cmd === "M" || cmd === "m") && cur.length) {
      rings.push(cur);
      cur = [];
    }
    cur.push([x + tx, y + ty]);
  }
  if (cur.length) rings.push(cur);
  return rings;
}

function signedArea(r: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const [x1, y1] = r[i];
    const [x2, y2] = r[(i + 1) % r.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

/** Ramer-Douglas-Peucker on a closed ring, split at the two points farthest apart. */
function simplifyRing(r: [number, number][], eps: number): [number, number][] {
  if (r.length < 4) return r;
  let far = 0;
  let best = 0;
  for (let i = 1; i < r.length; i++) {
    const dd = (r[i][0] - r[0][0]) ** 2 + (r[i][1] - r[0][1]) ** 2;
    if (dd > best) {
      best = dd;
      far = i;
    }
  }
  const a = rdp(r.slice(0, far + 1), eps);
  const b = rdp([...r.slice(far), r[0]], eps);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

function rdp(pts: [number, number][], eps: number): [number, number][] {
  if (pts.length < 3) return pts;
  const [ax, ay] = pts[0];
  const [bx, by] = pts[pts.length - 1];
  const dx = bx - ax;
  const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  let idx = -1;
  let max = eps;
  for (let i = 1; i < pts.length - 1; i++) {
    const dist = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len;
    if (dist > max) {
      max = dist;
      idx = i;
    }
  }
  if (idx < 0) return [pts[0], pts[pts.length - 1]];
  return [...rdp(pts.slice(0, idx + 1), eps).slice(0, -1), ...rdp(pts.slice(idx), eps)];
}

const f1 = (v: number) => {
  const r = Math.round(v * 10) / 10;
  let s = String(r === 0 ? 0 : r);
  if (s.startsWith("0.")) s = s.slice(1);
  else if (s.startsWith("-0.")) s = "-" + s.slice(2);
  return s;
};

/** A closed ring as one move and relative line-tos, with the fewest separators. */
function ringPath(pts: [number, number][]): string {
  const rd = (v: number) => Math.round(v * 10) / 10;
  let px = rd(pts[0][0]);
  let py = rd(pts[0][1]);
  let out = `M${f1(px)} ${f1(py)}l`;
  let prev = "";
  let first = true;
  for (let i = 1; i < pts.length; i++) {
    const x = rd(pts[i][0]);
    const y = rd(pts[i][1]);
    if (x === px && y === py) continue;
    for (const v of [x - px, y - py]) {
      const s = f1(v);
      const glue = !first && !(s[0] === "-" || (s[0] === "." && prev.includes(".")));
      out += (glue ? " " : "") + s;
      prev = s;
      first = false;
    }
    px = x;
    py = y;
  }
  return out + "z";
}
