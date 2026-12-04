import { useEffect } from "react";
import { Link, useLocation } from "wouter";
import { ArrowLeft } from "lucide-react";
import { Helmet } from "react-helmet-async";
import { PAGE_HEAD } from "@shared/route-meta";
import { HistoryList } from "@/components/history-list";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/hooks/use-toast";

const FIXTURES = import.meta.env.VITE_UI_FIXTURES === "1";

export default function HistoryPage() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();

  useEffect(() => {
    // QA fixture renders fake history without a session.
    if (FIXTURES && new URLSearchParams(window.location.search).get("fixture") === "history") return;

    const checkAuth = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        toast({ title: "Sign in to see your history", description: "Everything you make is saved to your account." });
        setLocation("/auth?returnTo=/history");
      }
    };
    checkAuth();
  }, [setLocation, toast]);

  return (
    <>
    <Helmet>
      <title>{PAGE_HEAD["/history"].title}</title>
      <meta name="description" content={PAGE_HEAD["/history"].description} />
      <meta name="robots" content="noindex" />
    </Helmet>
    <section className="shell py-10 md:py-16" aria-labelledby="history-title">
      <div className="mb-10 flex flex-col gap-6 md:mb-14 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 id="history-title" className="t-xl">
            Your history
          </h1>
          <p className="t-m muted mt-5 max-w-[46ch]">
            Every logo, icon and traced image you make is saved here. Open one to keep working on it, or download it again.
          </p>
        </div>
        <Link href="/" className="btn shrink-0 self-start md:self-auto">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to the generator</span>
        </Link>
      </div>
      <HistoryList />
    </section>
    </>
  );
}
