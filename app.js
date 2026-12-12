import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { fileURLToPath } from "node:url";
import { isProduction } from "./config.js";
import { HttpError } from "./http.js";
import { checkOrigin, requireAuth } from "./auth/middleware.js";
import healthRoutes from "./routes/health.js";
import authRoutes from "./routes/auth.js";
import taskRoutes from "./routes/tasks.js";
import groupRoutes from "./routes/groups.js";
import top3Routes from "./routes/top3.js";
import progressRoutes from "./routes/progress.js";
import adminRoutes from "./routes/admin.js";

const app = express();

// We run behind Vercel's proxy, so trust it for the visitor's IP address.
app.set("trust proxy", 1);

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        "script-src": ["'self'"],
        "style-src": ["'self'", "'unsafe-inline'"],
        "img-src": ["'self'", "data:"],
        "upgrade-insecure-requests": isProduction ? [] : null,
      },
    },
  })
);

// No CORS headers on purpose: the front end and the API share one address, and without
// CORS headers browsers stop other websites from reading API responses.

// Local testing only: serve the front-end files. On Vercel the "public" folder is served by Vercel.
app.use(express.static(fileURLToPath(new URL("../public", import.meta.url))));

app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());

app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store"); // never cache personal data
  next();
});
app.use("/api", checkOrigin);

app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/tasks", requireAuth, taskRoutes);
app.use("/api/groups", requireAuth, groupRoutes);
app.use("/api/top3", requireAuth, top3Routes);
app.use("/api/admin", requireAuth, adminRoutes);
app.use("/api", requireAuth, progressRoutes); // /today, /stats, /history

// Anything else: not found.
app.use((req, res) => {
  res.status(404).json({ error: { code: "NOT_FOUND", message: "Route not found." } });
});

// Database error codes we can explain without leaking details.
const DB_ERRORS = {
  "23505": [409, "ALREADY_EXISTS", "That already exists."],
  "23503": [400, "INVALID_REFERENCE", "A related record was not found."],
  "23514": [400, "VALUE_NOT_ALLOWED", "That value is not allowed."],
  "22P02": [400, "INVALID_VALUE", "One of the values is not valid."],
  "22007": [400, "INVALID_VALUE", "One of the values is not valid."],
  "22008": [400, "INVALID_VALUE", "One of the values is not valid."],
};

// Every error ends up here, in one consistent shape: { error: { code, message, fields? } }
app.use((err, req, res, next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({
      error: { code: err.code, message: err.message, ...(err.fields ? { fields: err.fields } : {}) },
    });
  }
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: { code: "INVALID_JSON", message: "Request body is not valid JSON." } });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ error: { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large." } });
  }
  if (err.code && DB_ERRORS[err.code]) {
    const [status, code, message] = DB_ERRORS[err.code];
    return res.status(status).json({ error: { code, message } });
  }
  console.error("Unhandled error:", isProduction ? err.message : err);
  res.status(500).json({ error: { code: "SERVER_ERROR", message: "Something went wrong." } });
});

export default app;
