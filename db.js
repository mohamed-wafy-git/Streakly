import pg from "pg";
import { config } from "./config.js";

const { Pool } = pg;

// Local databases (for testing on your laptop) do not use SSL; Supabase always does.
const host = new URL(config.databaseUrl).hostname;
const isLocal = host === "localhost" || host === "127.0.0.1";

// A small pool: Supabase's pooler does the heavy lifting.
// We never give queries a "name", so no prepared statements are used,
// which is what the transaction pooler requires.
export const pool = new Pool({
  connectionString: config.databaseUrl,
  // The connection is encrypted. rejectUnauthorized:false means the server's
  // certificate is not verified. This can be tightened later with Supabase's CA cert.
  ssl: isLocal ? false : { rejectUnauthorized: false },
  max: 3,
  idleTimeoutMillis: 10_000,
  connectionTimeoutMillis: 8_000,
});

// Without this handler an idle connection error would crash the server.
pool.on("error", (err) => {
  console.error("Unexpected database pool error:", err.message);
});

// For queries that are not about a logged-in user's data (registration and login lookup).
export function query(text, params) {
  return pool.query(text, params);
}

// Runs "work" inside one transaction as the given user.
// The database (Row Level Security) then only lets that user see and change their own rows.
export async function withUser(userId, work) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.current_user_id', $1, true)", [userId]);
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // ignore rollback errors, the original error matters more
    }
    throw err;
  } finally {
    client.release();
  }
}
