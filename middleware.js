import { config } from "../config.js";
import { HttpError, route } from "../http.js";
import { withUser } from "../db.js";
import { COOKIE_NAME, clearSessionCookie, readSessionToken } from "./tokens.js";

// Blocks requests from anyone who is not logged in and sets req.userId.
export const requireAuth = route(async (req, res, next) => {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) throw new HttpError(401, "NOT_AUTHENTICATED", "Please log in.");
  try {
    req.userId = await readSessionToken(token);
  } catch {
    clearSessionCookie(res);
    throw new HttpError(401, "NOT_AUTHENTICATED", "Your session has expired. Please log in again.");
  }
  next();
});

// Use after requireAuth. The role is read fresh from the database on every request.
export const requireRole = (role) =>
  route(async (req, res, next) => {
    const { rows } = await withUser(req.userId, (c) =>
      c.query("SELECT role FROM public.users WHERE id = public.current_user_id()")
    );
    if (!rows[0]) {
      clearSessionCookie(res);
      throw new HttpError(401, "NOT_AUTHENTICATED", "Please log in.");
    }
    if (rows[0].role !== role) throw new HttpError(403, "FORBIDDEN", "You do not have permission to do that.");
    next();
  });

// Extra protection against requests sent from other websites: changes (POST, PATCH, PUT,
// DELETE) must come from one of our own addresses if the browser says where it came from.
export function checkOrigin(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const origin = req.get("origin");
  if (origin && !config.allowedOrigins.has(origin)) {
    return next(new HttpError(403, "BAD_ORIGIN", "This request is not allowed from this website."));
  }
  next();
}
