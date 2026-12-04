import { lazy, Suspense, useEffect, type ComponentType } from "react";
import { Switch, Route, useLocation } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { HelmetProvider } from "react-helmet-async";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Header } from "@/components/ui/header";
import { Footer } from "@/components/footer";
import { PageSweep } from "@/components/page-sweep";
import Home from "@/pages/home";
import { supabase } from "@/lib/supabase";
import { markResumeWent, resumePath } from "@/lib/resume";

const loaders = {
  auth: () => import("@/pages/auth"),
  history: () => import("@/pages/history"),
  imageToSvg: () => import("@/pages/image-to-svg"),
  icon: () => import("@/pages/svg-icon-generator"),
  favicon: () => import("@/pages/svg-favicon-generator"),
  pattern: () => import("@/pages/svg-pattern-generator"),
  qr: () => import("@/pages/svg-qr-code-generator"),
  text: () => import("@/pages/svg-text-generator"),
  notFound: () => import("@/pages/not-found"),
  privacy: () => import("@/pages/privacy-policy"),
  terms: () => import("@/pages/terms-of-service"),
};

const AuthPage = lazy(loaders.auth);
const HistoryPage = lazy(loaders.history);
const ImageToSvg = lazy(loaders.imageToSvg);
// The server paints this page's hero into #pre (shared/route-meta.ts). main.tsx loads the chunk
// before the first render on this route, so the hero is never swapped for the empty fallback.
let iconPage: ComponentType | undefined;
export const preloadIconPage = () => loaders.icon().then((m) => (iconPage = m.default));
const LazyIconPage = lazy(loaders.icon);
const SvgIconGenerator = () => {
  const Page = iconPage ?? LazyIconPage;
  return <Page />;
};
const SvgFaviconGenerator = lazy(loaders.favicon);
const SvgPatternGenerator = lazy(loaders.pattern);
const SvgQrCodeGenerator = lazy(loaders.qr);
let textPage: ComponentType | undefined;
export const preloadTextPage = () => loaders.text().then((m) => (textPage = m.default));
const LazyTextPage = lazy(loaders.text);
const SvgTextGenerator = () => {
  const Page = textPage ?? LazyTextPage;
  return <Page />;
};
const NotFound = lazy(loaders.notFound);
const PrivacyPolicy = lazy(loaders.privacy);
const TermsOfService = lazy(loaders.terms);

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />
      <Route path="/auth" component={AuthPage} />
      <Route path="/dashboard" component={AuthPage} />
      <Route path="/history" component={HistoryPage} />
      <Route path="/image-to-svg" component={ImageToSvg} />
      <Route path="/svg-icon-generator" component={SvgIconGenerator} />
      <Route path="/svg-favicon-generator" component={SvgFaviconGenerator} />
      <Route path="/svg-pattern-generator" component={SvgPatternGenerator} />
      <Route path="/svg-qr-code-generator" component={SvgQrCodeGenerator} />
      <Route path="/svg-text-generator" component={SvgTextGenerator} />
      <Route path="/privacy" component={PrivacyPolicy} />
      <Route path="/terms" component={TermsOfService} />
      <Route component={NotFound} />
    </Switch>
  );
}

/**
 * Google sign-in and the email confirmation link both land on "/". If the person left a page
 * to sign in, take them back to it; that page restores its draft and resumes the action.
 */
function ResumeAfterSignIn() {
  const [, setLocation] = useLocation();
  useEffect(() => {
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      if (!session || (event !== "INITIAL_SESSION" && event !== "SIGNED_IN")) return;
      const path = resumePath();
      if (path && path !== "/" && window.location.pathname === "/" && !window.location.search.includes("id=")) {
        markResumeWent();
        // Defer: onAuthStateChange runs inside supabase's auth lock.
        setTimeout(() => setLocation(path, { replace: true }), 0);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, [setLocation]);
  return null;
}

function App() {
  // Warm the other routes once the first page is idle, so a page change never waits on a chunk.
  useEffect(() => {
    const warm = () => Object.values(loaders).forEach((load) => load().catch(() => {}));
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(warm);
    else setTimeout(warm, 1500);
  }, []);

  return (
    <HelmetProvider>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <a href="#main" className="skip-link">Skip to content</a>
          <div className="flex min-h-[100svh] flex-col">
            <Header />
            <main id="main" tabIndex={-1} className="flex-1 outline-none">
              <Suspense fallback={<div className="min-h-[100svh]" aria-busy="true" />}>
                <Router />
              </Suspense>
            </main>
            <Footer />
          </div>
          <PageSweep />
          <ResumeAfterSignIn />
          <Toaster />
        </TooltipProvider>
      </QueryClientProvider>
    </HelmetProvider>
  );
}

export default App;
