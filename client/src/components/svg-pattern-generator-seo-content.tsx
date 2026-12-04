import { SeoBenefits, SeoFaq, SeoFeatures, SeoIntro, SeoPage, SeoSteps } from "@/components/seo/sections";

/** Plain-text FAQ, shared by the visible list and the FAQPage structured data. */
export const PATTERN_FAQ: { q: string; a: string }[] = [
  {
    q: "Is the SVG pattern generator free?",
    a: "Yes. The pattern generator needs no account and uses no credits, including the AI designer. Every pattern you make is yours to use on personal and commercial sites.",
  },
  {
    q: "Can the pattern use any icon, like hearts or arrows?",
    a: "Yes. Describe what you want, for example hearts and arrows for a Valentine's sale or paw prints for a pet shop, and the AI designer draws those icons as vector paths, then picks a layout and colors that suit the brief. You can also pick up to three icons from the built-in library and mix them.",
  },
  {
    q: "How do I add the pattern to my landing page?",
    a: "Copy the CSS and paste it into your stylesheet. It targets a .hero class, so either add that class to your hero section or rename the selector. With a fade turned on, the pattern sits on a ::before layer behind your content, so nothing else in your HTML changes.",
  },
  {
    q: "Why use an SVG pattern instead of a PNG or JPG background?",
    a: "An SVG tile is a few hundred bytes, stays sharp on every screen density and can be inlined straight into your CSS, so it costs no extra request. A full-width JPG background is usually 100 KB or more and goes soft on retina screens.",
  },
  {
    q: "Will the pattern repeat without visible seams?",
    a: "Yes. Every tile is drawn so its edges meet the next tile exactly, and tile sizes are kept to whole pixels, which stops the thin lines browsers can show where fractional tiles meet.",
  },
  {
    q: "Does the fade work in every browser?",
    a: "The fade uses CSS mask-image, which works in all current versions of Chrome, Edge, Safari and Firefox. The CSS includes the -webkit- prefix for older Safari. Downloaded SVG and PNG files have the fade baked in.",
  },
  {
    q: "Why is the data URI not base64?",
    a: "URL-encoding an SVG keeps it readable and makes it about a third smaller than base64. It also compresses better with gzip or Brotli when your CSS is served.",
  },
];

export function SvgPatternGeneratorSeoContent() {
  return (
    <SeoPage>
      <SeoIntro id="pattern-seo-intro" title="A background pattern generator built for landing pages">
        Most hero sections look better with a quiet texture behind the headline. Tell this <strong>AI pattern generator</strong> what
        the page is about and it draws a <strong>seamless pattern</strong> from any icon: hearts, arrows, coffee cups, rockets. Prefer
        something plain? There are 19 geometric patterns too, from dot grids to topographic contour lines. Every pattern shows behind a
        sample landing page, and when it looks right you copy the <strong>CSS background pattern</strong> or download an SVG or PNG.
      </SeoIntro>

      <SeoFeatures
        items={[
          {
            title: "Any icon, by AI",
            body: (
              <>
                Describe it in plain words and the <strong>icon pattern generator</strong> draws the icons as clean vector paths, then
                picks a layout and colors that fit your brand.
              </>
            ),
          },
          {
            title: "Tiny CSS",
            body: (
              <>
                Each pattern is one small tile, written with merged paths and rounded numbers. A dot grid is under 200 bytes of{" "}
                <strong>CSS background</strong>, so it never slows your page down.
              </>
            ),
          },
          {
            title: "Seen in context",
            body: (
              <>
                The preview puts the pattern behind a real hero: nav, headline, buttons. You see straight away if the{" "}
                <strong>hero background pattern</strong> is too loud for your copy.
              </>
            ),
          },
        ]}
      />

      <SeoBenefits
        id="pattern-seo-benefits"
        title="Why SVG backgrounds?"
        items={[
          <><strong>Sharp at any size:</strong> vector tiles stay crisp on retina screens and when the page is zoomed.</>,
          <><strong>No extra request:</strong> the pattern lives inside your CSS as a data URI, so it paints with the first stylesheet.</>,
          <><strong>Seamless tiles:</strong> edges are drawn to meet exactly, with whole-pixel tile sizes and no hairline seams.</>,
          <><strong>Your colors:</strong> pick any pattern and background color, or keep the background transparent.</>,
          <><strong>Shareable settings:</strong> every setting is saved in the page link, so a teammate opens the same pattern.</>,
          <><strong>Free for commercial use:</strong> no account, no credits and no attribution needed.</>,
        ]}
      />

      <SeoSteps
        id="pattern-seo-steps"
        title="How to make a background pattern"
        lead="From a blank hero to a finished background in under a minute."
        steps={[
          {
            title: "Describe it",
            body: "Name the icons, the mood or the kind of site. AI draws the icons and picks a layout and colors, or you pick from the library.",
            diagram: { kind: "type", label: "What should the pattern show?", text: "Paw prints for a pet shop" },
          },
          {
            title: "Tune it in place",
            body: "Change icons, spacing, size, turn, colors and fade while the sample page shows how it reads behind a headline.",
            diagram: { kind: "concepts" },
          },
          {
            title: "Copy or download",
            body: (
              <>
                Copy the CSS, the SVG or the data URI, or download a full-size <strong>SVG background</strong> or PNG for design tools.
              </>
            ),
            diagram: { kind: "paths", file: "pattern.svg" },
          },
        ]}
      />

      <SeoFaq id="pattern-seo-faq" title="Frequently asked questions" items={PATTERN_FAQ} />
    </SeoPage>
  );
}
