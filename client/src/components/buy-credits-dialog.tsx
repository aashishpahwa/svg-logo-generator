import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ArrowRight, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";

interface CreditPackage {
  id: string;
  name: string;
  credits: number;
  price: number; // in cents
}

const DEFAULT_PACKAGES: CreditPackage[] = [
  { id: "pack_basic", name: "Basic", credits: 50, price: 500 },
  { id: "pack_pro", name: "Pro", credits: 110, price: 1000 },
  { id: "pack_ultra", name: "Ultra", credits: 250, price: 2000 },
  { id: "pack_mega", name: "Mega", credits: 750, price: 5000 },
];

/** A best-quality logo, traced to SVG for free. */
const CREDITS_PER_TRACED_LOGO = 4;

/**
 * Dialog surface on the new system. ui/dialog.tsx still ships the old border-2 / offset-shadow
 * chrome and a 16px close button, so both are overridden here.
 */
export const DIALOG_SURFACE =
  "rounded-[4px] border border-[color:var(--hair)] shadow-[0_30px_80px_-30px_rgba(17,17,19,0.55)] " +
  "[&>button:last-child]:right-2 [&>button:last-child]:top-2 [&>button:last-child]:flex [&>button:last-child]:h-10 [&>button:last-child]:w-10 " +
  "[&>button:last-child]:items-center [&>button:last-child]:justify-center [&>button:last-child]:rounded-[4px] [&>button:last-child]:opacity-100 " +
  "[&>button:last-child:hover]:bg-[rgba(17,17,19,0.06)] [&>button:last-child>svg]:h-5 [&>button:last-child>svg]:w-5";

const formatPrice = (cents: number) => {
  const dollars = cents / 100;
  return `$${Number.isInteger(dollars) ? dollars : dollars.toFixed(2)}`;
};

export function BuyCreditsDialog({
  trigger
}: {
  trigger?: React.ReactNode
}) {
  const [loading, setLoading] = useState<string | null>(null);
  const [packages, setPackages] = useState<CreditPackage[]>(DEFAULT_PACKAGES);
  const { toast } = useToast();

  useEffect(() => {
    const fetchPackages = async () => {
      try {
        const res = await fetch("/api/credit-packages");
        if (res.ok) {
          const data: CreditPackage[] = await res.json();
          // Filter out promo packages unless specifically requested via URL
          const showPromo = window.location.search.includes("promo=true");
          const filtered = data.filter(p => !p.id.includes("promo") || showPromo);
          setPackages(filtered);
        }
      } catch (e) {
        console.error("Failed to fetch packages", e);
      }
    };
    fetchPackages();
  }, []);

  const handleBuy = async (pkg: CreditPackage) => {
    try {
      setLoading(pkg.id);

      const { data: { session } } = await supabase.auth.getSession();

      if (!session) {
          throw new Error("Sign in first, then buy credits.");
      }

      const res = await fetch("/api/create-checkout-session", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${session.access_token}`
        },
        body: JSON.stringify({
            packageId: pkg.id,
        })
      });

      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.error || "Failed to create checkout session");
      }

      const data = await res.json();

      if (data.url) {
        window.location.href = data.url;
      } else {
        throw new Error("No checkout URL returned");
      }
    } catch (error: any) {
      console.error("Purchase error:", error);
      toast({
        title: "Checkout didn't open",
        description: error.message || "Something went wrong starting checkout. Please try again.",
        variant: "destructive",
      });
    } finally {
      setLoading(null);
    }
  };

  const getExtraPercent = (pkg: CreditPackage) => {
    const baseRate = 10; // $1 = 10 credits (implied from Basic: $5 = 50)
    const standardCredits = (pkg.price / 100) * baseRate;
    const extra = pkg.credits - standardCredits;
    if (extra <= 0) return 0;
    return Math.round((extra / standardCredits) * 100);
  };

  return (
    <Dialog>
      <DialogTrigger asChild>
        {trigger || (
          <button type="button" className="btn btn-primary">
            <span>Buy credits</span>
          </button>
        )}
      </DialogTrigger>
      <DialogContent
        className={cn(
          DIALOG_SURFACE,
          "w-[calc(100vw-24px)] max-w-[1000px] max-h-[92svh] overflow-y-auto gap-0 bg-[color:var(--paste)] p-0",
        )}
      >
        <DialogHeader className="space-y-2 border-b border-[color:var(--hair)] bg-board px-5 pb-5 pt-6 pr-14 text-left sm:px-8 sm:pt-8">
          <DialogTitle className="text-[length:var(--t-l)] font-bold leading-[1.08] tracking-[-0.02em]">Buy credits</DialogTitle>
          <DialogDescription className="text-[0.9375rem] leading-relaxed text-[color:var(--muted-ink)]">
            A logo is 2 to 9 credits depending on quality. Tracing it to SVG is free. Credits never expire.
          </DialogDescription>
        </DialogHeader>

        <ul className="grid grid-cols-1 gap-5 px-5 py-6 min-[420px]:grid-cols-2 sm:px-8 sm:py-8 lg:grid-cols-4" aria-label="Credit packages">
          {packages.map((pkg) => {
            const extra = getExtraPercent(pkg);
            const isPopular = pkg.id === "pack_pro";
            const busy = loading === pkg.id;
            const logos = Math.floor(pkg.credits / CREDITS_PER_TRACED_LOGO);

            return (
              <li
                key={pkg.id}
                className="selectable rounded-[4px]"
                data-selected={isPopular ? "true" : undefined}
              >
                <div className={cn("artboard flex h-full flex-col p-5", isPopular && "border-[color:var(--anchor)]")}>
                  <div className="flex min-h-6 flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[1.0625rem] font-bold tracking-[-0.01em]">{pkg.name}</h3>
                    {isPopular && <span className="tag tag-anchor">Most popular</span>}
                  </div>

                  <p className="mt-5 flex items-baseline gap-2">
                    <span className="t-data text-[2rem] leading-none tracking-[-0.02em]">{pkg.credits}</span>
                    <span className="t-ui muted">credits</span>
                  </p>
                  <p className="mt-2 text-[1.375rem] font-bold tracking-[-0.02em]">{formatPrice(pkg.price)}</p>

                  <div className="mt-3 flex min-h-6 flex-wrap items-center gap-2">
                    {extra > 0 ? <span className="tag tag-light">+{extra}% extra</span> : <span className="t-meta">Standard rate</span>}
                  </div>
                  <p className="t-meta mt-3 flex-1">
                    About <span className="t-data text-ink">{logos}</span> logos at Best quality, traced to SVG.
                  </p>

                  <button
                    type="button"
                    className="btn btn-primary btn-block mt-5"
                    onClick={() => handleBuy(pkg)}
                    disabled={loading !== null}
                    aria-label={busy ? undefined : `Buy ${pkg.name}, ${pkg.credits} credits for ${formatPrice(pkg.price)}`}
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                    <span>{busy ? "Opening…" : `Buy ${pkg.name}`}</span>
                    {!busy && <ArrowRight className="btn-arrow h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="border-t border-[color:var(--hair)] px-5 py-5 sm:px-8">
          <p className="t-meta">
            Payments are processed securely by Stripe. Credits never expire.{" "}
            <b className="font-medium text-ink">All sales are final, so there are no returns or refunds.</b>
          </p>
          <p className="t-meta mt-1">Credits can take up to 60 seconds to appear after you pay.</p>
        </div>
      </DialogContent>
    </Dialog>
  );
}
