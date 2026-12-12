// End-to-end check of the running API. Usage:
//   1) start the server:  npm run dev
//   2) in another window: npm run smoke
//
// It creates TWO throw-away accounts (smoke-...@example.test) in whatever database the
// server is connected to. Prefer running it against a development database. To remove the
// test accounts later, run this in the Supabase SQL editor:
//   delete from public.users where email like 'smoke-%@example.test';

const BASE = process.env.BASE_URL || "http://localhost:3000";
let passed = 0;
let failed = 0;

function check(name, condition, extra = "") {
  if (condition) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    console.log(`  FAIL  ${name} ${extra}`);
  }
}

// A tiny browser stand-in that remembers cookies.
function client() {
  const jar = {};
  return async function call(method, path, body) {
    const headers = { "Content-Type": "application/json" };
    const cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ");
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    for (const line of res.headers.getSetCookie?.() ?? []) {
      const [pair] = line.split(";");
      const [k, ...v] = pair.split("=");
      if (/Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(line)) delete jar[k];
      else jar[k] = v.join("=");
    }
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* not json */ }
    return { status: res.status, json, headers: res.headers };
  };
}

const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const weekStart = (iso) => addDays(iso, -((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7));

const stamp = Date.now();
const emailA = `smoke-a-${stamp}@example.test`;
const emailB = `smoke-b-${stamp}@example.test`;
const PASSWORD = "correct-horse-battery";

async function main() {
  const a = client();
  const b = client();
  const anon = client();

  console.log("\nHealth and security basics");
  let r = await anon("GET", "/api/health");
  check("health route responds", r.status === 200 && r.json.ok === true);
  r = await anon("GET", "/api/tasks");
  check("tasks require login (401)", r.status === 401 && r.json.error.code === "NOT_AUTHENTICATED");
  r = await anon("GET", "/api/nothing-here");
  check("unknown route gives a clean error", [401, 404].includes(r.status) && r.json?.error);

  console.log("\nRegistration and login");
  r = await a("POST", "/api/auth/register", { email: "not-an-email", password: PASSWORD });
  check("bad email is rejected (400)", r.status === 400 && r.json.error.code === "VALIDATION_ERROR");
  r = await a("POST", "/api/auth/register", { email: emailA, password: "short" });
  check("short password is rejected (400)", r.status === 400);
  r = await a("POST", "/api/auth/register", { email: emailA, password: PASSWORD, displayName: "Smoke A", timezone: "UTC" });
  check("register works (201)", r.status === 201 && r.json.user?.email === emailA, JSON.stringify(r.json));
  check("response has no password hash", !JSON.stringify(r.json).toLowerCase().includes("hash") && !("password" in (r.json.user || {})));
  check("new users are students", r.json.user?.role === "student");
  r = await anon("POST", "/api/auth/register", { email: emailA, password: PASSWORD });
  check("duplicate email is rejected (409)", r.status === 409 && r.json.error.code === "EMAIL_TAKEN");
  r = await a("GET", "/api/auth/me");
  check("me works after register", r.status === 200 && r.json.user?.email === emailA);
  r = await a("POST", "/api/auth/logout");
  check("logout works", r.status === 200);
  r = await a("GET", "/api/auth/me");
  check("me fails after logout (401)", r.status === 401);
  r = await a("POST", "/api/auth/login", { email: emailA, password: "wrong-password-1" });
  check("wrong password is rejected (401)", r.status === 401 && r.json.error.code === "INVALID_CREDENTIALS");
  r = await a("POST", "/api/auth/login", { email: `nobody-${stamp}@example.test`, password: PASSWORD });
  check("unknown email gives the same error", r.status === 401 && r.json.error.message === "Incorrect email or password.");
  r = await a("POST", "/api/auth/login", { email: emailA.toUpperCase(), password: PASSWORD });
  check("login works (email is case-insensitive)", r.status === 200 && r.json.user?.email === emailA);
  r = await a("PATCH", "/api/auth/me", { displayName: "Smoke Renamed" });
  check("profile update works", r.status === 200 && r.json.user.displayName === "Smoke Renamed");
  r = await a("GET", "/api/admin/check");
  check("students cannot use admin routes (403)", r.status === 403);

  console.log("\nGroups");
  r = await a("POST", "/api/groups", { name: "Calculus II", type: "course" });
  check("create group (201)", r.status === 201 && r.json.group?.progress === 0, JSON.stringify(r.json));
  const groupId = r.json.group?.id;
  r = await a("POST", "/api/groups", { name: "Calculus II", type: "course" });
  check("duplicate group name (409)", r.status === 409);
  r = await a("POST", "/api/groups", { name: "X", type: "hobby" });
  check("bad group type (400)", r.status === 400);

  console.log("\nTasks");
  const tomorrow = addDays(new Date().toISOString().slice(0, 10), 1);
  r = await a("POST", "/api/tasks", { title: "Problem set 6", dueDate: tomorrow, groupId });
  check("create task (201)", r.status === 201 && r.json.task?.groupId === groupId && r.json.task?.dueDate === tomorrow, JSON.stringify(r.json));
  const t1 = r.json.task?.id;
  r = await a("POST", "/api/tasks", { title: "Read chapter 7" });
  const t2 = r.json.task?.id;
  r = await a("POST", "/api/tasks", { title: "Email professor" });
  const t3 = r.json.task?.id;
  r = await a("POST", "/api/tasks", { title: "Fourth task" });
  const t4 = r.json.task?.id;
  r = await a("POST", "/api/tasks", { title: "" });
  check("empty title (400)", r.status === 400);
  r = await a("POST", "/api/tasks", { title: "x", groupId: "3f2b8c1e-9a44-4d6e-8b1a-2c7d5e9f0a11" });
  check("unknown group (400)", r.status === 400 && r.json.error.code === "INVALID_GROUP");
  r = await a("GET", "/api/tasks");
  check("list tasks", r.status === 200 && r.json.tasks.length === 4);
  r = await a("PATCH", "/api/tasks/" + t2, { title: "Read chapter 8", dueDate: tomorrow });
  check("edit task", r.status === 200 && r.json.task.title === "Read chapter 8");
  r = await a("GET", "/api/tasks?status=open&groupId=none");
  check("filter open and ungrouped", r.status === 200 && r.json.tasks.length === 3);
  r = await a("PATCH", "/api/tasks/not-a-uuid", { completed: true });
  check("bad id on patch (400)", r.status === 400);

  console.log("\nCalendar blocks");
  r = await a("PUT", `/api/tasks/${t1}/block`, { date: tomorrow, startMin: 540, lengthMin: 60 });
  check("schedule a block", r.status === 200 && r.json.task.block?.startMin === 540, JSON.stringify(r.json));
  r = await a("PUT", `/api/tasks/${t2}/block`, { date: tomorrow, startMin: 570, lengthMin: 60 });
  check("overlapping block is rejected (409)", r.status === 409 && r.json.error.code === "BLOCK_OVERLAP");
  r = await a("PUT", `/api/tasks/${t2}/block`, { date: tomorrow, startMin: 600, lengthMin: 60 });
  check("back-to-back block is allowed", r.status === 200);
  r = await a("PUT", `/api/tasks/${t2}/block`, { date: tomorrow, startMin: 1400, lengthMin: 100 });
  check("block past midnight is rejected (400)", r.status === 400);
  r = await a("DELETE", `/api/tasks/${t2}/block`);
  check("remove a block", r.status === 200 && r.json.task.block === null);

  console.log("\nTop 3");
  r = await a("GET", "/api/today");
  const today = r.json?.date;
  check("today responds with a date", r.status === 200 && /^\d{4}-\d{2}-\d{2}$/.test(today || ""), JSON.stringify(r.json));
  check("new user starts with streak 0", r.json?.streak?.current === 0 && r.json?.streak?.freezeAvailable === true);
  check("week ribbon has 7 days", r.json?.week?.length === 7);
  for (const id of [t1, t2, t3]) {
    r = await a("POST", "/api/top3", { taskId: id });
    check("add to Top 3", r.status === 201, JSON.stringify(r.json));
  }
  r = await a("POST", "/api/top3", { taskId: t4 });
  check("4th task is refused (409)", r.status === 409 && r.json.error.code === "TOP3_FULL");
  r = await a("POST", "/api/top3", { taskId: t1 });
  check("same task twice is refused (409)", r.status === 409);
  r = await a("DELETE", `/api/top3/${t3}`);
  check("remove from Top 3 (204)", r.status === 204);
  r = await a("POST", "/api/top3", { taskId: t3 });
  check("freed slot can be reused", r.status === 201 && r.json.position === 3);
  r = await a("GET", "/api/today");
  check("today shows 3 picks, not complete", r.json.top3.length === 3 && r.json.dayComplete === false);

  console.log("\nCompleting and progress");
  for (const id of [t1, t2, t3]) {
    r = await a("PATCH", "/api/tasks/" + id, { completed: true });
  }
  r = await a("GET", "/api/today");
  check("day is complete after finishing all 3", r.json.dayComplete === true && r.json.streak.current === 1, JSON.stringify(r.json.streak));
  r = await a("POST", "/api/top3", { taskId: t1 });
  check("completed task cannot join Top 3 (409)", r.status === 409);
  r = await a("GET", "/api/groups");
  const g = r.json.groups.find((x) => x.id === groupId);
  check("group progress is calculated", g && g.total === 1 && g.done === 1 && g.progress === 100, JSON.stringify(g));
  r = await a("GET", "/api/stats");
  check("stats respond", r.status === 200 && r.json.streak.current === 1 && r.json.tasks.done === 3, JSON.stringify(r.json));
  r = await a("GET", "/api/history?days=30");
  check("history responds", r.status === 200 && Array.isArray(r.json.history));

  console.log("\nForgiving streak (needs development mode: uses ?asOf=)");
  const probe = await a("GET", `/api/today?asOf=${addDays(today, 1)}`);
  if (probe.json?.date !== addDays(today, 1)) {
    console.log("  SKIP  the server ignores ?asOf= (production mode), skipping the streak simulation");
  } else {
    check("day 2: yesterday was recorded as completed, streak continues", probe.json.week[5].status === "completed" && probe.json.streak.current === 1, JSON.stringify(probe.json.streak));
    const d3 = await a("GET", `/api/today?asOf=${addDays(today, 2)}`);
    check("day 3: an empty day used the weekly freeze, streak survives", d3.json.week[5].status === "frozen" && d3.json.streak.current === 1, JSON.stringify(d3.json.week));
    const d4 = await a("GET", `/api/today?asOf=${addDays(today, 3)}`);
    const sameWeek = weekStart(addDays(today, 1)) === weekStart(addDays(today, 2));
    check(sameWeek ? "day 4: a second empty day in the same week resets the streak" : "day 4: a new week gives a fresh freeze",
      sameWeek ? d4.json.week[5].status === "missed" && d4.json.streak.current === 0 : d4.json.week[5].status === "frozen",
      JSON.stringify(d4.json.week));
    r = await a("GET", `/api/history?days=10&asOf=${addDays(today, 3)}`);
    check("history lists the recorded days", r.json.history.length >= 3, JSON.stringify(r.json));
  }

  console.log("\nData isolation between users");
  r = await b("POST", "/api/auth/register", { email: emailB, password: PASSWORD });
  check("second user registers", r.status === 201);
  r = await b("GET", "/api/tasks");
  check("second user sees none of the first user's tasks", r.status === 200 && r.json.tasks.length === 0);
  r = await b("GET", "/api/groups");
  check("second user sees none of the first user's groups", r.status === 200 && r.json.groups.length === 0);
  r = await b("PATCH", "/api/tasks/" + t1, { title: "hacked" });
  check("cannot edit another user's task (404)", r.status === 404);
  r = await b("DELETE", "/api/tasks/" + t1);
  check("cannot delete another user's task (404)", r.status === 404);
  r = await b("DELETE", "/api/groups/" + groupId);
  check("cannot delete another user's group (404)", r.status === 404);
  r = await b("POST", "/api/top3", { taskId: t4 });
  check("cannot pick another user's task for Top 3 (404)", r.status === 404);
  r = await b("POST", "/api/tasks", { title: "sneaky", groupId });
  check("cannot put a task in another user's group (400)", r.status === 400);
  r = await a("GET", "/api/tasks");
  check("first user's data is untouched", r.json.tasks.find((t) => t.id === t1)?.title === "Problem set 6");

  console.log("\nOther protections");
  const evil = await fetch(BASE + "/api/tasks", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: "https://evil.example" },
    body: JSON.stringify({ title: "cross-site" }),
  });
  check("requests from other websites are refused (403)", evil.status === 403);
  const bad = await fetch(BASE + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{not json" });
  check("broken JSON gives 400", bad.status === 400);
  r = await a("DELETE", "/api/groups/" + groupId);
  check("delete group (204)", r.status === 204);
  r = await a("GET", "/api/tasks");
  check("tasks survive group deletion", r.json.tasks.length === 4 && r.json.tasks.find((t) => t.id === t1).groupId === null);
  r = await a("POST", "/api/auth/change-password", { currentPassword: "wrong-password-1", newPassword: "another-long-password" });
  check("change password needs the right current password (401)", r.status === 401);
  r = await a("POST", "/api/auth/change-password", { currentPassword: PASSWORD, newPassword: "another-long-password" });
  check("change password works", r.status === 200);
  r = await anon("POST", "/api/auth/login", { email: emailA, password: "another-long-password" });
  check("login works with the new password", r.status === 200);
  r = await a("DELETE", "/api/tasks/" + t4);
  check("delete task (204)", r.status === 204);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error("\nThe smoke test could not finish:", err.message);
  console.error("Is the server running at", BASE, "?");
  process.exit(1);
});
