import { Router } from "express";
import { randomUUID } from "node:crypto";
import { withUser } from "../db.js";
import { isProduction } from "../config.js";
import { requireAuth, requireRole } from "../auth/middleware.js";
import { route } from "../http.js";

const router = Router();

// Is the server alive? (safe to leave public)
router.get("/", (req, res) => {
  res.json({ ok: true, service: "streakly-api", time: new Date().toISOString() });
});

// Can the server reach the database and use the permissions set up in the SQL scripts?
// In production only a logged-in admin can run this check.
const guard = isProduction ? [requireAuth, requireRole("admin")] : [];
router.get(
  "/db",
  ...guard,
  route(async (req, res) => {
    try {
      const fakeUserId = randomUUID();
      const checks = await withUser(fakeUserId, async (client) => {
        const who = await client.query("SELECT public.current_user_id() AS id");
        const tasks = await client.query("SELECT count(*)::int AS n FROM public.tasks");
        return {
          connected: true,
          rlsHelperWorks: who.rows[0].id === fakeUserId,
          tasksTableReadable: tasks.rows[0].n === 0, // this fake user owns nothing
        };
      });
      res.json({ ok: true, checks });
    } catch (err) {
      console.error("Database health check failed:", err.message);
      res.status(503).json({
        error: {
          code: "DB_UNAVAILABLE",
          message: "Database check failed.",
          ...(isProduction ? {} : { detail: err.message }),
        },
      });
    }
  })
);

export default router;
