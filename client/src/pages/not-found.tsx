import { useEffect, useRef } from "react";
import { Link, useLocation } from "wouter";
import { Helmet } from "react-helmet-async";
import { gsap } from "gsap";
import { ArrowRight } from "lucide-react";
import { MARK_PATH } from "@/components/brand-mark";

/*
 * 404: the trace line sweeps an empty artboard. There is only a dashed outline where a
 * shape should be, and one stray anchor that belongs to nothing.
 */
export default function NotFound() {
  const [location] = useLocation();
  const lineRef = useRef<HTMLDivElement>(null);
  const readoutRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const line = lineRef.current;
    if (!line) return;
    const set = (p: number) => {
      line.style.left = `${p * 100}%`;
      const r = readoutRef.current;
      if (r) {
        r.textContent = `x ${(p * 200).toFixed(1)}`;
        // keep the readout inside the artboard: it flips to the left side of the line near the edge
        r.style.left = p > 0.6 ? "auto" : "8px";
        r.style.right = p > 0.6 ? "8px" : "auto";
      }
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      set(0.62);
      return;
    }
    const s = { p: 0.18 };
    const tw = gsap.to(s, {
      p: 0.84,
      duration: 3.6,
      ease: "sine.inOut",
      repeat: -1,
      yoyo: true,
      onUpdate: () => set(s.p),
    });
    set(s.p);
    return () => void tw.kill();
  }, []);

  return (
    <>
      <Helmet>
        <title>Page not found | SVG Logo Generator</title>
        <meta name="robots" content="noindex" />
      </Helmet>

      <section className="shell pb-28 pt-12 md:pb-40 md:pt-20">
        <div className="grid-12 items-center gap-y-12">
          <div className="col-span-12 lg:col-span-6">
            <p className="t-data muted break-all">
              404 · {location}
            </p>
            <h1 className="t-xl mt-5">This page has no paths</h1>
            <p className="t-m muted mt-6 max-w-[40ch]">
              Nothing lives at this address, so there is nothing to trace. The link may be old or mistyped.
            </p>
            <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-4">
              <Link href="/" className="btn btn-primary btn-lg">
                <span>Make a logo</span>
                <ArrowRight className="btn-arrow h-4 w-4" aria-hidden="true" />
              </Link>
              <Link href="/image-to-svg" className="ilink t-ui">
                Image to SVG
              </Link>
            </div>
          </div>

          <figure className="col-span-12 sm:col-span-10 sm:col-start-2 lg:col-span-5 lg:col-start-8" aria-hidden="true">
            <p className="artboard-label">
              <b>Untitled</b>
              <span>0 paths · 1 anchor</span>
            </p>
            <div className="artboard checker relative aspect-square overflow-hidden">
              <svg viewBox="0 0 200 200" className="absolute inset-[12%] h-[76%] w-[76%] overflow-visible">
                {/* where a shape would be */}
                <path
                  d={MARK_PATH}
                  fill="none"
                  stroke="rgba(17,17,19,0.32)"
                  strokeWidth="1.25"
                  strokeDasharray="5 6"
                  vectorEffect="non-scaling-stroke"
                />
                {/* the stray anchor, with one handle reaching for nothing */}
                <line x1="164" y1="170" x2="186" y2="150" stroke="#2340ff" strokeWidth="1" vectorEffect="non-scaling-stroke" />
                <circle cx="186" cy="150" r="3" fill="#fff" stroke="#2340ff" strokeWidth="1.2" />
                <rect x="159.5" y="165.5" width="9" height="9" fill="#fff" stroke="#2340ff" strokeWidth="1.5" />
              </svg>

              <div ref={lineRef} className="trace-line" style={{ left: "62%" }}>
                <span className="trace-handle top-3" />
                <span
                  ref={readoutRef}
                  className="t-data absolute left-2 top-8 whitespace-nowrap rounded-[3px] bg-anchor px-1.5 py-0.5 text-[0.6875rem] text-white"
                >
                  x 124.0
                </span>
              </div>
            </div>
            <figcaption className="t-meta mt-3 flex items-center justify-between">
              <span>Vector · nothing found</span>
              <span>Raster · empty</span>
            </figcaption>
          </figure>
        </div>
      </section>
    </>
  );
}
