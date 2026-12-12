// Reads and checks environment variables in one place.
// Other files import "config" instead of touching process.env directly.

function required(name) {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Missing environment variable: ${name}. Check your .env file.`);
  }
  return value.trim();
}

const nodeEnv = process.env.NODE_ENV || "development";
export const isProduction = nodeEnv === "production";
const port = Number(process.env.PORT) || 3000;

const jwtSecret = required("JWT_SECRET");
if (jwtSecret.length < 32) {
  throw new Error("JWT_SECRET must be at least 32 characters long.");
}

// Allowed website addresses for state-changing requests (checked against the Origin header).
const origins = (process.env.APP_ORIGIN || "")
  .split(",")
  .map((s) => s.trim().replace(/\/+$/, ""))
  .filter(Boolean);
if (isProduction && origins.length === 0) {
  throw new Error("APP_ORIGIN must be set in production (for example https://your-app.vercel.app).");
}
if (!isProduction) {
  origins.push(`http://localhost:${port}`, `http://127.0.0.1:${port}`);
}

export const config = {
  nodeEnv,
  port,
  databaseUrl: required("DATABASE_URL"),
  jwtSecret,
  allowedOrigins: new Set(origins),
};
