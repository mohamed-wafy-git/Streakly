// Today screen, progress statistics and streak history.
import { Router } from "express";
import { withUser } from "../db.js";
import { route } from "../http.js";
import { historyQuery, parse } from "../validation.js";
import { getProfile, listGroups } from "../services/queries.js";
import { buildHistory, buildStats, buildToday, closePastDays, resolveToday } from "../services/today.js";

const router = Router();

// GET /api/today
// Records any finished days that have no result yet (this is how missed days and
// freezes are applied), then returns today's Top 3, streak and week ribbon.
router.get(
  "/today",
  route(async (req, res) => {
    const data = await withUser(req.userId, async (c) => {
      const profile = await getProfile(c, req.userId);
      const today = resolveToday(profile.timezone, req);
      await closePastDays(c, { userId: req.userId, timezone: profile.timezone, today });
      return buildToday(c, { userId: req.userId, profile, today });
    });
    res.json(data);
  })
);

// GET /api/stats
router.get(
  "/stats",
  route(async (req, res) => {
    const data = await withUser(req.userId, async (c) => {
      const profile = await getProfile(c, req.userId);
      const today = resolveToday(profile.timezone, req);
      await closePastDays(c, { userId: req.userId, timezone: profile.timezone, today });
      const groups = await listGroups(c, req.userId);
      return buildStats(c, { userId: req.userId, today, groups });
    });
    res.json(data);
  })
);

// GET /api/history?days=30   (one result per finished day: completed, frozen or missed)
router.get(
  "/history",
  route(async (req, res) => {
    const q = parse(historyQuery, req.query);
    const days = q.days ?? 30;
    const history = await withUser(req.userId, async (c) => {
      const profile = await getProfile(c, req.userId);
      const today = resolveToday(profile.timezone, req);
      await closePastDays(c, { userId: req.userId, timezone: profile.timezone, today });
      return buildHistory(c, { userId: req.userId, today, days });
    });
    res.json({ days, history });
  })
);

export default router;
