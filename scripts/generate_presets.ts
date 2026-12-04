import fs from 'fs';
import path from 'path';

const logoStyles = [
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
  { id: "abstract", name: "Abstract", description: "Conceptual, non-literal" },
  { id: "pictorial", name: "Pictorial", description: "Iconic symbol, literal representation" },
] as const;

const stylePromptMap: Record<string, string> = {
  minimalist: "minimalist logo design, vector art, flat design, simple shapes, clean lines, negative space, less is more, monochromatic or limited color palette, professional, sleek",
  vintage: "vintage logo design, retro aesthetic, distressed texture, classic typography, badge style, ornamental details, nostalgic feel, old-school, hand-drawn elements, muted colors",
  modern: "modern logo design, contemporary style, bold typography, abstract shapes, gradients, vibrant colors, innovative, future-forward, sleek, dynamic composition",
  playful: "playful logo design, mascot character, rounded soft shapes, bright vivid colors, friendly, approachable, fun, cartoon style, energetic, whimsical",
  elegant: "elegant logo design, luxury brand identity, serif typography, fine lines, gold or metallic accents, sophisticated, refined, minimalism, high-end, premium feel",
  tech: "tech logo design, futuristic, digital, circuit board patterns, neon glow, cyber aesthetic, geometric nodes, data visualization elements, modern sans-serif fonts, innovative",
  organic: "organic logo design, nature-inspired, fluid lines, botanical elements, earth tones, hand-drawn style, eco-friendly, sustainable, soft curves, natural aesthetic",
  geometric: "geometric logo design, mathematical precision, symmetry, polygons, sacred geometry, tessellations, bold lines, structured, abstract, architectural",
  wordmark: "wordmark logo design, custom typography, focus on text, creative font manipulation, negative space in letters, bold lettering, clean and legible, brand name as logo",
  lettermark: "lettermark logo design, monogram, initials, typographic symbol, interwoven letters, creative glyphs, bold initials, minimalist text, distinctive character design",
  mascot: "mascot logo design, character illustration, brand ambassador, friendly face, expressive, vector illustration, bold outlines, personality-driven, iconic character",
  emblem: "emblem logo design, badge style, shield or crest, text inside shape, traditional, authoritative, academic, seal, sticker style, unified composition",
  abstract: "abstract logo design, conceptual symbol, non-literal representation, artistic interpretation, unique shape, metaphoric, creative geometry, modern art style",
  pictorial: "pictorial mark logo, literal icon, recognized object, stylized illustration, symbolic representation, visual storytelling, clear silhouette, graphic symbol",
};

const outputDir = path.join(process.cwd(), 'client', 'public', 'styles');
const basePrompt = "Abstract symbol of growth and innovation";

async function generatePresets() {
  console.log(`Generating presets for ${logoStyles.length} styles...`);
  console.log(`Output directory: ${outputDir}`);

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  for (const style of logoStyles) {
    const styleDescription = stylePromptMap[style.id] || stylePromptMap.minimalist;
    const refinedPrompt = `Professional logo design: ${basePrompt}, ${styleDescription}, centered composition, pure white background, high contrast, clean edges`;
    const encodedPrompt = encodeURIComponent(refinedPrompt);
    // Using seedream (Ultra) as fallback since nanobananapro might not be directly supported via this endpoint
    const url = `https://gen.pollinations.ai/image/${encodedPrompt}?model=seedream&width=1024&height=1024&nologo=true`;

    console.log(`Generating ${style.name} (${style.id})...`);
    console.log(`  Prompt: ${refinedPrompt}`);

    try {
      const headers: Record<string, string> = {
        'Authorization': `Bearer ${process.env.POLLINATIONS_API_KEY}`
      };
      
      const response = await fetch(url, { headers });
      if (!response.ok) {
        throw new Error(`Failed to fetch image: ${response.status} ${response.statusText}`);
      }

      const buffer = await response.arrayBuffer();
      const outputPath = path.join(outputDir, `${style.id}.png`);
      fs.writeFileSync(outputPath, Buffer.from(buffer));
      console.log(`  Saved to ${outputPath}`);
    } catch (error) {
      console.error(`  Error generating ${style.id}:`, error);
    }
  }
  
  console.log("Done!");
}

generatePresets();
