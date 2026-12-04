import { pgTable, text, serial, integer, boolean, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const logoStyles = [
  { id: "minimalist", name: "Minimalist", description: "Clean, simple, and modern" },
  { id: "vintage", name: "Vintage", description: "Retro, textured, and nostalgic" },
  { id: "modern", name: "Modern", description: "Sleek, bold, and contemporary" },
  { id: "playful", name: "Playful", description: "Fun, bright, and friendly" },
  { id: "elegant", name: "Elegant", description: "Sophisticated, luxurious, and refined" },
  { id: "tech", name: "Tech", description: "Futuristic, digital, and innovative" },
  { id: "organic", name: "Organic", description: "Natural, flowing, and earthy" },
  { id: "geometric", name: "Geometric", description: "Sharp, structured, and precise" },
  { id: "wordmark", name: "Wordmark", description: "Typographic, focus on company name" },
  { id: "lettermark", name: "Lettermark", description: "Monogram, initials-based design" },
  { id: "mascot", name: "Mascot", description: "Character-based, brand ambassador" },
  { id: "emblem", name: "Emblem", description: "Badge, seal, crest style" },
  { id: "abstract", name: "Abstract", description: "Conceptual, non-representational" },
  { id: "pictorial", name: "Pictorial", description: "Iconic symbol, literal representation" },
  { id: "monoline", name: "Monoline", description: "One even line, no fills, light and precise" },
  { id: "negative-space", name: "Negative space", description: "A hidden shape inside the shape" },
  { id: "bauhaus", name: "Bauhaus", description: "Primary shapes and colors, modernist" },
  { id: "art-deco", name: "Art deco", description: "Symmetry, sunbursts, 1920s glamour" },
  { id: "isometric", name: "Isometric", description: "Flat 3D blocks with crisp faces" },
  { id: "pixel", name: "Pixel", description: "Square pixels, retro 8-bit" },
] as const;

export type LogoStyle = typeof logoStyles[number]["id"];

export const qualityOptions = [
  // model = a key of FAL_MODELS in server/imageGen.ts
  { id: "good", name: "Good", credits: 2, model: "krea-2-turbo" },
  { id: "better", name: "Better", credits: 3, model: "ideogram-v4-turbo" },
  // Ideogram V4 Quality looked the same as Turbo in the 2026-11-24 bake-off
  // at 3x the price, so it isn't used. Ultra shares MOSS until a premium
  // model is tested.
  { id: "best", name: "Best", credits: 4, model: "moss-image" },
  { id: "ultra", name: "Ultra", credits: 9, model: "moss-image" },
] as const;

export type QualityOption = typeof qualityOptions[number]["id"];

export const generateIconSchema = z.object({
  description: z.string().min(3, "Description must be at least 3 characters").max(500),
  style: z.enum(["Solid", "Outline", "Color", "Flat", "Sticker"]).default("Color"),
});

export type GenerateIconInput = z.infer<typeof generateIconSchema>;

export const generateLogoSchema = z.object({
  description: z.string().min(10, "Description must be at least 10 characters").max(500),
  style: z.enum(logoStyles.map((s) => s.id) as [LogoStyle, ...LogoStyle[]]),
  quality: z.enum(["good", "better", "best", "ultra"]).default("best"),
});

export type GenerateLogoInput = z.infer<typeof generateLogoSchema>;

export const svgOptionsSchema = z.object({
  imageUrl: z.string(),
  paletteSize: z.number().min(2).max(64).default(8),
  detailLevel: z.enum(["low", "medium", "high"]).default("high"),
  removeBackground: z.boolean().default(true),
  cleanSlivers: z.boolean().default(true),
  colorMode: z.enum(["auto", "color", "binary"]).default("auto"),
  sliverManagement: z.enum(["remove", "color", "merge"]).default("color"),
  logoId: z.string().optional(),
});

export const detailPresets = {
  low: {
    speckle: 20,
    sliver: 250,
  },
  medium: {
    speckle: 8,
    sliver: 180,
  },
  high: {
    speckle: 2,
    sliver: 100,
  },
};
