# Streakly

A to-do and streak app for busy students. Node.js + Express backend, your own login system
(no Supabase Auth), PostgreSQL on Supabase, front end in `public/`, deployed on Vercel.

## Folder map

```
api/index.js            Vercel entry point (exports the Express app)
server.js               Starts the app on your laptop
src/app.js              Builds the app: security headers, routes, error format
src/config.js           Reads environment variables
src/db.js               Database connection + withUser() (runs queries as one user)
src/validation.js       Rules for every request body (zod)
src/auth/               Password hashing, session cookie, role checks, rate limit
src/routes/             auth, tasks, groups, top3, progress (today/stats/history), admin, health
src/services/           Streak rules (streak.js), dates, shared SQL, Today builder
public/                 The front end: index.html, styles.css, app.js
db/migrations/          001_schema.sql, 002_auth.sql (already run in Supabase, kept for records)
tests/                  Unit tests for streak rules and validation
scripts/smoke-test.mjs  End-to-end check of a running server
```

## Run it on your laptop

1. Node.js 20.6 or newer.
2. In this folder:
   ```
   npm install express pg helmet cookie-parser zod jose @node-rs/argon2
   ```
3. Copy `.env.example` to `.env` and fill in the three secrets (see the comments in that file).
4. Start it: `npm run dev`, then open http://localhost:3000
5. Check it: `npm test` (no database needed), and with the server running, `npm run smoke`.

The smoke test creates two test accounts (`smoke-...@example.test`). Remove them afterwards in the
Supabase SQL editor with: `delete from public.users where email like 'smoke-%@example.test';`

## API (all under /api, JSON in and out)

Errors always look like `{ "error": { "code": "...", "message": "...", "fields": { ... } } }`.

| Method and path | What it does | Login needed |
|---|---|---|
| GET /health | Is the server alive | no |
| GET /health/db | Database check (admin only in production) | prod: admin |
| POST /auth/register | Create account, log in. Body: email, password, displayName?, timezone? | no |
| POST /auth/login | Log in. Body: email, password | no |
| POST /auth/logout | Log out | no |
| GET /auth/me | The logged-in user | yes |
| PATCH /auth/me | Change displayName / timezone | yes |
| POST /auth/change-password | Body: currentPassword, newPassword | yes |
| GET /tasks?status=&groupId= | List tasks (status: all/open/done, groupId: id or none) | yes |
| POST /tasks | Body: title, dueDate?, groupId? | yes |
| PATCH /tasks/:id | Any of: title, dueDate, groupId, completed | yes |
| DELETE /tasks/:id | Delete a task | yes |
| PUT /tasks/:id/block | Schedule on the calendar. Body: date, startMin, lengthMin | yes |
| DELETE /tasks/:id/block | Remove from the calendar | yes |
| GET /groups | Groups with progress | yes |
| POST /groups | Body: name, type (course or goal) | yes |
| DELETE /groups/:id | Delete a group (its tasks are kept) | yes |
| GET /top3?date= | Top 3 for a day (default today) | yes |
| POST /top3 | Body: taskId, date? (max 3 per day) | yes |
| DELETE /top3/:taskId | Remove from the Top 3 | yes |
| GET /today | Top 3, streak, week ribbon, counts (also records finished days) | yes |
| GET /stats | Streak, last 30 days, task counts, group progress | yes |
| GET /history?days=30 | One result per finished day | yes |
| GET /admin/check | Proves the admin role check works | admin |

In development only, `?asOf=YYYY-MM-DD` on /today, /stats, /history, /top3 pretends it is another
day so you can test the streak. It is ignored when `NODE_ENV=production`.

## How the Forgiving Streak works

A day counts when you picked at least 1 task for it and every picked task was done by the end of that
day. If a day is not completed and you have a streak, the weekly freeze (1 per Monday-to-Sunday week)
protects it. If the freeze is already used that week, the day is missed and the streak resets.
Finished days are recorded the next time you open the app (GET /today), so nothing has to run at midnight.

## Security summary

- Passwords: Argon2id. Hashes never leave the database functions and are never returned by the API.
- Sessions: signed token in an HttpOnly, SameSite=Lax cookie (Secure in production), 7 days.
- Database: connects as the limited `app_backend` role. Row Level Security plus `user_id` filters in
  every query mean users can only touch their own rows.
- All SQL uses parameters. All input is checked with zod before use.
- Origin check on every change request, no CORS headers, strict content-security policy, no-store caching on /api.
- Known limits: the login rate limiter is per server instance (weak on Vercel); tokens cannot be
  revoked before they expire; the database connection is encrypted but does not verify Supabase's certificate.

## Deploy on Vercel

1. Push this folder to GitHub (`.env` is ignored).
2. Import the repo in Vercel, Framework Preset **Other**.
3. Environment variables: `DATABASE_URL`, `JWT_SECRET`, `NODE_ENV=production`, `APP_ORIGIN` (your site address,
   e.g. https://streakly.vercel.app, no trailing slash; comma-separate extra addresses).
4. Deploy, then redeploy after changing any variable.
5. Test: open `/api/health`, then register in the app.

To create your first admin, run in the Supabase SQL editor:
`update public.users set role = 'admin' where email = 'you@example.com';`
