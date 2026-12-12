import { Router } from "express";
import { withUser } from "../db.js";
import { HttpError, route } from "../http.js";
import { groupCreateSchema, idSchema, parse } from "../validation.js";
import { groupDto, listGroups } from "../services/queries.js";

const router = Router();

// GET /api/groups   (each group comes with its progress)
router.get(
  "/",
  route(async (req, res) => {
    const groups = await withUser(req.userId, (c) => listGroups(c, req.userId));
    res.json({ groups });
  })
);

// POST /api/groups  { name, type: "course" | "goal" }
router.post(
  "/",
  route(async (req, res) => {
    const b = parse(groupCreateSchema, req.body);
    let row;
    try {
      row = await withUser(req.userId, async (c) => {
        const r = await c.query(
          `INSERT INTO public.groups (user_id, name, type) VALUES ($1, $2, $3)
           RETURNING id, name, type, created_at`,
          [req.userId, b.name, b.type]
        );
        return r.rows[0];
      });
    } catch (err) {
      if (err.code === "23505") {
        throw new HttpError(409, "GROUP_EXISTS", "You already have a group with that name.", {
          name: "You already have a group with that name.",
        });
      }
      throw err;
    }
    res.status(201).json({ group: groupDto(row) });
  })
);

// DELETE /api/groups/:id   (its tasks are kept and simply lose their group)
router.delete(
  "/:id",
  route(async (req, res) => {
    const id = parse(idSchema, req.params).id;
    const count = await withUser(req.userId, async (c) => {
      const r = await c.query("DELETE FROM public.groups WHERE id = $2 AND user_id = $1", [req.userId, id]);
      return r.rowCount;
    });
    if (!count) throw new HttpError(404, "NOT_FOUND", "Group not found.");
    res.status(204).end();
  })
);

export default router;
