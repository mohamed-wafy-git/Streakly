import { Router } from "express";
import { query, withUser } from "../db.js";
import { HttpError, route } from "../http.js";
import { changePasswordSchema, loginSchema, parse, profilePatchSchema, registerSchema } from "../validation.js";
import { hashPassword, verifyPassword } from "../auth/passwords.js";
import { clearSessionCookie, createSessionToken, setSessionCookie } from "../auth/tokens.js";
import { requireAuth } from "../auth/middleware.js";
import { clearAttempts, isBlocked, recordAttempt } from "../auth/rateLimit.js";
import { getProfile, publicUser } from "../services/queries.js";

const router = Router();

const LOGIN_MAX = 10;
const LOGIN_WINDOW = 15 * 60 * 1000;
const REGISTER_MAX = 30;
const REGISTER_WINDOW = 60 * 60 * 1000;

// POST /api/auth/register  { email, password, displayName?, timezone? }
router.post(
  "/register",
  route(async (req, res) => {
    const ipKey = `register|${req.ip}`;
    if (isBlocked(ipKey, REGISTER_MAX)) {
      throw new HttpError(429, "TOO_MANY_ATTEMPTS", "Too many sign-up attempts. Please try again later.");
    }
    recordAttempt(ipKey, REGISTER_WINDOW);

    const body = parse(registerSchema, req.body);
    const passwordHash = await hashPassword(body.password);

    let id;
    try {
      const { rows } = await query("SELECT public.register_user($1, $2, $3, $4) AS id", [
        body.email,
        passwordHash,
        body.displayName || null,
        body.timezone || "UTC",
      ]);
      id = rows[0].id;
    } catch (err) {
      if (err.code === "23505") {
        throw new HttpError(409, "EMAIL_TAKEN", "An account with this email already exists.", {
          email: "An account with this email already exists.",
        });
      }
      throw err;
    }

    const user = await withUser(id, (c) => getProfile(c, id));
    setSessionCookie(res, await createSessionToken(id));
    res.status(201).json({ user: publicUser(user) });
  })
);

// POST /api/auth/login  { email, password }
router.post(
  "/login",
  route(async (req, res) => {
    const body = parse(loginSchema, req.body);
    const key = `login|${req.ip}|${body.email}`;
    if (isBlocked(key, LOGIN_MAX)) {
      res.set("Retry-After", "900");
      throw new HttpError(429, "TOO_MANY_ATTEMPTS", "Too many attempts. Please wait a few minutes and try again.");
    }

    const { rows } = await query("SELECT id, password_hash, role FROM public.get_login_user($1)", [body.email]);
    const found = rows[0];
    const ok = await verifyPassword(found ? found.password_hash : null, body.password);
    if (!found || !ok) {
      recordAttempt(key, LOGIN_WINDOW);
      throw new HttpError(401, "INVALID_CREDENTIALS", "Incorrect email or password.");
    }
    clearAttempts(key);

    const user = await withUser(found.id, (c) => getProfile(c, found.id));
    setSessionCookie(res, await createSessionToken(found.id));
    res.json({ user: publicUser(user) });
  })
);

// POST /api/auth/logout
router.post("/logout", (req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

// GET /api/auth/me
router.get(
  "/me",
  requireAuth,
  route(async (req, res) => {
    const user = await withUser(req.userId, (c) => getProfile(c, req.userId));
    if (!user) {
      clearSessionCookie(res);
      throw new HttpError(401, "NOT_AUTHENTICATED", "Please log in.");
    }
    res.json({ user: publicUser(user) });
  })
);

// PATCH /api/auth/me  { displayName?, timezone? }
router.patch(
  "/me",
  requireAuth,
  route(async (req, res) => {
    const body = parse(profilePatchSchema, req.body);
    const sets = [];
    const params = [req.userId];
    if ("displayName" in body) {
      params.push(body.displayName || null);
      sets.push(`display_name = $${params.length}`);
    }
    if ("timezone" in body) {
      params.push(body.timezone);
      sets.push(`timezone = $${params.length}`);
    }
    const user = await withUser(req.userId, async (c) => {
      await c.query(`UPDATE public.users SET ${sets.join(", ")} WHERE id = $1`, params);
      return getProfile(c, req.userId);
    });
    if (!user) throw new HttpError(404, "NOT_FOUND", "Account not found.");
    res.json({ user: publicUser(user) });
  })
);

// POST /api/auth/change-password  { currentPassword, newPassword }
router.post(
  "/change-password",
  requireAuth,
  route(async (req, res) => {
    const body = parse(changePasswordSchema, req.body);
    const profile = await withUser(req.userId, (c) => getProfile(c, req.userId));
    if (!profile) throw new HttpError(401, "NOT_AUTHENTICATED", "Please log in.");

    const key = `pw|${req.userId}`;
    if (isBlocked(key, LOGIN_MAX)) {
      throw new HttpError(429, "TOO_MANY_ATTEMPTS", "Too many attempts. Please wait a few minutes and try again.");
    }
    const { rows } = await query("SELECT password_hash FROM public.get_login_user($1)", [profile.email]);
    const ok = await verifyPassword(rows[0]?.password_hash ?? null, body.currentPassword);
    if (!ok) {
      recordAttempt(key, LOGIN_WINDOW);
      throw new HttpError(401, "INVALID_CREDENTIALS", "Your current password is not correct.");
    }
    clearAttempts(key);

    const newHash = await hashPassword(body.newPassword);
    await withUser(req.userId, (c) => c.query("SELECT public.change_password($1)", [newHash]));
    res.json({ ok: true });
  })
);

export default router;
