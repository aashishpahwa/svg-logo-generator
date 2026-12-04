import { useEffect, useId, useRef, useState } from "react";
import { Link } from "wouter";
import { ArrowLeft, ArrowRight, Check, Loader2, Pencil } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { logoStyles, qualityOptions, type LogoStyle, type QualityOption } from "@shared/schema";
import { cn } from "@/lib/utils";
import { TracePreview } from "@/components/home/trace-preview";

export { ART_V } from "@/components/home/art";
import { ART_V } from "@/components/home/art";

const EXAMPLES = [
  { label: "Coffee roaster", text: "A small-batch coffee roaster in Portland that delivers by bike" },
  { label: "Cybersecurity startup", text: "A cybersecurity startup that protects hospitals" },
  { label: "Yoga studio", text: "A yoga studio by the sea, calm and warm" },
  { label: "Kids' bookshop", text: "A kids' bookshop with a reading nook" },
];

const QUALITY_NOTES: Record<string, string> = {
  good: "Quick first drafts",
  better: "Cleaner shapes",
  best: "Most polished, best lettering",
  ultra: "Uses the Best model",
};

export type ComposerProps = {
  prompt: string;
  setPrompt: (v: string) => void;
  companyName: string;
  setCompanyName: (v: string) => void;
  includeName: boolean;
  setIncludeName: (v: boolean) => void;
  designSpecs: string;
  setDesignSpecs: (v: string) => void;
  style: LogoStyle;
  setStyle: (v: LogoStyle) => void;
  quality: QualityOption;
  setQuality: (v: QualityOption) => void;
  busy: boolean;
  nameError: boolean;
  onSubmit: () => void;
  className?: string;
};

type Step = 1 | 2 | 3;
const STEPS: { n: Step; label: string }[] = [
  { n: 1, label: "Describe" },
  { n: 2, label: "Style" },
  { n: 3, label: "Finish" },
];

/**
 * The generator, one question at a time: describe, pick a style, then name and quality.
 * Each step fits one screen; finished steps collapse into the rail at the top.
 */
export function Composer(p: ComposerProps) {
  const id = useId();
  const [step, setStep] = useState<Step>(1);
  // Large screens get the preview beside the question; tall phones get a compact one above it.
  const WIDE = "(min-width: 1024px)";
  const TALL_PHONE = "(max-width: 1023px) and (min-height: 760px)";
  const mq = (q: string) => typeof window !== "undefined" && window.matchMedia(q).matches;
  const [wide, setWide] = useState(() => mq(WIDE));
  const [tallPhone, setTallPhone] = useState(() => mq(TALL_PHONE));
  useEffect(() => {
    const a = window.matchMedia(WIDE);
    const b = window.matchMedia(TALL_PHONE);
    const on = () => {
      setWide(a.matches);
      setTallPhone(b.matches);
    };
    a.addEventListener("change", on);
    b.addEventListener("change", on);
    return () => {
      a.removeEventListener("change", on);
      b.removeEventListener("change", on);
    };
  }, []);
  const bodyRef = useRef<HTMLDivElement>(null);
  const credits = qualityOptions.find((q) => q.id === p.quality)?.credits ?? 4;
  const styleInfo = logoStyles.find((s) => s.id === p.style);
  const textStyle = p.style === "wordmark" || p.style === "lettermark";
  const canLeave1 = p.prompt.trim().length > 0;
  const [needText, setNeedText] = useState(false);
  useEffect(() => {
    if (canLeave1) setNeedText(false);
  }, [canLeave1]);

  // A missing name for a wordmark sends the user back to the step that asks for it.
  useEffect(() => {
    if (p.nameError) setStep(3);
  }, [p.nameError]);

  // Each new step takes focus on its first field, so keyboard users never lose their place.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const el = bodyRef.current?.querySelector<HTMLElement>("[data-autofocus]");
    el?.focus({ preventScroll: true });
  }, [step]);

  const go = (n: Step) => {
    if (n > 1 && !canLeave1) {
      setStep(1);
      setNeedText(true);
      bodyRef.current?.querySelector<HTMLElement>("textarea")?.focus();
      return;
    }
    setStep(n);
  };

  const pickStyle = (sId: LogoStyle) => {
    p.setStyle(sId);
    if ((sId === "wordmark" || sId === "lettermark") && !p.includeName) p.setIncludeName(true);
  };

  // Arrow keys move through radio groups, as native radios do.
  const radioKeys = <T extends string>(list: readonly T[], value: T, set: (v: T) => void) => (e: React.KeyboardEvent) => {
    const i = list.indexOf(value);
    let n = -1;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") n = (i + 1) % list.length;
    if (e.key === "ArrowLeft" || e.key === "ArrowUp") n = (i - 1 + list.length) % list.length;
    if (n < 0) return;
    e.preventDefault();
    set(list[n]);
    const el = (e.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("[role=radio]")[n];
    el?.focus();
  };

  const summary = (n: Step) => (n === 1 ? p.prompt.trim() : n === 2 ? styleInfo?.name ?? "" : "");

  return (
    <form
      className={cn("artboard flex flex-col", p.className)}
      aria-label="Create a logo"
      onSubmit={(e) => {
        e.preventDefault();
        if (step < 3) go((step + 1) as Step);
        else p.onSubmit();
      }}
    >
      {/* the rail: where you are, and what you already chose */}
      <nav aria-label="Steps" className="flex items-stretch gap-1 border-b border-[color:var(--hair)] px-2 py-2 sm:px-3 [@media(max-height:700px)]:py-1">
        {STEPS.map((s) => {
          const done = s.n < step;
          const now = s.n === step;
          const locked = s.n > 1 && !canLeave1;
          const interactive = !now && !locked;
          const Comp = interactive ? "button" : "div";
          return (
            <Comp
              key={s.n}
              {...(interactive ? { type: "button" as const, onClick: () => go(s.n) } : { "aria-disabled": locked || undefined })}
              aria-current={now ? "step" : undefined}
              className={cn(
                "group flex min-h-11 min-w-0 items-center gap-2.5 rounded-[4px] px-2.5 text-left transition-colors sm:px-3 [@media(max-height:700px)]:min-h-10",
                now ? "flex-[1.4] bg-[#f3f3f0]" : "flex-1",
                interactive && "hover:bg-[#ededea] focus-visible:bg-[#ededea] [&:hover_.step-dot]:border-[color:var(--anchor)] [&:hover_.step-dot]:text-[color:var(--anchor)]",
                locked && "opacity-50",
              )}
            >
              <span
                className={cn(
                  "step-dot flex h-6 w-6 shrink-0 items-center justify-center rounded-full border t-data text-[0.75rem] transition-colors",
                  done ? "border-ink bg-ink text-white" : now ? "border-[color:var(--anchor)] text-[color:var(--anchor)]" : "border-[color:var(--hair-strong)] muted",
                )}
                aria-hidden="true"
              >
                {done ? <Check className="h-3.5 w-3.5" /> : s.n}
              </span>
              <span className="flex min-w-0 flex-col leading-tight">
                <span className={cn("text-sm", now ? "font-bold" : "font-medium")}>{s.label}</span>
                {done && summary(s.n) && (
                  <span className="hidden max-w-full items-center gap-1 text-[0.75rem] muted sm:flex">
                    <span className="truncate">{summary(s.n)}</span>
                    <Pencil className="h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden="true" />
                  </span>
                )}
              </span>
              <span className="sr-only">{done ? "(done, edit)" : now ? "(current step)" : ""}</span>
            </Comp>
          );
        })}
      </nav>

      {/* the step: keyed so each one traces in from the left */}
      <div ref={bodyRef} key={step} className="step-in flex min-h-0 flex-1 flex-col">
        {step === 1 && (
          <div className="flex min-h-0 flex-1 lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div className="flex flex-1 flex-col justify-center px-4 py-4 sm:px-8 sm:py-6 lg:justify-start lg:px-12 lg:pb-8 lg:pt-10 [@media(max-height:780px)]:lg:pb-4 [@media(max-height:780px)]:lg:pt-5">
            <div className="mx-auto w-full max-w-[600px] lg:mx-0 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
              {tallPhone && <TracePreview compact className="mb-5" selected={p.style} onUseStyle={pickStyle} />}
              <label htmlFor={`${id}-prompt`} className="block text-[1.375rem] font-bold leading-tight tracking-[-0.02em] sm:t-l">
                What does your company do?
              </label>
              <p className="mt-2 text-[0.9375rem] muted [@media(max-height:700px)]:hidden">One sentence is enough. Say what you make and who it is for.</p>
              <textarea
                id={`${id}-prompt`}
                data-autofocus
                className="field field-xl mt-4 min-h-[96px] resize-none sm:mt-5 sm:min-h-[120px] lg:max-h-[300px] lg:flex-1 [@media(max-height:780px)]:lg:min-h-[80px]"
                placeholder="A small-batch coffee roaster in Portland that delivers by bike"
                value={p.prompt}
                maxLength={500}
                onChange={(e) => p.setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    go(2);
                  }
                }}
                aria-describedby={`${id}-prompt-hint`}
              />
              <div id={`${id}-prompt-hint`} className="mt-3 flex flex-wrap items-center gap-2">
                <span className="field-hint">Try:</span>
                {EXAMPLES.map((ex) => (
                  <button key={ex.label} type="button" className="chip" onClick={() => p.setPrompt(ex.text)} title={ex.text}>
                    {ex.label}
                  </button>
                ))}
                <span className="t-data muted ml-auto" aria-live="polite">
                  {p.prompt.length}/500
                </span>
              </div>
            </div>
          </div>
          {/* what you will get: real logos traced while you watch (large screens only, not mounted on phones) */}
          {wide && (
            <div className="flex min-h-0 border-l border-[color:var(--hair)] bg-[#f5f5f2] px-6 py-5">
              <TracePreview className="w-full" selected={p.style} onUseStyle={pickStyle} />
            </div>
          )}
          </div>
        )}

        {step === 2 && (
          <div className="flex min-h-0 flex-1 flex-col px-3 pb-2 pt-4 sm:px-6 sm:pt-5 lg:px-8">
            <div className="flex items-baseline justify-between gap-3 px-1">
              <h2 id={`${id}-style`} className="t-m font-bold outline-none" data-autofocus tabIndex={-1}>
                Pick a style
              </h2>
              <p className="truncate t-meta" aria-live="polite">
                <b className="font-medium text-ink">{styleInfo?.name}</b>
                <span className="hidden sm:inline"> · {styleInfo?.description}</span>
              </p>
            </div>
            <div
              role="radiogroup"
              aria-labelledby={`${id}-style`}
              className="mt-3 grid min-h-0 flex-1 grid-cols-4 grid-rows-5 gap-x-2 gap-y-1.5 sm:gap-x-3 lg:grid-cols-5 lg:grid-rows-4 lg:gap-x-4 lg:gap-y-2"
              onKeyDown={radioKeys(logoStyles.map((s) => s.id), p.style, (v) => pickStyle(v as LogoStyle))}
            >
              {logoStyles.map((s) => {
                const on = p.style === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    tabIndex={on ? 0 : -1}
                    title={s.description}
                    onClick={() => pickStyle(s.id)}
                    onDoubleClick={() => {
                      pickStyle(s.id);
                      go(3);
                    }}
                    className="tile group flex min-h-0 flex-col items-center rounded-[4px] outline-none"
                  >
                    <span className="tile-frame relative block aspect-square min-h-0 max-w-full flex-1">
                      <span className="absolute inset-0 overflow-hidden rounded-[4px] border border-[color:var(--hair)] bg-white">
                        <img
                          src={`/styles/thumbs/${s.id}.webp?v=${ART_V}`}
                          alt=""
                          width={240}
                          height={240}
                          decoding="async"
                          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 [transition-timing-function:var(--ease-out)] group-hover:scale-[1.06]"
                        />
                      </span>
                    </span>
                    <span className={cn("mt-1 block w-full truncate text-center text-[0.75rem] leading-tight sm:text-[0.8125rem]", on ? "font-bold" : "font-medium text-[color:var(--ink-2)]")}>
                      {s.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="flex min-h-0 flex-1 flex-col gap-4 px-4 py-4 sm:gap-5 sm:px-8 sm:py-5 lg:flex-row lg:gap-10 lg:px-10 lg:py-7">
            <div className="lg:w-[40%] lg:shrink-0">
              <h2 className="hidden t-m font-bold sm:block">Name and details</h2>
              <p className="mt-1 hidden text-sm muted sm:block">{textStyle ? "This style is built from the name." : "Both optional. Skip them if you like."}</p>
              <div className="sm:mt-4">
                <div className="mb-1.5 flex items-center justify-between gap-3">
                  <label htmlFor={`${id}-name`} className="text-sm font-medium">
                    Company name {textStyle ? null : <span className="font-normal muted">(optional)</span>}
                  </label>
                  <span className="flex items-center gap-2">
                    <label htmlFor={`${id}-include`} className="text-[0.8125rem] muted">
                      In the logo
                    </label>
                    <Switch id={`${id}-include`} checked={p.includeName || textStyle} disabled={textStyle} onCheckedChange={p.setIncludeName} />
                  </span>
                </div>
                <input
                  id={`${id}-name`}
                  data-autofocus
                  className={cn("field", p.nameError && "border-[color:var(--danger)]")}
                  placeholder="Northline Coffee"
                  value={p.companyName}
                  onChange={(e) => p.setCompanyName(e.target.value)}
                  aria-invalid={p.nameError || undefined}
                  aria-describedby={p.nameError ? `${id}-name-err` : undefined}
                />
                {p.nameError && (
                  <p id={`${id}-name-err`} className="mt-1.5 text-sm text-[color:var(--danger)]">
                    {styleInfo?.name} logos are built from the name. Add it here.
                  </p>
                )}
              </div>
              <div className="mt-3 sm:mt-4">
                <label htmlFor={`${id}-details`} className="mb-1.5 block text-sm font-medium [@media(max-height:700px)]:sr-only">
                  Colors, symbols, mood <span className="font-normal muted">(optional)</span>
                </label>
                <input
                  id={`${id}-details`}
                  className="field"
                  placeholder="Deep green, a bean shaped like a wheel, warm"
                  value={p.designSpecs}
                  onChange={(e) => p.setDesignSpecs(e.target.value)}
                />
              </div>
            </div>

            <div className="flex min-h-0 flex-1 flex-col">
              <h2 id={`${id}-q`} className="text-[0.9375rem] font-bold sm:t-m">
                Quality
              </h2>
              <p className="mt-1 hidden text-sm muted sm:block">The same prompt drawn at each level, with a close-up of the edges on hover or focus.</p>
              <div
                role="radiogroup"
                aria-labelledby={`${id}-q`}
                className="mt-2 grid grid-cols-4 gap-2 sm:mt-4 sm:gap-3"
                onKeyDown={radioKeys(qualityOptions.map((q) => q.id), p.quality, (v) => p.setQuality(v as QualityOption))}
              >
                {qualityOptions.map((q) => {
                  const on = p.quality === q.id;
                  return (
                    <button
                      key={q.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      tabIndex={on ? 0 : -1}
                      onClick={() => p.setQuality(q.id)}
                      className="tile group flex min-w-0 flex-col items-stretch text-left outline-none"
                    >
                      <span className="tile-frame relative block aspect-square w-full">
                        <span className="absolute inset-0 overflow-hidden rounded-[4px] border border-[color:var(--hair)] bg-white">
                          <img
                            src={`/quality/${q.id}.webp?v=${ART_V}`}
                            alt={`Sample logo at ${q.name} quality`}
                            width={240}
                            height={240}
                            className="absolute inset-0 h-full w-full object-cover transition-opacity duration-300 group-hover:opacity-0 group-focus-visible:opacity-0"
                          />
                          <img
                            src={`/quality/${q.id}-detail.webp?v=${ART_V}`}
                            alt=""
                            width={240}
                            height={240}
                            loading="lazy"
                            className="absolute inset-0 h-full w-full object-cover opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100"
                          />
                        </span>
                      </span>
                      <span className="mt-2 flex items-baseline justify-between gap-1">
                        <span className={cn("text-sm", on ? "font-bold" : "font-medium")}>{q.name}</span>
                        <span className="t-data muted">{q.credits} cr</span>
                      </span>
                      <span className="hidden text-[0.75rem] leading-snug muted sm:block">{QUALITY_NOTES[q.id]}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* bottom bar: back and the one next action */}
      <div className="flex items-center justify-between gap-3 rounded-b-[4px] border-t border-[color:var(--hair)] bg-[#f7f7f4] px-4 py-3 sm:px-6 sm:py-4">
        {step > 1 ? (
          <button type="button" className="btn-quiet" onClick={() => go((step - 1) as Step)}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back
          </button>
        ) : (
          <p className={cn("t-meta", needText ? "text-[color:var(--danger)]" : "hidden sm:block")} role={needText ? "alert" : undefined}>
            {needText ? "Type a sentence first" : "Press Enter to continue"}
          </p>
        )}
        <div className="ml-auto flex items-center gap-4">
          {step === 3 && <p className="hidden t-meta lg:block">15 to 30 seconds. SVG tracing is 1 more credit.</p>}
          {step < 3 ? (
            <button type="submit" className="btn btn-primary btn-lg">
              <span>
                Next<span className="hidden sm:inline">{step === 1 ? ": pick a style" : ": name and quality"}</span>
              </span>
              <ArrowRight className="btn-arrow h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button type="submit" className="btn btn-primary btn-lg max-sm:px-5" disabled={p.busy}>
              {p.busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              <span>
                Generate<span className="hidden sm:inline"> logo</span>
              </span>
              <span className="t-data opacity-70">· {credits} credits</span>
              <ArrowRight className="btn-arrow h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </form>
  );
}

export function ConverterNudge({ className }: { className?: string }) {
  return (
    <p className={cn("flex flex-wrap items-center gap-x-2 text-[0.875rem]", className)}>
      <span className="muted">Already have a logo as a PNG or JPG?</span>
      <Link href="/image-to-svg" className="group ilink inline-flex min-h-8 items-center gap-1.5 font-medium">
        Trace an image into an SVG
        <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1 group-focus-visible:translate-x-1" aria-hidden="true" />
      </Link>
    </p>
  );
}
