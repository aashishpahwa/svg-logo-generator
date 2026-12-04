/*
 * Per-route <head> data, shared by the client (react-helmet-async) and the server, which writes
 * the same tags into index.html before it is sent. Crawlers and link previews that don't run
 * JavaScript then see the right title, description, canonical, Open Graph tags and structured
 * data, and Helmet finds identical tags on hydration instead of adding a second copy.
 *
 * Only routes listed here are rewritten. Everything else is served exactly as before.
 */

export const SITE_URL = "https://svglogogenerator.com";

export type Faq = { q: string; a: string };

export type RouteMeta = {
  path: string;
  title: string;
  description: string;
  ogTitle: string;
  ogDescription: string;
  /** Absolute path under SITE_URL, 1200x630. */
  ogImage: string;
  ogImageAlt: string;
  /** schema.org objects, written as one JSON-LD script. */
  jsonLd: object[];
  /** Replaces the home-page placeholder in #pre with this route's h1 and lead. */
  shell: { h1: string; lead: string };
};

/* ------------------------------------------------------------------------------------------ */
/* /svg-icon-generator                                                                          */
/* ------------------------------------------------------------------------------------------ */

/** Visible FAQ and FAQPage JSON-LD both read from this list, so they always match. */
export const ICON_FAQ: Faq[] = [
  {
    q: "Is the SVG icon generator free?",
    a: "Generating is free once you sign in. Each prompt gives you four icons. Downloading one as an SVG or PNG costs 1 credit, new accounts start with 10 credits, and downloading the same file again costs nothing.",
  },
  {
    q: "Is the download a real vector or a picture inside an SVG?",
    a: "A real vector. We trace the icon you pick into paths and remove the background, so the file holds shapes you can select, recolor and resize. There is no bitmap embedded in it.",
  },
  {
    q: "What does each icon style look like?",
    a: "Solid is filled shapes in one or two colors with a bold silhouette. Outline is line art with an even stroke and no fills. Color uses bright flat colors without gradients or shading. Flat is simple 2D geometry in solid colors. Sticker wraps the whole shape in a white border, like a die-cut sticker.",
  },
  {
    q: "Can I change the icon's color after downloading?",
    a: "Yes. Solid and Outline icons are traced to a single color, so one fill change recolors the whole icon. Color, Flat and Sticker icons keep their colors, and each color is a separate fill you can change.",
  },
  {
    q: "Can I edit the SVG in Figma, Illustrator or Inkscape?",
    a: "Yes. The file is a standard SVG. Drag it into Figma, open it in Illustrator or Inkscape, or edit the code in any text editor.",
  },
  {
    q: "How do I make a matching icon set?",
    a: "Each prompt is drawn on its own, so the match comes from keeping things the same: pick one style for the whole set and word every prompt the same way, such as \"a bell\", \"a calendar\", \"a gear\". Run a few rounds and keep the icons that sit well together.",
  },
  {
    q: "Should I download SVG or PNG?",
    a: "Choose SVG for websites, apps and print. It stays sharp at any size and you can edit it. Choose PNG when the place you are putting the icon only accepts images, like some slide and document tools. The PNG comes with its background removed.",
  },
  {
    q: "Who owns the icons I make?",
    a: "You do. Under our terms, what you generate and download belongs to you and we claim no rights over it. Icons made on free accounts can appear in our public gallery.",
  },
];

const ICON_PATH = "/svg-icon-generator";
const ICON_URL = `${SITE_URL}${ICON_PATH}`;
const ICON_DESCRIPTION =
  "Describe an icon and get four options in about 15 seconds. Pick Outline, Solid, Flat, Color or Sticker, then download a clean SVG or transparent PNG.";

export const ICON_META: RouteMeta = {
  path: ICON_PATH,
  title: "SVG Icon Generator: Free AI Vector Icon Maker",
  description: ICON_DESCRIPTION,
  ogTitle: "SVG Icon Generator",
  ogDescription: "Describe an icon, pick a style, get four options. Download the one you like as a traced SVG or a transparent PNG.",
  ogImage: "/og/svg-icon-generator.png",
  ogImageAlt: "One paper plane icon drawn in five styles: solid, outline, color, flat and sticker.",
  shell: {
    h1: "SVG icon generator",
    lead: "Describe an icon in a few words and pick a style. You get four options in about 15 seconds, and the one you choose downloads as a clean SVG or a transparent PNG.",
  },
  jsonLd: [
    {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      "@id": `${ICON_URL}#app`,
      name: "SVG Icon Generator",
      url: ICON_URL,
      description: ICON_DESCRIPTION,
      applicationCategory: "DesignApplication",
      operatingSystem: "Any (web browser)",
      browserRequirements: "Requires JavaScript",
      isAccessibleForFree: true,
      featureList: [
        "Four icon options per prompt",
        "Five styles: Solid, Outline, Color, Flat, Sticker",
        "Traced SVG download with the background removed",
        "Transparent PNG download",
      ],
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD", description: "Generating is free. Downloads use credits; new accounts get 10." },
      publisher: { "@type": "Organization", name: "SVG Logo Generator", url: `${SITE_URL}/` },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "SVG Logo Generator", item: `${SITE_URL}/` },
        { "@type": "ListItem", position: 2, name: "SVG Icon Generator", item: ICON_URL },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: ICON_FAQ.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
  ],
};

/* ------------------------------------------------------------------------------------------ */
/* /svg-text-generator                                                                          */
/* ------------------------------------------------------------------------------------------ */

/** Visible FAQ and FAQPage JSON-LD both read from this list, so they always match. */
export const TEXT_FAQ: Faq[] = [
  {
    q: "Is the SVG text generator free?",
    a: "Yes. It runs in your browser, so there is no account, no credit cost and no watermark. Download as many SVG and PNG files as you like.",
  },
  {
    q: "Will my text look the same on a computer that doesn't have the font?",
    a: "Yes. Every letter is converted to an SVG path, so the file has no font to load or substitute. The one trade-off: you can't retype the words inside the SVG later. Change them here and download again.",
  },
  {
    q: "Can I use the fonts for commercial work?",
    a: "Yes. Every font here uses the SIL Open Font License, except Permanent Marker, which uses the Apache 2.0 licence. Both let you use the lettering in logos, products and client work, including graphics you sell. If you upload your own font, check that its licence allows the same.",
  },
  {
    q: "Does the SVG work with Cricut, Silhouette or a laser cutter?",
    a: "Yes. Every letter is a closed shape, which is what Cricut Design Space, Silhouette Studio and laser software expect. Cutters follow the shape of each letter and ignore outline thickness, so for cutting, set the outline to 0 and keep the background transparent. Outlines and shadows are for screen and print.",
  },
  {
    q: "How do I make curved text?",
    a: "Move the Curve slider right to arch the text upward, or left to bend it into a smile. Curving works on one line of text. Add a little letter spacing so the letters don't crowd on tight curves.",
  },
  {
    q: "Can I use my own font?",
    a: "Yes. Choose Upload a font and pick a TTF, OTF or WOFF file. The font is read on your device and is never sent to our server. WOFF2 files aren't supported yet, so convert those to TTF first.",
  },
  {
    q: "Why do some characters show as empty boxes or gaps?",
    a: "The font doesn't include those characters. The built-in fonts cover English and most Western European letters such as é, ü and ñ. The generator lists any missing characters under the preview so you can switch fonts or upload one that has them.",
  },
];

const TEXT_PATH = "/svg-text-generator";
const TEXT_URL = `${SITE_URL}${TEXT_PATH}`;
const TEXT_DESCRIPTION =
  "Type text, pick one of 29 free fonts, add an outline, shadow, gradient or curve, and download an SVG with every letter converted to paths. No sign-up.";

export const TEXT_META: RouteMeta = {
  path: TEXT_PATH,
  title: "SVG Text Generator: Convert Text to SVG Paths Free",
  description: TEXT_DESCRIPTION,
  ogTitle: "SVG Text Generator",
  ogDescription: "Type text, pick a font and a style, and download an SVG with every letter as a path. Free, no sign-up, runs in your browser.",
  ogImage: "/og.png",
  ogImageAlt: "SVG Logo Generator: a logo split by a trace line, pixels on one side and vector paths on the other.",
  shell: {
    h1: "SVG text generator",
    lead: "Type your text, pick a font and a style, and download an SVG with every letter turned into paths. Free, no sign-up, and it all runs in your browser.",
  },
  jsonLd: [
    {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      "@id": `${TEXT_URL}#app`,
      name: "SVG Text Generator",
      url: TEXT_URL,
      description: TEXT_DESCRIPTION,
      applicationCategory: "DesignApplication",
      operatingSystem: "Any (web browser)",
      browserRequirements: "Requires JavaScript",
      isAccessibleForFree: true,
      featureList: [
        "Convert text to SVG paths",
        "29 free commercial-use fonts",
        "Upload your own TTF, OTF or WOFF font",
        "Outline, drop shadow and gradient",
        "Curved text",
        "SVG and transparent PNG download",
      ],
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      publisher: { "@type": "Organization", name: "SVG Logo Generator", url: `${SITE_URL}/` },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "SVG Logo Generator", item: `${SITE_URL}/` },
        { "@type": "ListItem", position: 2, name: "SVG Text Generator", item: TEXT_URL },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: TEXT_FAQ.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
  ],
};

export const ROUTE_META: Record<string, RouteMeta> = {
  [ICON_PATH]: ICON_META,
  [TEXT_PATH]: TEXT_META,
};

/* ------------------------------------------------------------------------------------------ */
/* Every other route: title, description, canonical and the hero text crawlers see              */
/* ------------------------------------------------------------------------------------------ */

/*
 * Without this, these routes were served the home page's raw HTML: the same long title and
 * description, no canonical and no links, so a crawler that skips JavaScript saw seven copies of
 * the home page. Each page's Helmet reads its title and description from here too, so the tags
 * the server writes and the ones Helmet renders are identical.
 *
 * Keep titles under 60 characters and descriptions under 155.
 */
export type PageHead = {
  path: string;
  title: string;
  description: string;
  ogTitle?: string;
  ogDescription?: string;
  /** Private or account pages: kept out of search results and the sitemap. */
  noindex?: boolean;
  /** The page's h1 and lead, painted into the raw HTML so the page isn't empty without JS. */
  shell?: { h1: string; lead: string };
};

export const PAGE_HEAD: Record<string, PageHead> = {
  "/": {
    path: "/",
    title: "SVG Logo Generator - AI Logo Generator | Vector Logos",
    description:
      "Describe your logo and AI draws it, then traces it into clean SVG paths. Edit it in the browser and download a vector file that stays sharp at any size.",
    ogTitle: "SVG Logo Generator - AI Logo Generator",
    ogDescription: "Describe a logo, trace it into clean SVG paths, edit it and download a file that stays sharp at any size.",
  },
  "/image-to-svg": {
    path: "/image-to-svg",
    title: "Image to SVG Converter: Turn PNG and JPG Logos into Vectors",
    description:
      "Convert a JPG, PNG or WEBP logo to SVG. We trace it into clean vector paths you can recolour, scale and print at any size. 1 credit per trace.",
    ogTitle: "Image to SVG Converter",
    shell: {
      h1: "Image to SVG converter",
      lead: "Add a JPG, PNG or WEBP of your logo. We trace it into clean vector paths you can scale, edit and print at any size.",
    },
  },
  "/svg-favicon-generator": {
    path: "/svg-favicon-generator",
    title: "SVG Favicon Generator: AI Website Icons as Clean SVG",
    description:
      "Describe a favicon for your website or app and get four options. Download any of them as a clean SVG or a transparent PNG for the browser tab.",
    ogTitle: "SVG Favicon Generator",
    shell: {
      h1: "SVG favicon generator",
      lead: "Describe a favicon for your website or app and get four options. Download any of them as an SVG or a transparent PNG for the browser tab.",
    },
  },
  "/svg-pattern-generator": {
    path: "/svg-pattern-generator",
    title: "AI SVG Pattern Generator: Seamless Backgrounds, Free",
    description:
      "Describe a pattern, like hearts, arrows or coffee beans, or pick from 20+ icons and 19 geometric tiles. Copy the CSS or download SVG and PNG. Free.",
    ogTitle: "AI SVG Pattern Generator: seamless backgrounds from any icon",
    ogDescription: "Describe a pattern, see it behind a real hero section and copy the CSS. Hearts, arrows, coffee beans, anything. Free, no sign-up.",
    shell: {
      h1: "AI SVG pattern generator",
      lead: "Describe the pattern you want, hearts, arrows, coffee beans, anything, and AI draws a seamless background for your landing page. Tune it behind a sample hero, then copy a few hundred bytes of CSS. Free, no sign-up.",
    },
  },
  "/svg-qr-code-generator": {
    path: "/svg-qr-code-generator",
    title: "Free SVG QR Code Generator with Logo, No Sign-up",
    description:
      "Make a free QR code for a link, Wi-Fi, vCard, email, SMS or text. Pick colours and dot styles, add your logo, download SVG or PNG. Never expires.",
    ogTitle: "Free SVG QR Code Generator",
    ogDescription: "Make a QR code and download it as a clean SVG or PNG. Custom colours, styles and logo. Free, no sign-up, never expires.",
    shell: {
      h1: "SVG QR code generator",
      lead: "Make a QR code for a link, Wi-Fi, contact or text, style it, and download a clean SVG or PNG. Free, no sign-up, and it never expires.",
    },
  },
  "/privacy": {
    path: "/privacy",
    title: "Privacy policy | SVG Logo Generator",
    description:
      "How SVG Logo Generator collects, uses and protects your personal data, which logos are public or private, and how to contact us.",
    shell: {
      h1: "Privacy policy",
      lead: "How SVG Logo Generator collects, uses and protects your personal data, which logos are public or private, and how to contact us.",
    },
  },
  "/terms": {
    path: "/terms",
    title: "Terms of service | SVG Logo Generator",
    description:
      "The terms for using SVG Logo Generator: credits, refunds, ownership of the logos you generate, content visibility and account rules.",
    shell: {
      h1: "Terms of service",
      lead: "The terms for using SVG Logo Generator: credits, refunds, ownership of the logos you generate, content visibility and account rules.",
    },
  },
  "/auth": {
    path: "/auth",
    title: "Sign in | SVG Logo Generator",
    description: "Sign in or create an account to generate logos, trace images to SVG and keep your history.",
    noindex: true,
  },
  "/dashboard": {
    path: "/dashboard",
    title: "Your account | SVG Logo Generator",
    description: "Your credits, purchases and account settings.",
    noindex: true,
  },
  "/history": {
    path: "/history",
    title: "Your history | SVG Logo Generator",
    description: "Every logo, icon and traced image you make is saved here.",
    noindex: true,
  },
};

/** Sitemap entries: every indexable route. */
export const INDEXABLE_PATHS = [
  ...Object.values(PAGE_HEAD).filter((p) => !p.noindex).map((p) => p.path),
  ...Object.keys(ROUTE_META),
];

function applyPageHead(html: string, route: string, p: PageHead): string {
  const url = `${SITE_URL}${p.path}`;
  const og = p.ogTitle ?? p.title;
  const ogDesc = p.ogDescription ?? p.description;
  const set = (attr: "name" | "property", key: string, value: string) => (s: string) =>
    s.replace(new RegExp(`<meta ${attr}="${key}"[^>]*>`), `<meta ${attr}="${key}" content="${esc(value)}" data-rh="true" />`);

  let out = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(p.title)}</title>`);
  for (const f of [
    set("name", "description", p.description),
    set("property", "og:title", og),
    set("property", "og:description", ogDesc),
    set("property", "og:url", url),
    set("name", "twitter:title", og),
    set("name", "twitter:description", ogDesc),
  ]) out = f(out);

  out = out.replace(/\s*<link rel="canonical"[^>]*>/g, "");
  const extra = p.noindex
    ? `<meta name="robots" content="noindex" data-rh="true" />`
    : `<link rel="canonical" href="${url}" data-rh="true" />`;
  out = out.replace("</head>", `    ${extra}\n  </head>`);

  // Paint this page's own h1 and lead instead of the home hero. The inline script still removes
  // #pre for people (these pages don't wait for their chunk), so only crawlers without JS see it.
  if (p.shell && route !== "/") {
    out = out.replace(
      /<main class="([^"]*)">[\s\S]*?<\/main>/,
      `<main class="$1"><section class="shell pt-10 md:pt-16"><h1 class="t-xl">${esc(p.shell.h1)}</h1><p class="t-m mt-5 max-w-[46ch] muted">${esc(p.shell.lead)}</p></section></main>`,
    );
  }
  return out;
}

/**
 * index.html rewritten for `pathname`: the full treatment for ROUTE_META routes, title,
 * description, canonical and hero text for PAGE_HEAD routes, and unchanged for anything else
 * (unknown paths, which the server answers with a 404).
 */
export function renderRouteHtml(html: string, pathname: string): string {
  const route = pathname.split("?")[0].replace(/\/+$/, "") || "/";
  if (ROUTE_META[route]) return applyRouteMeta(html, route);
  const p = PAGE_HEAD[route];
  return p ? applyPageHead(html, route, p) : html;
}

/* ------------------------------------------------------------------------------------------ */
/* Server side: rewrite index.html for a route                                                  */
/* ------------------------------------------------------------------------------------------ */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** JSON-LD body, also used by the client so the server and Helmet tags compare equal. */
export const jsonLdText = (m: RouteMeta) => JSON.stringify(m.jsonLd).replace(/</g, "\\u003c");

/*
 * Tags carry data-rh="true", the attribute react-helmet-async marks its own tags with. On
 * hydration Helmet sees an identical tag already in <head> and keeps it instead of adding a copy.
 */
function headTags(m: RouteMeta): string {
  const url = `${SITE_URL}${m.path}`;
  const img = `${SITE_URL}${m.ogImage}`;
  const meta = (attr: "name" | "property", key: string, value: string) => `<meta ${attr}="${key}" content="${esc(value)}" data-rh="true" />`;
  return [
    meta("name", "description", m.description),
    `<link rel="canonical" href="${url}" data-rh="true" />`,
    meta("property", "og:type", "website"),
    meta("property", "og:site_name", "SVG Logo Generator"),
    meta("property", "og:title", m.ogTitle),
    meta("property", "og:description", m.ogDescription),
    meta("property", "og:url", url),
    meta("property", "og:image", img),
    meta("property", "og:image:width", "1200"),
    meta("property", "og:image:height", "630"),
    meta("property", "og:image:alt", m.ogImageAlt),
    meta("name", "twitter:card", "summary_large_image"),
    meta("name", "twitter:title", m.ogTitle),
    meta("name", "twitter:description", m.ogDescription),
    meta("name", "twitter:image", img),
    `<script type="application/ld+json" data-rh="true">${jsonLdText(m)}</script>`,
  ].join("\n    ");
}

/** Tags in index.html that a route replaces with its own. */
const REPLACED = [
  /\s*<meta name="description"[^>]*>/g,
  /\s*<meta name="keywords"[^>]*>/g,
  /\s*<meta property="og:[^"]*"[^>]*>/g,
  /\s*<meta name="twitter:[^"]*"[^>]*>/g,
  /\s*<link rel="canonical"[^>]*>/g,
];

/**
 * Returns index.html rewritten for `pathname`, or the input unchanged when the route has no
 * entry in ROUTE_META.
 */
export function applyRouteMeta(html: string, pathname: string): string {
  const route = pathname.split("?")[0].replace(/\/+$/, "") || "/";
  const m = ROUTE_META[route];
  if (!m) return html;

  let out = html;
  for (const re of REPLACED) out = out.replace(re, "");
  out = out.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(m.title)}</title>`);
  out = out.replace("</head>", `    ${headTags(m)}\n  </head>`);

  // The placeholder in #pre shows the home hero. For this route, paint this page's own hero
  // (same markup as IconStudio's, so nothing moves when the app mounts) and keep it: the inline
  // script only removes the placeholder on routes without one.
  out = out.replace(
    /<main class="([^"]*)">[\s\S]*?<\/main>/,
    `<main class="$1"><section class="shell pt-10 md:pt-16"><div class="grid-12 items-end gap-y-6"><div class="col-span-12 lg:col-span-8"><h1 class="t-xl">${esc(m.shell.h1)}</h1><p class="t-m mt-5 max-w-[46ch] muted">${esc(m.shell.lead)}</p></div></div></section></main>`,
  );
  out = out.replace(
    'location.pathname !== "/"',
    `location.pathname !== "/" && location.pathname.replace(/\\/+$/, "") !== "${route}"`,
  );
  return out;
}
