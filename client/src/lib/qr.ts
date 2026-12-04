// the encoder core only: the package's canvas, SVG and terminal renderers stay out of the bundle
import { create } from "qrcode/lib/core/qrcode";

/*
 * QR codes as small, clean SVG files. The `qrcode` package only builds the module matrix (it
 * picks the smallest version and the best numeric / alphanumeric / byte segments). Drawing is
 * ours: dark modules are traced into outline contours, so a whole code is one path with no
 * seams between modules, and a "rounded" code is the same contours with their outer corners
 * turned into arcs.
 */

export type Ecc = "L" | "M" | "Q" | "H";
export type ModuleStyle = "square" | "rounded" | "dots";
export type EyeStyle = "square" | "rounded" | "circle";

export type QrMatrix = { size: number; version: number; dark: Uint8Array };

/** Builds the module matrix. Throws when the data does not fit in a version 40 code. */
export function encodeQr(text: string, ecc: Ecc): QrMatrix {
  const qr = create(text, { errorCorrectionLevel: ecc });
  const size = qr.modules.size;
  return { size, version: qr.version, dark: Uint8Array.from(qr.modules.data) };
}

/* ------------------------------------------------------------------------------------------ */
/* Payloads                                                                                     */
/* ------------------------------------------------------------------------------------------ */

/** Backslash-escapes the characters that are special in WIFI: and MECARD-style strings. */
const escWifi = (s: string) => s.replace(/([\\;,:"])/g, "\\$1");
/** vCard 3.0 text escaping. */
const escVcard = (s: string) => s.replace(/([\\;,])/g, "\\$1").replace(/\r?\n/g, "\\n");

export function urlPayload(raw: string) {
  const url = raw.trim();
  if (!url) return "";
  // "example.com" scans as text on some phones; give it a scheme so it opens as a link
  return /^[a-z][a-z0-9+.-]*:/i.test(url) ? url : `https://${url}`;
}

export function wifiPayload(o: { ssid: string; password: string; security: "WPA" | "WEP" | "nopass"; hidden: boolean }) {
  if (!o.ssid) return "";
  const pass = o.security === "nopass" ? "" : `P:${escWifi(o.password)};`;
  return `WIFI:T:${o.security};S:${escWifi(o.ssid)};${pass}${o.hidden ? "H:true;" : ""};`;
}

export function emailPayload(o: { to: string; subject: string; body: string }) {
  if (!o.to.trim()) return "";
  const q = [o.subject && `subject=${encodeURIComponent(o.subject)}`, o.body && `body=${encodeURIComponent(o.body)}`].filter(Boolean);
  return `mailto:${o.to.trim()}${q.length ? `?${q.join("&")}` : ""}`;
}

export function phonePayload(number: string) {
  const n = number.replace(/[^\d+*#]/g, "");
  return n ? `tel:${n}` : "";
}

export function smsPayload(o: { number: string; message: string }) {
  const n = o.number.replace(/[^\d+*#]/g, "");
  if (!n) return "";
  return o.message ? `SMSTO:${n}:${o.message}` : `SMSTO:${n}`;
}

export function vcardPayload(o: { first: string; last: string; org: string; title: string; phone: string; email: string; url: string }) {
  if (!o.first && !o.last && !o.org) return "";
  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `N:${escVcard(o.last)};${escVcard(o.first)};;;`,
    `FN:${escVcard([o.first, o.last].filter(Boolean).join(" ") || o.org)}`,
    o.org && `ORG:${escVcard(o.org)}`,
    o.title && `TITLE:${escVcard(o.title)}`,
    o.phone && `TEL;TYPE=CELL:${o.phone.replace(/[^\d+*#]/g, "")}`,
    o.email && `EMAIL:${o.email.trim()}`,
    o.url && `URL:${urlPayload(o.url)}`,
    "END:VCARD",
  ];
  return lines.filter(Boolean).join("\n");
}

/* ------------------------------------------------------------------------------------------ */
/* Colour helpers                                                                               */
/* ------------------------------------------------------------------------------------------ */

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Normalises to lower-case #rrggbb, or returns null for anything that is not a hex colour. */
export function normHex(v: string): string | null {
  const m = HEX.exec(v.trim());
  if (!m) return null;
  const h = m[1].toLowerCase();
  return `#${h.length === 3 ? h.replace(/./g, "$&$&") : h}`;
}

/** The shortest form for the file: #aabbcc becomes #abc. */
function shortHex(hex: string) {
  return /^#([0-9a-f])\1([0-9a-f])\2([0-9a-f])\3$/.test(hex) ? `#${hex[1]}${hex[3]}${hex[5]}` : hex;
}

function luminance(hex: string) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** WCAG contrast ratio, and whether the code is lighter than its background (many scanners fail). */
export function contrast(fg: string, bg: string) {
  const a = luminance(fg);
  const b = luminance(bg);
  return { ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), inverted: a > b };
}

/* ------------------------------------------------------------------------------------------ */
/* Path building                                                                                */
/* ------------------------------------------------------------------------------------------ */

/** Formats numbers for a path: no trailing zeros, no leading zero before the point. */
function num(n: number) {
  const s = (Math.round(n * 1000) / 1000).toString();
  return s.replace(/^(-?)0\./, "$1.");
}

/** Joins path numbers with the fewest separators: a minus sign or a leading point already separates. */
function join(parts: (string | number)[]) {
  let out = "";
  let prev = "";
  for (const p of parts) {
    const s = typeof p === "number" ? num(p) : p;
    // "1" then "2" needs a space; "1" then ".5" too ("1.5" would read as one number), but
    // "1.5" then ".5" does not, because a second point always starts a new number
    const needSpace = /[\d.]$/.test(prev) && /^\d/.test(s);
    const needSpaceDot = /^\./.test(s) && /\d$/.test(prev) && !/\.\d*$/.test(prev);
    out += (needSpace || needSpaceDot ? " " : "") + s;
    prev = s;
  }
  return out;
}

type Pt = [number, number];

/**
 * Traces the outlines of the dark cells. Every loop keeps the dark side on its right (screen
 * coordinates, y down), so outer edges run clockwise and holes run counter-clockwise, and the
 * default nonzero fill rule draws holes correctly. Diagonal neighbours stay separate shapes.
 */
function traceContours(isDark: (x: number, y: number) => boolean, w: number, h: number): Pt[][] {
  // directed edges keyed by start vertex
  const out = new Map<number, number[]>(); // vertex -> list of encoded directions
  const W = w + 1;
  const key = (x: number, y: number) => y * W + x;
  const add = (x: number, y: number, d: number) => {
    const k = key(x, y);
    const list = out.get(k);
    if (list) list.push(d);
    else out.set(k, [d]);
  };
  // directions: 0 right, 1 down, 2 left, 3 up
  const DX = [1, 0, -1, 0];
  const DY = [0, 1, 0, -1];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!isDark(x, y)) continue;
      if (y === 0 || !isDark(x, y - 1)) add(x, y, 0); // top edge, heading right
      if (x === w - 1 || !isDark(x + 1, y)) add(x + 1, y, 1); // right edge, heading down
      if (y === h - 1 || !isDark(x, y + 1)) add(x + 1, y + 1, 2); // bottom edge, heading left
      if (x === 0 || !isDark(x - 1, y)) add(x, y + 1, 3); // left edge, heading up
    }
  }

  const loops: Pt[][] = [];
  for (const [startKey, dirs] of Array.from(out.entries())) {
    while (dirs.length) {
      const firstDir = dirs.pop()!;
      let d = firstDir;
      let x = startKey % W;
      let y = (startKey - x) / W;
      const loop: Pt[] = [[x, y]];
      for (;;) {
        x += DX[d];
        y += DY[d];
        const k = key(x, y);
        const atStart = k === startKey;
        const list = out.get(k) ?? [];
        // prefer a right turn, then straight, then left: keeps diagonal cells apart. A loop can
        // pass a pinch vertex twice, so at the start it closes only when the turn rule picks
        // the edge it began with.
        let next = -1;
        for (const nd of [(d + 1) % 4, d, (d + 3) % 4]) {
          if (atStart && nd === firstDir) {
            next = -2;
            break;
          }
          const i = list.indexOf(nd);
          if (i !== -1) {
            next = i;
            break;
          }
        }
        if (next < 0) {
          // closed. The start vertex is a corner unless the loop runs straight through it.
          if (atStart && firstDir === d) loop.shift();
          break;
        }
        const nd = list.splice(next, 1)[0];
        if (nd !== d) loop.push([x, y]); // only corners
        d = nd;
      }
      if (loop.length >= 4) loops.push(loop);
    }
  }
  return loops;
}

/** Loops to a path of relative h/v moves, optionally with outer (convex) corners rounded. */
function contoursToPath(loops: Pt[][], ox: number, oy: number, radius: number) {
  const parts: (string | number)[] = [];
  let cx = 0;
  let cy = 0;
  let first = true;
  const moveTo = (x: number, y: number) => {
    if (first) parts.push("M", x, y);
    else parts.push("m", x - cx, y - cy);
    first = false;
    cx = x;
    cy = y;
  };

  for (const loop of loops) {
    const n = loop.length;
    const pts = loop.map(([x, y]) => [x + ox, y + oy] as Pt);
    if (radius <= 0) {
      moveTo(pts[0][0], pts[0][1]);
      let px = pts[0][0];
      let py = pts[0][1];
      // the last edge back to the start is drawn by z
      for (let i = 1; i < n; i++) {
        const [x, y] = pts[i];
        if (x !== px) parts.push("h", x - px);
        else parts.push("v", y - py);
        px = x;
        py = y;
      }
      parts.push("z");
      continue;
    }

    // rounded: each corner either stays sharp (concave) or becomes a quarter arc (convex)
    const corner = (i: number) => {
      const p = pts[(i - 1 + n) % n];
      const v = pts[i];
      const q = pts[(i + 1) % n];
      const din: Pt = [Math.sign(v[0] - p[0]), Math.sign(v[1] - p[1])];
      const dout: Pt = [Math.sign(q[0] - v[0]), Math.sign(q[1] - v[1])];
      const convex = din[0] * dout[1] - din[1] * dout[0] > 0;
      return { v, din, dout, convex };
    };
    const cs = Array.from({ length: n }, (_, i) => corner(i));
    const r = radius;
    // start just after corner 0
    const c0 = cs[0];
    const sx = c0.v[0] + (c0.convex ? c0.dout[0] * r : 0);
    const sy = c0.v[1] + (c0.convex ? c0.dout[1] * r : 0);
    moveTo(sx, sy);
    let px = sx;
    let py = sy;
    for (let j = 1; j <= n; j++) {
      const c = cs[j % n];
      const ex = c.v[0] - (c.convex ? c.din[0] * r : 0);
      const ey = c.v[1] - (c.convex ? c.din[1] * r : 0);
      if (ex !== px) parts.push("h", ex - px);
      else if (ey !== py) parts.push("v", ey - py);
      px = ex;
      py = ey;
      if (c.convex) {
        const ax = c.dout[0] * r;
        const ay = c.dout[1] * r;
        const dx = ax + c.din[0] * r;
        const dy = ay + c.din[1] * r;
        parts.push("a", r, r, 0, "0", "1", dx, dy);
        px += dx;
        py += dy;
      }
    }
    parts.push("z");
  }
  return join(parts);
}

/* ------------------------------------------------------------------------------------------ */
/* SVG                                                                                          */
/* ------------------------------------------------------------------------------------------ */

export type QrSvgOptions = {
  moduleStyle: ModuleStyle;
  eyeStyle: EyeStyle;
  fg: string;
  eye: string;
  /** null for a transparent background */
  bg: string | null;
  /** quiet zone in modules */
  margin: number;
  /** width and height written on the file, in px */
  px: number;
  /** a data: URI for a picture in the middle */
  logo?: string | null;
  /** logo width as a share of the code's width (without the quiet zone) */
  logoScale?: number;
};

/** The three finder patterns, as [x, y] of their top-left module. */
const finders = (size: number): Pt[] => [
  [0, 0],
  [size - 7, 0],
  [0, size - 7],
];

const inFinder = (x: number, y: number, size: number) =>
  (x < 7 && y < 7) || (x >= size - 7 && y < 7) || (x < 7 && y >= size - 7);

/** A rounded rectangle, clockwise (or counter-clockwise for holes), as relative path parts. */
function rrect(x: number, y: number, w: number, h: number, r: number, ccw = false): (string | number)[] {
  if (r <= 0) return ccw ? ["M", x, y, "v", h, "h", w, "v", -h, "z"] : ["M", x, y, "h", w, "v", h, "h", -w, "z"];
  const s = ccw ? "0" : "1";
  if (!ccw) {
    return ["M", x + r, y, "h", w - 2 * r, "a", r, r, 0, "0", s, r, r, "v", h - 2 * r, "a", r, r, 0, "0", s, -r, r, "h", -(w - 2 * r), "a", r, r, 0, "0", s, -r, -r, "v", -(h - 2 * r), "a", r, r, 0, "0", s, r, -r, "z"];
  }
  return ["M", x + r, y, "a", r, r, 0, "0", s, -r, r, "v", h - 2 * r, "a", r, r, 0, "0", s, r, r, "h", w - 2 * r, "a", r, r, 0, "0", s, r, -r, "v", -(h - 2 * r), "a", r, r, 0, "0", s, -r, -r, "z"];
}

function circle(cx: number, cy: number, r: number, ccw = false): (string | number)[] {
  const s = ccw ? "0" : "1";
  return ["M", cx - r, cy, "a", r, r, 0, "1", s, 2 * r, 0, "a", r, r, 0, "1", s, -2 * r, 0, "z"];
}

function eyeParts(x: number, y: number, style: EyeStyle): (string | number)[] {
  if (style === "circle") return [...circle(x + 3.5, y + 3.5, 3.5), ...circle(x + 3.5, y + 3.5, 2.5, true), ...circle(x + 3.5, y + 3.5, 1.5)];
  const [ro, ri, rc] = style === "rounded" ? [2, 1.25, 0.9] : [0, 0, 0];
  return [...rrect(x, y, 7, 7, ro), ...rrect(x + 1, y + 1, 5, 5, ri, true), ...rrect(x + 2, y + 2, 3, 3, rc)];
}

/** The modules hidden behind a centred logo, as a square in module coordinates. */
export function logoBox(size: number, scale: number) {
  // whole modules, odd/even matched to the size so the hole stays centred
  let n = Math.round(size * scale);
  if ((size - n) % 2) n += 1;
  const start = (size - n) / 2;
  return { start, n };
}

export function qrToSvg(m: QrMatrix, o: QrSvgOptions) {
  const { size } = m;
  const margin = Math.max(0, Math.round(o.margin));
  const total = size + margin * 2;
  const box = o.logo ? logoBox(size, o.logoScale ?? 0.22) : null;
  const hidden = (x: number, y: number) =>
    !!box && x >= box.start && x < box.start + box.n && y >= box.start && y < box.start + box.n;
  const isData = (x: number, y: number) => !!m.dark[y * size + x] && !inFinder(x, y, size) && !hidden(x, y);

  let data = "";
  if (o.moduleStyle === "dots") {
    const r = 0.47;
    const parts: (string | number)[] = [];
    let cx = 0;
    let cy = 0;
    let first = true;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!isData(x, y)) continue;
        const sx = x + margin + 0.5 - r;
        const sy = y + margin + 0.5;
        if (first) parts.push("M", sx, sy);
        else parts.push("m", sx - cx, sy - cy);
        first = false;
        cx = sx;
        cy = sy;
        parts.push("a", r, r, 0, "1", "0", 2 * r, 0, "a", r, r, 0, "1", "0", -2 * r, 0);
      }
    }
    data = join(parts);
  } else {
    const loops = traceContours(isData, size, size);
    data = contoursToPath(loops, margin, margin, o.moduleStyle === "rounded" ? 0.5 : 0);
  }

  const eyes = join(finders(size).flatMap(([x, y]) => eyeParts(x + margin, y + margin, o.eyeStyle)));
  const fg = shortHex(o.fg);
  const eye = shortHex(o.eye);

  let body = "";
  if (o.bg) body += `<rect width="${total}" height="${total}" fill="${shortHex(o.bg)}"/>`;
  if (eye === fg) body += `<path fill="${fg}" d="${eyes}${data}"/>`;
  else body += `<path fill="${fg}" d="${data}"/><path fill="${eye}" d="${eyes}"/>`;

  let ns = ` xmlns="http://www.w3.org/2000/svg"`;
  if (box && o.logo) {
    ns += ` xmlns:xlink="http://www.w3.org/1999/xlink"`;
    // the picture sits inside the cleared square with a half-module gap all round
    const pad = 0.5;
    const lx = box.start + margin + pad;
    const lw = box.n - pad * 2;
    body += `<image x="${num(lx)}" y="${num(lx)}" width="${num(lw)}" height="${num(lw)}" preserveAspectRatio="xMidYMid meet" xlink:href="${o.logo.replace(/"/g, "%22")}"/>`;
  }

  return `<svg${ns} viewBox="0 0 ${total} ${total}" width="${o.px}" height="${o.px}">${body}</svg>`;
}

/** Bytes as "812 B" or "4.3 KB". */
export function formatBytes(n: number) {
  return n < 1024 ? `${n} B` : `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
}
