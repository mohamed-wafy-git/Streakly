// A very small "too many attempts" limiter that remembers attempts in memory.
// LIMITATION: on Vercel every server instance has its own memory, so this slows down
// guessing but cannot fully stop it. Strong password hashing is the main protection.
const buckets = new Map();

export function isBlocked(key, max) {
  const b = buckets.get(key);
  if (!b || b.resetAt <= Date.now()) return false;
  return b.count >= max;
}

export function recordAttempt(key, windowMs) {
  const now = Date.now();
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
  }
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) buckets.set(key, { count: 1, resetAt: now + windowMs });
  else b.count++;
}

export function clearAttempts(key) {
  buckets.delete(key);
}
