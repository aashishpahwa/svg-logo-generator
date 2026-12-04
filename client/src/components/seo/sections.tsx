import { useEffect, useRef, useState, type ReactNode } from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { MARK_ANCHORS, MARK_HOLE, MARK_PATH } from "@/components/brand-mark";
import { cn } from "@/lib/utils";

/*
 * Shared sections for the SEO copy under each tool. Every section owns its .shell, so the
 * host page renders <SeoPage> full width (outside any other .shell). Copy stays in the four
 * page files; this file is layout only.
 */

const INK = "#111113";
const ANCHOR = "#2340ff";

/* ------------------------------------------------------------------------------------------ */
/* Page wrapper                                                                                 */
/* ------------------------------------------------------------------------------------------ */

export function SeoPage({ children }: { children: ReactNode }) {
  return <div className="pb-28 md:pb-40">{children}</div>;
}

/* ------------------------------------------------------------------------------------------ */
/* Intro: a large statement paragraph on 8 of 12 columns                                       */
/* ------------------------------------------------------------------------------------------ */

export function SeoIntro({ id, title, children }: { id: string; title: ReactNode; children: ReactNode }) {
  return (
    <section className="shell mt-28 md:mt-40" aria-labelledby={id}>
      <div className="grid-12 gap-y-8">
        <h2 id={id} className="t-l col-span-12 lg:col-span-10 [overflow-wrap:anywhere]">
          {title}
        </h2>
        <p
          className="col-span-12 lg:col-span-8 text-[clamp(1.1875rem,0.95rem+1vw,1.875rem)] font-medium leading-[1.32] tracking-[-0.015em] text-[color:var(--muted-ink)] [&_strong]:font-bold [&_strong]:text-ink"
        >
          {children}
        </p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Features: one artboard, three columns split by hairlines that end on anchor squares         */
/* ------------------------------------------------------------------------------------------ */

export type Feature = { title: ReactNode; body: ReactNode };

export function SeoFeatures({ items }: { items: Feature[] }) {
  return (
    <div className="shell mt-14 md:mt-20">
      <ul className="artboard grid md:grid-cols-3">
        {items.map((f, i) => (
          <li
            key={i}
            className={cn(
              "relative p-6 sm:p-8 lg:p-10",
              i > 0 && "border-t border-[color:var(--hair)] md:border-l md:border-t-0",
            )}
          >
            {i > 0 && (
              <>
                <span aria-hidden="true" className="anchor-sq absolute -top-[4.5px] left-6 md:-left-[4.5px]" />
                <span aria-hidden="true" className="anchor-sq absolute hidden md:-left-[4.5px] md:-bottom-[4.5px] md:block" />
              </>
            )}
            <h3 className="t-m font-bold tracking-[-0.015em]">{f.title}</h3>
            <p className="mt-3 text-[0.9875rem] leading-[1.6] text-[color:var(--muted-ink)] [&_strong]:font-bold [&_strong]:text-ink">
              {f.body}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Benefits: heading on the left, a two-column list with anchor-square bullets                 */
/* ------------------------------------------------------------------------------------------ */

export function SeoBenefits({ id, title, items }: { id: string; title: ReactNode; items: ReactNode[] }) {
  return (
    <section className="shell mt-28 md:mt-36" aria-labelledby={id}>
      <div className="grid-12 gap-y-8">
        <h2 id={id} className="t-l col-span-12 lg:col-span-4 lg:pr-8">
          {title}
        </h2>
        {/* fills down the first column, then the second, keeping the reading order */}
        <ul
          className="col-span-12 grid gap-x-[var(--gutter)] sm:grid-flow-col sm:grid-cols-2 sm:[grid-template-rows:repeat(var(--rows),auto)] lg:col-span-8"
          style={{ ["--rows" as string]: Math.ceil(items.length / 2) }}
        >
          {items.map((item, i) => (
            <li
              key={i}
              className="flex gap-4 border-t border-[color:var(--hair-strong)] py-5 leading-[1.55] text-[color:var(--ink-2)] [&_strong]:font-bold [&_strong]:text-ink"
            >
              <span aria-hidden="true" className="anchor-sq mt-[0.5em]" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Steps: three artboards joined by a trace line, each with a small diagram                    */
/* ------------------------------------------------------------------------------------------ */

export type Diagram =
  | { kind: "type"; label: string; text: string }
  | { kind: "pixels"; file?: string }
  | { kind: "concepts" }
  | { kind: "split" }
  | { kind: "paths"; file?: string }
  /** any small drawing the page brings itself, centred in the step's canvas */
  | { kind: "custom"; node: ReactNode; file?: string };

export type Step = { title: ReactNode; body: ReactNode; diagram: Diagram };

function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -15% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, inView] as const;
}

export function SeoSteps({ id, title, lead, steps }: { id: string; title: ReactNode; lead: ReactNode; steps: Step[] }) {
  const [listRef, inView] = useInView<HTMLOListElement>();
  return (
    <section className="shell mt-28 md:mt-40" aria-labelledby={id}>
      <div className="grid-12 items-end gap-y-4">
        <h2 id={id} className="t-l col-span-12 md:col-span-7">
          {title}
        </h2>
        <p className="col-span-12 muted md:col-span-5 md:text-right">{lead}</p>
      </div>

      <ol ref={listRef} className="mt-10 grid gap-y-14 md:mt-14 md:grid-cols-3 md:gap-x-[var(--gutter)]">
        {steps.map((s, i) => {
          const last = i === steps.length - 1;
          return (
            <li key={i} className="relative">
              <p className="artboard-label" aria-hidden="true">
                <b>Step {i + 1}</b>
                <span>of {steps.length}</span>
              </p>
              <div className="artboard">
                <div className="relative h-[184px] border-b border-[color:var(--hair)] sm:h-[204px]">
                  <div className="checker absolute inset-0 overflow-hidden rounded-t-[3px]">
                    <StepDiagram d={s.diagram} />
                  </div>
                  {/* the trace line carries on to the next artboard (desktop) */}
                  {!last && (
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute left-full top-1/2 z-10 hidden w-[calc(var(--gutter)+2px)] origin-left border-t-[1.5px] border-anchor md:block",
                        "motion-safe:transition-transform motion-safe:duration-700 motion-safe:[transition-timing-function:var(--ease-sweep)]",
                        inView ? "scale-x-100" : "motion-safe:scale-x-0",
                      )}
                      style={{ transitionDelay: `${200 + i * 260}ms` }}
                    >
                      <span className="anchor-sq absolute left-1/2 top-[-5px] -ml-[4px]" />
                    </span>
                  )}
                </div>
                <div className="p-5 sm:p-6">
                  <h3 className="t-m font-bold tracking-[-0.015em]">{s.title}</h3>
                  <p className="mt-2 text-[0.9375rem] leading-[1.55] text-[color:var(--muted-ink)] [&_strong]:font-bold [&_strong]:text-ink">
                    {s.body}
                  </p>
                </div>
              </div>
              {/* the trace line drops to the next artboard (phones) */}
              {!last && (
                <span
                  aria-hidden="true"
                  className="absolute left-1/2 top-full h-14 border-l-[1.5px] border-anchor md:hidden"
                >
                  <span className="anchor-sq absolute left-[-4.75px] top-1/2 -mt-[4px]" />
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/* ---------- diagrams ---------- */

const rasterCache = new Map<number, number[]>();

/** The specimen mark sampled into an n x n bitmap: 0 empty, 1 ink, 2 anchor blue. */
function rasterMark(n: number): number[] {
  const hit = rasterCache.get(n);
  if (hit) return hit;
  const out: number[] = [];
  const ctx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;
  if (!ctx) return out;
  const shape = new Path2D(MARK_PATH);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const cx = ((x + 0.5) * 200) / n;
      const cy = ((y + 0.5) * 200) / n;
      const inHole = (cx - MARK_HOLE.cx) ** 2 + (cy - MARK_HOLE.cy) ** 2 <= MARK_HOLE.r ** 2;
      out.push(inHole ? 2 : ctx.isPointInPath(shape, cx, cy) ? 1 : 0);
    }
  }
  rasterCache.set(n, out);
  return out;
}

function PixelMark({ n, x, y, size, gap = 0.08 }: { n: number; x: number; y: number; size: number; gap?: number }) {
  const [cells] = useState(() => rasterMark(n));
  const c = size / n;
  return (
    <g>
      {cells.map((v, i) =>
        v ? (
          <rect
            key={i}
            x={x + (i % n) * c + c * gap * 0.5}
            y={y + Math.floor(i / n) * c + c * gap * 0.5}
            width={c * (1 - gap)}
            height={c * (1 - gap)}
            fill={v === 2 ? ANCHOR : INK}
          />
        ) : null,
      )}
    </g>
  );
}

/** The mark as clean paths: fill, outline, handles and anchor squares, in a 200 x 200 box. */
function PathMark({ handles = true }: { handles?: boolean }) {
  return (
    <>
      <path d={MARK_PATH} fill={INK} />
      <circle cx={MARK_HOLE.cx} cy={MARK_HOLE.cy} r={MARK_HOLE.r} fill={ANCHOR} />
      <g fill="none" stroke={ANCHOR} strokeWidth="1.25" vectorEffect="non-scaling-stroke">
        <path d={MARK_PATH} />
        {handles &&
          MARK_ANCHORS.map((a, i) => a.h.map(([hx, hy], j) => <line key={`${i}-${j}`} x1={a.x} y1={a.y} x2={hx} y2={hy} />))}
      </g>
      {MARK_ANCHORS.map((a, i) => (
        <g key={i}>
          {handles &&
            a.h.map(([hx, hy], j) => <circle key={j} cx={hx} cy={hy} r={3.4} fill="#fff" stroke={ANCHOR} strokeWidth="1.4" />)}
          <rect x={a.x - 5} y={a.y - 5} width={10} height={10} fill="#fff" stroke={ANCHOR} strokeWidth="1.6" />
        </g>
      ))}
    </>
  );
}

function FileTag({ name }: { name: string }) {
  return <span className="tag tag-light absolute bottom-3 right-3">{name}</span>;
}

function StepDiagram({ d }: { d: Diagram }) {
  if (d.kind === "custom") {
    return (
      <>
        <div className="absolute inset-0 flex items-center justify-center" aria-hidden="true">
          {d.node}
        </div>
        {d.file && <FileTag name={d.file} />}
      </>
    );
  }

  if (d.kind === "type") {
    return (
      <div className="absolute inset-0 flex items-center justify-center px-5" aria-hidden="true">
        <div className="w-full max-w-[280px] rounded-[4px] border border-[color:var(--anchor)] bg-board px-3.5 py-3 shadow-[0_0_0_3px_var(--anchor-soft)]">
          <span className="block text-[0.6875rem] font-medium text-[color:var(--muted-ink)]">{d.label}</span>
          <span className="mt-1 block text-[0.9375rem] font-medium leading-snug tracking-[-0.01em] text-ink">
            {d.text}
            <span className="ml-[2px] inline-block h-[1.05em] w-[1.5px] translate-y-[0.18em] bg-anchor motion-safe:animate-pulse" />
          </span>
        </div>
      </div>
    );
  }

  if (d.kind === "pixels") {
    return (
      <>
        <svg viewBox="0 0 200 200" className="absolute inset-0 m-auto h-[72%] w-auto" aria-hidden="true">
          <PixelMark n={13} x={10} y={10} size={180} gap={0} />
        </svg>
        {d.file && <FileTag name={d.file} />}
      </>
    );
  }

  if (d.kind === "concepts") {
    // four variations of one idea; the picked one wears the selection box
    const rot = [0, 90, 180, 270];
    return (
      <svg viewBox="0 0 200 200" className="absolute inset-0 m-auto h-[80%] w-auto" aria-hidden="true">
        {rot.map((r, i) => {
          const x = 14 + (i % 2) * 92;
          const y = 14 + Math.floor(i / 2) * 92;
          const picked = i === 1;
          return (
            <g key={i}>
              <rect x={x} y={y} width={80} height={80} rx={3} fill="#fff" stroke="rgba(17,17,19,0.14)" />
              <g transform={`rotate(${r} ${x + 40} ${y + 40})`}>
                <PixelMark n={11} x={x + 14} y={y + 14} size={52} gap={0} />
              </g>
              {picked && (
                <g fill="#fff" stroke={ANCHOR} strokeWidth="1.4">
                  <rect x={x - 4} y={y - 4} width={88} height={88} rx={4} fill="none" />
                  {[
                    [x - 4, y - 4],
                    [x + 84, y - 4],
                    [x - 4, y + 84],
                    [x + 84, y + 84],
                  ].map(([cx, cy], k) => (
                    <rect key={k} x={cx - 3.5} y={cy - 3.5} width={7} height={7} fill={ANCHOR} stroke="none" />
                  ))}
                </g>
              )}
            </g>
          );
        })}
      </svg>
    );
  }

  if (d.kind === "split") {
    // the trace line, mid pass: paths behind it, pixels ahead of it
    return (
      <svg viewBox="0 0 200 200" className="absolute inset-0 m-auto h-[80%] w-auto overflow-visible" aria-hidden="true">
        <defs>
          <clipPath id="seo-split-l">
            <rect x="-20" y="-20" width="128" height="240" />
          </clipPath>
          <clipPath id="seo-split-r">
            <rect x="108" y="-20" width="120" height="240" />
          </clipPath>
        </defs>
        <g clipPath="url(#seo-split-r)">
          <PixelMark n={13} x={0} y={0} size={200} gap={0} />
        </g>
        <g clipPath="url(#seo-split-l)">
          <PathMark handles={false} />
        </g>
        <line x1="108" y1="-14" x2="108" y2="214" stroke={ANCHOR} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
        <rect x="101" y="-14" width="14" height="14" fill="#fff" stroke={ANCHOR} strokeWidth="1.5" />
      </svg>
    );
  }

  return (
    <>
      <svg viewBox="-12 -12 224 224" className="absolute inset-0 m-auto h-[80%] w-auto" aria-hidden="true">
        <PathMark />
      </svg>
      {d.file && <FileTag name={d.file} />}
    </>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* FAQ: an index of full-width rows on hairlines; the plus turns into a cross when open         */
/* ------------------------------------------------------------------------------------------ */

export type Faq = { q: ReactNode; a: ReactNode };

export function SeoFaq({ id, title, items }: { id: string; title: ReactNode; items: Faq[] }) {
  return (
    <section className="shell mt-28 md:mt-36" aria-labelledby={id}>
      <div className="grid-12 gap-y-8">
        <h2 id={id} className="t-l col-span-12 lg:col-span-3">
          {title}
        </h2>
        <Accordion type="single" collapsible className="col-span-12 border-t border-ink lg:col-span-9">
          {items.map((f, i) => (
            <AccordionItem key={i} value={`faq-${i}`} className="border-b border-[color:var(--hair-strong)]">
              <AccordionTrigger className="group items-start gap-6 py-6 text-left hover:no-underline md:py-7 [&>svg]:hidden">
                <span className="t-m font-medium transition-[color,transform] duration-300 [transition-timing-function:var(--ease-out)] group-hover:translate-x-1.5 group-hover:text-anchor motion-reduce:group-hover:translate-x-0">{f.q}</span>
                <span
                  aria-hidden="true"
                  className="relative mt-[0.2em] h-5 w-5 flex-none transition-transform duration-500 [transition-timing-function:var(--ease-out)] group-hover:rotate-90 group-data-[state=open]:rotate-45 motion-reduce:transition-none"
                >
                  <span className="absolute left-0 right-0 top-1/2 -mt-[0.75px] h-[1.5px] bg-current" />
                  <span className="absolute bottom-0 top-0 left-1/2 -ml-[0.75px] w-[1.5px] bg-current" />
                </span>
              </AccordionTrigger>
              <AccordionContent className="max-w-[68ch] pb-7 pr-11 text-[length:var(--t-body)] leading-[1.65] text-[color:var(--ink-2)] [&_strong]:font-bold [&_strong]:text-ink">
                {f.a}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------------------------------ */
/* Legal documents: sticky contents on the left, the text in .prose-vv on the right             */
/* ------------------------------------------------------------------------------------------ */

export type DocSection = { id: string; title: string; body: ReactNode };

export function LegalDoc({
  title,
  updated,
  updatedLabel,
  sections,
}: {
  title: string;
  updated: string;
  updatedLabel: string;
  sections: DocSection[];
}) {
  const [active, setActive] = useState(sections[0]?.id);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const els = sections.map((s) => document.getElementById(s.id)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-96px 0px -60% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [sections]);

  return (
    <div className="shell pb-28 pt-12 md:pb-40 md:pt-20">
      <div className="grid-12 gap-y-10">
        <header className="col-span-12 lg:col-span-9 lg:col-start-4">
          <h1 className="t-xl">{title}</h1>
          <p className="t-meta mt-5">
            Last updated <time dateTime={updated}>{updatedLabel}</time>
          </p>
        </header>

        <nav aria-label="On this page" className="col-span-12 hidden lg:col-span-3 lg:block">
          <div className="sticky top-24">
            <p className="t-ui mb-3">On this page</p>
            <ol className="border-l border-[color:var(--hair-strong)]">
              {sections.map((s) => {
                const on = active === s.id;
                return (
                  <li key={s.id} className="relative">
                    <span
                      aria-hidden="true"
                      className={cn("anchor-sq absolute left-[-4.75px] top-[0.7em] transition-opacity", on ? "is-on opacity-100" : "opacity-0")}
                    />
                    <a
                      href={`#${s.id}`}
                      aria-current={on ? "location" : undefined}
                      className={cn(
                        "block py-1.5 pl-4 text-[0.875rem] leading-snug transition-colors hover:text-ink",
                        on ? "font-medium text-ink" : "text-[color:var(--muted-ink)]",
                      )}
                    >
                      {s.title}
                    </a>
                  </li>
                );
              })}
            </ol>
          </div>
        </nav>

        <article className="prose-vv col-span-12 lg:col-span-9">
          {sections.map((s, i) => (
            <section key={s.id} aria-labelledby={s.id}>
              <h2 id={s.id} className={cn("scroll-mt-24", i === 0 && "!mt-0")}>
                {s.title}
              </h2>
              {s.body}
            </section>
          ))}
        </article>
      </div>
    </div>
  );
}
