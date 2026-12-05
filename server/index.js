import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { Server } from "socket.io";
import { registerRealtime } from "./realtime.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");
const distDir = join(rootDir, "dist");
// Pterodactyl-style panels expose the allocation as SERVER_PORT, so honor it
// after an explicit PORT override.
const port = Number(process.env.PORT || process.env.SERVER_PORT || 3001);
const host = process.env.HOST || "0.0.0.0";
// Same-origin deployments (Render, a VPS, a panel) need no CORS at all.
// CLIENT_ORIGIN is for split client/API setups; RENDER_EXTERNAL_URL is
// injected automatically by Render and kept as a safe fallback.
const configuredOrigins = [process.env.CLIENT_ORIGIN, process.env.RENDER_EXTERNAL_URL].filter(Boolean);
const clientOrigins = (configuredOrigins.length ? configuredOrigins.join(",") : "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/i;

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

app.use((request, response, next) => {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  response.setHeader("X-Frame-Options", "SAMEORIGIN");
  response.setHeader("Permissions-Policy", "camera=(self), microphone=(self), display-capture=(self)");
  response.setHeader(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      "base-uri 'self'",
      "object-src 'none'",
      "frame-ancestors 'self'",
      "img-src 'self' data: blob: https:",
      "media-src 'self' blob: https:",
      "font-src 'self' data:",
      "style-src 'self' 'unsafe-inline'",
      "script-src 'self'",
      "connect-src 'self' ws: wss: http: https:",
    ].join("; "),
  );
  const requestOrigin = request.headers.origin;
  if (requestOrigin && (clientOrigins.includes(requestOrigin) || LOCAL_ORIGIN.test(requestOrigin))) {
    response.setHeader("Access-Control-Allow-Origin", requestOrigin);
    response.setHeader("Vary", "Origin");
  } else if (!requestOrigin) {
    response.setHeader("Access-Control-Allow-Origin", clientOrigins[0] || "*");
  }
  response.setHeader("Access-Control-Allow-Headers", "Content-Type");
  response.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  if (request.method === "OPTIONS") {
    response.status(204).end();
    return;
  }
  next();
});

app.use(express.json({ limit: "512kb" }));

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin(origin, callback) {
      if (
        !origin ||
        clientOrigins.includes("*") ||
        clientOrigins.includes(origin) ||
        LOCAL_ORIGIN.test(origin)
      ) {
        callback(null, true);
        return;
      }
      // Do not hard-fail the request: same-origin production deployments
      // (client and API served from one host) do not need CORS headers.
      // Cross-origin browsers are still blocked because no ACAO is sent.
      callback(null, false);
    },
    methods: ["GET", "POST"],
  },
  pingInterval: 25_000,
  pingTimeout: 20_000,
  maxHttpBufferSize: 1_000_000,
  connectionStateRecovery: {
    maxDisconnectionDuration: 60_000,
    skipMiddlewares: true,
  },
});

const gateway = registerRealtime(io);

app.get("/api/health", (_request, response) => {
  response.json({
    ok: true,
    service: "nexcord-gateway",
    version: "1.0.0",
    mode: "socket",
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/gateway/stats", (_request, response) => {
  response.json({
    ok: true,
    stats: gateway.getStats(),
    origins: clientOrigins,
  });
});

app.get("/api/presence", (_request, response) => {
  response.json({ ok: true, presence: gateway.getPresence() });
});

app.get("/api/conversations/:conversationId/messages", (request, response) => {
  const limit = Number(request.query.limit ?? 50);
  if (!/^[a-zA-Z0-9_-]{2,80}$/.test(request.params.conversationId)) {
    response.status(400).json({ ok: false, error: "Invalid conversation id." });
    return;
  }
  response.json({
    ok: true,
    conversationId: request.params.conversationId,
    messages: gateway.getMessages(request.params.conversationId, Number.isFinite(limit) ? limit : 50),
  });
});

app.get("/api", (_request, response) => {
  response.json({
    ok: true,
    service: "NexCord realtime gateway",
    endpoints: [
      "GET /api/health",
      "GET /api/gateway/stats",
      "GET /api/presence",
      "GET /api/conversations/:conversationId/messages",
      "WS /socket.io",
    ],
  });
});

if (existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      index: false,
      maxAge: "1h",
      setHeaders(response, filePath) {
        if (filePath.endsWith("index.html")) response.setHeader("Cache-Control", "no-cache");
      },
    }),
  );
  app.get(/^(?!\/api).*/, (request, response, next) => {
    if (!request.accepts("html")) {
      next();
      return;
    }
    response.sendFile(join(distDir, "index.html"));
  });
} else {
  app.get("/", (_request, response) => {
    response.type("html").send(`<!doctype html>
      <html lang="en">
        <head><meta charset="utf-8" /><title>NexCord gateway</title></head>
        <body style="margin:0;display:grid;min-height:100vh;place-items:center;background:#080a12;color:#eef1fb;font:16px/1.6 system-ui,sans-serif">
          <main style="max-width:640px;padding:32px;border:1px solid rgba(255,255,255,.09);border-radius:18px;background:#0e1220">
            <p style="margin:0 0 6px;color:#a294ff;font-size:12px;letter-spacing:.12em;text-transform:uppercase">NexCord gateway</p>
            <h1 style="margin:0 0 10px;font-size:24px">Realtime API is running</h1>
            <p style="color:#a8b1c8">The Vite client runs separately during development. Start it with <code>npm run dev</code>, then open <a style="color:#a294ff" href="http://localhost:5173/?realtime=socket">http://localhost:5173/?realtime=socket</a>.</p>
            <p style="color:#747f99;font-size:14px">Production: run <code>npm run build</code> so this server can serve the generated <code>dist</code> folder.</p>
          </main>
        </body>
      </html>`);
  });
}

app.use((_request, response) => {
  response.status(404).json({ ok: false, error: "Not found." });
});

app.use((error, _request, response, _next) => {
  console.error("Gateway request failed:", error);
  response.status(500).json({ ok: false, error: "Internal gateway error." });
});

httpServer.listen(port, host, () => {
  console.log(`NexCord gateway listening on http://localhost:${port}`);
  console.log(`Allowed client origins: ${clientOrigins.join(", ")}`);
  console.log(`Static client: ${existsSync(distDir) ? distDir : "not built (run npm run build)"}`);
});

function shutdown(signal) {
  console.log(`\n${signal} received. Closing NexCord gateway...`);
  io.close(() => {
    httpServer.close(() => {
      console.log("Gateway closed.");
      process.exit(0);
    });
  });
  setTimeout(() => process.exit(1), 8_000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
