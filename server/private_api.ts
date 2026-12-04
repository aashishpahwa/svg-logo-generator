import type { Express, Request, Response } from "express";
import { createHash, timingSafeEqual } from "crypto";
import { rateLimit } from "./middleware/rateLimit";

/**
 * Private tracing route for the owner's own automations (n8n etc.).
 *
 * Deliberately NOT part of the public API surface:
 *  - It only exists when PRIVATE_API_KEY is set in the environment. With
 *    the variable unset the route answers 404 like any unknown path, so
 *    nothing about it is discoverable.
 *  - Every request must carry the key in the X-API-Key header, compared in
 *    constant time via a hash so length and content leak nothing.
 *  - No credits, no Supabase, no user account are involved; it is a direct
 *    line to the Python tracing backend on loopback.
 *
 * Keep the key out of source control: it belongs in .env (git-ignored).
 * Generate one with `openssl rand -hex 32`.
 */

const PYTHON_VECTORIZE_URL = "http://127.0.0.1:5001/vectorize";
const MIN_KEY_LENGTH = 16;
const TRACE_TIMEOUT_MS = 900_000;

function keyMatches(supplied: string, expected: string): boolean {
  const a = createHash("sha256").update(supplied).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

function configuredKey(): string | null {
  const key = (process.env.PRIVATE_API_KEY || "").trim();
  return key.length >= MIN_KEY_LENGTH ? key : null;
}

export function registerPrivateRoutes(app: Express): void {
  if (!configuredKey()) {
    console.log("Private API: PRIVATE_API_KEY not set, route disabled");
    return;
  }
  console.log("Private API: enabled at POST /api/private/vectorize");

  app.post(
    "/api/private/vectorize",
    rateLimit({ windowMs: 60 * 1000, max: 60, message: "Too many requests." }),
    async (req: Request, res: Response) => {
      const expected = configuredKey();
      const supplied = req.get("x-api-key") || "";
      if (!expected || !supplied || !keyMatches(supplied, expected)) {
        return res.status(401).json({ success: false, error: "Unauthorized" });
      }

      // Tuning may come as query params (n8n habit) with the image in the
      // body; the body wins on conflicts.
      const payload: Record<string, unknown> = { ...req.query, ...(req.body || {}) };
      const hasImage =
        payload.image || payload.imageData || payload.image_base64 ||
        payload.data || payload.image_url || payload.imageUrl;
      if (!hasImage) {
        return res.status(400).json({
          success: false,
          error: "Send base64 or a data URL under 'image', or an http(s) URL under 'image_url'.",
        });
      }

      let pythonResponse: globalThis.Response;
      try {
        pythonResponse = await fetch(PYTHON_VECTORIZE_URL, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(TRACE_TIMEOUT_MS),
        });
      } catch (error) {
        console.error("Private API: python backend unreachable:", error);
        return res.status(503).json({ success: false, error: "Tracing backend is offline." });
      }

      const data: any = await pythonResponse.json().catch(() => ({}));
      if (!pythonResponse.ok || !data.success) {
        const status = pythonResponse.ok ? 500 : pythonResponse.status;
        return res.status(status).json({
          success: false,
          error: data.error || `Tracing backend error (${pythonResponse.status})`,
        });
      }

      if (String(payload.format || "").toLowerCase() === "svg") {
        res.set({
          "Content-Type": "image/svg+xml",
          "Content-Disposition": 'attachment; filename="traced.svg"',
          "X-Svg-Palette": (data.palette || []).join(","),
          "X-Svg-Path-Count": String(data.path_count ?? ""),
          "X-Svg-Engine": String(data.engine ?? ""),
        });
        return res.send(data.svg);
      }
      return res.json(data);
    },
  );
}
