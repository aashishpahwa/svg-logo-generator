import { useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { gsap } from "gsap";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Page change = a trace pass. The anchor-blue line sweeps left to right and the new page is
 * revealed behind it (clip-path), the same device the result canvas uses. Focus moves to
 * <main> so screen readers land on the new page.
 */
export function PageSweep({ targetId = "main" }: { targetId?: string }) {
  const [location] = useLocation();
  const first = useRef(true);
  const lineRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.scrollTo(0, 0);
    const main = document.getElementById(targetId);
    main?.focus({ preventScroll: true });
    if (!main || reduced()) return;

    const line = lineRef.current;
    const w = window.innerWidth;
    const state = { p: 0 };
    const tl = gsap.timeline({
      onComplete: () => {
        gsap.set(main, { clearProps: "clipPath" });
        if (line) gsap.set(line, { opacity: 0 });
      },
    });
    tl.to(state, {
      p: 1,
      duration: 0.75,
      ease: "power3.inOut",
      onUpdate: () => {
        const x = state.p * w;
        main.style.clipPath = `inset(0 ${Math.max(0, w - x)}px 0 0)`;
        if (line) line.style.transform = `translateX(${x}px)`;
      },
    });
    if (line) tl.set(line, { opacity: 1 }, 0).to(line, { opacity: 0, duration: 0.2 }, 0.6);
    return () => {
      tl.kill();
      gsap.set(main, { clearProps: "clipPath" });
    };
  }, [location, targetId]);

  return <div ref={lineRef} className="page-sweep-line" aria-hidden="true" />;
}
