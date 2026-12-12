// Session tokens: a signed JWT stored in an HttpOnly cookie. The token only contains the
// user's id and an expiry date, so changing roles in the database takes effect immediately.
import { SignJWT, jwtVerify } from "jose";
import { config, isProduction } from "../config.js";

const key = new TextEncoder().encode(config.jwtSecret);

export const COOKIE_NAME = "streakly_session";
const SESSION_DAYS = 7;

const cookieOptions = {
  httpOnly: true, // JavaScript in the page cannot read it
  secure: isProduction, // HTTPS only in production
  sameSite: "lax", // not sent on cross-site POST requests
  path: "/",
};

export function createSessionToken(userId) {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DAYS}d`)
    .sign(key);
}

// Returns the user id, or throws if the token is invalid or expired.
export async function readSessionToken(token) {
  const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
  if (!payload.sub) throw new Error("Token has no subject");
  return payload.sub;
}

export function setSessionCookie(res, token) {
  res.cookie(COOKIE_NAME, token, { ...cookieOptions, maxAge: SESSION_DAYS * 24 * 60 * 60 * 1000 });
}

export function clearSessionCookie(res) {
  res.clearCookie(COOKIE_NAME, cookieOptions);
}
