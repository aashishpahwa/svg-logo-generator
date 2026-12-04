import type { ReactNode } from "react";
import { Link } from "wouter";
import { SeoBenefits, SeoFaq, SeoFeatures, SeoIntro, SeoPage, SeoSteps } from "@/components/seo/sections";

/**
 * The home FAQ. One list feeds both the page and the FAQPage JSON-LD in pages/home.tsx, so the
 * two can never drift apart. `a` is the plain-text answer; `node` (optional) is the same answer
 * with links, shown on the page.
 */
export const HOME_FAQ: { q: string; a: string; node?: ReactNode }[] = [
  {
    q: "Is the SVG logo generator free?",
    a: "New accounts get 10 free credits: enough for two logos at Best quality or five at Good. Tracing a logo to SVG is free. After that, credit packs start at $5 for 50 credits, and credits never expire.",
  },
  {
    q: "What's the difference between a PNG logo and an SVG logo?",
    a: "A PNG is a grid of pixels, so it blurs or turns blocky when you enlarge it. An SVG stores the logo as shapes, so it stays sharp at any size, from a 16 px favicon to a billboard, and you can change its colors without redrawing it. Printers, sign makers and web developers usually ask for SVG.",
  },
  {
    q: "Can I use the logo for my business?",
    a: "Yes. The logos you generate and download are yours, and we claim no rights over them. Because the images come from AI models, we can't promise nobody will ever get a similar one, so check for conflicts before you register a trademark. Logos made on free accounts can appear in the public gallery. Logos made after you buy credits stay private.",
  },
  {
    q: "How does the AI logo generator work?",
    a: "Your sentence and the style you pick become a detailed logo brief. An image model draws it on a white background, and our tracer converts that drawing into vector paths. You get the drawing and the SVG side by side, with a line you can drag across to compare them.",
  },
  {
    q: "Can I turn a logo I already have into an SVG?",
    a: "Yes. The image to SVG converter traces a PNG or JPG you upload into clean vector paths, for 1 credit per image.",
    node: (
      <>
        Yes. The{" "}
        <Link href="/image-to-svg" className="ilink">
          image to SVG converter
        </Link>{" "}
        traces a PNG or JPG you upload into clean vector paths, for 1 credit per image.
      </>
    ),
  },
  {
    q: "Can I make a favicon or an app icon?",
    a: "Yes. Ask for a simple symbol with no text and use the SVG as your favicon. For marks made for browser tabs there's the SVG favicon generator, and the SVG icon generator makes icons for apps and interfaces.",
    node: (
      <>
        Yes. Ask for a simple symbol with no text and use the SVG as your favicon. For marks made for browser tabs there's the{" "}
        <Link href="/svg-favicon-generator" className="ilink">
          SVG favicon generator
        </Link>
        , and the{" "}
        <Link href="/svg-icon-generator" className="ilink">
          SVG icon generator
        </Link>{" "}
        makes icons for apps and interfaces.
      </>
    ),
  },
];

export function HomeSEOContent() {
  return (
    <SeoPage>
      <SeoIntro id="home-seo-intro" title="An AI logo generator that gives you a real SVG">
        Most <strong>AI logo generators</strong> stop at a PNG. This one draws your logo, then traces it into vector paths, so the{" "}
        <strong>SVG logo</strong> you download stays sharp on a favicon, a shop sign or a six-metre banner. Describe your business in a sentence, pick
        one of 20 styles, and the trace runs on its own as soon as the drawing is done.
      </SeoIntro>

      <SeoFeatures
        items={[
          {
            title: "Drawn as a logo, not a picture",
            body: (
              <>
                Your sentence is rewritten as a logo brief first: flat color, clean edges, a centered mark. Three image models sit behind the
                quality levels, from Good at 2 credits to Best at 4.
              </>
            ),
          },
          {
            title: "Traced into real paths",
            body: (
              <>
                The tracer doubles the resolution, removes the background, merges the colors into a small palette and cleans up stray slivers. You
                get an <strong>AI SVG</strong> where each color is a shape you can select.
              </>
            ),
          },
          {
            title: "Edited in your browser",
            body: (
              <>
                Recolor shapes, delete the ones you don't need, merge or cut them and change their order in the built-in{" "}
                <strong>SVG editor</strong>. Nothing to install, no Illustrator license.
              </>
            ),
          },
        ]}
      />

      <SeoBenefits
        id="home-seo-benefits"
        title="What you get with every logo"
        items={[
          <><strong>An editable SVG.</strong> Opens in Figma, Illustrator, Inkscape and any browser, and scales without a single blurred edge.</>,
          <><strong>A sharp PNG.</strong> Rendered from the paths at 2048 px, for slides, documents and social profiles that won't take SVG.</>,
          <><strong>The SVG code.</strong> Copy it straight into your HTML, a React component or an email template.</>,
          <><strong>Free tracing.</strong> The first trace is automatic, and tracing again with different settings costs nothing.</>,
          <><strong>20 styles.</strong> From monoline and Bauhaus to mascot and pixel art, each with a real traced preview.</>,
          <><strong>Credits that wait.</strong> New accounts get 10 credits. Packs start at $5 for 50, and they never expire.</>,
        ]}
      />

      <SeoSteps
        id="home-seo-steps"
        title="How to make an SVG logo"
        lead="Three steps. The trace to SVG happens on its own."
        steps={[
          {
            title: "Describe",
            body: "Say what the business does and who it's for. Add the name if you want it in the logo.",
            diagram: { kind: "type", label: "What does your company do?", text: "A coffee roaster that delivers by bike" },
          },
          {
            title: "Pick a style",
            body: (
              <>
                Choose one of 20 styles and a quality level, and the <strong>AI logo generator</strong> draws it.
              </>
            ),
            diagram: { kind: "pixels", file: "logo.png" },
          },
          {
            title: "Download the SVG",
            body: "The drawing is traced into vector paths for you. Download the SVG or a PNG, or copy the code.",
            diagram: { kind: "paths", file: "logo.svg" },
          },
        ]}
      />

      <SeoFaq id="home-seo-faq" title="Questions people ask" items={HOME_FAQ.map((f) => ({ q: f.q, a: f.node ?? f.a }))} />
    </SeoPage>
  );
}
