import type { Font, Glyph, Path, PathCommand, RenderOptions } from "opentype.js";

/*
 * Text -> SVG paths. Pure: give it a parsed font, the opentype Path class and the settings,
 * get back a standalone SVG string. Every glyph becomes path data, so the file needs no font,
 * and every transform (alignment, curve, padding) is baked into the coordinates.
 */

export type FillKind = "solid" | "gradient" | "none";
export type GradientDir = "horizontal" | "vertical" | "diagonal";
export type Align = "left" | "center" | "right";

export type TextSettings = {
  text: string;
  align: Align;
  /** Extra space between letters, in em. */
  letterSpacing: number;
  /** Baseline-to-baseline distance, in em. */
  lineHeight: number;
  /** -100 (smile) to 100 (arch). 0 is a straight line. One line of text only. */
  curve: number;
  fill: FillKind;
  color: string;
  color2: string;
  gradient: GradientDir;
  /** Outline thickness in output units (the font is drawn at 100 units per em). */
  stroke: number;
  strokeColor: string;
  /** Shadow offset in output units, 0 for none. */
  shadow: number;
  shadowColor: string;
  /** Background colour, or null for transparent. */
  background: string | null;
};

export type TextResult = {
  svg: string;
  width: number;
  height: number;
  bytes: number;
  /** Characters the font has no glyph for (drawn as empty boxes or gaps). */
  missing: string[];
  empty: boolean;
};

export const FONT_SIZE = 100;
export const MAX_CHARS = 200;

type PathCtor = new () => Path;

const HEX = /^#[0-9a-f]{6}$/i;
const safeColor = (c: string | null | undefined, fallback: string) => (c && HEX.test(c) ? c.toLowerCase() : fallback);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const num = (v: number) => String(Math.round(v * 100) / 100);

function mapCommand(c: PathCommand, f: (x: number, y: number) => [number, number]): PathCommand {
  switch (c.type) {
    case "Z":
      return c;
    case "M":
    case "L": {
      const [x, y] = f(c.x, c.y);
      return { type: c.type, x, y };
    }
    case "Q": {
      const [x1, y1] = f(c.x1, c.y1);
      const [x, y] = f(c.x, c.y);
      return { type: "Q", x1, y1, x, y };
    }
    case "C": {
      const [x1, y1] = f(c.x1, c.y1);
      const [x2, y2] = f(c.x2, c.y2);
      const [x, y] = f(c.x, c.y);
      return { type: "C", x1, y1, x2, y2, x, y };
    }
  }
}

/** One-decimal number, no leading zero, no "-0". */
function fmt(v: number) {
  const r = Math.round(v * 10) / 10;
  if (r === 0) return "0";
  return String(r).replace(/^(-?)0\./, "$1.");
}

/**
 * Path data for a list of commands, shifted by (dx, dy). Written here rather than with
 * opentype's toPathData, which (2.0.0) prints NaN for some coordinates and flips Y by default.
 */
function toD(commands: PathCommand[], dx: number, dy: number) {
  let d = "";
  let at = "";
  let start = "";
  const pts = (...v: number[]) => {
    let s = "";
    v.forEach((n, i) => {
      const f = fmt(i % 2 ? n + dy : n + dx);
      s += i && f[0] !== "-" ? " " + f : f;
    });
    return s;
  };
  for (const c of commands) {
    switch (c.type) {
      case "Z":
        d += "Z";
        at = start;
        break;
      case "M":
      case "L": {
        // Glyph outlines often repeat the end point of a curve as a zero-length line: skip it.
        const p = pts(c.x, c.y);
        if (c.type === "L" && p === at) break;
        d += c.type + p;
        at = p;
        if (c.type === "M") start = p;
        break;
      }
      case "Q":
        d += "Q" + pts(c.x1, c.y1, c.x, c.y);
        at = pts(c.x, c.y);
        break;
      case "C":
        d += "C" + pts(c.x1, c.y1, c.x2, c.y2, c.x, c.y);
        at = pts(c.x, c.y);
    }
  }
  return d;
}

/**
 * Lay out one line and call `cb` for each glyph; returns the line's advance width. Some fonts
 * have substitution tables opentype.js can't read (it throws mid-layout), so glyphs are
 * buffered first, and on failure the line is laid out one character at a time with no
 * substitutions (kerning kept where it can be read).
 */
function eachGlyph(font: Font, line: string, opts: RenderOptions, cb: (glyph: Glyph, x: number) => void): number {
  const calls: [Glyph, number][] = [];
  let end: number;
  try {
    end = font.forEachGlyph(line, 0, 0, FONT_SIZE, opts, (g, x) => calls.push([g, x]));
  } catch {
    calls.length = 0;
    const scale = FONT_SIZE / font.unitsPerEm;
    const glyphs = Array.from(line, (ch) => font.charToGlyph(ch));
    let x = 0;
    glyphs.forEach((g, i) => {
      calls.push([g, x]);
      x += (g.advanceWidth ?? 0) * scale;
      if (opts.kerning && i < glyphs.length - 1) {
        try {
          x += font.getKerningValue(g, glyphs[i + 1]) * scale;
        } catch {
          /* no readable kerning */
        }
      }
      x += (opts.letterSpacing ?? 0) * FONT_SIZE;
    });
    end = x;
  }
  for (const [g, x] of calls) cb(g, x);
  return end;
}

export function renderText(font: Font, PathClass: PathCtor, s: TextSettings): TextResult {
  const text = s.text.replace(/\r/g, "").slice(0, MAX_CHARS);
  const lines = text.split("\n");
  const opts: RenderOptions = { kerning: true, letterSpacing: s.letterSpacing };
  const spacing = s.letterSpacing * FONT_SIZE;
  const curved = lines.length === 1 && Math.abs(s.curve) >= 1;

  const missing = new Set<string>();
  for (const ch of text) if (!/\s/.test(ch) && font.charToGlyphIndex(ch) === 0) missing.add(ch);

  // Measure each line (forEachGlyph adds letter spacing after the last glyph too; take it back).
  const widths = lines.map((line) => {
    let count = 0;
    const end = eachGlyph(font, line, opts, () => count++);
    return count ? end - spacing : 0;
  });
  const maxW = Math.max(0, ...widths);

  const full = new PathClass();
  lines.forEach((line, i) => {
    const w = widths[i];
    const dx = s.align === "center" ? (maxW - w) / 2 : s.align === "right" ? maxW - w : 0;
    const baseline = i * s.lineHeight * FONT_SIZE;

    // Curve: wrap the line around a circle whose arc length equals the line width.
    const sweep = (Math.abs(s.curve) / 100) * 1.5 * Math.PI;
    const r = curved && w > 0 ? w / sweep : 0;
    const sign = s.curve > 0 ? 1 : -1;

    eachGlyph(font, line, opts, (glyph, gx) => {
      const p = glyph.getPath(gx + dx, baseline, FONT_SIZE, opts, font);
      if (!p.commands.length) return;
      if (!r) {
        full.extend(p.commands);
        return;
      }
      const adv = ((glyph.advanceWidth ?? 0) / font.unitsPerEm) * FONT_SIZE;
      const cx = gx + adv / 2;
      const theta = (cx - w / 2) / r;
      const px = w / 2 + r * Math.sin(theta);
      const py = baseline + sign * (r - r * Math.cos(theta));
      const a = sign * theta;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      full.extend(
        p.commands.map((c) =>
          mapCommand(c, (x, y) => {
            const lx = x - cx;
            const ly = y - baseline;
            return [lx * cos - ly * sin + px, lx * sin + ly * cos + py];
          }),
        ),
      );
    });
  });

  const bb = full.getBoundingBox();
  if (!full.commands.length || bb.isEmpty()) {
    return { svg: "", width: 0, height: 0, bytes: 0, missing: Array.from(missing), empty: true };
  }

  const stroke = Math.max(0, s.stroke);
  const shadow = Math.max(0, s.shadow);
  const pad = stroke + 2;
  const minX = bb.x1 - pad;
  const minY = bb.y1 - pad;
  const width = Math.ceil((bb.x2 - bb.x1 + pad * 2 + shadow) * 10) / 10;
  const height = Math.ceil((bb.y2 - bb.y1 + pad * 2 + shadow) * 10) / 10;

  // Bake the padding offset so the viewBox starts at 0,0.
  const d = toD(full.commands, -minX, -minY);

  const fill = safeColor(s.color, "#111113");
  const fill2 = safeColor(s.color2, "#2340ff");
  const strokeColor = safeColor(s.strokeColor, "#111113");
  const shadowColor = safeColor(s.shadowColor, "#111113");
  const bg = s.background ? safeColor(s.background, "#ffffff") : null;

  const tx1 = bb.x1 - minX, ty1 = bb.y1 - minY, tx2 = bb.x2 - minX, ty2 = bb.y2 - minY;
  const parts: string[] = [];
  let fillRef = fill;

  if (s.fill === "gradient") {
    const g =
      s.gradient === "vertical"
        ? [tx1, ty1, tx1, ty2]
        : s.gradient === "diagonal"
          ? [tx1, ty1, tx2, ty2]
          : [tx1, ty1, tx2, ty1];
    parts.push(
      `<defs><linearGradient id="svgtext-gradient" gradientUnits="userSpaceOnUse" x1="${num(g[0])}" y1="${num(g[1])}" x2="${num(g[2])}" y2="${num(g[3])}">` +
        `<stop offset="0" stop-color="${fill}"/><stop offset="1" stop-color="${fill2}"/></linearGradient></defs>`,
    );
    fillRef = "url(#svgtext-gradient)";
  }

  if (bg) parts.push(`<rect width="${num(width)}" height="${num(height)}" fill="${bg}"/>`);

  const hollow = s.fill === "none";
  // Outline text strokes the glyph edge; filled text gets the outline behind the fill, so the
  // visible outline is `stroke` wide and the letters keep their shape.
  const sw = hollow ? Math.max(stroke, 1) : stroke * 2;
  const strokeAttrs = (c: string) => ` stroke="${c}" stroke-width="${num(sw)}" stroke-linejoin="round" stroke-linecap="round"`;

  if (shadow > 0) {
    const sFill = hollow ? "none" : shadowColor;
    const sStroke = hollow || stroke > 0 ? strokeAttrs(shadowColor) : "";
    parts.push(`<path transform="translate(${num(shadow)} ${num(shadow)})" d="${d}" fill="${sFill}"${sStroke}/>`);
  }
  if (hollow) {
    parts.push(`<path d="${d}" fill="none"${strokeAttrs(strokeColor)}/>`);
  } else {
    if (stroke > 0) parts.push(`<path d="${d}" fill="${strokeColor}"${strokeAttrs(strokeColor)}/>`);
    parts.push(`<path d="${d}" fill="${fillRef}"/>`);
  }

  const title = text.trim() ? `<title>${esc(text.trim().replace(/\s+/g, " "))}</title>` : "";
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(height)}" viewBox="0 0 ${num(width)} ${num(height)}">` +
    title +
    parts.join("") +
    `</svg>`;

  return { svg, width, height, bytes: new Blob([svg]).size, missing: Array.from(missing), empty: false };
}
