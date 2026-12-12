import { Router } from "express";
import { requireRole } from "../auth/middleware.js";

const router = Router();

// GET /api/admin/check
// A placeholder that proves the admin role check works. Real admin features
// (if you ever add them) go behind the same requireRole("admin") line.
router.get("/check", requireRole("admin"), (req, res) => {
  res.json({ ok: true, role: "admin" });
});

export default router;
