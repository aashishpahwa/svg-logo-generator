import { Link } from "wouter";
import { NAV_ITEMS, goHome } from "@/components/ui/header";

/** Site footer, rendered once by App. The dark curtain closes every page. */
export function Footer() {
  return (
    <footer className="curtain mt-auto">
      <div className="shell pt-20 pb-10 md:pt-28">
        <div className="grid-12 gap-y-12">
          <div className="col-span-12 lg:col-span-7">
            <p className="t-xl text-[#f2f2ee]">
              Logos that
              <br />
              <span className="text-[#8f93ff]">stay sharp.</span>
            </p>
            <p className="mt-6 max-w-[42ch] muted">
              Describe a logo, trace it into clean SVG paths, edit it in the browser and download a file that
              prints cleanly at any size.
            </p>
          </div>

          <nav aria-label="Tools" className="col-span-6 sm:col-span-4 lg:col-span-2 lg:col-start-9">
            <h2 className="t-meta mb-4">Tools</h2>
            <ul className="space-y-1">
              {NAV_ITEMS.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} onClick={item.href === "/" ? goHome : undefined} className="footer-link">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="Account and legal" className="col-span-6 sm:col-span-4 lg:col-span-2">
            <h2 className="t-meta mb-4">More</h2>
            <ul className="space-y-1">
              <li><Link href="/history" className="footer-link">Your history</Link></li>
              <li><Link href="/dashboard" className="footer-link">Account and credits</Link></li>
              <li><Link href="/terms" className="footer-link">Terms of service</Link></li>
              <li><Link href="/privacy" className="footer-link">Privacy policy</Link></li>
            </ul>
          </nav>
        </div>

        <div className="mt-20 flex flex-col gap-3 border-t border-white/15 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="t-meta">© {new Date().getFullYear()} SVG Logo Generator</p>
          <p className="t-meta">Logos you generate are yours to use commercially.</p>
        </div>
      </div>
    </footer>
  );
}
