import { test } from "node:test";
import assert from "node:assert/strict";
import {
  registerSchema, loginSchema, taskCreateSchema, taskPatchSchema, blockSchema,
  groupCreateSchema, top3AddSchema, taskListQuery, historyQuery, idSchema, profilePatchSchema, parse,
} from "../src/validation.js";
import { HttpError } from "../src/http.js";

const UUID = "3f2b8c1e-9a44-4d6e-8b1a-2c7d5e9f0a11";
const fails = (schema, data, field) => {
  try { parse(schema, data); } catch (e) {
    assert.ok(e instanceof HttpError, "should be an HttpError");
    assert.equal(e.status, 400);
    if (field) assert.ok(e.fields[field], `expected an error on "${field}", got ${JSON.stringify(e.fields)}`);
    return;
  }
  assert.fail("expected validation to fail");
};

test("register: valid data is cleaned", () => {
  const r = parse(registerSchema, { email: "  Sara@Uni.EDU ", password: "longenough1", displayName: "  Sara  ", timezone: "Africa/Cairo", extra: "ignored" });
  assert.equal(r.email, "sara@uni.edu");
  assert.equal(r.displayName, "Sara");
  assert.equal(r.extra, undefined);
});

test("register: bad inputs are rejected with field messages", () => {
  fails(registerSchema, { email: "nope", password: "longenough1" }, "email");
  fails(registerSchema, { email: "a@b.co", password: "short" }, "password");
  fails(registerSchema, { email: "a@b.co", password: "x".repeat(200) }, "password");
  fails(registerSchema, { email: "a@b.co", password: "longenough1", timezone: "Mars/Base" }, "timezone");
  fails(registerSchema, {}, "email");
  fails(registerSchema, undefined);
});

test("login schema", () => {
  assert.equal(parse(loginSchema, { email: " A@B.co ", password: "x" }).email, "a@b.co");
  fails(loginSchema, { email: "", password: "x" }, "email");
  fails(loginSchema, { email: "a@b.co" }, "password");
});

test("tasks: create, patch, list query", () => {
  assert.deepEqual(parse(taskCreateSchema, { title: "  Finish lab report " }), { title: "Finish lab report" });
  const t = parse(taskCreateSchema, { title: "x", dueDate: "2026-12-01", groupId: UUID });
  assert.equal(t.dueDate, "2026-12-01");
  assert.equal(parse(taskCreateSchema, { title: "x", dueDate: null, groupId: null }).groupId, null);
  fails(taskCreateSchema, { title: "   " }, "title");
  fails(taskCreateSchema, { title: "x".repeat(201) }, "title");
  fails(taskCreateSchema, { title: "x", dueDate: "2026-02-30" }, "dueDate");
  fails(taskCreateSchema, { title: "x", groupId: "not-a-uuid" }, "groupId");

  assert.deepEqual(parse(taskPatchSchema, { completed: true }), { completed: true });
  assert.equal("title" in parse(taskPatchSchema, { dueDate: null }), false);
  fails(taskPatchSchema, {});
  fails(taskPatchSchema, { unknownField: 1 });
  fails(taskPatchSchema, { completed: "yes" }, "completed");

  assert.equal(parse(taskListQuery, { status: "open", groupId: "none" }).groupId, "none");
  fails(taskListQuery, { status: "weird" }, "status");
  fails(taskListQuery, { groupId: "12" }, "groupId");
});

test("block: ranges", () => {
  assert.deepEqual(parse(blockSchema, { date: "2026-12-01", startMin: 540, lengthMin: 60 }), { date: "2026-12-01", startMin: 540, lengthMin: 60 });
  fails(blockSchema, { date: "2026-12-01", startMin: 1400, lengthMin: 60 });
  fails(blockSchema, { date: "2026-12-01", startMin: -1, lengthMin: 60 }, "startMin");
  fails(blockSchema, { date: "2026-12-01", startMin: 60, lengthMin: 0 }, "lengthMin");
  fails(blockSchema, { date: "2026-12-01", startMin: 60.5, lengthMin: 30 }, "startMin");
  fails(blockSchema, { date: "2026-12-01", startMin: "60", lengthMin: 30 }, "startMin");
});

test("groups, top3, ids, history, profile", () => {
  assert.equal(parse(groupCreateSchema, { name: " Calc II ", type: "course" }).name, "Calc II");
  fails(groupCreateSchema, { name: "x", type: "hobby" }, "type");
  fails(groupCreateSchema, { name: "", type: "goal" }, "name");
  assert.equal(parse(top3AddSchema, { taskId: UUID }).taskId, UUID);
  fails(top3AddSchema, { taskId: "1" }, "taskId");
  assert.equal(parse(idSchema, { id: UUID }).id, UUID);
  fails(idSchema, { id: "' OR 1=1 --" }, "id");
  assert.equal(parse(historyQuery, { days: "30" }).days, 30);
  fails(historyQuery, { days: "9999" }, "days");
  assert.equal(parse(profilePatchSchema, { displayName: null }).displayName, null);
  fails(profilePatchSchema, {});
});
