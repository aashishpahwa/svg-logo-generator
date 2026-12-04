import "dotenv/config";
import express, { type Request, Response, NextFunction } from "express";
import compression from "compression";
import { registerRoutes } from "./routes";
import { serveStatic } from "./static";

import { createServer } from "http";
import { spawn, spawnSync } from "child_process";
import path from "path";
import helmet from "helmet";


if (!process.env.SUPABASE_URL && process.env.VITE_SUPABASE_URL) {
  process.env.SUPABASE_URL = process.env.VITE_SUPABASE_URL;
}

if (!process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.VITE_SUPABASE_ANON_KEY) {
  console.warn("Using VITE_SUPABASE_ANON_KEY as SUPABASE_SERVICE_ROLE_KEY. This is only for development/testing.");
  process.env.SUPABASE_SERVICE_ROLE_KEY = process.env.VITE_SUPABASE_ANON_KEY;
}

let pythonProcess: ReturnType<typeof spawn> | null = null;

function startPythonBackend() {
  const pythonPath = path.join(process.cwd(), "server", "python_backend.py");
  // Allow overriding the python command via environment variable (e.g., 'python' or 'python3')
  const pythonExecutable = process.env.PYTHON_EXECUTABLE || "python3";
  
  // Attempt to locate nvidia cudnn/cublas libs to fix LD_LIBRARY_PATH for onnxruntime-gpu
  let extraLdPath = "";
  try {
    const cmd = `
import os
paths = []
try:
    import nvidia.cudnn
    paths.append(os.path.join(os.path.dirname(nvidia.cudnn.__file__), 'lib'))
except:
    pass
try:
    import nvidia.cublas
    paths.append(os.path.join(os.path.dirname(nvidia.cublas.__file__), 'lib'))
except:
    pass
print(os.pathsep.join(paths))
`;
    const res = spawnSync(pythonExecutable, ["-c", cmd], { encoding: 'utf-8' });
    if (res.stdout && res.stdout.trim()) {
      extraLdPath = res.stdout.trim();
      console.log(`[Server] Found NVIDIA libs at: ${extraLdPath}`);
    }
  } catch (e) {
    // ignore
  }

  // Kill existing process if any
  if (pythonProcess) {
    try {
      console.log("[Server] Killing existing Python process before restart...");
      pythonProcess.kill();
      // Give it a moment to exit
    } catch (e) {
      console.error("[Server] Error killing Python process:", e);
    }
  }

  // Force kill any process on port 5001 (zombies)
  try {
    const isWin = process.platform === "win32";
    if (isWin) {
      const res = spawnSync("netstat", ["-ano"], { encoding: 'utf-8' });
      if (res.stdout) {
        const lines = res.stdout.split('\n');
        const portLine = lines.find(l => l.includes(':5001') && l.includes('LISTENING'));
        if (portLine) {
          const parts = portLine.trim().split(/\s+/);
          const pid = parts[parts.length - 1];
          if (pid) {
            console.log(`[Server] Found zombie process on port 5001 (PID: ${pid}). Killing...`);
            spawnSync("taskkill", ["/F", "/PID", pid]);
          }
        }
      }
    } else {
       // Linux/Mac fallback
       spawnSync("fuser", ["-k", "5001/tcp"]); 
    }
  } catch (e) {
    // Ignore errors here
  }

  pythonProcess = spawn(pythonExecutable, [pythonPath], {
    stdio: ["ignore", "pipe", "pipe"],
    detached: false,
    env: {
      ...process.env,
      // Ensure Python output is unbuffered
      PYTHONUNBUFFERED: "1",
      // Add cuDNN to LD_LIBRARY_PATH if found
      LD_LIBRARY_PATH: extraLdPath 
        ? `${extraLdPath}:${process.env.LD_LIBRARY_PATH || ''}` 
        : process.env.LD_LIBRARY_PATH
    }
  });

  pythonProcess.stdout?.on("data", (data) => {
    console.log(`[Python] ${data.toString().trim()}`);
  });

  pythonProcess.stderr?.on("data", (data) => {
    console.error(`[Python] ${data.toString().trim()}`);
  });

  pythonProcess.on("error", (err) => {
    console.error("[Python] Failed to start:", err.message);
  });

  pythonProcess.on("exit", (code) => {
    console.log(`[Python] Process exited with code ${code}`);
    // If it crashes, the monitor will restart it
  });

  return pythonProcess;
}

// Health Monitor for Python Backend
function monitorPythonBackend() {
  const HEALTH_CHECK_INTERVAL = 30000; // 30 seconds
  const MAX_FAILURES = 3;
  let consecutiveFailures = 0;

  setInterval(async () => {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000); // 10s timeout (increased from 5s)

      const response = await fetch("http://127.0.0.1:5001/health", { 
        signal: controller.signal 
      });
      
      clearTimeout(timeoutId);

      if (response.ok) {
        consecutiveFailures = 0;
      } else {
        throw new Error(`Health check failed with status: ${response.status}`);
      }
    } catch (error) {
      consecutiveFailures++;
      console.error(`[Monitor] Python backend health check failed (${consecutiveFailures}/${MAX_FAILURES}):`, error);

      if (consecutiveFailures >= MAX_FAILURES) {
        console.error("[Monitor] Python backend unresponsive. Restarting...");
        startPythonBackend();
        consecutiveFailures = 0;
      }
    }
  }, HEALTH_CHECK_INTERVAL);
}

startPythonBackend();
monitorPythonBackend();

// Graceful Shutdown
const shutdown = () => {
  console.log("[Server] Shutting down...");
  if (pythonProcess) {
    pythonProcess.kill();
  }
  process.exit(0);
};

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

const app = express();
app.use(compression());

// Add Link headers for agent discovery on the homepage
app.use((req, res, next) => {
  if (req.path === "/") {
    res.append("Link", '</.well-known/api-catalog>; rel="api-catalog"');
  }
  next();
});

// Markdown negotiation for agents
app.use((req, res, next) => {
  if ((req.method === "GET" || req.method === "HEAD") && !req.path.startsWith("/api") && !req.path.includes(".") && req.headers.accept?.includes("text/markdown")) {
    const markdown = `# SVG Logo Generator - AI Logo Generator

Create professional AI-generated logos and convert them to high-quality SVG format. Best AI Logo Generator for scalable graphics.

## Features
- AI Logo Generation
- High-quality SVG Vectorization
- Background Removal
- Real-ESRGAN Upscaling

[API Catalog](/.well-known/api-catalog)`;

    const tokenCount = Math.ceil(markdown.length / 4).toString();
    res.set({
      "Content-Type": "text/markdown; charset=utf-8",
      "x-markdown-tokens": tokenCount
    });
    return res.send(markdown);
  }
  next();
});

const httpServer = createServer(app);

app.use(helmet({
  contentSecurityPolicy: false,
  // Google sign-in opens a popup that posts the result back to this page; "same-origin" blocks it.
  crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
  // Google checks the origin of the page that loads its sign-in button; "no-referrer" hides it.
  // This is the browser default: other sites see only our origin, never the path.
  referrerPolicy: { policy: "strict-origin-when-cross-origin" },
}));

declare module "http" {
  interface IncomingMessage {
    rawBody: unknown;
  }
}

app.use(
  express.json({
    limit: '50mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  }),
);

app.use(express.urlencoded({ limit: '50mb', extended: false }));

export function log(message: string, source = "express") {
  const formattedTime = new Date().toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  });

  console.log(`${formattedTime} [${source}] ${message}`);
}

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      log(`${req.method} ${path} ${res.statusCode} in ${duration}ms`);
    }
  });

  next();
});

(async () => {
  await registerRoutes(httpServer, app);

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    res.status(status).json({ message });
    throw err;
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (process.env.NODE_ENV === "production") {
    serveStatic(app);
  } else {
    const { setupVite } = await import("./vite");
    await setupVite(httpServer, app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || "5000", 10);
  httpServer.listen(
    {
      port,
      host: "0.0.0.0",
      // reusePort: true, // causing issues on Windows
    },
    () => {
      log(`serving on port ${port}`);
    },
  );
})();
