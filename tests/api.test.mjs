import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { handleApi } from "../server/api.js";
import { SEED_QUIZZES } from "../server/seed-quizzes.js";

// Minimal stand-in for the parts of Cloudflare D1 the app uses.
function fakeD1() {
  const db = new DatabaseSync(":memory:");
  const statement = (sql, args = []) => ({
    bind: (...values) => statement(sql, values),
    run: async () => {
      const r = db.prepare(sql).run(...args);
      return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
    },
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
  });
  return {
    prepare: (sql) => statement(sql),
    batch: (list) => Promise.all(list.map((s) => s.all())),
  };
}

const env = { DB: fakeD1(), MASTER_PASSWORD: "test-master-password" };

async function call(path, { method = "GET", body, cookie, headers = {} } = {}) {
  const response = await handleApi(new Request(`https://guild.test/api/${path}`, {
    method,
    headers: { ...(body && { "Content-Type": "application/json" }), ...(cookie && { Cookie: cookie }), ...headers },
    body: body && JSON.stringify(body),
  }), env);
  const isJson = response.headers.get("Content-Type")?.includes("json");
  return {
    status: response.status,
    data: isJson ? await response.json() : new Uint8Array(await response.arrayBuffer()),
    cookie: response.headers.get("Set-Cookie")?.split(";")[0],
  };
}

const login = (username, password) => call("login", { method: "POST", body: { username, password } });
let master;
let student;
let studentId;

test("a new student waits for approval before signing in", async () => {
  const account = { name: "Ana", username: "ana", password: "password-123" };
  assert.equal((await call("signup", { method: "POST", body: account })).status, 201);
  assert.equal((await call("signup", { method: "POST", body: account })).status, 409);
  assert.equal((await call("signup", { method: "POST", body: { ...account, username: "master" } })).status, 409);
  assert.equal((await login("ana", "password-123")).status, 403);

  master = (await login("Master", env.MASTER_PASSWORD)).cookie;
  studentId = (await call("admin/students", { cookie: master })).data[0].id;
  await call(`admin/students/${studentId}`, { method: "PUT", cookie: master, body: { status: "active" } });
  student = (await login("ana", "password-123")).cookie;
  assert.ok(student);
});

test("students cannot reach Master routes and cross-site posts are blocked", async () => {
  assert.equal((await call("admin/students", { cookie: student })).status, 403);
  assert.equal((await call("admin/students")).status, 401);
  const res = await call("admin/trades", { method: "POST", cookie: master, body: {}, headers: { Origin: "https://evil.test" } });
  assert.equal(res.status, 403);
});

test("answers stay hidden, the best score counts and XP stops at 200", async () => {
  const quizzes = (await call("quizzes", { cookie: student })).data;
  assert.equal(quizzes.length, 8);
  assert.ok(!("answer" in quizzes[0].questions[0]));

  const submit = async (id, answers) =>
    (await call(`quizzes/${id}/submit`, { method: "POST", cookie: student, body: { answers } })).data;
  const key = (i) => SEED_QUIZZES[i].questions.map((q) => q.answer);

  assert.equal((await submit(quizzes[0].id, key(0))).xp, 25);
  assert.equal((await submit(quizzes[0].id, key(0).map(() => 99))).xp, 25);
  for (let i = 1; i < 8; i++) await submit(quizzes[i].id, key(i));
  assert.equal((await call("me", { cookie: student })).data.rank, "Dragonslayer");

  const extra = { title: "Bonus", xp: 100, questions: [{ q: "?", options: ["a", "b"], answer: 0 }] };
  const { data } = await call("admin/quizzes", { method: "POST", cookie: master, body: extra });
  assert.equal((await submit(data.id, [0])).xp, 200);
});

test("trade photos are only visible to students while switched on", async () => {
  const trade = {
    ticker: "spy", setup: "rise_reverse", target: 600, then_target: 590, watch_date: "2027-01-04",
    description: "Reject at 600", show_photo: false, photo: "data:image/jpeg;base64,/9j/4AAQ",
  };
  const { data } = await call("admin/trades", { method: "POST", cookie: master, body: trade });
  assert.equal((await call(`trades/${data.id}/photo`, { cookie: student })).status, 404);
  assert.equal((await call("trades", { cookie: student })).data[0].has_photo, 0);

  const on = { ...trade, photo: null, show_photo: true, status: "watching" };
  await call(`admin/trades/${data.id}`, { method: "PUT", cookie: master, body: on });
  const photo = await call(`trades/${data.id}/photo`, { cookie: student });
  assert.deepEqual([...photo.data.slice(0, 2)], [0xff, 0xd8]);
  assert.equal((await call(`trades/${data.id}/photo`)).status, 401);
});

test("suspending a student ends their session", async () => {
  await call(`admin/students/${studentId}`, { method: "PUT", cookie: master, body: { status: "suspended" } });
  assert.equal((await call("me", { cookie: student })).status, 401);
});
