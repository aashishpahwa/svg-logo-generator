import { Helmet } from "react-helmet-async";
import { IconStudio } from "@/components/icon-studio";
import { IconLanding } from "@/components/icon-landing";
import { ICON_META as M, SITE_URL, jsonLdText } from "@shared/route-meta";

/*
 * The server writes these same tags into index.html for this route (shared/route-meta.ts), so
 * crawlers see them without JavaScript. Helmet repeats them with identical attributes for
 * in-app navigation, and on a direct load it keeps the server's tags rather than adding copies.
 */
function Head() {
  const url = `${SITE_URL}${M.path}`;
  const img = `${SITE_URL}${M.ogImage}`;
  return (
    <Helmet>
      <title>{M.title}</title>
      <meta name="description" content={M.description} />
      <link rel="canonical" href={url} />
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content="SVG Logo Generator" />
      <meta property="og:title" content={M.ogTitle} />
      <meta property="og:description" content={M.ogDescription} />
      <meta property="og:url" content={url} />
      <meta property="og:image" content={img} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content={M.ogImageAlt} />
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:title" content={M.ogTitle} />
      <meta name="twitter:description" content={M.ogDescription} />
      <meta name="twitter:image" content={img} />
      <script type="application/ld+json">{jsonLdText(M)}</script>
    </Helmet>
  );
}

const FACTS: [string, string][] = [
  ["4", "icons per prompt"],
  ["5", "styles to pick from"],
  ["SVG + PNG", "background removed"],
  ["10", "free credits for new accounts"],
];

export default function SvgIconGenerator() {
  return (
    <IconStudio
      config={{
        noun: "icon",
        nounPlural: "icons",
        title: M.shell.h1,
        intro: M.shell.lead,
        placeholder: "For example: a paper plane taking off",
        examples: ["A paper plane", "A coffee cup with steam", "A shield with a check", "A leaf in a circle"],
        returnTo: "/svg-icon-generator",
        head: <Head />,
        aside: (
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 lg:justify-self-end">
            {FACTS.map(([n, label]) => (
              <div key={label} className="flex flex-col-reverse border-t border-[color:var(--hair-strong)] pt-2">
                <dt className="t-meta">{label}</dt>
                <dd className="t-data text-[1.0625rem] text-ink">{n}</dd>
              </div>
            ))}
          </dl>
        ),
        landing: (studio) => <IconLanding studio={studio} />,
      }}
    />
  );
}
