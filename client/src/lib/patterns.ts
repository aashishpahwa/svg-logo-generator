/*
 * SVG pattern engine for the pattern generator. Pure functions, no DOM.
 *
 * Every pattern draws one seamless tile. The tile is written as small as it can be:
 * all shapes of one kind merge into a single <path>, numbers are rounded and lose their
 * leading zero, colors shorten to 3 digits, and tile sizes stay whole pixels so browsers
 * repeat them without hairline seams. The CSS export puts that tile in a data URI that
 * is URL-encoded rather than base64, which is about a third smaller.
 */

import { LIBRARY_BY_ID, MAX_MOTIFS, cleanMotif, motifBox, type Motif } from "@shared/motifs";

export type Fade = "none" | "center" | "top" | "bottom";
export type Layout = "grid" | "offset" | "scatter";
export type Turn = "none" | "tilt" | "random";

export type PatternState = {
  id: PatternId;
  /** tile size in px */
  size: number;
  /** line width, dot radius or gap, depending on the pattern */
  weight: number;
  fg: string;
  bg: string;
  transparent: boolean;
  /** 0 to 1 */
  opacity: number;
  /** degrees, 0 to 179 */
  angle: number;
  seed: number;
  fade: Fade;
  /** the motif pattern: what to repeat and how */
  motifs: Motif[];
  layout: Layout;
  turn: Turn;
};

type Shape = { d: string; stroke?: boolean; alpha?: number; round?: boolean; /** stroke width override */ width?: number };
type Tile = { w: number; h: number; shapes: Shape[]; /** ready-made markup, for motif tiles */ raw?: string };

type Range = { min: number; max: number; def: number; step: number };

type DefBase = {
  name: string;
  note: string;
  size: Range;
  /** null when the pattern has no weight control */
  weight: (Range & { label: string }) | null;
  seeded?: boolean;
  tile: (s: number, k: number, seed: number, st: PatternState) => Tile;
};

const def = <const I extends string>(id: I, d: DefBase) => ({ id, ...d });

export type PatternDef = DefBase & { id: PatternId };

/* ------------------------------------------------------------------------------------------ */
/* Number and path writing                                                                      */
/* ------------------------------------------------------------------------------------------ */

/** Round to `p` decimals and drop the leading zero: 0.5 -> ".5", -0.25 -> "-.25". */
export function num(v: number, p = 2): string {
  const m = 10 ** p;
  const r = Math.round(v * m) / m;
  let s = String(r === 0 ? 0 : r);
  if (s.startsWith("0.")) s = s.slice(1);
  else if (s.startsWith("-0.")) s = "-" + s.slice(2);
  return s;
}

/** Join numbers with the fewest separators SVG path syntax allows. */
function nums(values: number[], p = 2): string {
  let out = "";
  let prev = "";
  for (const v of values) {
    const s = num(v, p);
    const glue = out && !(s[0] === "-" || (s[0] === "." && prev.includes(".")));
    out += (glue ? " " : "") + s;
    prev = s;
  }
  return out;
}

const rect = (x: number, y: number, w: number, h: number) => `M${nums([x, y])}h${num(w)}v${num(h)}h${num(-w)}z`;

const circle = (cx: number, cy: number, r: number) =>
  `M${nums([cx - r, cy])}a${nums([r, r, 0, 1, 0, 2 * r, 0])}a${nums([r, r, 0, 1, 0, -2 * r, 0])}`;

/** A polyline as one absolute move and relative line-tos. */
function poly(pts: [number, number][], p = 2, close = false): string {
  const m = 10 ** p;
  const rd = (v: number) => Math.round(v * m) / m;
  // relative steps are measured from the rounded previous point, so rounding never drifts
  let px = rd(pts[0][0]);
  let py = rd(pts[0][1]);
  const start = nums([px, py], p);
  const rel: number[] = [];
  for (let i = 1; i < pts.length; i++) {
    const x = rd(pts[i][0]);
    const y = rd(pts[i][1]);
    rel.push(x - px, y - py);
    px = x;
    py = y;
  }
  return `M${start}l${nums(rel, p)}${close ? "z" : ""}`;
}

const line = (x1: number, y1: number, x2: number, y2: number) => poly([[x1, y1], [x2, y2]]);

/** Shorten #aabbcc to #abc and lower-case it. */
export function shortHex(hex: string): string {
  const h = normalizeHex(hex);
  if (h[1] === h[2] && h[3] === h[4] && h[5] === h[6]) return `#${h[1]}${h[3]}${h[5]}`;
  return h;
}

export function normalizeHex(hex: string): string {
  let h = hex.trim().toLowerCase().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/.test(h)) h = h.split("").map((c) => c + c).join("");
  if (!/^[0-9a-f]{6}$/.test(h)) return "#000000";
  return `#${h}`;
}

export const isHex = (v: string) => /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim());

/* ------------------------------------------------------------------------------------------ */
/* Seeded randomness and periodic noise (topography, confetti)                                  */
/* ------------------------------------------------------------------------------------------ */

function rng(seed: number) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A smooth field that wraps at the edges of the unit square, so the tile repeats seamlessly:
 * a sum of sine waves whose frequencies are whole numbers of cycles per tile.
 */
function periodicNoise(seed: number) {
  const r = rng(seed);
  const waves: { m: number; n: number; amp: number; phase: number }[] = [];
  for (let m = -3; m <= 3; m++) {
    for (let n = 0; n <= 3; n++) {
      if (n === 0 && m <= 0) continue; // (m, n) and (-m, -n) are the same wave
      const f = Math.hypot(m, n);
      if (f > 3.2) continue;
      waves.push({ m, n, amp: (0.35 + r()) / f ** 1.6, phase: r() * Math.PI * 2 });
    }
  }
  const TAU = Math.PI * 2;
  return (u: number, v: number) => {
    let sum = 0;
    for (const w of waves) sum += w.amp * Math.sin(TAU * (w.m * u + w.n * v) + w.phase);
    return sum;
  };
}

/** Ramer-Douglas-Peucker: drop points that sit within `eps` of the line between their neighbours. */
function simplify(pts: [number, number][], eps: number): [number, number][] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a];
    const [bx, by] = pts[b];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    let far = -1;
    let best = eps;
    for (let i = a + 1; i < b; i++) {
      const dist = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len;
      if (dist > best) {
        best = dist;
        far = i;
      }
    }
    if (far > 0) {
      keep[far] = 1;
      stack.push([a, far], [far, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Contour lines of periodic noise, via marching squares, joined into polylines. */
function contours(s: number, seed: number, levels: number): string {
  const N = 56;
  // one extra cell past every edge: a line that runs close to an edge gets drawn on both sides
  // of it, so the stroke is never cut in half where tiles meet
  const E = 1;
  const M = N + 2 * E + 1;
  const noise = periodicNoise(seed);
  const field = new Float64Array(M * M);
  let lo = Infinity;
  let hi = -Infinity;
  for (let j = 0; j < M; j++) {
    for (let i = 0; i < M; i++) {
      const v = noise((((i - E) % N) + N) % N / N, (((j - E) % N) + N) % N / N);
      field[j * M + i] = v;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  const at = (i: number, j: number) => field[(j + E) * M + (i + E)];
  const step = s / N;
  const paths: string[] = [];

  for (let l = 1; l <= levels; l++) {
    const t = lo + ((hi - lo) * l) / (levels + 1);
    const segs: [number, number, number, number][] = [];
    const lerp = (a: number, b: number) => (t - a) / (b - a);

    for (let j = -E; j < N + E; j++) {
      for (let i = -E; i < N + E; i++) {
        const a = at(i, j);
        const b = at(i + 1, j);
        const c = at(i + 1, j + 1);
        const d = at(i, j + 1);
        const idx = (a > t ? 8 : 0) | (b > t ? 4 : 0) | (c > t ? 2 : 0) | (d > t ? 1 : 0);
        if (idx === 0 || idx === 15) continue;
        // edge points, in grid units
        const top: [number, number] = [i + lerp(a, b), j];
        const right: [number, number] = [i + 1, j + lerp(b, c)];
        const bottom: [number, number] = [i + lerp(d, c), j + 1];
        const left: [number, number] = [i, j + lerp(a, d)];
        const push = (p: [number, number], q: [number, number]) => segs.push([p[0], p[1], q[0], q[1]]);
        const centerHigh = (a + b + c + d) / 4 > t;
        switch (idx) {
          case 1: case 14: push(left, bottom); break;
          case 2: case 13: push(bottom, right); break;
          case 3: case 12: push(left, right); break;
          case 4: case 11: push(top, right); break;
          case 6: case 9: push(top, bottom); break;
          case 7: case 8: push(left, top); break;
          case 5: if (centerHigh) { push(left, top); push(bottom, right); } else { push(left, bottom); push(top, right); } break;
          case 10: if (centerHigh) { push(left, bottom); push(top, right); } else { push(left, top); push(bottom, right); } break;
        }
      }
    }

    // join segments that share endpoints into polylines
    const key = (x: number, y: number) => `${Math.round(x * 1e4)},${Math.round(y * 1e4)}`;
    const ends = new Map<string, number[]>();
    segs.forEach((sg, n) => {
      for (const k of [key(sg[0], sg[1]), key(sg[2], sg[3])]) {
        const list = ends.get(k);
        if (list) list.push(n);
        else ends.set(k, [n]);
      }
    });
    const used = new Uint8Array(segs.length);
    const next = (x: number, y: number) => (ends.get(key(x, y)) ?? []).find((n) => !used[n]);

    for (let n0 = 0; n0 < segs.length; n0++) {
      if (used[n0]) continue;
      used[n0] = 1;
      const pts: [number, number][] = [[segs[n0][0], segs[n0][1]], [segs[n0][2], segs[n0][3]]];
      for (const dir of [1, -1]) {
        for (;;) {
          const [x, y] = dir === 1 ? pts[pts.length - 1] : pts[0];
          const n = next(x, y);
          if (n === undefined) break;
          used[n] = 1;
          const sg = segs[n];
          const forward = key(sg[0], sg[1]) === key(x, y);
          const p: [number, number] = forward ? [sg[2], sg[3]] : [sg[0], sg[1]];
          if (dir === 1) pts.push(p);
          else pts.unshift(p);
        }
      }
      const scaled = simplify(pts.map(([x, y]) => [x * step, y * step] as [number, number]), 0.4);
      // skip specks: tiny closed loops read as dirt, not contours
      let len = 0;
      for (let n = 1; n < scaled.length; n++) len += Math.hypot(scaled[n][0] - scaled[n - 1][0], scaled[n][1] - scaled[n - 1][1]);
      if (scaled.length >= 2 && len > s * 0.06) paths.push(poly(scaled, 1));
    }
  }
  return paths.join("");
}

/** Small shapes scattered with even spacing; anything near an edge is drawn again on the far side. */
function confetti(s: number, k: number, seed: number): Shape[] {
  const r = rng(seed);
  const count = 16;
  const minGap = s / Math.sqrt(count) * 0.8;
  const spots: [number, number][] = [];
  for (let tries = 0; spots.length < count && tries < 2000; tries++) {
    const x = r() * s;
    const y = r() * s;
    const ok = spots.every(([px, py]) => {
      const dx = Math.min(Math.abs(px - x), s - Math.abs(px - x));
      const dy = Math.min(Math.abs(py - y), s - Math.abs(py - y));
      return Math.hypot(dx, dy) >= minGap;
    });
    if (ok) spots.push([x, y]);
  }

  let dots = "";
  let bars = "";
  spots.forEach(([x, y], i) => {
    const kind = i % 3;
    const reach = k * 3;
    const xs = [x, ...(x < reach ? [x + s] : []), ...(x > s - reach ? [x - s] : [])];
    const ys = [y, ...(y < reach ? [y + s] : []), ...(y > s - reach ? [y - s] : [])];
    const a = r() * Math.PI;
    for (const cx of xs) {
      for (const cy of ys) {
        if (kind === 0) dots += circle(cx, cy, k);
        else if (kind === 1) {
          // a square turned by a random angle
          const h = k * 1.1;
          const c = Math.cos(a) * h;
          const sn = Math.sin(a) * h;
          dots += poly([[cx - c + sn, cy - sn - c], [cx + c + sn, cy + sn - c], [cx + c - sn, cy + sn + c], [cx - c - sn, cy - sn + c]], 2, true);
        } else {
          const l = k * 2.4;
          bars += line(cx - Math.cos(a) * l, cy - Math.sin(a) * l, cx + Math.cos(a) * l, cy + Math.sin(a) * l);
        }
      }
    }
  });
  return [{ d: dots }, { d: bars, stroke: true, round: true, width: k * 0.8 }].filter((x) => x.d);
}

/**
 * Any icon, repeated. Each motif is drawn once in <defs>, centered on 0,0 at the motif size,
 * and the tile places it with <use>: a few dozen bytes per copy instead of the whole path.
 * Copies that cross an edge are placed again on the opposite side so the tile wraps.
 */
function motifTile(st: PatternState, fg: string, opacity: number): Tile {
  const ms = (st.motifs.length ? st.motifs : [LIBRARY_BY_ID.sparkle]).slice(0, MAX_MOTIFS);
  const m = ms.length;
  const c = st.size;
  const k = st.weight;
  const r = rng(st.seed);
  const ids = "abc";

  let defs = "";
  ms.forEach((mo, i) => {
    const [bx, by, bw, bh] = motifBox(mo);
    const sc = k / Math.max(bw, bh);
    const tx = -(bx + bw / 2) * sc;
    const ty = -(by + bh / 2) * sc;
    const parts = mo.parts
      .map((p) =>
        p.mode === "stroke"
          ? `<path d='${p.d}' fill='none' stroke='${fg}' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/>`
          : p.mode === "cutout"
            ? `<path d='${p.d}' fill-rule='evenodd'/>`
            : `<path d='${p.d}'/>`,
      )
      .join("");
    defs += `<g id='${ids[i]}' fill='${fg}' transform='matrix(${num(sc, 4)} 0 0 ${num(sc, 4)} ${num(tx)} ${num(ty)})'>${parts}</g>`;
  });

  type Spot = { x: number; y: number; i: number; rot: number; sc: number };
  const spots: Spot[] = [];
  // Tilted motifs lean left and right in turn. With an even number of motifs the lean follows
  // the column, so each motif gets both leans; the tile is widened to an even count to repeat.
  const tilt = st.turn === "tilt";
  const even = (n: number) => (tilt && n % 2 ? n * 2 : n);
  const turn = (i: number, j: number) =>
    tilt ? ((m % 2 ? i + j : i) % 2 ? 14 : -14) : st.turn === "random" ? Math.round(r() * 360) : 0;
  let W: number;
  let H: number;

  if (st.layout === "scatter") {
    W = H = Math.round(c * 3);
    const count = 9;
    const gap = (W / Math.sqrt(count)) * 0.78;
    const pts: [number, number][] = [];
    for (let tries = 0; pts.length < count && tries < 3000; tries++) {
      const x = r() * W;
      const y = r() * H;
      const ok = pts.every(([px, py]) => {
        const dx = Math.min(Math.abs(px - x), W - Math.abs(px - x));
        const dy = Math.min(Math.abs(py - y), H - Math.abs(py - y));
        return Math.hypot(dx, dy) >= gap;
      });
      if (ok) pts.push([x, y]);
    }
    pts.forEach(([x, y], n) =>
      spots.push({
        x,
        y,
        i: n % m,
        rot: st.turn === "none" ? 0 : st.turn === "tilt" ? (n % 2 ? 16 : -16) : Math.round(r() * 360),
        sc: 0.8 + r() * 0.4,
      }),
    );
  } else if (st.layout === "grid") {
    const n = even(m);
    W = H = n * c;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) spots.push({ x: (i + 0.5) * c, y: (j + 0.5) * c, i: (i + j) % m, rot: turn(i, j), sc: 1 });
  } else {
    // offset rows, like bricks; the tile holds enough rows for the motif order to repeat
    const rows = m % 2 ? 2 * m : m;
    const cols = even(m);
    W = cols * c;
    H = rows * c;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) spots.push({ x: (i + 0.5 + (j % 2) * 0.5) * c, y: (j + 0.5) * c, i: (i + j) % m, rot: turn(i, j), sc: 1 });
  }

  let uses = "";
  for (const sp of spots) {
    const reach = k * sp.sc * 0.75 + 1;
    for (const dx of [0, -W, W]) {
      for (const dy of [0, -H, H]) {
        const x = sp.x + dx;
        const y = sp.y + dy;
        if (x < -reach || x > W + reach || y < -reach || y > H + reach) continue;
        const scaled = Math.abs(sp.sc - 1) > 0.005;
        uses += sp.rot || scaled
          ? `<use href='#${ids[sp.i]}' transform='translate(${num(x, 1)} ${num(y, 1)})${sp.rot ? `rotate(${sp.rot})` : ""}${scaled ? `scale(${num(sp.sc)})` : ""}'/>`
          : `<use href='#${ids[sp.i]}' x='${num(x, 1)}' y='${num(y, 1)}'/>`;
      }
    }
  }
  const body = `<defs>${defs}</defs>${opacity < 0.995 ? `<g opacity='${num(opacity)}'>${uses}</g>` : uses}`;
  return { w: W, h: H, shapes: [], raw: body };
}

/* ------------------------------------------------------------------------------------------ */
/* The patterns                                                                                 */
/* ------------------------------------------------------------------------------------------ */

const R3 = Math.sqrt(3);
const line_ = (label = "Line width", min = 0.5, max = 8, def = 1, step = 0.5) => ({ label, min, max, def, step });

export const PATTERNS = [
  def("motif", {
    name: "Any icon",
    note: "Hearts, arrows, coffee cups: describe it or pick icons",
    size: { min: 12, max: 200, def: 56, step: 1 },
    weight: line_("Icon size", 4, 120, 16, 1),
    tile: () => ({ w: 1, h: 1, shapes: [] }), // drawn by motifTile
  }),
  def("dots", {
    name: "Dots",
    note: "An even dot grid, the classic hero background",
    size: { min: 8, max: 80, def: 22, step: 1 },
    weight: line_("Dot size", 0.5, 12, 1.5, 0.5),
    tile: (s, k) => ({ w: s, h: s, shapes: [{ d: circle(s / 2, s / 2, Math.min(k, s / 2 - 0.25)) }] }),
  }),
  def("polka", {
    name: "Polka",
    note: "Dots on an offset grid",
    size: { min: 10, max: 100, def: 28, step: 1 },
    weight: line_("Dot size", 0.5, 12, 2, 0.5),
    tile: (s, k) => {
      const r = Math.min(k, s / 4 - 0.25);
      return { w: s, h: s, shapes: [{ d: circle(s / 4, s / 4, r) + circle((3 * s) / 4, (3 * s) / 4, r) }] };
    },
  }),
  def("grid", {
    name: "Grid",
    note: "Square cells with crisp hairlines",
    size: { min: 8, max: 120, def: 32, step: 1 },
    weight: line_(),
    tile: (s, k) => ({ w: s, h: s, shapes: [{ d: rect(0, 0, s, k) + rect(0, 0, k, s) }] }),
  }),
  def("graph", {
    name: "Graph paper",
    note: "Major cells split into five fine ones",
    size: { min: 40, max: 240, def: 100, step: 5 },
    weight: line_(),
    tile: (s, k) => {
      let minor = "";
      const m = Math.max(k / 2, 0.5);
      for (let i = 1; i < 5; i++) minor += rect(0, (i * s) / 5, s, m) + rect((i * s) / 5, 0, m, s);
      return { w: s, h: s, shapes: [{ d: minor, alpha: 0.45 }, { d: rect(0, 0, s, k) + rect(0, 0, k, s) }] };
    },
  }),
  def("stripes", {
    name: "Stripes",
    note: "Diagonal stripes at 45°",
    size: { min: 6, max: 80, def: 16, step: 1 },
    weight: line_("Stripe width", 0.5, 30, 3, 0.5),
    tile: (s, k) => {
      // lines x + y = c for c = 0, s and 2s, run past the tile so the edges meet cleanly
      const d = [0, s, 2 * s].map((c) => line(-1, c + 1, c + 1, -1)).join("");
      return { w: s, h: s, shapes: [{ d, stroke: true, width: Math.min(k, s / R3) }] };
    },
  }),
  def("lines", {
    name: "Lines",
    note: "Horizontal pinstripes",
    size: { min: 4, max: 80, def: 12, step: 1 },
    weight: line_(),
    tile: (s, k) => ({ w: s, h: s, shapes: [{ d: rect(0, 0, s, Math.min(k, s - 0.5)) }] }),
  }),
  def("checker", {
    name: "Checks",
    note: "A checkerboard; looks best faint",
    size: { min: 8, max: 120, def: 32, step: 2 },
    weight: null,
    tile: (s) => ({ w: s, h: s, shapes: [{ d: rect(0, 0, s / 2, s / 2) + rect(s / 2, s / 2, s / 2, s / 2) }] }),
  }),
  def("plus", {
    name: "Plus",
    note: "Small plus signs on a grid",
    size: { min: 12, max: 120, def: 36, step: 1 },
    weight: line_("Line width", 0.5, 8, 1.5, 0.5),
    tile: (s, k) => {
      const c = s / 2;
      const l = s * 0.18;
      return { w: s, h: s, shapes: [{ d: rect(c - l, c - k / 2, 2 * l, k) + rect(c - k / 2, c - l, k, 2 * l) }] };
    },
  }),
  def("cross", {
    name: "Crosses",
    note: "Rounded × marks on a grid",
    size: { min: 12, max: 120, def: 36, step: 1 },
    weight: line_("Line width", 0.5, 8, 1.5, 0.5),
    tile: (s) => {
      const c = s / 2;
      const l = s * 0.13;
      return { w: s, h: s, shapes: [{ d: line(c - l, c - l, c + l, c + l) + line(c + l, c - l, c - l, c + l), stroke: true, round: true }] };
    },
  }),
  def("triangles", {
    name: "Triangles",
    note: "Rows of triangles, every other row offset",
    size: { min: 12, max: 120, def: 36, step: 1 },
    weight: line_("Gap", 0, 20, 4, 0.5),
    tile: (s, k) => {
      const h = (s * R3) / 2;
      const tri = (cx: number, top: number) => {
        // shrink toward the centroid to open a gap of about k
        const g = Math.max(0, 1 - (k * R3) / s);
        const cy = top + (2 * h) / 3;
        const p = (x: number, y: number): [number, number] => [cx + (x - cx) * g, cy + (y - cy) * g];
        return poly([p(cx, top), p(cx + s / 2, top + h), p(cx - s / 2, top + h)], 2, true);
      };
      return { w: s, h: 2 * h, shapes: [{ d: tri(s / 2, 0) + tri(0, h) + tri(s, h) }] };
    },
  }),
  def("hexagons", {
    name: "Hexagons",
    note: "A honeycomb outline",
    size: { min: 12, max: 120, def: 32, step: 1 },
    weight: line_(),
    tile: (s) => {
      const r = s / 2;
      const w = R3 * r;
      // each hexagon owns three of its six edges (upper left, top, upper right, right),
      // so every edge is drawn once
      const y3 = (cx: number, cy: number) =>
        poly([[cx - w / 2, cy - r / 2], [cx, cy - r], [cx + w / 2, cy - r / 2], [cx + w / 2, cy + r / 2]]);
      // every hexagon whose edges touch the tile, including the ones whose edge lies on the
      // tile's border: a stroke on the border needs both of its halves
      const centers = [[0, 0], [w, 0], [-w / 2, 1.5 * r], [w / 2, 1.5 * r], [1.5 * w, 1.5 * r], [0, 3 * r], [w, 3 * r]];
      const d = centers.map(([x, y]) => y3(x, y)).join("");
      return { w, h: 3 * r, shapes: [{ d, stroke: true }] };
    },
  }),
  def("waves", {
    name: "Waves",
    note: "Soft parallel waves",
    size: { min: 16, max: 160, def: 48, step: 1 },
    weight: line_("Line width", 0.5, 8, 1.5, 0.5),
    tile: (s) => {
      const h = s / 2;
      const a = s * 0.24;
      const y = h / 2;
      return { w: s, h, shapes: [{ d: `M${nums([-s / 2, y])}q${nums([s / 4, -a, s / 2, 0])}t${nums([s / 2, 0])}t${nums([s / 2, 0])}t${nums([s / 2, 0])}`, stroke: true }] };
    },
  }),
  def("zigzag", {
    name: "Zigzag",
    note: "Sharp chevron rows",
    size: { min: 12, max: 120, def: 32, step: 1 },
    weight: line_("Line width", 0.5, 8, 1.5, 0.5),
    tile: (s) => {
      const h = s / 2;
      const a = s / 4;
      const c = h / 2;
      return {
        w: s,
        h,
        shapes: [{ d: poly([[-s / 2, c + a / 2], [0, c - a / 2], [s / 2, c + a / 2], [s, c - a / 2], [1.5 * s, c + a / 2]]), stroke: true }],
      };
    },
  }),
  def("rings", {
    name: "Rings",
    note: "Open circles on a grid",
    size: { min: 12, max: 120, def: 40, step: 1 },
    weight: line_(),
    tile: (s, k) => ({ w: s, h: s, shapes: [{ d: circle(s / 2, s / 2, s * 0.32), stroke: true, width: Math.min(k, s * 0.34) }] }),
  }),
  def("isometric", {
    name: "Isometric",
    note: "A triangle grid for technical pages",
    size: { min: 12, max: 120, def: 36, step: 1 },
    weight: line_(),
    tile: (a) => {
      const h = a * R3;
      const span = [-2, h + 2];
      // the line on the top edge is drawn again on the bottom edge, so both halves of its stroke show
      let d = line(-1, 0, a + 1, 0) + line(-1, h / 2, a + 1, h / 2) + line(-1, h, a + 1, h);
      for (let k = -1; k <= 1; k++) d += line(k * a + span[0] / R3, span[0], k * a + span[1] / R3, span[1]);
      for (let k = 0; k <= 2; k++) d += line(k * a - span[0] / R3, span[0], k * a - span[1] / R3, span[1]);
      return { w: a, h, shapes: [{ d, stroke: true }] };
    },
  }),
  def("diamonds", {
    name: "Diamonds",
    note: "A diagonal lattice",
    size: { min: 8, max: 120, def: 28, step: 1 },
    weight: line_(),
    tile: (s) => ({ w: s, h: s, shapes: [{ d: line(-1, -1, s + 1, s + 1) + line(s + 1, -1, -1, s + 1), stroke: true }] }),
  }),
  def("bricks", {
    name: "Bricks",
    note: "Offset courses of brick",
    size: { min: 16, max: 160, def: 48, step: 2 },
    weight: line_(),
    tile: (s, k) => {
      const h = s / 2;
      return { w: s, h: s, shapes: [{ d: rect(0, 0, s, k) + rect(0, h, s, k) + rect(0, 0, k, h) + rect(h, h, k, h) }] };
    },
  }),
  def("topography", {
    name: "Topography",
    note: "Contour lines from seeded noise; shuffle for a new map",
    size: { min: 160, max: 520, def: 320, step: 10 },
    weight: line_("Line width", 0.5, 4, 1, 0.25),
    seeded: true,
    tile: (s, _k, seed) => ({ w: s, h: s, shapes: [{ d: contours(s, seed, 9), stroke: true, round: true }] }),
  }),
  def("confetti", {
    name: "Confetti",
    note: "Scattered dots, squares and dashes; shuffle to rearrange",
    size: { min: 60, max: 320, def: 140, step: 5 },
    weight: line_("Piece size", 1, 8, 2.5, 0.5),
    seeded: true,
    tile: (s, k, seed) => ({ w: s, h: s, shapes: confetti(s, k, seed) }),
  }),
];

export type PatternId = (typeof PATTERNS)[number]["id"];

export const PATTERN_BY_ID = Object.fromEntries(PATTERNS.map((p) => [p.id, p])) as unknown as Record<PatternId, PatternDef>;

/* ------------------------------------------------------------------------------------------ */
/* Output                                                                                       */
/* ------------------------------------------------------------------------------------------ */

const XMLNS = "xmlns='http://www.w3.org/2000/svg'";

type Built = { w: number; h: number; vw: number; vh: number; body: string; scaled: boolean };

/** Draw the tile's shapes in the chosen color. Cached, since sliders redraw often. */
const cache = new Map<string, Built>();

export function drawTile(st: PatternState): Built {
  const pd = PATTERN_BY_ID[st.id];
  const k = pd.weight ? st.weight : 0;
  const motifKey = st.id === "motif" ? JSON.stringify([st.motifs, st.layout, st.turn]) : "";
  const keyStr = [st.id, st.size, k, st.seed, st.fg, st.opacity, motifKey].join("|");
  const hit = cache.get(keyStr);
  if (hit) return hit;

  const fg = shortHex(st.fg);
  const t = st.id === "motif" ? motifTile(st, fg, st.opacity) : pd.tile(st.size, k, st.seed, st);
  const body = t.raw ?? t.shapes
    .map((sh) => {
      const a = st.opacity * (sh.alpha ?? 1);
      const op = a < 0.995 ? ` ${sh.stroke ? "stroke" : "fill"}-opacity='${num(a)}'` : "";
      return sh.stroke
        ? `<path d='${sh.d}' fill='none' stroke='${fg}' stroke-width='${num(sh.width ?? k)}'${sh.round ? " stroke-linecap='round' stroke-linejoin='round'" : ""}${op}/>`
        : `<path d='${sh.d}' fill='${fg}'${op}/>`;
    })
    .join("");

  // Whole-pixel tiles: browsers snap repeated backgrounds to device pixels, and a fractional
  // tile shows a seam every repeat. Odd shapes (hexagons, triangles) stretch a hair instead.
  const W = Math.max(1, Math.round(t.w));
  const H = Math.max(1, Math.round(t.h));
  const out: Built = { w: W, h: H, vw: t.w, vh: t.h, body, scaled: Math.abs(W - t.w) > 0.001 || Math.abs(H - t.h) > 0.001 };
  if (cache.size > 400) cache.clear();
  cache.set(keyStr, out);
  return out;
}

const viewBox = (b: Built) => (b.scaled ? ` viewBox='0 0 ${num(b.vw)} ${num(b.vh)}' preserveAspectRatio='none'` : "");

/** The repeating tile on its own: the smallest file, used when there is no rotation. */
export function tileSvg(st: PatternState): string {
  const b = drawTile(st);
  return `<svg ${XMLNS} width='${b.w}' height='${b.h}'${viewBox(b)}>${b.body}</svg>`;
}

/** A full SVG that fills its box with the pattern, for rotation and for downloads. */
export function fullSvg(st: PatternState, opts: { width?: number; height?: number; background?: boolean; fade?: boolean } = {}): string {
  const b = drawTile(st);
  const size = opts.width && opts.height ? `width='${opts.width}' height='${opts.height}'` : "width='100%' height='100%'";
  const rot = st.angle % 180 ? ` patternTransform='rotate(${num(st.angle, 1)})'` : "";
  const fade = opts.fade && st.fade !== "none" ? st.fade : null;

  let defs = `<pattern id='p' width='${b.w}' height='${b.h}'${viewBox(b)} patternUnits='userSpaceOnUse'${rot}>${b.body}</pattern>`;
  if (fade === "center") {
    defs += `<radialGradient id='g'><stop offset='.15' stop-color='#fff'/><stop offset='1' stop-color='#fff' stop-opacity='0'/></radialGradient>`;
  } else if (fade) {
    defs += `<linearGradient id='g' x2='0' ${fade === "top" ? "y2='1'" : "y1='1'"}><stop offset='0' stop-color='#fff'/><stop offset='1' stop-color='#fff' stop-opacity='0'/></linearGradient>`;
  }
  if (fade) defs += `<mask id='m'><rect width='100%' height='100%' fill='url(#g)'/></mask>`;

  const bg = opts.background && !st.transparent ? `<rect width='100%' height='100%' fill='${shortHex(st.bg)}'/>` : "";
  return `<svg ${XMLNS} ${size}><defs>${defs}</defs>${bg}<rect width='100%' height='100%' fill='url(#p)'${fade ? " mask='url(#m)'" : ""}/></svg>`;
}

/** The SVG the CSS background uses: the bare tile, or a full-box SVG when rotated. */
export function backgroundSvg(st: PatternState): string {
  return st.angle % 180 ? fullSvg(st) : tileSvg(st);
}

/**
 * URL-encode an SVG for a CSS url(""). Only the characters that break in some browser are
 * escaped; base64 would add a third to the size and can't be gzipped as well.
 */
export function toDataUri(svg: string): string {
  return (
    "data:image/svg+xml," +
    svg.replace(/"/g, "'").replace(/[%#<>{}\r\n\t]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"))
  );
}

/** CSS mask for the fade, matching the SVG mask in fullSvg. */
export function fadeMask(fade: Fade): string | null {
  if (fade === "center") return "radial-gradient(closest-side,#000 15%,transparent)";
  if (fade === "top") return "linear-gradient(#000,transparent)";
  if (fade === "bottom") return "linear-gradient(transparent,#000)";
  return null;
}

export function cssSnippet(st: PatternState, selector = ".hero"): string {
  const url = `url("${toDataUri(backgroundSvg(st))}")`;
  const bg = st.transparent ? null : shortHex(st.bg);
  const mask = fadeMask(st.fade);
  if (!mask) {
    return `${selector} {\n${bg ? `  background-color: ${bg};\n` : ""}  background-image: ${url};\n}`;
  }
  return [
    `${selector} {`,
    "  position: relative;",
    "  isolation: isolate;",
    ...(bg ? [`  background-color: ${bg};`] : []),
    "}",
    `${selector}::before {`,
    '  content: "";',
    "  position: absolute;",
    "  inset: 0;",
    "  z-index: -1;",
    "  pointer-events: none;",
    `  background-image: ${url};`,
    `  -webkit-mask-image: ${mask};`,
    `  mask-image: ${mask};`,
    "}",
  ].join("\n");
}

/** Readable, indented version of an SVG for the code view. */
export function prettySvg(svg: string): string {
  let depth = 0;
  return svg
    .replace(/></g, ">\n<")
    .split("\n")
    .map((ln) => {
      if (ln.startsWith("</")) depth--;
      const out = "  ".repeat(Math.max(0, depth)) + ln;
      if (!ln.startsWith("</") && !ln.endsWith("/>") && !/<\/[^>]+>$/.test(ln)) depth++;
      return out;
    })
    .join("\n");
}

/* ------------------------------------------------------------------------------------------ */
/* State <-> URL                                                                                */
/* ------------------------------------------------------------------------------------------ */

export const DEFAULT_STATE: PatternState = {
  id: "motif",
  size: 56,
  weight: 14,
  fg: "#2340ff",
  bg: "#f3f5ff",
  transparent: false,
  opacity: 0.3,
  angle: 0,
  seed: 7,
  fade: "center",
  motifs: [LIBRARY_BY_ID.sparkle, LIBRARY_BY_ID.plus],
  layout: "offset",
  turn: "none",
};

/** Library motifs travel in links by id; anything else (AI motifs) as compact JSON. */
function motifsToQuery(ms: Motif[], q: URLSearchParams) {
  const lib = Object.values(LIBRARY_BY_ID);
  const ids = ms.map((m) => lib.find((l) => JSON.stringify(l.parts) === JSON.stringify(m.parts))?.id);
  if (ids.every(Boolean)) q.set("m", ids.join(","));
  else {
    const json = JSON.stringify(ms.map((m) => [m.name, m.parts.map((p) => p.mode[0] + p.d)]));
    if (json.length < 12000) q.set("mx", json);
  }
}

function motifsFromQuery(q: URLSearchParams): Motif[] | null {
  const ids = q.get("m");
  if (ids) {
    const ms = ids.split(",").map((id) => LIBRARY_BY_ID[id]).filter(Boolean);
    return ms.length ? ms.slice(0, MAX_MOTIFS) : null;
  }
  const raw = q.get("mx");
  if (!raw) return null;
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return null;
    const ms = arr
      .slice(0, MAX_MOTIFS)
      .map((x: unknown) =>
        Array.isArray(x) && Array.isArray(x[1])
          ? cleanMotif({
              name: x[0],
              parts: x[1].map((p: unknown) => (typeof p === "string" ? { mode: p[0] === "s" ? "stroke" : p[0] === "c" ? "cutout" : "fill", d: p.slice(1) } : null)),
            })
          : null,
      )
      .filter((m): m is Motif => !!m);
    return ms.length ? ms : null;
  } catch {
    return null;
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function stateFromQuery(search: string): PatternState {
  const q = new URLSearchParams(search);
  const id = (q.get("p") ?? "") as PatternId;
  const pd = PATTERN_BY_ID[id] ?? PATTERN_BY_ID[DEFAULT_STATE.id];
  const numOr = (k: string, d: number) => {
    const v = Number(q.get(k));
    return q.has(k) && Number.isFinite(v) ? v : d;
  };
  const hex = (k: string, d: string) => {
    const v = q.get(k);
    return v && isHex(v) ? normalizeHex(v) : d;
  };
  const fade = q.get("fade") as Fade;
  return {
    id: pd.id,
    size: clamp(numOr("s", pd.size.def), pd.size.min, pd.size.max),
    weight: pd.weight ? clamp(numOr("w", pd.weight.def), pd.weight.min, pd.weight.max) : 1,
    fg: hex("fg", DEFAULT_STATE.fg),
    bg: hex("bg", DEFAULT_STATE.bg),
    transparent: q.get("t") === "1",
    opacity: clamp(numOr("o", DEFAULT_STATE.opacity * 100), 2, 100) / 100,
    angle: clamp(Math.round(numOr("a", 0)), 0, 179),
    seed: clamp(Math.round(numOr("seed", DEFAULT_STATE.seed)), 1, 99999),
    fade: ["none", "center", "top", "bottom"].includes(fade) ? fade : DEFAULT_STATE.fade,
    motifs: motifsFromQuery(q) ?? DEFAULT_STATE.motifs,
    layout: (["grid", "offset", "scatter"] as const).find((l) => l === q.get("l")) ?? DEFAULT_STATE.layout,
    turn: (["none", "tilt", "random"] as const).find((t) => t === q.get("r")) ?? DEFAULT_STATE.turn,
  };
}

export function stateToQuery(st: PatternState): string {
  const pd = PATTERN_BY_ID[st.id];
  const q = new URLSearchParams({ p: st.id, s: String(st.size) });
  if (pd.weight) q.set("w", String(st.weight));
  q.set("fg", normalizeHex(st.fg).slice(1));
  q.set("bg", normalizeHex(st.bg).slice(1));
  if (st.transparent) q.set("t", "1");
  q.set("o", String(Math.round(st.opacity * 100)));
  if (st.angle) q.set("a", String(st.angle));
  if (pd.seeded || st.id === "motif") q.set("seed", String(st.seed));
  q.set("fade", st.fade);
  if (st.id === "motif") {
    motifsToQuery(st.motifs, q);
    q.set("l", st.layout);
    q.set("r", st.turn);
  }
  return q.toString();
}

/** Relative luminance, for picking readable text over the preview. */
export function isDark(hex: string): boolean {
  const h = normalizeHex(hex);
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.4;
}
