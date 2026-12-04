/*
 * Motifs for the pattern generator: small icons drawn in a 24 x 24 box that get repeated
 * across a tile. Shared by the client (library, drawing) and the server (AI fallback,
 * validating what the model returns).
 */

/** "cutout" is a fill drawn with the even-odd rule: inner subpaths punch holes (a rocket window). */
export type MotifPart = { d: string; mode: "fill" | "stroke" | "cutout" };
export type Motif = { name: string; parts: MotifPart[] };

export const MAX_MOTIFS = 3;
const MAX_PARTS = 6;
const MAX_D = 4000;

/** Only path data: commands, numbers, separators. Nothing that can close an attribute. */
const PATH_RE = /^[Mm][MmZzLlHhVvCcSsQqTtAa0-9eE.,\s+-]*$/;

export function cleanPath(d: unknown): string | null {
  if (typeof d !== "string") return null;
  const s = d.replace(/\s+/g, " ").trim();
  if (!s || s.length > MAX_D || !PATH_RE.test(s)) return null;
  const nums = s.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? [];
  if (nums.length < 2 || nums.length > 1600) return null;
  // coordinates far outside the 24 box mean the model drew in some other space
  if (nums.some((n) => Math.abs(Number(n)) > 200)) return null;
  return s;
}

/** Validate a motif from an untrusted source (the model, a shared link). */
export function cleanMotif(m: unknown): Motif | null {
  if (!m || typeof m !== "object") return null;
  const o = m as { name?: unknown; parts?: unknown };
  const name = typeof o.name === "string" ? o.name.replace(/[^A-Za-z0-9À-ɏ '&-]/g, "").trim().slice(0, 32) : "";
  const parts = (Array.isArray(o.parts) ? o.parts : [])
    .slice(0, MAX_PARTS)
    .map((p: any) => {
      const d = cleanPath(p?.d);
      const mode: MotifPart["mode"] = p?.mode === "stroke" ? "stroke" : p?.mode === "cutout" ? "cutout" : "fill";
      return d ? { d, mode } : null;
    })
    .filter((p): p is MotifPart => !!p);
  return parts.length ? { name: name || "Motif", parts } : null;
}

/* ------------------------------------------------------------------------------------------ */
/* Library                                                                                      */
/* ------------------------------------------------------------------------------------------ */

const r2 = (v: number) => Math.round(v * 100) / 100;

const circle = (cx: number, cy: number, r: number) => `M${r2(cx - r)} ${cy}a${r} ${r} 0 1 0 ${r2(2 * r)} 0a${r} ${r} 0 1 0 ${r2(-2 * r)} 0`;

function star(points: number, outer: number, inner: number, cx = 12, cy = 12) {
  const pts: string[] = [];
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    pts.push(`${r2(cx + Math.cos(a) * r)} ${r2(cy + Math.sin(a) * r)}`);
  }
  return `M${pts.join("L")}z`;
}

function rays(n: number, r1: number, r2_: number) {
  let d = "";
  for (let i = 0; i < n; i++) {
    const a = (i * 2 * Math.PI) / n;
    d += `M${r2(12 + Math.cos(a) * r1)} ${r2(12 + Math.sin(a) * r1)}L${r2(12 + Math.cos(a) * r2_)} ${r2(12 + Math.sin(a) * r2_)}`;
  }
  return d;
}

function petals() {
  let d = "";
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    d += circle(12 + Math.cos(a) * 5.2, 12 + Math.sin(a) * 5.2, 4);
  }
  return d;
}

function snowflake() {
  let d = "";
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI) / 3 + Math.PI / 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    d += `M${r2(12 - c * 10)} ${r2(12 - s * 10)}L${r2(12 + c * 10)} ${r2(12 + s * 10)}`;
    for (const k of [1, -1]) {
      // a small V near each tip
      const tx = 12 + c * 7 * k;
      const ty = 12 + s * 7 * k;
      const ux = c * 2.6 * k;
      const uy = s * 2.6 * k;
      d += `M${r2(tx - uy + ux)} ${r2(ty + ux + uy)}L${r2(tx)} ${r2(ty)}L${r2(tx + uy + ux)} ${r2(ty - ux + uy)}`;
    }
  }
  return d;
}

const F = (d: string): MotifPart => ({ d, mode: "fill" });
const S = (d: string): MotifPart => ({ d, mode: "stroke" });

export type LibraryMotif = Motif & { id: string; words: string[] };

export const MOTIF_LIBRARY: LibraryMotif[] = [
  { id: "heart", name: "Heart", words: ["heart", "hearts", "love", "valentine", "romance", "wedding", "like", "dating"], parts: [F("M12 21C5 16 2 12.5 2 8.5 2 5.4 4.4 3 7.4 3c1.9 0 3.6 1 4.6 2.6C13 4 14.7 3 16.6 3 19.6 3 22 5.4 22 8.5 22 12.5 19 16 12 21z")] },
  { id: "star", name: "Star", words: ["star", "stars", "rating", "review", "favorite", "space"], parts: [F(star(5, 10.5, 4.4, 12, 12.8))] },
  { id: "sparkle", name: "Sparkle", words: ["sparkle", "sparkles", "magic", "ai", "shine", "glitter", "new", "launch", "twinkle"], parts: [F("M12 2C12.8 8 16 11.2 22 12 16 12.8 12.8 16 12 22 11.2 16 8 12.8 2 12 8 11.2 11.2 8 12 2z")] },
  { id: "arrow", name: "Arrow", words: ["arrow", "arrows", "direction", "forward", "next", "move", "go"], parts: [S("M4 12h16M14 6l6 6-6 6")] },
  { id: "trend", name: "Up arrow", words: ["growth", "trend", "finance", "fintech", "up", "invest", "stocks", "upward"], parts: [S("M7 17L17 7M8 7h9v9")] },
  { id: "chevron", name: "Chevron", words: ["chevron", "chevrons", "caret"], parts: [S("M9 5l7 7-7 7")] },
  { id: "bolt", name: "Lightning", words: ["lightning", "bolt", "energy", "power", "fast", "electric", "speed", "flash"], parts: [F("M13 2L4 14h7l-1 8 9-12h-7z")] },
  { id: "moon", name: "Moon", words: ["moon", "night", "sleep", "dream", "crescent", "ramadan", "eid"], parts: [F("M20.5 14.5A9 9 0 1 1 9.5 3.5a7 7 0 0 0 11 11z")] },
  { id: "drop", name: "Drop", words: ["drop", "water", "rain", "liquid", "droplet", "plumbing", "hydration"], parts: [F("M12 2.5C8 7.5 5.5 11 5.5 14.5a6.5 6.5 0 0 0 13 0C18.5 11 16 7.5 12 2.5z")] },
  { id: "leaf", name: "Leaf", words: ["leaf", "leaves", "nature", "eco", "plant", "green", "organic", "garden", "sustainable"], parts: [F("M4 20C4 10 9 4 20 4c0 11-6 16-16 16z")] },
  { id: "cloud", name: "Cloud", words: ["cloud", "clouds", "weather", "sky", "saas", "hosting"], parts: [F("M7 19a5 5 0 0 1-.9-9.9A6 6 0 0 1 17.6 8a4.5 4.5 0 0 1-.1 11z")] },
  { id: "flower", name: "Flower", words: ["flower", "flowers", "floral", "spring", "blossom", "bloom", "florist"], parts: [F(petals())] },
  { id: "sun", name: "Sun", words: ["sun", "summer", "sunshine", "bright", "solar", "beach"], parts: [S(circle(12, 12, 4) + rays(8, 7, 10))] },
  { id: "smile", name: "Smile", words: ["smile", "smiley", "happy", "fun", "kids", "joy", "emoji"], parts: [S(circle(12, 12, 9.5) + "M8 14.5c2 2.2 6 2.2 8 0"), F(circle(9, 10, 1.3) + circle(15, 10, 1.3))] },
  { id: "paw", name: "Paw", words: ["paw", "paws", "pet", "pets", "dog", "cat", "animal", "vet", "puppy"], parts: [F(circle(5.8, 10.5, 2) + circle(9.6, 6.4, 2.2) + circle(14.4, 6.4, 2.2) + circle(18.2, 10.5, 2) + "M12 11.5c-3.4 0-6.2 4-6.2 6.6 0 1.6 1.2 2.6 2.9 2.6 1.3 0 2.1-.7 3.3-.7s2 .7 3.3.7c1.7 0 2.9-1 2.9-2.6 0-2.6-2.8-6.6-6.2-6.6z")] },
  { id: "music", name: "Music", words: ["music", "song", "audio", "band", "sound", "note", "notes", "podcast", "concert"], parts: [F(circle(7, 18, 3) + circle(17, 16, 3)), S("M10 18V5l10-2v13")] },
  { id: "snowflake", name: "Snowflake", words: ["snow", "snowflake", "winter", "christmas", "holiday", "cold", "frozen", "xmas"], parts: [S(snowflake())] },
  { id: "check", name: "Check", words: ["check", "checks", "tasks", "todo", "done", "productivity", "verified", "success"], parts: [S("M5 12.5l4.5 4.5L19 7")] },
  { id: "plus", name: "Plus", words: ["plus", "add", "medical", "health", "clinic", "pharmacy", "hospital"], parts: [S("M12 5v14M5 12h14")] },
  { id: "coffee", name: "Coffee", words: ["coffee", "cafe", "café", "tea", "espresso", "latte", "bakery", "breakfast"], parts: [S("M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 11h1.5a2.5 2.5 0 0 1 0 5H16M9 2.5v3M12.5 2.5v3")] },
  { id: "code", name: "Code", words: ["code", "developer", "dev", "programming", "api", "software", "engineering", "devtools"], parts: [S("M8 7l-5 5 5 5M16 7l5 5-5 5")] },
  { id: "dot", name: "Dot", words: ["dot", "circle", "bubble", "bubbles"], parts: [F(circle(12, 12, 6))] },
];

export const LIBRARY_BY_ID: Record<string, LibraryMotif> = Object.fromEntries(MOTIF_LIBRARY.map((m) => [m.id, m]));

/** Library motifs whose words appear in a brief, best matches first. */
export function matchLibrary(brief: string): LibraryMotif[] {
  const words = brief.toLowerCase().normalize("NFKD").split(/[^a-z0-9é]+/).filter(Boolean);
  const set = new Set(words.flatMap((w) => [w, w.replace(/s$/, "")]));
  return MOTIF_LIBRARY.map((m) => ({ m, score: m.words.reduce((n, w) => n + (set.has(w) ? 1 : 0), 0) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.m)
    .slice(0, MAX_MOTIFS);
}

/* ------------------------------------------------------------------------------------------ */
/* Bounding box                                                                                 */
/* ------------------------------------------------------------------------------------------ */

/**
 * Tight bounds of a motif, from sampling every segment (curves and arcs included), plus half
 * the stroke width for stroked parts. Used to center and size motifs, whatever box the model
 * drew them in.
 */
export function motifBox(m: Motif, strokeWidth = 2): [number, number, number, number] {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const part of m.parts) {
    const pad = part.mode === "stroke" ? strokeWidth / 2 : 0;
    for (const [x, y] of samplePath(part.d)) {
      x0 = Math.min(x0, x - pad); y0 = Math.min(y0, y - pad);
      x1 = Math.max(x1, x + pad); y1 = Math.max(y1, y + pad);
    }
  }
  if (!Number.isFinite(x0)) return [0, 0, 24, 24];
  return [x0, y0, Math.max(x1 - x0, 0.01), Math.max(y1 - y0, 0.01)];
}

function samplePath(d: string): [number, number][] {
  const tokens = d.match(/[a-z]|-?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) ?? [];
  const pts: [number, number][] = [];
  let i = 0;
  let cmd = "";
  let x = 0, y = 0, sx = 0, sy = 0;
  let cx = 0, cy = 0; // last control point, for S and T
  let prev = "";
  const n = () => Number(tokens[i++]);
  const flag = () => {
    // arc flags may be written without separators ("a1 1 0 1 0 2 0" or "a1 1 0 102 0")
    const t = tokens[i];
    if (t && t.length > 1 && (t[0] === "0" || t[0] === "1") && /^[01]/.test(t) && !t.includes(".")) {
      tokens[i] = t.slice(1);
      return Number(t[0]);
    }
    return n();
  };
  const SAMPLES = 8;
  const cubic = (x2: number, y2: number, x3: number, y3: number, x4: number, y4: number) => {
    for (let k = 1; k <= SAMPLES; k++) {
      const t = k / SAMPLES, u = 1 - t;
      pts.push([u * u * u * x + 3 * u * u * t * x2 + 3 * u * t * t * x3 + t * t * t * x4, u * u * u * y + 3 * u * u * t * y2 + 3 * u * t * t * y3 + t * t * t * y4]);
    }
  };
  const quad = (x2: number, y2: number, x3: number, y3: number) => {
    for (let k = 1; k <= SAMPLES; k++) {
      const t = k / SAMPLES, u = 1 - t;
      pts.push([u * u * x + 2 * u * t * x2 + t * t * x3, u * u * y + 2 * u * t * y2 + t * t * y3]);
    }
  };
  const arc = (rx: number, ry: number, phi: number, large: number, sweep: number, ex: number, ey: number) => {
    // endpoint to center parameterization (SVG 1.1, F.6.5)
    rx = Math.abs(rx); ry = Math.abs(ry);
    if (!rx || !ry) { pts.push([ex, ey]); return; }
    const p = (phi * Math.PI) / 180, cp = Math.cos(p), sp = Math.sin(p);
    const dx = (x - ex) / 2, dy = (y - ey) / 2;
    const x1p = cp * dx + sp * dy, y1p = -sp * dx + cp * dy;
    const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
    if (lam > 1) { rx *= Math.sqrt(lam); ry *= Math.sqrt(lam); }
    const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
    const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
    const co = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
    const cxp = (co * rx * y1p) / ry, cyp = (-co * ry * x1p) / rx;
    const ccx = cp * cxp - sp * cyp + (x + ex) / 2, ccy = sp * cxp + cp * cyp + (y + ey) / 2;
    const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
    let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
    if (!sweep && dt > 0) dt -= 2 * Math.PI;
    if (sweep && dt < 0) dt += 2 * Math.PI;
    const steps = 24;
    for (let k = 1; k <= steps; k++) {
      const t = t1 + (dt * k) / steps;
      pts.push([ccx + rx * Math.cos(t) * cp - ry * Math.sin(t) * sp, ccy + rx * Math.cos(t) * sp + ry * Math.sin(t) * cp]);
    }
  };

  while (i < tokens.length) {
    if (/[a-z]/i.test(tokens[i])) cmd = tokens[i++];
    else if (!cmd) break;
    const rel = cmd === cmd.toLowerCase();
    const ox = rel ? x : 0, oy = rel ? y : 0;
    const C = cmd.toUpperCase();
    if (C === "Z") { x = sx; y = sy; pts.push([x, y]); prev = C; continue; }
    if (C === "M") { x = ox + n(); y = oy + n(); sx = x; sy = y; pts.push([x, y]); cmd = rel ? "l" : "L"; prev = "M"; continue; }
    if (C === "L") { x = ox + n(); y = oy + n(); pts.push([x, y]); }
    else if (C === "H") { x = ox + n(); pts.push([x, y]); }
    else if (C === "V") { y = oy + n(); pts.push([x, y]); }
    else if (C === "C") {
      const a = [ox + n(), oy + n(), ox + n(), oy + n(), ox + n(), oy + n()];
      cubic(a[0], a[1], a[2], a[3], a[4], a[5]); cx = a[2]; cy = a[3]; x = a[4]; y = a[5];
    } else if (C === "S") {
      const [rx_, ry_] = prev === "C" || prev === "S" ? [2 * x - cx, 2 * y - cy] : [x, y];
      const a = [ox + n(), oy + n(), ox + n(), oy + n()];
      cubic(rx_, ry_, a[0], a[1], a[2], a[3]); cx = a[0]; cy = a[1]; x = a[2]; y = a[3];
    } else if (C === "Q") {
      const a = [ox + n(), oy + n(), ox + n(), oy + n()];
      quad(a[0], a[1], a[2], a[3]); cx = a[0]; cy = a[1]; x = a[2]; y = a[3];
    } else if (C === "T") {
      const [qx, qy] = prev === "Q" || prev === "T" ? [2 * x - cx, 2 * y - cy] : [x, y];
      const a = [ox + n(), oy + n()];
      quad(qx, qy, a[0], a[1]); cx = qx; cy = qy; x = a[0]; y = a[1];
    } else if (C === "A") {
      const rx = n(), ry = n(), phi = n(), large = flag(), sweep = flag();
      const ex = ox + n(), ey = oy + n();
      arc(rx, ry, phi, large, sweep, ex, ey); x = ex; y = ey;
    } else break;
    if (!Number.isFinite(x) || !Number.isFinite(y)) break;
    prev = C;
  }
  return pts.filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
}
