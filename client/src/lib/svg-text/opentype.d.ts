// opentype.js 2.x ships no types. Only the parts the SVG text generator uses are declared.
declare module "opentype.js" {
  export type PathCommand =
    | { type: "M" | "L"; x: number; y: number }
    | { type: "Q"; x1: number; y1: number; x: number; y: number }
    | { type: "C"; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
    | { type: "Z" };

  export class BoundingBox {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    isEmpty(): boolean;
  }

  export class Path {
    commands: PathCommand[];
    extend(other: Path | PathCommand[]): void;
    getBoundingBox(): BoundingBox;
    toPathData(options?: { decimalPlaces?: number; optimize?: boolean }): string;
  }

  export interface Glyph {
    index: number;
    advanceWidth?: number;
    getPath(x: number, y: number, fontSize: number, options?: RenderOptions, font?: Font): Path;
  }

  export interface RenderOptions {
    kerning?: boolean;
    letterSpacing?: number;
    features?: Record<string, boolean>;
  }

  export class Font {
    unitsPerEm: number;
    ascender: number;
    descender: number;
    names: Record<string, Record<string, string> | undefined>;
    charToGlyphIndex(char: string): number;
    charToGlyph(char: string): Glyph;
    getKerningValue(left: Glyph, right: Glyph): number;
    getPath(text: string, x: number, y: number, fontSize: number, options?: RenderOptions): Path;
    forEachGlyph(
      text: string,
      x: number,
      y: number,
      fontSize: number,
      options: RenderOptions | undefined,
      callback: (glyph: Glyph, x: number, y: number, fontSize: number) => void,
    ): number;
  }

  export function parse(buffer: ArrayBuffer): Font;
}
