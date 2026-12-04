/*
 * Fonts for the SVG text generator, via Fontsource. All are SIL Open Font License except
 * Permanent Marker (Apache 2.0); both allow the outlines in a downloaded SVG to be used
 * commercially. Check any font added here. `?url` gives a hashed asset
 * URL: nothing downloads until a font is picked (or the picker scrolls into view).
 * WOFF, not WOFF2: opentype.js can't decompress WOFF2.
 */
import poppins from "@fontsource/poppins/files/poppins-latin-800-normal.woff?url";
import archivoBlack from "@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff?url";
import anton from "@fontsource/anton/files/anton-latin-400-normal.woff?url";
import bebasNeue from "@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff?url";
import spaceGrotesk from "@fontsource/space-grotesk/files/space-grotesk-latin-700-normal.woff?url";
import playfair from "@fontsource/playfair-display/files/playfair-display-latin-800-normal.woff?url";
import dmSerif from "@fontsource/dm-serif-display/files/dm-serif-display-latin-400-normal.woff?url";
import abrilFatface from "@fontsource/abril-fatface/files/abril-fatface-latin-400-normal.woff?url";
import pacifico from "@fontsource/pacifico/files/pacifico-latin-400-normal.woff?url";
import lobster from "@fontsource/lobster/files/lobster-latin-400-normal.woff?url";
import dancingScript from "@fontsource/dancing-script/files/dancing-script-latin-700-normal.woff?url";
import permanentMarker from "@fontsource/permanent-marker/files/permanent-marker-latin-400-normal.woff?url";
import bungee from "@fontsource/bungee/files/bungee-latin-400-normal.woff?url";
import fredoka from "@fontsource/fredoka/files/fredoka-latin-600-normal.woff?url";
import pressStart from "@fontsource/press-start-2p/files/press-start-2p-latin-400-normal.woff?url";
import monoton from "@fontsource/monoton/files/monoton-latin-400-normal.woff?url";
import montserrat from "@fontsource/montserrat/files/montserrat-latin-800-normal.woff?url";
import oswald from "@fontsource/oswald/files/oswald-latin-600-normal.woff?url";
import cinzel from "@fontsource/cinzel/files/cinzel-latin-700-normal.woff?url";
import libreBaskerville from "@fontsource/libre-baskerville/files/libre-baskerville-latin-700-normal.woff?url";
import greatVibes from "@fontsource/great-vibes/files/great-vibes-latin-400-normal.woff?url";
import caveat from "@fontsource/caveat/files/caveat-latin-700-normal.woff?url";
import kaushan from "@fontsource/kaushan-script/files/kaushan-script-latin-400-normal.woff?url";
import amatic from "@fontsource/amatic-sc/files/amatic-sc-latin-700-normal.woff?url";
import bangers from "@fontsource/bangers/files/bangers-latin-400-normal.woff?url";
import blackOps from "@fontsource/black-ops-one/files/black-ops-one-latin-400-normal.woff?url";
import creepster from "@fontsource/creepster/files/creepster-latin-400-normal.woff?url";
import orbitron from "@fontsource/orbitron/files/orbitron-latin-800-normal.woff?url";
import rye from "@fontsource/rye/files/rye-latin-400-normal.woff?url";

export type FontGroup = "Sans" | "Serif" | "Script" | "Display";

export const FONT_GROUPS: FontGroup[] = ["Sans", "Serif", "Script", "Display"];

export type TextFont = { id: string; name: string; group: FontGroup; url: string };

export const TEXT_FONTS: TextFont[] = [
  { id: "poppins", name: "Poppins", group: "Sans", url: poppins },
  { id: "archivo-black", name: "Archivo Black", group: "Sans", url: archivoBlack },
  { id: "space-grotesk", name: "Space Grotesk", group: "Sans", url: spaceGrotesk },
  { id: "anton", name: "Anton", group: "Sans", url: anton },
  { id: "bebas-neue", name: "Bebas Neue", group: "Sans", url: bebasNeue },
  { id: "montserrat", name: "Montserrat", group: "Sans", url: montserrat },
  { id: "oswald", name: "Oswald", group: "Sans", url: oswald },
  { id: "playfair", name: "Playfair Display", group: "Serif", url: playfair },
  { id: "dm-serif", name: "DM Serif Display", group: "Serif", url: dmSerif },
  { id: "abril-fatface", name: "Abril Fatface", group: "Serif", url: abrilFatface },
  { id: "cinzel", name: "Cinzel", group: "Serif", url: cinzel },
  { id: "libre-baskerville", name: "Libre Baskerville", group: "Serif", url: libreBaskerville },
  { id: "pacifico", name: "Pacifico", group: "Script", url: pacifico },
  { id: "lobster", name: "Lobster", group: "Script", url: lobster },
  { id: "dancing-script", name: "Dancing Script", group: "Script", url: dancingScript },
  { id: "permanent-marker", name: "Permanent Marker", group: "Script", url: permanentMarker },
  { id: "great-vibes", name: "Great Vibes", group: "Script", url: greatVibes },
  { id: "caveat", name: "Caveat", group: "Script", url: caveat },
  { id: "kaushan", name: "Kaushan Script", group: "Script", url: kaushan },
  { id: "amatic", name: "Amatic SC", group: "Script", url: amatic },
  { id: "bungee", name: "Bungee", group: "Display", url: bungee },
  { id: "fredoka", name: "Fredoka", group: "Display", url: fredoka },
  { id: "press-start", name: "Press Start 2P", group: "Display", url: pressStart },
  { id: "monoton", name: "Monoton", group: "Display", url: monoton },
  { id: "bangers", name: "Bangers", group: "Display", url: bangers },
  { id: "black-ops", name: "Black Ops One", group: "Display", url: blackOps },
  { id: "creepster", name: "Creepster", group: "Display", url: creepster },
  { id: "orbitron", name: "Orbitron", group: "Display", url: orbitron },
  { id: "rye", name: "Rye", group: "Display", url: rye },
];

/** CSS family name used to draw each font's name in the picker. */
export const previewFamily = (id: string) => `svgtext-${id}`;
