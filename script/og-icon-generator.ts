/*
 * Draws the Open Graph card for /svg-icon-generator from the same paper plane art the page uses.
 * Run: npx tsx script/og-icon-generator.ts  ->  client/public/og/svg-icon-generator.png
 */
import sharp from "sharp";
import { PLANE_ART, type PlaneStyle } from "../client/src/components/icon-landing/plane-art";

const W = 1200;
const H = 630;
const styles: PlaneStyle[] = ["Solid", "Outline", "Color", "Flat", "Sticker"];
const tile = 196;
const gap = 20;
const left = (W - (tile * 5 + gap * 4)) / 2;
const top = 300;

const checker =
  `<pattern id="ck" width="16" height="16" patternUnits="userSpaceOnUse">` +
  `<rect width="16" height="16" fill="#fff"/><rect width="8" height="8" fill="#f1f1ee"/><rect x="8" y="8" width="8" height="8" fill="#f1f1ee"/></pattern>`;

const tiles = styles
  .map((s, i) => {
    const x = left + i * (tile + gap);
    const art = 132;
    return (
      `<g transform="translate(${x} ${top})">` +
      `<rect width="${tile}" height="${tile}" rx="4" fill="url(#ck)" stroke="rgba(17,17,19,0.14)"/>` +
      `<svg x="${(tile - art) / 2}" y="${(tile - art) / 2 - 10}" width="${art}" height="${art}" viewBox="0 0 64 64">${PLANE_ART[s]}</svg>` +
      `<text x="${tile / 2}" y="${tile - 16}" text-anchor="middle" font-family="Consolas, 'Courier New', monospace" font-size="17" fill="#55575e">${s}</text>` +
      `</g>`
    );
  })
  .join("");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>${checker}</defs>
  <rect width="${W}" height="${H}" fill="#e4e4e0"/>
  <text x="${left}" y="150" font-family="'Segoe UI', Arial, Helvetica, sans-serif" font-weight="800" font-size="84" letter-spacing="-3" fill="#111113">SVG icon generator</text>
  <text x="${left}" y="214" font-family="'Segoe UI', Arial, Helvetica, sans-serif" font-weight="500" font-size="32" fill="#55575e">Describe an icon, pick a style, download clean SVG paths.</text>
  <line x1="${left}" y1="258" x2="${W - left}" y2="258" stroke="#2340ff" stroke-width="2"/>
  <rect x="${left - 5}" y="253" width="10" height="10" fill="#2340ff"/>
  <rect x="${W - left - 5}" y="253" width="10" height="10" fill="#2340ff"/>
  ${tiles}
  <text x="${W - left}" y="${H - 26}" text-anchor="end" font-family="'Segoe UI', Arial, sans-serif" font-weight="700" font-size="22" fill="#111113">svglogogenerator.com</text>
</svg>`;

await sharp(Buffer.from(svg)).png({ compressionLevel: 9, palette: true }).toFile("client/public/og/svg-icon-generator.png");
console.log("wrote client/public/og/svg-icon-generator.png");
