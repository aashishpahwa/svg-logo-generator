import { useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useAccount } from "@/lib/account";

export const NAV_ITEMS = [
  { href: "/", label: "Logo generator", short: "Logo" },
  { href: "/image-to-svg", label: "Image to SVG", short: "Image to SVG" },
  { href: "/svg-icon-generator", label: "Icon generator", short: "Icons" },
  { href: "/svg-favicon-generator", label: "Favicon generator", short: "Favicons" },
  { href: "/svg-pattern-generator", label: "Pattern generator", short: "Patterns" },
  { href: "/svg-qr-code-generator", label: "QR code generator", short: "QR codes" },
  { href: "/svg-text-generator", label: "SVG text generator", short: "Text" },
];

/** Logo click on any page: go home and tell the home page to reset to a blank composer. */
export const goHome = () => window.dispatchEvent(new Event("vv:home"));

/**
 * Site header. Rendered once by App (pages no longer render their own).
 * `subtitle` and `onLogoClick` are accepted for backwards compatibility and ignored.
 */
export function Header(_props: { subtitle?: string; onLogoClick?: () => void } = {}) {
  const [location] = useLocation();
  const { user, credits, ready } = useAccount();
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => setOpen(false), [location]);

  // The bar steps aside while scrolling down and returns on scroll up.
  useEffect(() => {
    let last = window.scrollY;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const y = window.scrollY;
        if (Math.abs(y - last) > 6) setHidden(y > last && y > 120);
        last = y;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const isCurrent = (href: string) => (href === "/" ? location === "/" : location.startsWith(href));

  return (
    <header
      className="sticky top-0 z-50 transition-transform duration-500"
      style={{ transform: hidden && !open ? "translateY(-100%)" : "none", transitionTimingFunction: "var(--ease-out)" }}
    >
      <div className="bg-[rgba(228,228,224,0.86)] backdrop-blur-md border-b border-[color:var(--hair)]">
        <div className="shell flex h-16 items-center justify-between gap-6">
          <Link href="/" onClick={goHome} className="flex items-center gap-2.5 min-h-10 rounded-sm" aria-label="SVG Logo Generator, home">
            <img src="/logo/svglogogenerator.svg" alt="" width={30} height={30} className="h-[30px] w-[30px] object-contain" />
            <span className="text-[1.0625rem] font-bold tracking-[-0.02em]">SVG Logo Generator</span>
          </Link>

          <nav aria-label="Tools" className="hidden lg:block">
            <ul className="flex items-center gap-7">
              {NAV_ITEMS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={item.href === "/" ? goHome : undefined}
                    className="navlink"
                    aria-current={isCurrent(item.href) ? "page" : undefined}
                  >
                    {item.short}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <div className="flex items-center gap-2">
            {ready && user && (
              <>
                <Link href="/history" className="navlink hidden md:inline-flex mr-3" aria-current={isCurrent("/history") ? "page" : undefined}>
                  History
                </Link>
                <Link
                  href="/dashboard"
                  className="hidden sm:inline-flex items-center gap-2 min-h-10 pl-3 pr-3.5 rounded-full border border-[color:var(--hair-strong)] bg-board text-sm font-medium transition-colors hover:border-ink"
                  aria-label={credits !== null ? `${credits} credits. Open your account` : "Open your account"}
                >
                  <span className="anchor-sq is-on" aria-hidden="true" />
                  <span className="t-data text-[0.8125rem]">{credits ?? "…"}</span>
                  <span>credits</span>
                </Link>
              </>
            )}
            {ready && !user && (
              <Link href="/auth" className="btn btn-sm hidden sm:inline-flex">
                <span>Sign in</span>
              </Link>
            )}

            <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
              <DialogPrimitive.Trigger asChild>
                <button type="button" className="btn-quiet lg:hidden" aria-label="Open menu">
                  Menu
                  <span className="flex flex-col gap-[5px]" aria-hidden="true">
                    <span className="block h-[1.5px] w-5 bg-ink" />
                    <span className="block h-[1.5px] w-5 bg-ink" />
                  </span>
                </button>
              </DialogPrimitive.Trigger>
              <DialogPrimitive.Portal>
                <DialogPrimitive.Overlay className="fixed inset-0 z-[70] bg-[color:var(--paste)] data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
                <DialogPrimitive.Content className="fixed inset-0 z-[71] flex flex-col data-[state=open]:animate-in data-[state=open]:slide-in-from-top-4 data-[state=open]:fade-in-0 duration-500">
                  <DialogPrimitive.Title className="sr-only">Menu</DialogPrimitive.Title>
                  <DialogPrimitive.Description className="sr-only">Site navigation</DialogPrimitive.Description>
                  <div className="shell flex h-16 items-center justify-between">
                    <span className="text-[1.0625rem] font-bold tracking-[-0.02em]">SVG Logo Generator</span>
                    <DialogPrimitive.Close className="btn-quiet" aria-label="Close menu">
                      Close <X className="h-5 w-5" aria-hidden="true" />
                    </DialogPrimitive.Close>
                  </div>
                  <nav aria-label="Menu" className="shell flex-1 flex flex-col justify-between pb-8 pt-6 overflow-y-auto">
                    <ul className="flex flex-col">
                      {[...NAV_ITEMS, ...(user ? [{ href: "/history", label: "History", short: "History" }] : [])].map((item, i) => (
                        <li key={item.href} className="border-b border-[color:var(--hair)]">
                          <Link
                            href={item.href}
                            onClick={item.href === "/" ? goHome : undefined}
                            aria-current={isCurrent(item.href) ? "page" : undefined}
                            className="group flex items-baseline justify-between gap-4 py-4 text-[clamp(1.75rem,7vw,2.5rem)] font-bold tracking-[-0.03em] leading-none"
                          >
                            <span>{item.label}</span>
                            <span className="t-data muted" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-10 flex flex-wrap items-center gap-3">
                      {user ? (
                        <Link href="/dashboard" className="btn btn-primary btn-lg">
                          <span>Account · {credits ?? "…"} credits</span>
                        </Link>
                      ) : (
                        <Link href="/auth" className="btn btn-primary btn-lg">
                          <span>Sign in or create an account</span>
                        </Link>
                      )}
                    </div>
                  </nav>
                </DialogPrimitive.Content>
              </DialogPrimitive.Portal>
            </DialogPrimitive.Root>
          </div>
        </div>
      </div>
    </header>
  );
}
