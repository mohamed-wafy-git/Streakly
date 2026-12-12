import { Router } from "express";
import { withUser } from "../db.js";
import { HttpError, route } from "../http.js";
import { dateQuery, parse, taskIdParams, top3AddSchema } from "../validation.js";
import { TASK_COLUMNS_T, getProfile, taskDto } from "../services/queries.js";
import { resolveToday } from "../services/today.js";

const router = Router();

// GET /api/top3?date=YYYY-MM-DD   (defaults to today)
router.get(
  "/",
  route(async (req, res) => {
    const q = parse(dateQuery, req.query);
    const result = await withUser(req.userId, async (c) => {
      const profile = await getProfile(c, req.userId);
      const date = q.date ?? resolveToday(profile.timezone, req);
      const r = await c.query(
        `SELECT p.position, ${TASK_COLUMNS_T}
         FROM public.daily_top3 p
         JOIN public.tasks t ON t.id = p.task_id AND t.user_id = p.user_id
         WHERE p.user_id = $1 AND p.plan_date = $2::date
         ORDER BY p.position`,
        [req.userId, date]
      );
      return { date, items: r.rows.map((row) => ({ position: row.position, task: taskDto(row) })) };
    });
    res.json({ date: result.date, top3: result.items });
  })
);

// POST /api/top3  { taskId, date? }   (adds the task in the first free slot, max 3)
router.post(
  "/",
  route(async (req, res) => {
    const b = parse(top3AddSchema, req.body);
    let result;
    try {
      result = await withUser(req.userId, async (c) => {
        const profile = await getProfile(c, req.userId);
        const today = resolveToday(profile.timezone, req);
        const date = b.date ?? today;
        if (date < today) {
          throw new HttpError(400, "DATE_IN_PAST", "You can only plan today or a future day.");
        }
        const t = await c.query("SELECT completed_at FROM public.tasks WHERE id = $2 AND user_id = $1", [
          req.userId,
          b.taskId,
        ]);
        if (!t.rows[0]) throw new HttpError(404, "NOT_FOUND", "Task not found.");
        if (t.rows[0].completed_at) {
          throw new HttpError(409, "TASK_ALREADY_DONE", "Completed tasks can't be added to your Top 3.");
        }
        const used = await c.query(
          "SELECT position FROM public.daily_top3 WHERE user_id = $1 AND plan_date = $2::date",
          [req.userId, date]
        );
        if (used.rowCount >= 3) {
          throw new HttpError(409, "TOP3_FULL", "Your Top 3 is full. Remove one first.");
        }
        const position = [1, 2, 3].find((p) => !used.rows.some((r) => r.position === p));
        await c.query(
          `INSERT INTO public.daily_top3 (user_id, task_id, plan_date, position)
           VALUES ($1, $2, $3, $4)`,
          [req.userId, b.taskId, date, position]
        );
        return { date, taskId: b.taskId, position };
      });
    } catch (err) {
      if (err.code === "23505") {
        if (err.constraint === "daily_top3_user_date_task_unique") {
          throw new HttpError(409, "ALREADY_IN_TOP3", "That task is already in your Top 3.");
        }
        throw new HttpError(409, "TOP3_BUSY", "Your Top 3 just changed. Please try again.");
      }
      throw err;
    }
    res.status(201).json(result);
  })
);

// DELETE /api/top3/:taskId?date=YYYY-MM-DD   (removes a task from the Top 3)
router.delete(
  "/:taskId",
  route(async (req, res) => {
    const { taskId } = parse(taskIdParams, req.params);
    const q = parse(dateQuery, req.query);
    const count = await withUser(req.userId, async (c) => {
      const profile = await getProfile(c, req.userId);
      const today = resolveToday(profile.timezone, req);
      const date = q.date ?? today;
      if (date < today) throw new HttpError(400, "DATE_IN_PAST", "You can't change a past day.");
      const r = await c.query(
        "DELETE FROM public.daily_top3 WHERE user_id = $1 AND task_id = $2 AND plan_date = $3::date",
        [req.userId, taskId, date]
      );
      return r.rowCount;
    });
    if (!count) throw new HttpError(404, "NOT_FOUND", "That task is not in your Top 3.");
    res.status(204).end();
  })
);

export default router;
