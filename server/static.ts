import express, { type Express } from "express";
import fs from "fs";
import path from "path";
import { PAGE_HEAD, ROUTE_META, renderRouteHtml } from "@shared/route-meta";

export function serveStatic(app: Express) {
  const distPath = path.resolve(__dirname, "public");
  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`,
    );
  }

  app.use(express.static(distPath, {
    // "/" falls through to the route handler below, which adds the home page's canonical.
    index: false,
    maxAge: "1y",
    etag: true,
    setHeaders: (res, path) => {
      if (path.endsWith(".html")) {
        res.setHeader("Cache-Control", "public, max-age=0");
      }
    }
  }));

  // Client routes (keep in sync with client/src/App.tsx). Anything else still gets the app,
  // which renders the designed 404 page, but with a real 404 status for crawlers.
  const clientRoutes = new Set([
    "/", "/auth", "/dashboard", "/history", "/image-to-svg",
    "/svg-icon-generator", "/svg-favicon-generator", "/svg-qr-code-generator", "/svg-pattern-generator",
    "/svg-text-generator", "/privacy", "/terms",
  ]);

  // Every client route gets index.html with its own title, description, canonical (or noindex)
  // and hero text (shared/route-meta.ts), so crawlers that skip JavaScript see the right page.
  const indexHtml = fs.readFileSync(path.resolve(distPath, "index.html"), "utf-8");
  const routeHtml = new Map<string, string>();
  for (const route of [...Object.keys(PAGE_HEAD), ...Object.keys(ROUTE_META)]) routeHtml.set(route, renderRouteHtml(indexHtml, route));

  // fall through to index.html if the file doesn't exist
  app.use("*", (req, res) => {
    const route = req.originalUrl.split("?")[0].replace(/\/+$/, "") || "/";
    res.setHeader("Cache-Control", "public, max-age=0");
    res.status(clientRoutes.has(route) ? 200 : 404);
    const html = routeHtml.get(route);
    if (html) res.type("html").send(html);
    else res.sendFile(path.resolve(distPath, "index.html"));
  });
}
