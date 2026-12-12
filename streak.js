// The Forgiving Streak rules, as pure functions (no database), so they are easy to test.
//
// A day is "completed" when at least one task was picked for it and every picked task was done.
// A day that is not completed uses the weekly freeze (1 per Monday-to-Sunday week) if the
// user has a streak to protect; otherwise it is "missed". Missed days reset the streak.
import { addDays, diffDays, weekStart } from "./dates.js";

// Decides the status of every unrecorded day in "days" (ascending dates).
// existingLogs: [{date, status}], wasCompleted(date) -> boolean.
// Returns only the NEW rows to save.
export function closeDays({ existingLogs, days, wasCompleted }) {
  const known = new Map(existingLogs.map((l) => [l.date, l.status]));

  // Is there a streak alive just before the first day we are closing?
  let alive = false;
  const before = existingLogs
    .filter((l) => l.date < days[0])
    .sort((a, b) => (a.date < b.date ? 1 : -1));
  for (const l of before) {
    if (l.status === "frozen") continue;
    alive = l.status === "completed";
    break;
  }

  const frozenThisWeek = (date) => {
    const wk = weekStart(date);
    for (const [d, s] of known) if (s === "frozen" && weekStart(d) === wk) return true;
    return false;
  };

  const rows = [];
  for (const date of days) {
    const existing = known.get(date);
    let status = existing;
    if (!existing) {
      if (wasCompleted(date)) status = "completed";
      else if (alive && !frozenThisWeek(date)) status = "frozen";
      else status = "missed";
      known.set(date, status);
      rows.push({ date, status });
    }
    if (status === "completed") alive = true;
    else if (status === "missed") alive = false;
  }
  return rows;
}

// Current streak: completed days in a row ending today/yesterday. Frozen days keep it alive.
export function countStreak({ logs, today, todayCompleted }) {
  const m = new Map(logs.map((l) => [l.date, l.status]));
  let n = todayCompleted ? 1 : 0;
  for (let d = addDays(today, -1); ; d = addDays(d, -1)) {
    const s = m.get(d);
    if (s === "completed") n++;
    else if (s === "frozen") continue;
    else break;
  }
  return n;
}

export function longestStreak(logs) {
  const sorted = [...logs].sort((a, b) => (a.date < b.date ? -1 : 1));
  let run = 0;
  let best = 0;
  let prev = null;
  for (const l of sorted) {
    if (prev && diffDays(l.date, prev) > 1) run = 0;
    if (l.status === "completed") {
      run++;
      if (run > best) best = run;
    } else if (l.status === "missed") run = 0;
    prev = l.date;
  }
  return best;
}

export function freezeAvailable({ logs, today }) {
  const wk = weekStart(today);
  return !logs.some((l) => l.status === "frozen" && weekStart(l.date) === wk);
}

// The last 7 days (ending today) for the weekly ribbon.
export function weekRibbon({ logs, today, todayCompleted }) {
  const m = new Map(logs.map((l) => [l.date, l.status]));
  const out = [];
  for (let o = -6; o <= 0; o++) {
    const date = addDays(today, o);
    out.push({ date, status: o === 0 ? (todayCompleted ? "completed" : "pending") : m.get(date) || "none" });
  }
  return out;
}
