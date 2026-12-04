import { useEffect, useState } from "react";
import { Pause, Play } from "lucide-react";
import { logoStyles } from "@shared/schema";

export interface Logo {
  id: string;
  style: string;
  image_url: string;
  svg_code: string | null;
  created_at: string;
}

const FIXTURES = import.meta.env.VITE_UI_FIXTURES === "1";
const FIXTURE_STYLES = ["minimalist", "geometric", "emblem", "playful", "vintage", "tech", "organic", "mascot", "abstract", "elegant"];
const fixtureLogos = (): Logo[] =>
  FIXTURE_STYLES.map((style, i) => ({
    id: `fx-${style}`,
    style,
    image_url: `/styles/${style}.png`,
    svg_code: i % 3 === 0 ? "<svg/>" : null,
    created_at: new Date().toISOString(),
  }));

const styleName = (s: string) => logoStyles.find((x) => x.id === s)?.name ?? s;

/** Seconds per tile, so the strip moves at the same speed whatever the count. */
const SECONDS_PER_TILE = 4;
/** Enough tiles in one half of the loop to cover a wide screen. */
const MIN_TILES = 16;

const MARQUEE_CSS = `
@keyframes vv-marquee { from { transform: translateX(0); } to { transform: translateX(-50%); } }
.vv-marquee-track { animation: vv-marquee 40s linear infinite; will-change: transform; }
.vv-marquee:hover .vv-marquee-track,
.vv-marquee[data-paused="true"] .vv-marquee-track { animation-play-state: paused; }
@media (prefers-reduced-motion: reduce) {
  .vv-marquee-track { animation: none !important; width: auto; justify-content: center; padding-inline: var(--gutter); }
  .vv-marquee-track > ul { flex-wrap: wrap; justify-content: center; row-gap: 12px; }
  .vv-marquee-dupe, .vv-marquee-fade { display: none !important; }
}
`;

/** "Made with SVG Logo Generator": a slow, pausable strip of recent public logos. */
export function PublicGallery() {
  const [logos, setLogos] = useState<Logo[]>([]);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (FIXTURES && new URLSearchParams(window.location.search).has("fixture")) {
      setLogos(fixtureLogos());
      return;
    }
    let alive = true;
    fetch("/api/recent-logos")
      .then((res) => {
        // In dev or on an outage this route can answer with the HTML app shell: treat that as empty.
        const type = res.headers.get("content-type") || "";
        if (!res.ok || !type.includes("application/json")) return null;
        return res.json();
      })
      .then((data) => {
        if (alive && Array.isArray(data)) setLogos(data.filter((l) => l && l.image_url));
      })
      .catch(() => {
        // The strip is decoration: on failure the section stays hidden.
      });
    return () => {
      alive = false;
    };
  }, []);

  // Nothing to show (loading, empty or failed): render nothing at all.
  if (logos.length === 0) return null;

  // Repeat short lists so one half of the loop is always wider than the screen.
  const fill = Math.max(1, Math.ceil(MIN_TILES / logos.length));
  const half = Array.from({ length: fill }, (_, copy) => logos.map((logo) => ({ logo, copy }))).flat();

  const tile = (logo: Logo, decorative: boolean, key: string) => (
    <li key={key} className={decorative ? "vv-marquee-dupe shrink-0 pr-3" : "shrink-0 pr-3"} aria-hidden={decorative || undefined}>
      <span className="artboard checker relative block h-28 w-28 overflow-hidden sm:h-32 sm:w-32">
        <img
          src={logo.image_url}
          alt={decorative ? "" : `${styleName(logo.style)} logo`}
          loading="lazy"
          decoding="async"
          width={128}
          height={128}
          className="h-full w-full object-contain p-2"
        />
        {logo.svg_code && <span className="tag absolute right-1.5 top-1.5 h-5 px-1.5 text-[0.625rem]">SVG</span>}
      </span>
    </li>
  );

  return (
    <div>
      <style>{MARQUEE_CSS}</style>

      <div className="shell mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 md:mb-8">
        <div>
          <h2 className="t-l">Made with SVG Logo Generator</h2>
          <p className="t-meta mt-2">Recent logos from people on the free plan.</p>
        </div>
        <button
          type="button"
          className="btn-quiet -mr-2.5 text-[color:var(--muted-ink)] motion-reduce:hidden"
          onClick={() => setPaused((p) => !p)}
          aria-label={paused ? "Play the logo strip" : "Pause the logo strip"}
        >
          {paused ? <Play className="h-3.5 w-3.5" aria-hidden="true" /> : <Pause className="h-3.5 w-3.5" aria-hidden="true" />}
          {paused ? "Play" : "Pause"}
        </button>
      </div>

      <div className="vv-marquee relative overflow-hidden py-1" data-paused={paused ? "true" : undefined}>
        <span
          className="vv-marquee-fade pointer-events-none absolute inset-y-0 left-0 z-10 w-8 bg-gradient-to-r from-[color:var(--paste)] to-transparent md:w-20"
          aria-hidden="true"
        />
        <div className="vv-marquee-track flex w-max" style={{ animationDuration: `${half.length * SECONDS_PER_TILE}s` }}>
          <ul className="flex" aria-label="Recent logos">
            {half.map(({ logo, copy }) => tile(logo, copy > 0, `a-${copy}-${logo.id}`))}
          </ul>
          {/* second copy makes the loop seamless; hidden from assistive tech */}
          <ul className="vv-marquee-dupe flex" aria-hidden="true">
            {half.map(({ logo, copy }) => tile(logo, true, `b-${copy}-${logo.id}`))}
          </ul>
        </div>
        <span
          className="vv-marquee-fade pointer-events-none absolute inset-y-0 right-0 z-10 w-8 bg-gradient-to-l from-[color:var(--paste)] to-transparent md:w-20"
          aria-hidden="true"
        />
      </div>
    </div>
  );
}
