import { Link } from "wouter";
import { SeoBenefits, SeoFaq, SeoFeatures, SeoIntro, SeoPage, SeoSteps } from "@/components/seo/sections";
import { TEXT_FAQ } from "@shared/route-meta";


export function SvgTextGeneratorSeoContent() {
  return (
    <SeoPage>
      <SeoIntro id="text-seo-intro" title="Text to SVG, with every letter as a path">
        This <strong>SVG text generator</strong> turns words into vector outlines you can drop into a website, a logo, a
        Cricut project or a print file. Pick a font, add an outline, a drop shadow, a gradient or a curve, and the{" "}
        <strong>text to SVG converter</strong> writes a small, clean file where the type can't break or swap fonts,
        because there is no font left in it.
      </SeoIntro>

      <SeoFeatures
        items={[
          {
            title: "Real paths, not live text",
            body: (
              <>
                Most tools export a <code>&lt;text&gt;</code> tag that falls back to Arial on someone else's machine. Here
                each glyph is <strong>converted from font to SVG path</strong>, so the file looks the same everywhere.
              </>
            ),
          },
          {
            title: "Styles that stay editable",
            body: (
              <>
                Outline, shadow and fill are separate paths, not baked-in effects. Open the SVG in Figma, Illustrator or
                Inkscape and recolour or remove each part on its own.
              </>
            ),
          },
          {
            title: "Small files, nothing uploaded",
            body: (
              <>
                Coordinates are rounded and the viewBox is cropped tight to the letters, so a word is usually a few
                kilobytes. Everything happens in your browser, including fonts you upload.
              </>
            ),
          },
        ]}
      />

      <SeoBenefits
        id="text-seo-benefits"
        title="What people make with it"
        items={[
          <><strong>Wordmark logos:</strong> set a company name in a strong font, then refine it in the <Link href="/" className="ilink">AI logo generator</Link> if you want a symbol too.</>,
          <><strong>Cricut and vinyl decals:</strong> curved names and phrases for mugs, shirts and signs, ready to import as cut shapes.</>,
          <><strong>Website headings:</strong> inline the SVG for a hero title that renders in any font without loading a web font.</>,
          <><strong>Social and print graphics:</strong> export a transparent PNG up to 2400 pixels wide for Canva, slides or stickers.</>,
          <><strong>Laser and CNC jobs:</strong> every letter is a closed contour, so engraving software can read it without cleanup.</>,
          <><strong>Game and app titles:</strong> pixel and display fonts, gradients and shadows for a title card in a minute.</>,
        ]}
      />

      <SeoSteps
        id="text-seo-steps"
        title="How to convert text to SVG"
        lead="Three steps, and the preview updates as you type."
        steps={[
          {
            title: "Type your text",
            body: "Enter a word, a name or a few short lines. Press Enter for a new line.",
            diagram: { kind: "type", label: "Your text", text: "Golden Hour Coffee" },
          },
          {
            title: "Pick a font and a style",
            body: "Start from a style such as Retro shadow or Arched badge, then change the font, colours, outline, shadow, spacing and curve.",
            diagram: { kind: "concepts" },
          },
          {
            title: "Download the SVG",
            body: (
              <>
                Choose <strong>Download SVG</strong> for a vector file, <strong>PNG</strong> for a transparent image, or
                copy the SVG code to paste straight into HTML.
              </>
            ),
            diagram: { kind: "paths", file: "golden-hour.svg" },
          },
        ]}
      />

      <SeoFaq id="text-seo-faq" title="Frequently asked questions" items={TEXT_FAQ} />
    </SeoPage>
  );
}
