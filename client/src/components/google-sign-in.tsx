import { useEffect, useRef, useState } from "react";
import { FcGoogle } from "react-icons/fc";
import { supabase } from "@/lib/supabase";

/**
 * "Continue with Google" through Google Identity Services, in a popup on our own origin.
 *
 * The old redirect flow sent people to Google with Supabase's callback URL, so Google's screen
 * said "to continue to <project>.supabase.co". Here Google sees svglogogenerator.com, hands us an
 * ID token, and Supabase signs in with it. The page never unloads, so nothing typed is lost.
 *
 * Needs the site's origin in the OAuth client's "Authorized JavaScript origins" (Google Cloud).
 * If the script can't load (blocked, offline), the old redirect button is shown instead.
 */
const GOOGLE_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_CLIENT_ID || "219194419893-j8dl0i5pqq8ge4qis2qjteltqfqdlc3r.apps.googleusercontent.com";

type GoogleId = {
  initialize: (config: Record<string, unknown>) => void;
  renderButton: (el: HTMLElement, options: Record<string, unknown>) => void;
};
declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleId } };
  }
}

let gisLoading: Promise<GoogleId> | null = null;
function loadGis(): Promise<GoogleId> {
  const ready = window.google?.accounts?.id;
  if (ready) return Promise.resolve(ready);
  gisLoading ??= new Promise<GoogleId>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => {
      const id = window.google?.accounts?.id;
      if (id) resolve(id);
      else reject(new Error("Google sign-in didn't load"));
    };
    s.onerror = () => {
      gisLoading = null;
      reject(new Error("Google sign-in didn't load"));
    };
    document.head.appendChild(s);
  });
  return gisLoading;
}

/** Supabase wants the raw nonce; Google gets its SHA-256 hex. */
async function makeNonce() {
  const raw = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, "0")).join("");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  const hashed = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  return { raw, hashed };
}

export function GoogleSignInButton({
  onSignedIn,
  onError,
  fallback,
  disabled,
}: {
  onSignedIn: () => void;
  onError: (message: string) => void;
  /** The redirect flow, used only when Google's script can't load. */
  fallback: () => void;
  disabled?: boolean;
}) {
  const slot = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  // The latest callbacks, without re-rendering Google's button on every parent render.
  const handlers = useRef({ onSignedIn, onError });
  handlers.current = { onSignedIn, onError };

  useEffect(() => {
    let alive = true;
    let resize: ResizeObserver | undefined;
    (async () => {
      try {
        const [gis, nonce] = await Promise.all([loadGis(), makeNonce()]);
        if (!alive || !slot.current) return;
        gis.initialize({
          client_id: GOOGLE_CLIENT_ID,
          nonce: nonce.hashed,
          ux_mode: "popup",
          auto_select: false,
          context: "signin",
          itp_support: true,
          callback: async ({ credential }: { credential: string }) => {
            const { error } = await supabase.auth.signInWithIdToken({
              provider: "google",
              token: credential,
              nonce: nonce.raw,
            });
            if (error) handlers.current.onError(error.message);
            else handlers.current.onSignedIn();
          },
        });
        // Google's button is fixed-width (200 to 400px), so draw it again when the card resizes.
        let drawn = 0;
        const draw = () => {
          const el = slot.current;
          if (!el) return;
          const width = Math.max(200, Math.min(400, el.offsetWidth));
          if (Math.abs(width - drawn) < 8) return;
          drawn = width;
          gis.renderButton(el, {
            type: "standard",
            theme: "outline",
            size: "large",
            text: "continue_with",
            shape: "rectangular",
            logo_alignment: "center",
            width,
          });
        };
        draw();
        resize = new ResizeObserver(draw);
        resize.observe(slot.current);
        setState("ready");
      } catch {
        if (alive) setState("failed");
      }
    })();
    return () => {
      alive = false;
      resize?.disconnect();
    };
  }, []);

  if (state === "failed") {
    return (
      <button type="button" className="btn btn-lg btn-block" onClick={fallback} disabled={disabled}>
        <FcGoogle className="h-5 w-5" aria-hidden="true" />
        <span>Continue with Google</span>
      </button>
    );
  }

  return (
    <div
      className={disabled ? "pointer-events-none opacity-60" : undefined}
      aria-busy={state === "loading"}
    >
      {/* Same height as Google's large button, so nothing jumps when it appears. */}
      <div ref={slot} className="flex min-h-[44px] w-full justify-center" />
    </div>
  );
}
