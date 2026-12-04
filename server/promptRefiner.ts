/**
 * Rewrites a user's logo/icon description into an image-generation prompt
 * using Xiaomi MiMo (Anthropic-style Messages API).
 *
 * Config (all optional except the key):
 *   MIMO_API_KEY      required; without it the template fallback is used
 *   MIMO_BASE_URL     default https://api.xiaomimimo.com/anthropic
 *   MIMO_MODEL        default mimo-v2.6-pro (lowercase; MiMo rejects "MiMo-V2.6-Pro")
 *   MIMO_TIMEOUT_MS   default 25000
 *
 * Never throws: on a missing key, HTTP error, timeout or empty reply it logs
 * and returns `fallback`, so image generation still runs (and credits are not
 * refunded for a prompt-rewrite hiccup).
 */
const MAX_TOKENS = 300;

let warnedNoKey = false;

export const hasMimoKey = () => !!process.env.MIMO_API_KEY;

/**
 * One MiMo Messages call that returns the reply text. Throws on a missing key, HTTP error,
 * timeout or empty reply; callers decide on the fallback.
 */
export async function callMimo(system: string, user: string, opts: { maxTokens?: number; timeoutMs?: number; label?: string } = {}): Promise<string> {
  // Read at call time so it doesn't matter when dotenv runs relative to imports.
  const MIMO_BASE_URL = (process.env.MIMO_BASE_URL || "https://api.xiaomimimo.com/anthropic").replace(/\/+$/, "");
  const MIMO_MODEL = process.env.MIMO_MODEL || "mimo-v2.6-pro";
  const timeout = opts.timeoutMs ?? (Number(process.env.MIMO_TIMEOUT_MS) || 25000);
  const apiKey = process.env.MIMO_API_KEY;
  if (!apiKey) throw new Error("MIMO_API_KEY is not set");

  const started = Date.now();
  const res = await fetch(`${MIMO_BASE_URL}/v1/messages`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "anthropic-version": "2023-06-01",
      "x-api-key": apiKey,
    },
    body: JSON.stringify({
      model: MIMO_MODEL,
      max_tokens: opts.maxTokens ?? MAX_TOKENS,
      // Thinking would spend the token budget before any text and roughly doubles latency.
      thinking: { type: "disabled" },
      system,
      messages: [{ role: "user", content: user }],
    }),
    signal: AbortSignal.timeout(timeout),
  });

  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    throw new Error(`MiMo HTTP ${res.status}: ${detail}`);
  }

  const data: any = await res.json();
  const text = (Array.isArray(data?.content) ? data.content : [])
    .filter((b: any) => b?.type === "text" && typeof b.text === "string")
    .map((b: any) => b.text)
    .join("")
    .trim();

  console.log(`MiMo ${opts.label ?? "call"}: ${MIMO_MODEL}, ${Date.now() - started}ms, stop=${data?.stop_reason}, ${text.length} chars`);
  if (!text) throw new Error(`MiMo returned no text (stop_reason=${data?.stop_reason})`);
  return text;
}

export async function refinePrompt(system: string, user: string, fallback: string): Promise<string> {
  if (!hasMimoKey()) {
    if (!warnedNoKey) {
      console.warn("MIMO_API_KEY is not set; using the template prompt instead of MiMo.");
      warnedNoKey = true;
    }
    return fallback;
  }
  const started = Date.now();
  try {
    return await callMimo(system, user, { label: "prompt refine" });
  } catch (err) {
    console.error(`MiMo prompt refine failed after ${Date.now() - started}ms; using template prompt:`, err);
    return fallback;
  }
}
