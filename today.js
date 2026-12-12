// Builds the "Today" screen data and records finished days in daily_log.
import { HttpError } from "../http.js";
import { isProduction } from "../config.js";
import { addDays, isRealDate, todayIn } from "./dates.js";
import { closeDays, countStreak, freezeAvailable, longestStreak, weekRibbon } from "./streak.js";
import { TASK_COLUMNS_T, taskDto } from "./queries.js";

// "Today" in the user's own timezone. While developing (never in production) you can add
// ?asOf=YYYY-MM-DD to pretend it is another day and test the streak.
export function resolveToday(timezone, req) {
  const asOf = req.query?.asOf;
  if (!isProduction && asOf) {
    if (!isRealDate(asOf)) throw new HttpError(400, "VALIDATION_ERROR", "asOf: Use a real date in YYYY-MM-DD format.");
    return asOf;
  }
  return todayIn(timezone);
}

async function loadLogs(client, userId, sinceDate) {
  const { rows } = await client.query(
    `SELECT log_date::text AS date, status
     FROM public.daily_log
     WHERE user_id = $1 AND log_date >= $2::date
     ORDER BY log_date`,
    [userId, sinceDate]
  );
  return rows;
}

// Saves a result for every finished day that has no record yet.
// Runs whenever the user opens the app, so nothing needs to run at midnight.
export async function closePastDays(client, { userId, timezone, today }) {
  const yesterday = addDays(today, -1);
  const floor = addDays(today, -366);

  const last = await client.query(
    `SELECT max(log_date)::text AS d FROM public.daily_log WHERE user_id = $1`,
    [userId]
  );
  let start;
  if (last.rows[0].d) {
    start = addDays(last.rows[0].d, 1);
  } else {
    // Nothing recorded yet: start on the first day the user ever planned.
    const first = await client.query(
      `SELECT min(plan_date)::text AS d FROM public.daily_top3 WHERE user_id = $1`,
      [userId]
    );
    if (!first.rows[0].d) return;
    start = first.rows[0].d;
  }
  if (start < floor) start = floor;
  if (start > yesterday) return;

  const days = [];
  for (let d = start; d <= yesterday; d = addDays(d, 1)) days.push(d);

  // For each past day: how many tasks were picked, and how many were done by the end of that day.
  const picked = await client.query(
    `SELECT p.plan_date::text AS date,
            count(*)::int AS picks,
            count(*) FILTER (
              WHERE t.completed_at IS NOT NULL
                AND (t.completed_at AT TIME ZONE $4)::date <= p.plan_date
            )::int AS done
     FROM public.daily_top3 p
     JOIN public.tasks t ON t.id = p.task_id AND t.user_id = p.user_id
     WHERE p.user_id = $1 AND p.plan_date BETWEEN $2::date AND $3::date
     GROUP BY p.plan_date`,
    [userId, start, yesterday, timezone]
  );
  const byDate = new Map(picked.rows.map((r) => [r.date, r]));
  const wasCompleted = (date) => {
    const r = byDate.get(date);
    return Boolean(r && r.picks > 0 && r.done === r.picks);
  };

  const existingLogs = await loadLogs(client, userId, addDays(start, -14));
  const rows = closeDays({ existingLogs, days, wasCompleted });
  if (rows.length === 0) return;

  await client.query(
    `INSERT INTO public.daily_log (user_id, log_date, status)
     SELECT $1::uuid, d, s FROM unnest($2::date[], $3::text[]) AS t(d, s)
     ON CONFLICT (user_id, log_date) DO NOTHING`,
    [userId, rows.map((r) => r.date), rows.map((r) => r.status)]
  );
}

// Everything the Today screen needs, in one response.
export async function buildToday(client, { userId, profile, today }) {
  const top = await client.query(
    `SELECT p.position, ${TASK_COLUMNS_T}
     FROM public.daily_top3 p
     JOIN public.tasks t ON t.id = p.task_id AND t.user_id = p.user_id
     WHERE p.user_id = $1 AND p.plan_date = $2::date
     ORDER BY p.position`,
    [userId, today]
  );
  const top3 = top.rows.map((r) => ({ position: r.position, task: taskDto(r) }));
  const dayComplete = top3.length > 0 && top3.every((x) => x.task.completed);

  const logs = await loadLogs(client, userId, addDays(today, -400));
  const stats = await client.query(
    `SELECT count(*) FILTER (WHERE completed_at IS NULL)::int AS open,
            count(*) FILTER (WHERE completed_at IS NULL AND due_date < $2::date)::int AS overdue,
            count(*) FILTER (WHERE completed_at IS NULL AND due_date BETWEEN $2::date AND $2::date + 6)::int AS due_next_7
     FROM public.tasks WHERE user_id = $1`,
    [userId, today]
  );
  const s = stats.rows[0];

  return {
    date: today,
    timezone: profile.timezone,
    top3,
    dayComplete,
    streak: {
      current: countStreak({ logs, today, todayCompleted: dayComplete }),
      freezeAvailable: freezeAvailable({ logs, today }),
    },
    week: weekRibbon({ logs, today, todayCompleted: dayComplete }),
    stats: { open: s.open, dueNext7: s.due_next_7, overdue: s.overdue },
  };
}

// Longer-term numbers for the progress screen.
export async function buildStats(client, { userId, today, groups }) {
  const logs = await loadLogs(client, userId, addDays(today, -400));
  const last30Start = addDays(today, -30);
  const last30 = logs.filter((l) => l.date >= last30Start);
  const tasks = await client.query(
    `SELECT count(*) FILTER (WHERE completed_at IS NULL)::int AS open,
            count(*) FILTER (WHERE completed_at IS NOT NULL)::int AS done,
            count(*) FILTER (WHERE completed_at IS NULL AND due_date < $2::date)::int AS overdue,
            count(*) FILTER (WHERE completed_at IS NULL AND due_date BETWEEN $2::date AND $2::date + 6)::int AS due_next_7
     FROM public.tasks WHERE user_id = $1`,
    [userId, today]
  );
  const t = tasks.rows[0];
  const top = await client.query(
    `SELECT t.completed_at IS NOT NULL AS done
     FROM public.daily_top3 p
     JOIN public.tasks t ON t.id = p.task_id AND t.user_id = p.user_id
     WHERE p.user_id = $1 AND p.plan_date = $2::date`,
    [userId, today]
  );
  const todayCompleted = top.rows.length > 0 && top.rows.every((r) => r.done);
  const current = countStreak({ logs, today, todayCompleted });
  return {
    date: today,
    streak: {
      current,
      longest: Math.max(longestStreak(logs), current),
      freezeAvailable: freezeAvailable({ logs, today }),
    },
    last30Days: {
      completed: last30.filter((l) => l.status === "completed").length,
      frozen: last30.filter((l) => l.status === "frozen").length,
      missed: last30.filter((l) => l.status === "missed").length,
    },
    tasks: { open: t.open, done: t.done, overdue: t.overdue, dueNext7: t.due_next_7 },
    groups,
  };
}

export async function buildHistory(client, { userId, today, days }) {
  const since = addDays(today, -days);
  return loadLogs(client, userId, since);
}
