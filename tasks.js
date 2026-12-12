import { Router } from "express";
import { withUser } from "../db.js";
import { HttpError, route } from "../http.js";
import { blockSchema, idSchema, parse, taskCreateSchema, taskListQuery, taskPatchSchema } from "../validation.js";
import { TASK_COLUMNS, taskDto } from "../services/queries.js";

const router = Router();

const notFound = () => new HttpError(404, "NOT_FOUND", "Task not found.");
const badGroup = () => new HttpError(400, "INVALID_GROUP", "That group does not exist.", { groupId: "That group does not exist." });

// GET /api/tasks?status=all|open|done&groupId=<uuid>|none
router.get(
  "/",
  route(async (req, res) => {
    const q = parse(taskListQuery, req.query);
    const params = [req.userId];
    const where = ["user_id = $1"];
    if (q.status === "open") where.push("completed_at IS NULL");
    if (q.status === "done") where.push("completed_at IS NOT NULL");
    if (q.groupId === "none") where.push("group_id IS NULL");
    else if (q.groupId) {
      params.push(q.groupId);
      where.push(`group_id = $${params.length}`);
    }
    const rows = await withUser(req.userId, async (c) => {
      const r = await c.query(
        `SELECT ${TASK_COLUMNS} FROM public.tasks
         WHERE ${where.join(" AND ")}
         ORDER BY (completed_at IS NOT NULL), due_date NULLS LAST, created_at`,
        params
      );
      return r.rows;
    });
    res.json({ tasks: rows.map(taskDto) });
  })
);

// POST /api/tasks  { title, dueDate?, groupId? }
router.post(
  "/",
  route(async (req, res) => {
    const b = parse(taskCreateSchema, req.body);
    let row;
    try {
      row = await withUser(req.userId, async (c) => {
        const r = await c.query(
          `INSERT INTO public.tasks (user_id, title, due_date, group_id)
           VALUES ($1, $2, $3, $4) RETURNING ${TASK_COLUMNS}`,
          [req.userId, b.title, b.dueDate ?? null, b.groupId ?? null]
        );
        return r.rows[0];
      });
    } catch (err) {
      if (err.code === "23503") throw badGroup();
      throw err;
    }
    res.status(201).json({ task: taskDto(row) });
  })
);

// PATCH /api/tasks/:id  { title?, dueDate?, groupId?, completed? }
router.patch(
  "/:id",
  route(async (req, res) => {
    const id = parse(idSchema, req.params).id;
    const b = parse(taskPatchSchema, req.body);
    const params = [req.userId, id];
    const sets = [];
    const add = (column, value) => {
      params.push(value);
      sets.push(`${column} = $${params.length}`);
    };
    if ("title" in b) add("title", b.title);
    if ("dueDate" in b) add("due_date", b.dueDate);
    if ("groupId" in b) add("group_id", b.groupId);
    if ("completed" in b) sets.push(b.completed ? "completed_at = COALESCE(completed_at, now())" : "completed_at = NULL");

    let row;
    try {
      row = await withUser(req.userId, async (c) => {
        const r = await c.query(
          `UPDATE public.tasks SET ${sets.join(", ")}
           WHERE id = $2 AND user_id = $1 RETURNING ${TASK_COLUMNS}`,
          params
        );
        return r.rows[0];
      });
    } catch (err) {
      if (err.code === "23503") throw badGroup();
      throw err;
    }
    if (!row) throw notFound();
    res.json({ task: taskDto(row) });
  })
);

// DELETE /api/tasks/:id
router.delete(
  "/:id",
  route(async (req, res) => {
    const id = parse(idSchema, req.params).id;
    const count = await withUser(req.userId, async (c) => {
      const r = await c.query("DELETE FROM public.tasks WHERE id = $2 AND user_id = $1", [req.userId, id]);
      return r.rowCount;
    });
    if (!count) throw notFound();
    res.status(204).end();
  })
);

// PUT /api/tasks/:id/block  { date, startMin, lengthMin }   (put a task on the calendar)
router.put(
  "/:id/block",
  route(async (req, res) => {
    const id = parse(idSchema, req.params).id;
    const b = parse(blockSchema, req.body);
    const row = await withUser(req.userId, async (c) => {
      const clash = await c.query(
        `SELECT 1 FROM public.tasks
         WHERE user_id = $1 AND id <> $2 AND block_date = $3::date
           AND block_start_min < ($4::int + $5::int)
           AND $4::int < (block_start_min + block_length_min)
         LIMIT 1`,
        [req.userId, id, b.date, b.startMin, b.lengthMin]
      );
      if (clash.rowCount) {
        throw new HttpError(409, "BLOCK_OVERLAP", "That time overlaps another block.");
      }
      const r = await c.query(
        `UPDATE public.tasks
         SET block_date = $3, block_start_min = $4, block_length_min = $5
         WHERE id = $2 AND user_id = $1 RETURNING ${TASK_COLUMNS}`,
        [req.userId, id, b.date, b.startMin, b.lengthMin]
      );
      return r.rows[0];
    });
    if (!row) throw notFound();
    res.json({ task: taskDto(row) });
  })
);

// DELETE /api/tasks/:id/block   (take a task off the calendar)
router.delete(
  "/:id/block",
  route(async (req, res) => {
    const id = parse(idSchema, req.params).id;
    const row = await withUser(req.userId, async (c) => {
      const r = await c.query(
        `UPDATE public.tasks
         SET block_date = NULL, block_start_min = NULL, block_length_min = NULL
         WHERE id = $2 AND user_id = $1 RETURNING ${TASK_COLUMNS}`,
        [req.userId, id]
      );
      return r.rows[0];
    });
    if (!row) throw notFound();
    res.json({ task: taskDto(row) });
  })
);

export default router;
