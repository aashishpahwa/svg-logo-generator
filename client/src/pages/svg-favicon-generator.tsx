import { Helmet } from "react-helmet-async";
import { PAGE_HEAD } from "@shared/route-meta";
import { IconStudio } from "@/components/icon-studio";
import { SvgFaviconGeneratorSeoContent } from "@/components/svg-favicon-generator-seo-content";

export default function SvgFaviconGenerator() {
  return (
    <IconStudio
      config={{
        noun: "favicon",
        nounPlural: "favicons",
        title: "SVG favicon generator",
        intro: "Describe a favicon for your website or app and get four options. Download any of them as an SVG or a transparent PNG for the browser tab.",
        placeholder: "For example: a bold letter N in a rounded square",
        examples: ["A letter N in a square", "A small rocket", "A blue lightning bolt", "A smiling sun"],
        returnTo: "/svg-favicon-generator",
        seo: <SvgFaviconGeneratorSeoContent />,
        head: (
          <Helmet>
            <title>{PAGE_HEAD["/svg-favicon-generator"].title}</title>
            <meta name="description" content={PAGE_HEAD["/svg-favicon-generator"].description} />
            <meta name="keywords" content="svg favicon generator, ai favicon generator, website icon maker, favicon creator, custom favicons, svg icon, app icon generator" />
            <link rel="canonical" href="https://svglogogenerator.com/svg-favicon-generator" />
            <script type="application/ld+json">
              {JSON.stringify([
                {
                  "@context": "https://schema.org",
                  "@type": "WebApplication",
                  "name": "SVG Favicon Generator",
                  "url": "https://svglogogenerator.com/svg-favicon-generator",
                  "applicationCategory": "DesignApplication",
                  "operatingSystem": "Web",
                  "offers": {
                    "@type": "Offer",
                    "price": "0",
                    "priceCurrency": "USD"
                  },
                  "description": "Free AI SVG Favicon Generator. Create professional scalable website favicons and app icons instantly."
                }
              ])}
            </script>
          </Helmet>
        ),
      }}
    />
  );
}
