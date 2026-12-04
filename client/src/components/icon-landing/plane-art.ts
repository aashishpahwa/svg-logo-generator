/*
 * One paper plane drawn by hand in each of the icon generator's five styles. These are our own
 * illustrations of what each style means, not tool output. Markup strings (viewBox 0 0 64 64)
 * so the page and the Open Graph image script (script/og-icon-generator.ts) draw the same art.
 */

export type PlaneStyle = "Solid" | "Outline" | "Color" | "Flat" | "Sticker";

// nose (57,9), wing tip (7,29), fold (25,37), tail (31,56), keel point (35,43)
const WING_TOP = "M57 9 L7 29 L25 37 Z";
const WING_BOTTOM = "M57 9 L25 37 L31 56 Z";
const KEEL = "M25 37 L31 56 L35 43 Z";
const SILHOUETTE = "M57 9 L7 29 L25 37 L31 56 Z";
const FOLD = "M57 9 L25 37";
const TRAILS = "M9 49 L14 40 M16 59 L21 50";

const INK = "#111113";

/** Scale a drawing about the centre of the 64 x 64 box. */
const fit = (k: number, body: string) => `<g transform="translate(32 32.5) scale(${k}) translate(-32 -32.5)">${body}</g>`;

const colorPlane = (top: string, bottom: string, keel: string, trail: string) =>
  `<path d="${WING_TOP}" fill="${top}"/><path d="${WING_BOTTOM}" fill="${bottom}"/><path d="${KEEL}" fill="${keel}"/>` +
  `<path d="${TRAILS}" fill="none" stroke="${trail}" stroke-width="3.5" stroke-linecap="round"/>`;

export const PLANE_ART: Record<PlaneStyle, string> = {
  // filled shapes in one color, the fold cut out as a white seam
  Solid: fit(
    0.92,
    `<path d="${SILHOUETTE}" fill="${INK}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>` +
      `<path d="${FOLD} L31 56" fill="none" stroke="#fff" stroke-width="2.6" stroke-linejoin="round"/>` +
      `<path d="${TRAILS}" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round"/>`,
  ),
  // even line art, no fills
  Outline: fit(
    0.9,
    `<g fill="none" stroke="${INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">` +
      `<path d="${SILHOUETTE}"/><path d="${FOLD} L31 56"/><path d="${TRAILS}"/></g>`,
  ),
  // bright flat colors, no gradients
  Color: fit(0.92, colorPlane("#ff5a3c", "#ffb21e", "#c4321b", "#2b8cff")),
  // simple 2D geometry on a round tile
  Flat:
    `<circle cx="32" cy="32" r="29" fill="#14a38b"/>` +
    fit(0.66, colorPlane("#ffffff", "#dfe9e6", "#a9c4bd", "#ffffff")),
  // a white die-cut border around the whole shape, with a soft drop shadow
  Sticker: fit(
    0.8,
    `<g transform="translate(1.4 2)" fill="rgba(17,17,19,0.16)" stroke="rgba(17,17,19,0.16)" stroke-width="10" stroke-linejoin="round" stroke-linecap="round">` +
      `<path d="${SILHOUETTE}"/><path d="${TRAILS}" fill="none"/></g>` +
      `<g fill="#fff" stroke="#fff" stroke-width="10" stroke-linejoin="round" stroke-linecap="round">` +
      `<path d="${SILHOUETTE}"/><path d="${TRAILS}" fill="none"/></g>` +
      colorPlane("#7c5cff", "#b3a1ff", "#4b2fd6", "#ff7ab6"),
  ),
};

/** What the SVG download keeps for each style (see convert-to-svg options in icon-studio). */
export const PLANE_TRACE: Record<PlaneStyle, string> = {
  Solid: "Downloads as a 1-color SVG",
  Outline: "Downloads as a 1-color SVG",
  Color: "Downloads as a full-color SVG",
  Flat: "Downloads as a full-color SVG",
  Sticker: "Downloads as a full-color SVG",
};
