// SQL shared by several routes. Dates are cast to text so they stay "YYYY-MM-DD"
// (otherwise the pg driver turns them into JavaScript dates and shifts them by timezone).

export const TASK_COLUMNS = `
  id, title, due_date::text AS due_date, group_id, completed_at,
  block_date::text AS block_date, block_start_min, block_length_min, created_at`;

// The same columns when the tasks table is called "t" in a join.
export const TASK_COLUMNS_T = `
  t.id, t.title, t.due_date::text AS due_date, t.group_id, t.completed_at,
  t.block_date::text AS block_date, t.block_start_min, t.block_length_min, t.created_at`;

// Turns a database row into the JSON the front end receives.
export function taskDto(r) {
  return {
    id: r.id,
    title: r.title,
    dueDate: r.due_date,
    groupId: r.group_id,
    completed: r.completed_at !== null,
    completedAt: r.completed_at,
    block: r.block_date
      ? { date: r.block_date, startMin: r.block_start_min, lengthMin: r.block_length_min }
      : null,
    createdAt: r.created_at,
  };
}

export function publicUser(r) {
  return {
    id: r.id,
    email: r.email,
    displayName: r.display_name,
    timezone: r.timezone,
    role: r.role,
  };
}

// The logged-in user's own profile row.
export async function getProfile(client, userId) {
  const { rows } = await client.query(
    `SELECT id, email, display_name, timezone, role
     FROM public.users WHERE id = $1`,
    [userId]
  );
  return rows[0] || null;
}

export async function listGroups(client, userId) {
  const { rows } = await client.query(
    `SELECT g.id, g.name, g.type, g.created_at,
            count(t.id)::int AS total,
            count(t.completed_at)::int AS done
     FROM public.groups g
     LEFT JOIN public.tasks t ON t.group_id = g.id AND t.user_id = g.user_id
     WHERE g.user_id = $1
     GROUP BY g.id
     ORDER BY g.name`,
    [userId]
  );
  return rows.map(groupDto);
}

export function groupDto(r) {
  const total = r.total ?? 0;
  const done = r.done ?? 0;
  return {
    id: r.id,
    name: r.name,
    type: r.type,
    total,
    done,
    progress: total ? Math.round((done / total) * 100) : 0,
    createdAt: r.created_at,
  };
}
