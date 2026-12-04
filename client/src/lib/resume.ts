/**
 * Carries people back to what they were doing after a sign-in round trip.
 *
 * A page that sends someone to /auth calls rememberResume(). It remembers the page and, when
 * the person clicked a paid action (Generate, Trace), that the action should run once they
 * are signed in. App's ResumeAfterSignIn takes them back; the page calls takeResumeRun().
 * localStorage, not sessionStorage: the email confirmation link opens a new tab.
 */
const KEY = "vv:resume";
/** Older than this and the intent is stale: we don't jump pages or spend credits on it. */
const TTL_MS = 30 * 60_000;

/** went: we already took them back to `path`; only the page's own `run` is left to use. */
type Resume = { path: string; run: boolean; ts: number; went?: boolean };

/** Only same-site paths like "/image-to-svg". Never "//evil.com" or "https://…". */
export const safePath = (p: string | null | undefined): string | null =>
  p && p.startsWith("/") && !p.startsWith("//") && !p.startsWith("/\\") ? p : null;

function read(): Resume | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) || "null") as Resume | null;
    if (!r || !safePath(r.path) || Date.now() - r.ts > TTL_MS) return null;
    return r;
  } catch {
    return null;
  }
}

export function rememberResume(path: string, run: boolean) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ path, run, ts: Date.now() }));
  } catch {}
}

export function clearResume() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}

/** The page to go back to after signing in, if one is waiting and we haven't gone yet. */
export function resumePath(): string | null {
  const r = read();
  return r && !r.went ? r.path : null;
}

/** We took them back: never redirect again. Keep only a pending action for the page itself. */
export function markResumeWent() {
  const r = read();
  if (!r) return clearResume();
  if (!r.run) return clearResume();
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...r, went: true }));
  } catch {}
}

/**
 * True once, on `path`, when the person asked for the action before signing in.
 * Clears the flag before returning, so a refresh never spends credits twice.
 */
export function takeResumeRun(path: string): boolean {
  const r = read();
  if (!r || r.path !== path) return false;
  clearResume();
  return r.run;
}

/**
 * A small JSON draft that survives the round trip (and a new tab). False when the browser
 * refused it (storage full); then any older draft under the key is removed, never left to win.
 */
export function saveDraft<T>(key: string, value: T): boolean {
  try {
    localStorage.setItem(key, JSON.stringify({ v: value, ts: Date.now() }));
    return true;
  } catch {
    clearDraft(key);
    return false;
  }
}

/** Drafts older than a day are dropped, so an old idea doesn't greet you next week. */
export function loadDraft<T>(key: string, maxAgeMs = 24 * 60 * 60_000): T | null {
  try {
    const d = JSON.parse(localStorage.getItem(key) || "null");
    if (!d) return null;
    if (typeof d.ts !== "number" || Date.now() - d.ts > maxAgeMs) {
      // Drop it: an old multi-MB image would make later saves fail.
      localStorage.removeItem(key);
      return null;
    }
    return d.v as T;
  } catch {
    return null;
  }
}

export function clearDraft(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {}
}
