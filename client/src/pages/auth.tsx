import { useEffect, useId, useState } from "react";
import { Link, useLocation } from "wouter";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/hooks/use-toast";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ArrowRight, Eye, EyeOff, Loader2, LogOut, MailCheck } from "lucide-react";
import { GoogleSignInButton } from "@/components/google-sign-in";
import { qualityOptions } from "@shared/schema";
import { refreshCredits } from "@/lib/account";
import { clearResume, rememberResume, resumePath, safePath } from "@/lib/resume";
import { cn } from "@/lib/utils";
import { Helmet } from "react-helmet-async";
import { PAGE_HEAD } from "@shared/route-meta";

interface Transaction {
  id: string;
  amount: number;
  description: string;
  created_at: string;
}

import { BuyCreditsDialog, DIALOG_SURFACE } from "@/components/buy-credits-dialog";

const FIXTURES = import.meta.env.VITE_UI_FIXTURES === "1";
const isAccountFixture = () => FIXTURES && new URLSearchParams(window.location.search).get("fixture") === "account";

const FIXTURE_TRANSACTIONS: Transaction[] = (() => {
  const day = 86_400_000;
  const now = Date.now();
  return [
    { id: "fx-1", amount: -1, description: "SVG conversion", created_at: new Date(now - 0.2 * day).toISOString() },
    { id: "fx-2", amount: -4, description: "Logo generation (Best)", created_at: new Date(now - 0.3 * day).toISOString() },
    { id: "fx-3", amount: 50, description: "Purchased Basic package", created_at: new Date(now - 2 * day).toISOString() },
    { id: "fx-4", amount: -9, description: "Logo generation (Ultra)", created_at: new Date(now - 6 * day).toISOString() },
    { id: "fx-5", amount: 10, description: "Welcome credits", created_at: new Date(now - 9 * day).toISOString() },
  ];
})();

/** A best-quality logo, traced to SVG for free: 4 credits. */
const CREDITS_PER_TRACED_LOGO = 4;

const isPurchase = (tx: Transaction) => tx.amount > 0 && tx.description.includes("Purchased");

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** Sign-in and account pages stay out of search results. */
export default function AuthPage() {
  const [location] = useLocation();
  const head = location.startsWith("/dashboard") ? PAGE_HEAD["/dashboard"] : PAGE_HEAD["/auth"];
  return (
    <>
      <Helmet>
        <title>{head.title}</title>
        <meta name="description" content={head.description} />
        <meta name="robots" content="noindex" />
      </Helmet>
      <AuthPageBody />
    </>
  );
}

function AuthPageBody() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [isLogin, setIsLogin] = useState(true);
  const [location, setLocation] = useLocation();
  const { toast } = useToast();
  const id = useId();

  // Account State
  const [user, setUser] = useState<any>(null);
  const [credits, setCredits] = useState<number | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [checkingSession, setCheckingSession] = useState(true);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const [showVerifyEmailDialog, setShowVerifyEmailDialog] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (resendCooldown > 0) {
      interval = setInterval(() => {
        setResendCooldown((prev) => prev - 1);
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [resendCooldown]);

  const handleResendConfirmation = async () => {
    if (resendCooldown > 0) return;

    setLoading(true);
    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: email,
        options: {
          emailRedirectTo: window.location.origin
        }
      });

      if (error) throw error;

      toast({
        title: "Confirmation email sent",
        description: "Check your inbox, and your spam folder just in case."
      });
      setResendCooldown(60); // 60 seconds cooldown
    } catch (error: any) {
      toast({
        title: "Couldn't send the email",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // QA fixture: a signed-in account without touching Supabase.
    if (isAccountFixture()) {
      setUser({ id: "fixture-user", email: "maya@northline.example" });
      setCredits(37);
      setTransactions(FIXTURE_TRANSACTIONS);
      setCheckingSession(false);
      return;
    }

    // Opened from the header (no returnTo), or for a different page than the one waiting:
    // drop the old intent so it can't spend credits later.
    const rt = safePath(new URLSearchParams(window.location.search).get("returnTo"));
    if (!rt || rt !== resumePath()) clearResume();

    const init = async () => {
      const userId = await checkSession();

      // Check for payment success
      const params = new URLSearchParams(window.location.search);
      const paymentStatus = params.get("payment");

      if (paymentStatus === "success") {
        toast({
          title: "Payment received",
          description: "Checking the payment and adding your credits…",
          duration: 4000,
        });

        // Clean up URL immediately
        window.history.replaceState({}, "", "/dashboard");

        if (userId) {
          // Force immediate sync
          await syncCredits(userId);

          // Poll for updates (every 2s for 20s)
          let attempts = 0;
          const maxAttempts = 10;

          const interval = setInterval(async () => {
            attempts++;

            // Force sync every attempt to ensure we catch it
            if (attempts % 2 === 0) { // Sync every 4 seconds
                await syncCredits(userId);
            }

            // Fetch latest transaction to verify
            const { data: txs } = await supabase
              .from("credit_transactions")
              .select("*")
              .eq("user_id", userId)
              .order("created_at", { ascending: false })
              .limit(1);

            if (txs && txs.length > 0) {
              const latestTx = txs[0];
              const txTime = new Date(latestTx.created_at).getTime();
              const now = Date.now();

              // If we find a purchase transaction from the last minute
              if (now - txTime < 60000 && latestTx.amount > 0 && latestTx.description.includes("Purchased")) {
                clearInterval(interval);
                toast({
                  title: "Payment successful",
                  description: `${latestTx.amount} credits were added to your account.`,
                  variant: "default",
                });
                // Refresh full data
                fetchAccountData(userId);
                return;
              }
            }

            // Also refresh credits just in case
            fetchAccountData(userId);

            if (attempts >= maxAttempts) {
              clearInterval(interval);
              // Force one last sync
              await syncCredits(userId);
              fetchAccountData(userId);

              toast({
                title: "Almost there",
                description: "Your credits should appear shortly. If they don't, refresh this page in a minute.",
                variant: "default",
              });
            }
          }, 2000);
        }
      } else if (paymentStatus === "cancelled") {
        toast({
          title: "Payment cancelled",
          description: "Nothing was charged.",
          variant: "destructive",
        });
        window.history.replaceState({}, "", "/dashboard");
      }
    };

    init();
  }, []);

  const [isSyncing, setIsSyncing] = useState(false);

  // Removed manual sync button logic in favor of auto-sync on load
  // const handleSyncCredits = ...

  /** Where to go once signed in: ?returnTo, else the page that sent you here. */
  const getReturnTo = () =>
    safePath(new URLSearchParams(window.location.search).get("returnTo")) ?? resumePath();

  const checkSession = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (session) {
      setUser(session.user);
      fetchAccountData(session.user.id);
      setCheckingSession(false);
      return session.user.id;
    }
    setCheckingSession(false);
    return null;
  };

  const fetchAccountData = async (userId: string) => {
    // Fetch credits
    const { data: profile } = await supabase
      .from("profiles")
      .select("credits")
      .eq("id", userId)
      .single();

    if (profile) {
      setCredits(profile.credits);
      // Keep the header chip in step with this page.
      refreshCredits();
    }

    // Fetch transactions
    const { data: txs } = await supabase
      .from("credit_transactions")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (txs) setTransactions(txs);

    // Background sync for missing credits (automatic)
    syncCredits(userId);
  };

  // Automated sync logic (no UI blocker, silent unless success)
  const syncCredits = async (userId: string) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const token = session.access_token;

      const response = await fetch("/api/sync-credits", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({})
      });

      if (!response.ok) {
          // Swallow errors silently in background sync
          return;
      }

      const result = await response.json();

      if (result.success && result.addedCredits > 0) {
          toast({
             title: "Credits added",
             description: result.message,
          });
          // Refresh data one more time to show new credits
          const { data: profile } = await supabase
            .from("profiles")
            .select("credits")
            .eq("id", userId)
            .single();
          if (profile) {
            setCredits(profile.credits);
            refreshCredits();
          }

          const { data: txs } = await supabase
            .from("credit_transactions")
            .select("*")
            .eq("user_id", userId)
            .order("created_at", { ascending: false });
          if (txs) setTransactions(txs);
      }
    } catch (error) {
       console.error("Background sync failed:", error);
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (isLogin) {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
        toast({ title: "Welcome back", description: "You're signed in." });

        const returnTo = getReturnTo();
        if (returnTo) {
            setLocation(returnTo);
        } else {
            checkSession();
        }
      } else {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;

        // Check if session is established (sometimes requires email confirm)
        const { data: { session } } = await supabase.auth.getSession();
        if (session) {
            const returnTo = getReturnTo();
            if (returnTo) {
                setLocation(returnTo);
            } else {
                checkSession();
            }
        } else {
            // If no session immediately (e.g. email confirm required), show dialog
            setShowVerifyEmailDialog(true);
            setNeedsConfirmation(true);
        }
      }
      // Don't auto-redirect to home, stay on account page if logged in
    } catch (error: any) {
      if (error.message.includes("Email not confirmed")) {
        setNeedsConfirmation(true);
        setShowVerifyEmailDialog(true);
        toast({
          title: "Confirm your email first",
          description: "Open the link we emailed you, then sign in.",
          variant: "destructive",
        });
      } else {
        toast({
          title: isLogin ? "Couldn't sign you in" : "Couldn't create your account",
          description: error.message,
          variant: "destructive",
        });
      }
    } finally {
      setLoading(false);
    }
  };

  // Google popup finished on this page: same landing as an email sign-in.
  const handleGoogleSignedIn = () => {
    toast({ title: "Welcome", description: "You're signed in." });
    const returnTo = getReturnTo();
    if (returnTo) setLocation(returnTo);
    else checkSession();
  };

  // Fallback when Google's popup script can't load: the old full-page redirect via Supabase.
  const handleGoogleSignIn = async () => {
    setLoading(true);
    // Google returns to "/"; App's ResumeAfterSignIn carries on to this page from there.
    const returnTo = safePath(new URLSearchParams(window.location.search).get("returnTo"));
    if (returnTo && !resumePath()) rememberResume(returnTo, false);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin
        }
      });
      if (error) throw error;
    } catch (error: any) {
      toast({
        title: "Google sign-in didn't start",
        description: error.message,
        variant: "destructive",
      });
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setCredits(null);
    setTransactions([]);
    toast({ title: "Signed out", description: "See you soon." });
  };

  if (checkingSession) {
    return (
      <div className="shell flex min-h-[60vh] flex-col items-center justify-center gap-4" role="status">
        <Loader2 className="h-8 w-8 animate-spin" aria-hidden="true" />
        <p className="muted">Checking your account…</p>
      </div>
    );
  }

  if (user) {
    const tracedLogos = credits !== null ? Math.floor(credits / CREDITS_PER_TRACED_LOGO) : null;

    return (
      <section className="shell py-10 md:py-16" aria-labelledby="account-title">
        <div className="mb-10 flex flex-col gap-4 md:mb-14 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="t-meta">
              Signed in as <span className="break-all font-medium text-ink">{user.email}</span>
            </p>
            <h1 id="account-title" className="t-xl mt-3">
              Your account
            </h1>
          </div>
          <button type="button" className="btn-quiet -ml-2.5 self-start md:ml-0 md:self-auto" onClick={handleLogout}>
            <LogOut className="h-4 w-4" aria-hidden="true" /> Sign out
          </button>
        </div>

        <div className="grid-12 items-start gap-y-12">
          {/* balance */}
          <div className="col-span-12 lg:col-span-5">
            <div className="artboard-label">
              <b>Credits</b> · balance
            </div>
            <div className="artboard">
              <div className="p-6 sm:p-8">
                <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1" aria-live="polite">
                  <span className="t-mega tnum">{credits ?? "…"}</span>
                  <span className="t-m muted">credits left</span>
                </p>
                {tracedLogos !== null && (
                  <p className="t-meta mt-4">
                    Enough for about <span className="t-data text-ink">{tracedLogos}</span>{" "}
                    {tracedLogos === 1 ? "logo" : "logos"} at Best quality, traced to SVG.
                  </p>
                )}
                <BuyCreditsDialog
                  trigger={
                    <button type="button" className="btn btn-primary btn-lg btn-block mt-7">
                      <span>Buy credits</span>
                      <ArrowRight className="btn-arrow h-4 w-4" aria-hidden="true" />
                    </button>
                  }
                />
                <p className="t-meta mt-3">Paid with Stripe. Credits never expire.</p>
              </div>

              <div className="border-t border-[color:var(--hair)] p-6 sm:p-8">
                <h2 className="t-ui">What a credit buys</h2>
                <dl className="mt-4 divide-y divide-[color:var(--hair)] border-y border-[color:var(--hair)]">
                  {qualityOptions.map((q) => (
                    <div key={q.id} className="flex min-h-11 items-center justify-between gap-4 py-2">
                      <dt className="text-[0.9375rem]">
                        Logo, {q.name} quality
                      </dt>
                      <dd className="t-data">
                        {q.credits} credits
                      </dd>
                    </div>
                  ))}
                  <div className="flex min-h-11 items-center justify-between gap-4 py-2">
                    <dt className="text-[0.9375rem]">Trace an image to SVG</dt>
                    <dd className="t-data">1 credit</dd>
                  </div>
                </dl>
                <p className="t-meta mt-4">Tracing the same logo again with new settings is free.</p>
              </div>
            </div>

            <p className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-[0.9375rem]">
              <Link href="/" className="ilink font-medium">
                Make a logo
              </Link>
              <Link href="/history" className="ilink font-medium">
                See your history
              </Link>
            </p>
          </div>

          {/* activity */}
          <div className="col-span-12 lg:col-span-7">
            <div className="artboard-label">
              <b>Activity</b>
              {transactions.length > 0 && <span className="t-data">{transactions.length}</span>}
            </div>
            <div className="artboard">
              <h2 className="sr-only">Credit history</h2>
              {transactions.length > 0 ? (
                <table className="w-full border-collapse text-left">
                  <caption className="sr-only">Credits added and spent, newest first</caption>
                  <thead>
                    <tr className="border-b border-[color:var(--hair)]">
                      <th scope="col" className="t-meta px-5 py-3 font-medium sm:px-7">
                        What happened
                      </th>
                      <th scope="col" className="t-meta hidden px-3 py-3 text-right font-medium sm:table-cell">
                        Date
                      </th>
                      <th scope="col" className="t-meta px-5 py-3 text-right font-medium sm:px-7">
                        Credits
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {transactions.map((tx) => {
                      const purchase = isPurchase(tx);
                      const sign = tx.amount > 0 ? "+" : tx.amount < 0 ? "-" : "";
                      return (
                        <tr key={tx.id} className="border-b border-[color:var(--hair)] last:border-b-0">
                          <td className="px-5 py-4 align-top sm:px-7">
                            <span className="flex items-start gap-3">
                              <span
                                className={cn("anchor-sq mt-[0.45em]", purchase ? "is-on" : "invisible")}
                                aria-hidden="true"
                              />
                              <span className="min-w-0">
                                <span className="block text-[0.9375rem] font-medium leading-snug">
                                  {tx.description}
                                  {purchase && <span className="sr-only"> (purchase)</span>}
                                </span>
                                <time dateTime={tx.created_at} className="t-data muted mt-1 block sm:hidden">
                                  {formatDate(tx.created_at)}
                                </time>
                              </span>
                            </span>
                          </td>
                          <td className="hidden whitespace-nowrap px-3 py-4 text-right align-top sm:table-cell">
                            <time dateTime={tx.created_at} className="t-data muted">
                              {formatDate(tx.created_at)}
                            </time>
                          </td>
                          <td className="whitespace-nowrap px-5 py-4 text-right align-top sm:px-7">
                            <span className={cn("t-data text-[0.9375rem]", tx.amount === 0 && "muted")}>
                              {sign}
                              {Math.abs(tx.amount)}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <div className="flex flex-col items-start gap-3 p-6 sm:p-8">
                  <p className="t-m font-bold">No activity yet</p>
                  <p className="muted max-w-[44ch]">
                    Credits you buy and spend will be listed here, newest first.
                  </p>
                  <Link href="/" className="btn mt-2">
                    <span>Make your first logo</span>
                    <ArrowRight className="btn-arrow h-4 w-4" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </div>
            {transactions.length > 0 && (
              <p className="t-meta mt-3 flex items-center gap-2">
                <span className="anchor-sq is-on" aria-hidden="true" /> Purchases
              </p>
            )}
          </div>
        </div>
      </section>
    );
  }

  const modes = [
    { login: true, label: "Sign in" },
    { login: false, label: "Create account" },
  ];

  return (
    <section className="shell py-10 md:py-16 lg:py-24" aria-labelledby="auth-title">
      <div className="grid-12 items-start gap-y-10">
        <div className="col-span-12 lg:col-span-6 lg:pt-8 xl:col-span-5">
          <h1 id="auth-title" className="t-xl">
            {isLogin ? "Sign in to start tracing" : "Create your account"}
          </h1>
          <p className="t-m muted mt-6 max-w-[40ch]">
            New accounts get 10 free credits. A logo is 2 to 9 credits depending on quality, and tracing it to SVG is 1.
          </p>
          <ul className="mt-8 hidden flex-col gap-3 text-[0.9375rem] sm:flex">
            {[
              "Everything you make is saved to your history",
              "Download SVG, PNG or the raw code",
              "Credits never expire",
            ].map((t) => (
              <li key={t} className="flex items-center gap-3">
                <span className="anchor-sq" aria-hidden="true" />
                {t}
              </li>
            ))}
          </ul>
        </div>

        <div className="col-span-12 lg:col-span-6 xl:col-span-5 xl:col-start-8">
          <div className="artboard-label">
            <b>Account</b> · {isLogin ? "Sign in" : "New account"}
          </div>
          <div className="artboard p-5 sm:p-8">
            <div
              role="radiogroup"
              aria-label="Do you have an account?"
              className="seg flex w-full"
              onKeyDown={(e) => {
                if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
                  e.preventDefault();
                  const next = !isLogin;
                  setIsLogin(next);
                  (e.currentTarget.querySelectorAll<HTMLElement>("[role=radio]")[next ? 0 : 1])?.focus();
                }
              }}
            >
              {modes.map((m) => (
                <button
                  key={m.label}
                  type="button"
                  role="radio"
                  aria-checked={isLogin === m.login}
                  tabIndex={isLogin === m.login ? 0 : -1}
                  className="seg-item flex-1 items-center"
                  onClick={() => setIsLogin(m.login)}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <p className="sr-only" aria-live="polite">
              {needsConfirmation ? "Your email isn't confirmed yet. You can resend the confirmation email below." : ""}
            </p>
            <div>
              {needsConfirmation && (
                <div className="mt-6 flex gap-3 rounded-[4px] border border-[color:var(--hair-strong)] p-4">
                  <MailCheck className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-[0.9375rem] font-medium">Confirm your email to continue</p>
                    <p className="t-meta mt-1">
                      We sent a link to {email ? <span className="break-all text-ink">{email}</span> : "your inbox"}. Open it, then sign in here.
                    </p>
                    <button
                      type="button"
                      className="btn btn-sm mt-3 min-h-10"
                      onClick={handleResendConfirmation}
                      disabled={resendCooldown > 0 || loading}
                    >
                      {resendCooldown > 0 ? (
                        <span>
                          Resend in <span className="t-data">{resendCooldown}s</span>
                        </span>
                      ) : (
                        <span>Resend the email</span>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <form onSubmit={handleAuth} className="mt-6 space-y-5" aria-labelledby="auth-title">
              <div>
                <label htmlFor={`${id}-email`} className="field-label">
                  Email
                </label>
                <input
                  id={`${id}-email`}
                  className="field"
                  type="email"
                  name="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="you@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div>
                <label htmlFor={`${id}-password`} className="field-label">
                  Password
                </label>
                <div className="relative">
                  <input
                    id={`${id}-password`}
                    className="field pr-14"
                    type={showPassword ? "text" : "password"}
                    name="password"
                    autoComplete={isLogin ? "current-password" : "new-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    className="absolute right-1 top-1/2 flex h-10 w-11 -translate-y-1/2 items-center justify-center rounded-[4px] text-[color:var(--muted-ink)] transition-colors hover:bg-[rgba(17,17,19,0.06)] hover:text-ink"
                    onClick={() => setShowPassword((s) => !s)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-controls={`${id}-password`}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={loading}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                <span>{isLogin ? "Sign in" : "Create account"}</span>
                {!loading && <ArrowRight className="btn-arrow h-4 w-4" aria-hidden="true" />}
              </button>
            </form>

            <div className="my-6 flex items-center gap-4" aria-hidden="true">
              <span className="h-px flex-1 bg-[color:var(--hair)]" />
              <span className="t-meta">or</span>
              <span className="h-px flex-1 bg-[color:var(--hair)]" />
            </div>

            <GoogleSignInButton
              onSignedIn={handleGoogleSignedIn}
              onError={(message) =>
                toast({ title: "Couldn't sign you in with Google", description: message, variant: "destructive" })
              }
              fallback={handleGoogleSignIn}
              disabled={loading}
            />

            <p className="mt-6 text-[0.9375rem]">
              <span className="muted">{isLogin ? "New here?" : "Already have an account?"}</span>{" "}
              <button type="button" className="ilink inline-flex min-h-10 items-center font-medium" onClick={() => setIsLogin(!isLogin)}>
                {isLogin ? "Create an account" : "Sign in instead"}
              </button>
            </p>
          </div>
        </div>
      </div>

      <Dialog open={showVerifyEmailDialog} onOpenChange={setShowVerifyEmailDialog}>
        <DialogContent className={cn(DIALOG_SURFACE, "w-[calc(100vw-24px)] max-w-md gap-0 bg-board p-6 sm:p-8")}>
          <DialogHeader className="space-y-3 text-left">
            <span className="flex h-12 w-12 items-center justify-center rounded-[4px] border border-[color:var(--anchor)] text-[color:var(--anchor)]" aria-hidden="true">
              <MailCheck className="h-6 w-6" />
            </span>
            <DialogTitle className="text-[length:var(--t-l)] font-bold leading-[1.08] tracking-[-0.02em] pt-2">Check your email</DialogTitle>
            <DialogDescription className="text-[0.9375rem] leading-relaxed text-[color:var(--muted-ink)]">
              We sent a confirmation link to <span className="break-all font-medium text-ink">{email}</span>. Open it to
              finish setting up your account, then sign in here.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-7 flex flex-col gap-3">
            <button
              type="button"
              className="btn btn-primary btn-block"
              onClick={() => {
                setShowVerifyEmailDialog(false);
                setIsLogin(true);
              }}
            >
              <span>Back to sign in</span>
            </button>
            <button
              type="button"
              className="btn btn-block"
              onClick={handleResendConfirmation}
              disabled={resendCooldown > 0 || loading}
            >
              {resendCooldown > 0 ? (
                <span>
                  Resend in <span className="t-data">{resendCooldown}s</span>
                </span>
              ) : (
                <span>Resend the email</span>
              )}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
