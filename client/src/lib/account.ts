import { useEffect, useState, useCallback } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

/** Ask every useAccount() consumer (header chip, dashboard) to re-read the credit balance. */
export const refreshCredits = () => window.dispatchEvent(new Event("vv:credits"));

/** Signed-in user and credit balance, kept in sync with Supabase auth and the vv:credits event. */
export function useAccount() {
  const [user, setUser] = useState<User | null>(null);
  const [credits, setCredits] = useState<number | null>(null);
  const [ready, setReady] = useState(false);

  const loadCredits = useCallback(async (uid: string) => {
    const { data } = await supabase.from("profiles").select("credits").eq("id", uid).single();
    if (data) setCredits(data.credits);
  }, []);

  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (!alive) return;
      setUser(session?.user ?? null);
      setReady(true);
      if (session) loadCredits(session.user.id);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      setUser(session?.user ?? null);
      if (session) loadCredits(session.user.id);
      else setCredits(null);
    });
    const onRefresh = () => {
      supabase.auth.getSession().then(({ data: { session } }) => session && loadCredits(session.user.id));
    };
    window.addEventListener("vv:credits", onRefresh);
    return () => {
      alive = false;
      sub.subscription.unsubscribe();
      window.removeEventListener("vv:credits", onRefresh);
    };
  }, [loadCredits]);

  return { user, credits, ready };
}
