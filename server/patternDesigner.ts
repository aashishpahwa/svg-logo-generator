/**
 * AI pattern design for the SVG pattern generator. Turns a plain-language brief ("hearts and
 * arrows for a Valentine's sale", "a calm grid for a fintech homepage") into a pattern the
 * client can draw: which icons to repeat (drawn by the model as 24 x 24 SVG paths), how to lay
 * them out, and colors that suit the brief.
 *
 * Free and anonymous, like the rest of the pattern tool, so it is rate limited per visitor and
 * overall. Everything the model returns is validated; path data is checked character by
 * character before it can reach an SVG. Without MIMO_API_KEY, or when MiMo fails, it falls back
 * to matching the brief against the built-in icon library.
 *
 * MiMo decides what each icon is and which features make it recognizable, and draws a simple
 * version. When FAL_KEY is set, each icon is then painted as a silhouette by an image model and
 * traced (server/iconTracer.ts), which draws complex shapes far better; MiMo's own drawing is
 * the fallback when a trace fails or the daily image budget is spent.
 */
import type { Express, Request, Response } from "express";
import { z } from "zod";
import { MAX_MOTIFS, cleanMotif, matchLibrary, type Motif } from "@shared/motifs";
import { callMimo, hasMimoKey } from "./promptRefiner";
import { drawTracedIcon } from "./iconTracer";

/** Keep in sync with PATTERNS in client/src/lib/patterns.ts. */
const GEOMETRIC = [
  "dots", "polka", "grid", "graph", "stripes", "lines", "checker", "plus", "cross", "triangles",
  "hexagons", "waves", "zigzag", "rings", "isometric", "diamonds", "bricks", "topography", "confetti",
] as const;

export type PatternDesign = {
  title: string;
  pattern: "motif" | (typeof GEOMETRIC)[number];
  motifs: Motif[];
  layout: "grid" | "offset" | "scatter";
  turn: "none" | "tilt" | "random";
  /** spacing between motifs (motif) or tile size (geometric), px */
  size: number;
  /** motif size (motif) or line width / dot size (geometric), px */
  weight: number;
  fg: string;
  bg: string;
  opacity: number;
  angle: number;
  fade: "none" | "center" | "top" | "bottom";
  /** traced: icons painted by the image model and traced; ai: drawn by MiMo; library: matched */
  source: "traced" | "ai" | "library";
};

/** What MiMo said each icon should be, plus its own drawing when that passed validation. */
export type IconSpec = { name: string; features: string; drawn: Motif | null };

const SYSTEM = `You design seamless background patterns for websites and landing pages, and you draw the icons in them.
The user describes what they want or what the site is about. Reply with ONE JSON object and nothing else.

Schema:
{
  "title": short name for the pattern, max 4 words,
  "pattern": "motif" to repeat icons, or one of ${GEOMETRIC.map((g) => `"${g}"`).join(", ")} when the brief asks for a plain geometric texture,
  "motifs": 1 to ${MAX_MOTIFS} icons (only when pattern is "motif"). Each:
    {"name": "...", "features": "the 2 to 4 visual features that make it recognizable", "parts": [{"mode": "fill" | "cutout" | "stroke", "d": "SVG path data"}]},
  "layout": "grid" | "offset" | "scatter",
  "turn": "none" | "tilt" | "random",
  "spacing": distance between icons in px, 24 to 160,
  "iconSize": icon size in px, 12 to 64,
  "fg": icon color as #rrggbb,
  "bg": background color as #rrggbb,
  "opacity": icon opacity 0.06 to 0.6 (background patterns sit behind text, so usually 0.12 to 0.3),
  "fade": "none" | "center" | "top" | "bottom"
}

Drawing the icons. This matters most: a stranger must name each icon at a glance.
- First write "features": what makes the thing recognizable, not just its outline. A planet is a sphere AND a tilted ring. A rocket is a pointed body, a round window, two fins and a flame. A cat is a round face, two pointed ears and eyes. A coffee cup is a cup, a handle and steam.
- Then draw every listed feature. Never return a bare circle, square, oval or blob for something that is not literally a dot or a shape. If one icon could be mistaken for a plain shape, add the feature that tells it apart.
- Draw in a 24 x 24 box, coordinates between 1 and 23, filling most of the box and centered on 12,12.
- Use only path data (M L H V C S Q T A Z, absolute or relative). No transforms, no other elements, no text or letters.
- Modes:
  "fill": solid shapes. A part can hold several subpaths; overlapping subpaths merge.
  "cutout": solid shape with holes. Put the outer shape and the holes in the SAME part; each inner subpath becomes a hole (windows, eyes, a donut's middle). Use this for details inside a solid icon, since a fill drawn on top of a fill is invisible.
  "stroke": line art drawn with a 2 px round line, like clean UI icon sets.
- Icons render small, 12 to 28 px wide, often faint. Prefer bold solid silhouettes, with cutouts for inner details. Keep every detail, hole and gap at least 2 units wide; thinner details disappear. Use 1 to 3 parts and under 600 characters of path data per icon.
- When the brief names several things (rockets and planets), make one icon for each, up to ${MAX_MOTIFS}, in one consistent style (all solid, or all line).

Choosing the rest:
- "offset" rows suit most icons, "grid" is formal and tidy, "scatter" feels playful and hand placed.
- "tilt" leans icons left and right for energy, "random" spins them (scatter looks best with random or tilt).
- Pick colors from the brief's mood and industry. The background is usually light and quiet; use a dark background only when the brief asks for dark, night, space or bold.
- The pattern must stay subtle enough to put a headline on top of it.

Example for "rockets and planets for a space startup":
{"title":"Rockets and planets","pattern":"motif","motifs":[{"name":"Rocket","features":"pointed body, round window, two fins, flame","parts":[{"mode":"cutout","d":"M12 2c3.5 2.5 5 6.5 5 11v3H7v-3c0-4.5 1.5-8.5 5-11zM10 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0z"},{"mode":"fill","d":"M7 12.5 4 15.5V19l3-2.2zM17 12.5l3 3V19l-3-2.2zM10 17.5h4L12 22z"}]},{"name":"Planet","features":"solid sphere, tilted ring around it","parts":[{"mode":"fill","d":"M6 12a6 6 0 1 0 12 0 6 6 0 1 0-12 0z"},{"mode":"stroke","d":"M2.49 16.44A10.5 3.5-25 1 0 21.51 7.56 10.5 3.5-25 1 0 2.49 16.44z"}]}],"layout":"offset","turn":"tilt","spacing":56,"iconSize":20,"fg":"#a5b4fc","bg":"#0b1020","opacity":0.3,"fade":"center"}

Another icon, for "a pet cafe": {"name":"Cat","features":"round face, two pointed ears, two eyes, nose","parts":[{"mode":"cutout","d":"M4 3l4.5 4h7L20 3v10c0 4.4-3.6 8-8 8s-8-3.6-8-8zM8 12.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0zM13 12.5a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0zM10.5 16h3L12 17.5z"}]}`;

const hex = z
  .string()
  .regex(/^#?[0-9a-fA-F]{6}$/)
  .transform((v) => (v.startsWith("#") ? v : `#${v}`).toLowerCase());

const num = (lo: number, hi: number, d: number) =>
  z.preprocess((v) => (typeof v === "string" ? Number(v) : v), z.number().finite())
    .catch(d)
    .transform((v) => Math.min(hi, Math.max(lo, v)));

const replySchema = z.object({
  title: z.string().catch("Custom pattern").transform((s) => s.slice(0, 40)),
  pattern: z.enum(["motif", ...GEOMETRIC]).catch("motif"),
  motifs: z.array(z.unknown()).catch([]),
  layout: z.enum(["grid", "offset", "scatter"]).catch("offset"),
  turn: z.enum(["none", "tilt", "random"]).catch("none"),
  spacing: num(12, 200, 56),
  iconSize: num(8, 120, 18),
  fg: hex.catch("#111113"),
  bg: hex.catch("#ffffff"),
  opacity: num(0.04, 1, 0.22),
  fade: z.enum(["none", "center", "top", "bottom"]).catch("center"),
});

/** Pull the first JSON object out of a reply, tolerating code fences and chatter around it. */
function extractJson(text: string): unknown {
  const s = text.replace(/```(?:json)?/gi, "");
  const a = s.indexOf("{");
  const b = s.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("no JSON object in the reply");
  return JSON.parse(s.slice(a, b + 1));
}

export function parseDesign(text: string): (PatternDesign & { specs: IconSpec[] }) | null {
  let raw: unknown;
  try {
    raw = extractJson(text);
  } catch {
    return null;
  }
  const parsed = replySchema.safeParse(raw);
  if (!parsed.success) return null;
  const r = parsed.data;
  const specs: IconSpec[] = r.motifs.slice(0, MAX_MOTIFS).map((raw: any) => {
    const drawn = cleanMotif(raw);
    const name = drawn?.name ?? (typeof raw?.name === "string" ? raw.name.replace(/[^A-Za-z0-9\u00C0-\u024F '&-]/g, "").trim().slice(0, 32) : "");
    const features = typeof raw?.features === "string" ? raw.features.replace(/[\r\n]+/g, " ").slice(0, 160) : "";
    return { name, features, drawn };
  }).filter((s) => s.name || s.drawn);
  const motifs = specs.map((s) => s.drawn).filter((m): m is Motif => !!m);
  if (r.pattern === "motif" && !specs.length) return null;
  return {
    specs,
    title: r.title,
    pattern: r.pattern,
    motifs,
    layout: r.layout,
    turn: r.layout === "scatter" && r.turn === "none" ? "random" : r.turn,
    size: Math.round(r.pattern === "motif" ? Math.max(r.spacing, r.iconSize * 1.2) : r.spacing),
    weight: r.pattern === "motif" ? Math.round(r.iconSize) : 1.5,
    fg: r.fg,
    bg: r.bg,
    opacity: Math.round(r.opacity * 100) / 100,
    angle: 0,
    fade: r.fade,
    source: "ai",
  };
}

function libraryDesign(brief: string): PatternDesign | null {
  const found = matchLibrary(brief);
  if (!found.length) return null;
  return {
    title: found.map((m) => m.name).join(" and "),
    pattern: "motif",
    motifs: found.map(({ name, parts }) => ({ name, parts })),
    layout: "offset",
    turn: "none",
    size: 56,
    weight: 16,
    fg: "#111113",
    bg: "#ffffff",
    opacity: 0.2,
    angle: 0,
    fade: "center",
    source: "library",
  };
}

/* ---------- traced icons ---------- */

/**
 * Image-model budget: each traced pattern costs one image per icon (about $0.008 each with Krea
 * 2 Turbo), so cap the patterns traced per day across everyone. Past the cap, MiMo's own drawings
 * are used. About 800 x 3 x $0.008 = $19 a day at worst.
 */
const TRACE_PER_DAY = Number(process.env.PATTERN_TRACE_PER_DAY) || 800;
const TRACE_TIMEOUT_MS = 45_000;
let traceHits: number[] = [];

function traceBudgetLeft(): boolean {
  const now = Date.now();
  traceHits = traceHits.filter((t) => now - t < 86_400_000);
  return traceHits.length < TRACE_PER_DAY;
}

/** Replace each icon with a traced silhouette where that works; keep MiMo's drawing otherwise. */
async function traceIcons(specs: IconSpec[]): Promise<{ motifs: Motif[]; traced: number }> {
  traceHits.push(Date.now());
  const started = Date.now();
  const results = await Promise.allSettled(
    specs.map((s) =>
      Promise.race([
        drawTracedIcon(s.name || "icon", s.features, Math.floor(Math.random() * 1e9)),
        new Promise<null>((_, rej) => setTimeout(() => rej(new Error("trace timed out")), TRACE_TIMEOUT_MS)),
      ]),
    ),
  );
  let traced = 0;
  const motifs = specs
    .map((s, i) => {
      const r = results[i];
      if (r.status === "fulfilled" && r.value) {
        traced++;
        return { name: s.name || s.drawn?.name || "Icon", parts: [r.value] };
      }
      if (r.status === "rejected") console.warn(`Tracing "${s.name}" failed:`, r.reason);
      return s.drawn;
    })
    .filter((m): m is Motif => !!m);
  console.log(`Pattern icons: ${traced}/${specs.length} traced in ${Date.now() - started}ms`);
  return { motifs, traced };
}

/* ---------- limits: anonymous, so cap per visitor and overall ---------- */

const PER_MINUTE = 6;
const PER_DAY = 30;
const GLOBAL_PER_HOUR = 300;
const hits = new Map<string, number[]>();
let globalHits: number[] = [];

function visitor(req: Request): string {
  // Cloudflare sits in front of production; without it, fall back to the socket address.
  const cf = req.headers["cf-connecting-ip"];
  return (typeof cf === "string" && cf) || req.ip || "unknown";
}

function overLimit(key: string): string | null {
  const now = Date.now();
  globalHits = globalHits.filter((t) => now - t < 3_600_000);
  if (globalHits.length >= GLOBAL_PER_HOUR) return "The pattern designer is busy right now. Try again in a few minutes, or pick icons by hand.";
  const list = (hits.get(key) ?? []).filter((t) => now - t < 86_400_000);
  if (list.filter((t) => now - t < 60_000).length >= PER_MINUTE) return "That's a lot of patterns in a minute. Wait a moment and try again.";
  if (list.length >= PER_DAY) return "You've reached today's limit for AI patterns. Picking icons by hand still works.";
  list.push(now);
  hits.set(key, list);
  globalHits.push(now);
  if (hits.size > 20_000) hits.clear();
  return null;
}

const bodySchema = z.object({ brief: z.string().trim().min(2).max(300) });

export function registerPatternRoutes(app: Express) {
  app.post("/api/pattern/design", async (req: Request, res: Response) => {
    const body = bodySchema.safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: "Describe the pattern in a few words (up to 300 characters)." });
    const { brief } = body.data;

    const limited = overLimit(visitor(req));
    if (limited) return res.status(429).json({ error: limited });

    if (hasMimoKey()) {
      // one retry: the model occasionally returns a path that fails validation
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const text = await callMimo(SYSTEM, `Brief: ${brief}`, { maxTokens: 2400, timeoutMs: 40_000, label: "pattern design" });
          const parsed = parseDesign(text);
          if (!parsed) {
            console.warn("Pattern design reply failed validation:", text.slice(0, 400));
            continue;
          }
          const { specs, ...design } = parsed;
          if (design.pattern === "motif" && process.env.FAL_KEY && traceBudgetLeft()) {
            const { motifs, traced } = await traceIcons(specs);
            if (!motifs.length) continue;
            return res.json({ ...design, motifs, source: traced ? "traced" : "ai" } satisfies PatternDesign);
          }
          if (design.pattern === "motif" && !design.motifs.length) continue;
          return res.json(design satisfies PatternDesign);
        } catch (err) {
          console.error("Pattern design via MiMo failed:", err);
          break;
        }
      }
    }

    const fallback = libraryDesign(brief);
    if (fallback) return res.json(fallback);
    return res.status(503).json({ error: "The AI designer couldn't draw that right now. Pick icons from the library below instead." });
  });
}
