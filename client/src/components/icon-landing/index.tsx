import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import { STYLES, STYLE_NOTES, type StudioHandle } from "@/components/icon-studio";
import { SeoFaq, SeoFeatures, SeoSteps } from "@/components/seo/sections";
import { ICON_FAQ } from "@shared/route-meta";
import { PLANE_ART, PLANE_TRACE } from "./plane-art";

/*
 * Landing sections for /svg-icon-generator. They sit under the tool, render without waiting on
 * the account, and every "use this" control drives the composer above through `studio`.
 */

export function IconLanding({ studio }: { studio: StudioHandle }) {
  return (
    <div className="pb-28 md:pb-40">
      <StyleGallery studio={studio} />

      <SeoFeatures
        items={[
          {
            title: "Feature icons for a site",
            body: (
              <>
                Three or four icons above your feature list, one style for all of them. Drop the <strong>SVG</strong> into your page and it stays sharp on
                any screen.
              </>
            ),
          },
          {
            title: "Buttons and tabs in an app",
            body: (
              <>
                Solid and Outline icons trace to <strong>one color</strong>, so you can switch the fill to match light mode, dark mode or your brand in a
                single edit.
              </>
            ),
          },
          {
            title: "Slides, docs and print",
            body: (
              <>
                Need it in a deck or a flyer? Take the <strong>transparent PNG</strong> for tools that only accept images, or the SVG for print at any size.
              </>
            ),
          },
        ]}
      />

      <FormatCompare />

      <SeoSteps
        id="icon-steps"
        title="How the SVG icon generator works"
        lead="From a few words to a file you can use, in three steps."
        steps={[
          {
            title: "Describe it and pick a style",
            body: "Name the thing the icon should show, like a paper plane or a coffee cup, then choose Solid, Outline, Color, Flat or Sticker.",
            diagram: { kind: "type", label: "Describe your icon", text: "A paper plane taking off" },
          },
          {
            title: "Choose one of four",
            body: "The AI draws four takes on your idea in about 15 seconds. Generating is free, so run the prompt again if none of them fit.",
            diagram: { kind: "concepts" },
          },
          {
            title: "Download SVG or PNG",
            body: "We trace your pick into vector paths with the background removed, or cut it out as a transparent PNG. Each download is 1 credit.",
            diagram: { kind: "paths", file: "icon.svg" },
          },
        ]}
      />

      <PromptTips studio={studio} />

      <SeoFaq id="icon-faq" title="Questions about the icon generator" items={ICON_FAQ} />

      <RelatedTools />

      <FinalCta studio={studio} />
    </div>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* One idea in five styles                                                                      */
/* ------------------------------------------------------------------------------------------ */

function StyleGallery({ studio }: { studio: StudioHandle }) {
  return (
    <section className="shell mt-28 md:mt-40" aria-labelledby="icon-styles">
      <div className="grid-12 items-end gap-y-4">
        <h2 id="icon-styles" className="t-l col-span-12 md:col-span-7">
          Five icon styles, one paper plane
        </h2>
        <p className="col-span-12 muted md:col-span-5 md:text-right">
          The style sets the look before the AI draws anything. These planes are our own drawings of each style. Your four icons are new every time.
        </p>
      </div>

      <ul className="mt-10 grid grid-cols-2 gap-4 sm:grid-cols-3 md:mt-14 lg:grid-cols-5 lg:gap-[var(--gutter)]">
        {STYLES.map((s) => (
          <li key={s} className="artboard flex min-w-0 flex-col">
            <div className="checker relative aspect-square overflow-hidden rounded-t-[3px] border-b border-[color:var(--hair)]">
              <svg
                viewBox="0 0 64 64"
                className="absolute inset-0 m-auto h-[64%] w-[64%]"
                role="img"
                aria-label={`A paper plane in the ${s} style`}
                dangerouslySetInnerHTML={{ __html: PLANE_ART[s] }}
              />
            </div>
            <div className="flex flex-1 flex-col p-4 sm:p-5">
              <h3 className="text-[1.0625rem] font-bold tracking-[-0.01em]">{s}</h3>
              <p className="t-meta mt-1">{STYLE_NOTES[s]}</p>
              <p className="t-data mt-3 text-[0.75rem] text-[color:var(--muted-ink)]">{PLANE_TRACE[s]}</p>
              <button type="button" className="btn btn-sm mt-4 min-h-10 w-full" onClick={() => studio.pickStyle(s)}>
                Use {s}
                <span className="sr-only"> style in the generator</span>
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* SVG or PNG                                                                                   */
/* ------------------------------------------------------------------------------------------ */

const FORMAT_ROWS: { label: string; svg: string; png: string }[] = [
  { label: "What's inside", svg: "Vector paths traced from your icon", png: "Pixels" },
  { label: "Resizing", svg: "Sharp at 16 px and on a billboard", png: "Sharp up to its pixel size" },
  { label: "Editing", svg: "Change colors and shapes in Figma, Illustrator or Inkscape", png: "Use as it is" },
  { label: "Background", svg: "Removed", png: "Removed, transparent" },
  { label: "Best for", svg: "Websites, apps, print", png: "Slides, docs, chat" },
];

function FormatCompare() {
  return (
    <section className="shell mt-28 md:mt-36" aria-labelledby="icon-formats">
      <div className="grid-12 gap-y-8">
        <div className="col-span-12 lg:col-span-4 lg:pr-8">
          <h2 id="icon-formats" className="t-l">
            SVG or PNG?
          </h2>
          <p className="mt-4 muted">Both cost 1 credit. Pick by where the icon is going.</p>
        </div>
        <div className="col-span-12 overflow-x-auto lg:col-span-8">
          <table className="artboard w-full min-w-[520px] border-separate border-spacing-0 text-left text-[0.9375rem] leading-[1.5]">
            <caption className="sr-only">How the SVG and PNG downloads compare</caption>
            <thead>
              <tr>
                <td className="w-[28%] p-4 sm:p-5" />
                <th scope="col" className="p-4 sm:p-5">
                  <span className="tag tag-anchor">SVG</span>
                </th>
                <th scope="col" className="p-4 sm:p-5">
                  <span className="tag tag-light">PNG</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {FORMAT_ROWS.map((r) => (
                <tr key={r.label}>
                  <th scope="row" className="border-t border-[color:var(--hair)] p-4 align-top font-medium text-[color:var(--muted-ink)] sm:p-5">
                    {r.label}
                  </th>
                  <td className="border-t border-[color:var(--hair)] p-4 align-top text-ink sm:p-5">{r.svg}</td>
                  <td className="border-t border-[color:var(--hair)] p-4 align-top text-[color:var(--ink-2)] sm:p-5">{r.png}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Prompt tips                                                                                  */
/* ------------------------------------------------------------------------------------------ */

const TIPS: { title: string; body: string; weak: string; better: string }[] = [
  {
    title: "Name one object",
    body: "Icons read at a glance, so give the AI one clear thing to draw.",
    weak: "travel",
    better: "a paper plane",
  },
  {
    title: "Add one detail",
    body: "A single action or feature makes the four options more interesting.",
    weak: "a cup",
    better: "a coffee cup with steam",
  },
  {
    title: "Leave the look to the style",
    body: "Words like outline or colorful fight the style you picked. Describe the thing and let the style handle the rest.",
    weak: "a blue outline bell icon",
    better: "a bell, with Outline selected",
  },
  {
    title: "Keep a set's wording the same",
    body: "For icons that belong together, change only the object and keep everything else.",
    weak: "a gear, then a cute calendar",
    better: "a gear, a calendar, a bell",
  },
];

function PromptTips({ studio }: { studio: StudioHandle }) {
  return (
    <section className="shell mt-28 md:mt-40" aria-labelledby="icon-tips">
      <div className="grid-12 items-end gap-y-4">
        <h2 id="icon-tips" className="t-l col-span-12 md:col-span-7">
          How to write an icon prompt
        </h2>
        <p className="col-span-12 muted md:col-span-5 md:text-right">A few words beat a paragraph. Four habits that get better icons.</p>
      </div>
      <ol className="mt-10 grid gap-4 md:mt-14 md:grid-cols-2 md:gap-[var(--gutter)]">
        {TIPS.map((t, i) => (
          <li key={t.title} className="artboard p-5 sm:p-7">
            <p className="t-data text-[color:var(--anchor)]" aria-hidden="true">
              {String(i + 1).padStart(2, "0")}
            </p>
            <h3 className="t-m mt-3 font-bold tracking-[-0.015em]">{t.title}</h3>
            <p className="mt-2 text-[0.9375rem] leading-[1.55] text-[color:var(--muted-ink)]">{t.body}</p>
            <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 border-t border-[color:var(--hair)] pt-4 text-[0.9375rem]">
              <dt className="t-meta">Weak</dt>
              <dd className="t-data text-[color:var(--muted-ink)] line-through decoration-[color:var(--hair-strong)]">{t.weak}</dd>
              <dt className="t-meta">Better</dt>
              <dd className="t-data text-ink">{t.better}</dd>
            </dl>
          </li>
        ))}
      </ol>
      <button type="button" className="ilink t-ui mt-8" onClick={studio.focusPrompt}>
        Try a prompt now
      </button>
    </section>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Other tools                                                                                  */
/* ------------------------------------------------------------------------------------------ */

const RELATED = [
  { href: "/", title: "SVG logo generator", body: "Type a sentence about your company and get a logo traced into SVG paths you can edit." },
  { href: "/svg-favicon-generator", title: "SVG favicon generator", body: "Small, bold icons made to read in a browser tab at 16 px." },
  { href: "/image-to-svg", title: "Image to SVG converter", body: "Already have an icon as a PNG or JPG? Upload it and trace it into a vector." },
];

function RelatedTools() {
  return (
    <section className="shell mt-28 md:mt-36" aria-labelledby="icon-related">
      <h2 id="icon-related" className="t-l">
        More ways to make vectors
      </h2>
      <ul className="mt-10 grid gap-4 md:grid-cols-3 md:gap-[var(--gutter)]">
        {RELATED.map((r) => (
          <li key={r.href}>
            <Link href={r.href} className="artboard group flex h-full flex-col p-5 transition-colors hover:border-[color:var(--anchor)] sm:p-7">
              <span className="t-m flex items-center justify-between gap-3 font-bold tracking-[-0.015em]">
                {r.title}
                <ArrowRight className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-1" aria-hidden="true" />
              </span>
              <span className="mt-2 text-[0.9375rem] leading-[1.55] text-[color:var(--muted-ink)]">{r.body}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Closing call to action                                                                       */
/* ------------------------------------------------------------------------------------------ */

function FinalCta({ studio }: { studio: StudioHandle }) {
  return (
    <section className="shell mt-28 md:mt-40" aria-labelledby="icon-cta">
      <div className="curtain flex flex-col gap-6 rounded-[4px] p-8 sm:p-10 md:flex-row md:items-end md:justify-between md:p-14">
        <div>
          <h2 id="icon-cta" className="t-l text-white">
            Your first four icons are free
          </h2>
          <p className="mt-3 max-w-[48ch] text-white/70">Sign in, describe an icon and see four options in about 15 seconds. New accounts get 10 credits for downloads.</p>
        </div>
        <button type="button" className="btn btn-lg shrink-0 border-white bg-white text-ink" onClick={studio.focusPrompt}>
          <span>Describe an icon</span>
          <ArrowRight className="btn-arrow h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
