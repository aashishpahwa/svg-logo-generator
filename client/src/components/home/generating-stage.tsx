import { TraceScan } from "@/components/trace";
import { cn } from "@/lib/utils";

const STAGES = [
  { until: 25, label: "Turning your description into a design brief" },
  { until: 92, label: "Drawing the logo" },
  { until: 101, label: "Saving it to your history" },
];

/** While the model draws: the trace line scans a pixel field, with honest stages. */
export function GeneratingStage({ progress, about }: { progress: number; about: string }) {
  const current = STAGES.findIndex((s) => progress < s.until);
  return (
    <section className="shell py-8 md:py-12" aria-labelledby="gen-title">
      <div className="curtain grid items-center gap-10 rounded-[6px] p-6 sm:p-10 md:min-h-[68vh] md:grid-cols-12 md:p-14">
        <TraceScan className="mx-auto w-full max-w-[420px] md:col-span-5" />
        <div className="md:col-span-6 md:col-start-7">
          <h2 id="gen-title" className="t-xl text-[#f2f2ee]">
            Drawing your logo
          </h2>
          {about && <p className="mt-4 max-w-[46ch] muted line-clamp-3">“{about}”</p>}

          <ol className="mt-10 space-y-4" aria-live="polite">
            {STAGES.map((s, i) => {
              const done = i < current;
              const now = i === current;
              return (
                <li key={s.label} className={cn("flex items-center gap-3 text-[1.0625rem]", !done && !now && "text-[#7d7f86]")}>
                  <span
                    className={cn("anchor-sq", done && "is-on", now && "animate-pulse")}
                    style={{ borderColor: "#8f93ff", background: done ? "#8f93ff" : "transparent" }}
                    aria-hidden="true"
                  />
                  <span className={cn(now && "font-medium text-[#f2f2ee]")}>{s.label}</span>
                  <span className="sr-only">{done ? "(done)" : now ? "(in progress)" : ""}</span>
                </li>
              );
            })}
          </ol>

          <div className="mt-10">
            <div className="h-[2px] w-full overflow-hidden bg-white/15" role="progressbar" aria-label="Progress" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full bg-[#8f93ff] transition-[width] duration-500" style={{ width: `${progress}%` }} />
            </div>
            <div className="mt-3 flex justify-between t-meta">
              <span>Usually 15 to 30 seconds</span>
              <span className="t-data">{Math.round(progress)}%</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
