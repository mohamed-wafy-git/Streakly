import { test } from "node:test";
import assert from "node:assert/strict";
import { closeDays, countStreak, longestStreak, freezeAvailable, weekRibbon } from "../src/services/streak.js";
import { addDays, weekStart, todayIn, diffDays, isRealDate, isValidTimezone } from "../src/services/dates.js";

// 2026-11-23 is a Monday.
const MON = "2026-11-23";
const range = (from, n) => Array.from({ length: n }, (_, i) => addDays(from, i));

test("dates: week starts on Monday", () => {
  assert.equal(weekStart("2026-11-23"), "2026-11-23");
  assert.equal(weekStart("2026-11-29"), "2026-11-23"); // Sunday
  assert.equal(weekStart("2026-11-30"), "2026-11-30");
  assert.equal(diffDays("2026-11-25", "2026-11-23"), 2);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});

test("dates: timezone and validation", () => {
  assert.equal(todayIn("Africa/Cairo", new Date("2026-11-25T22:30:00Z")), "2026-11-26"); // UTC+2
  assert.equal(todayIn("UTC", new Date("2026-11-25T22:30:00Z")), "2026-11-25");
  assert.ok(isValidTimezone("Africa/Cairo"));
  assert.ok(!isValidTimezone("Mars/Base"));
  assert.ok(isRealDate("2026-02-28"));
  assert.ok(!isRealDate("2026-02-30"));
  assert.ok(!isRealDate("26-1-1"));
});

test("completed days are recorded as completed", () => {
  const rows = closeDays({ existingLogs: [], days: range(MON, 3), wasCompleted: () => true });
  assert.deepEqual(rows.map((r) => r.status), ["completed", "completed", "completed"]);
});

test("a missed day with a live streak uses the weekly freeze", () => {
  const logs = [{ date: addDays(MON, -1), status: "completed" }];
  const rows = closeDays({ existingLogs: logs, days: [MON], wasCompleted: () => false });
  assert.deepEqual(rows, [{ date: MON, status: "frozen" }]);
});

test("second missed day in the same week resets (missed)", () => {
  const logs = [{ date: addDays(MON, -1), status: "completed" }];
  const rows = closeDays({ existingLogs: logs, days: range(MON, 2), wasCompleted: () => false });
  assert.deepEqual(rows.map((r) => r.status), ["frozen", "missed"]);
});

test("freeze comes back in a new week", () => {
  const logs = [
    { date: addDays(MON, -2), status: "completed" },
    { date: addDays(MON, -1), status: "frozen" },
  ];
  const rows = closeDays({ existingLogs: logs, days: [MON], wasCompleted: () => false });
  assert.deepEqual(rows, [{ date: MON, status: "frozen" }]);
});

test("no streak to protect means missed, not frozen", () => {
  const rows = closeDays({ existingLogs: [], days: range(MON, 2), wasCompleted: () => false });
  assert.deepEqual(rows.map((r) => r.status), ["missed", "missed"]);
});

test("after a missed day the streak is dead, so the next miss is missed too", () => {
  const rows = closeDays({
    existingLogs: [{ date: addDays(MON, -1), status: "completed" }],
    days: range(MON, 3),
    wasCompleted: (d) => d === addDays(MON, 2),
  });
  assert.deepEqual(rows.map((r) => r.status), ["frozen", "missed", "completed"]);
});

test("already recorded days are never changed or returned", () => {
  const logs = [{ date: MON, status: "missed" }];
  const rows = closeDays({ existingLogs: logs, days: range(MON, 2), wasCompleted: () => true });
  assert.deepEqual(rows, [{ date: addDays(MON, 1), status: "completed" }]);
});

test("countStreak: frozen days keep it alive, missed days stop it", () => {
  const logs = [
    { date: "2026-11-18", status: "completed" },
    { date: "2026-11-19", status: "completed" },
    { date: "2026-11-20", status: "frozen" },
    { date: "2026-11-21", status: "completed" },
    { date: "2026-11-22", status: "completed" },
  ];
  assert.equal(countStreak({ logs, today: "2026-11-23", todayCompleted: false }), 4);
  assert.equal(countStreak({ logs, today: "2026-11-23", todayCompleted: true }), 5);
  logs.push({ date: "2026-11-17", status: "missed" });
  assert.equal(countStreak({ logs, today: "2026-11-23", todayCompleted: false }), 4);
  assert.equal(countStreak({ logs: [], today: "2026-11-23", todayCompleted: false }), 0);
});

test("longestStreak and freezeAvailable and weekRibbon", () => {
  const logs = [
    { date: "2026-11-16", status: "completed" },
    { date: "2026-11-17", status: "completed" },
    { date: "2026-11-18", status: "missed" },
    { date: "2026-11-19", status: "completed" },
    { date: "2026-11-20", status: "frozen" },
    { date: "2026-11-21", status: "completed" },
    { date: "2026-11-22", status: "completed" },
  ];
  assert.equal(longestStreak(logs), 3);
  assert.equal(freezeAvailable({ logs, today: "2026-11-23" }), true); // freeze was last week
  assert.equal(freezeAvailable({ logs, today: "2026-11-21" }), false); // same week as 11-20
  const ribbon = weekRibbon({ logs, today: "2026-11-23", todayCompleted: false });
  assert.equal(ribbon.length, 7);
  assert.equal(ribbon[6].status, "pending");
  assert.equal(ribbon[0].status, "completed"); // 11-17
  assert.equal(ribbon[1].status, "missed"); // 11-18
  assert.equal(ribbon[5].date, "2026-11-22");
  const empty = weekRibbon({ logs: [], today: "2026-11-23", todayCompleted: true });
  assert.equal(empty[0].status, "none");
  assert.equal(empty[6].status, "completed");
});
