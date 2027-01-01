import {
  XP_CAP, RANKS, rankFor, initDb, getSession, hashPassword, randomHex, sha256,
} from "./core.js";

const SESSION_DAYS = 14;
const MAX_PHOTO_BYTES = 900 * 1024;
const SETUPS = ["rise", "drop", "rise_reverse", "drop_reverse", "breakout", "breakdown", "watch"];
const TRADE_STATUSES = ["watching", "triggered", "hit", "invalid"];
const STUDENT_STATUSES = ["pending", "active", "suspended"];
const TRADE_COLUMNS = `id, ticker, setup, target, then_target, watch_date, description, status, show_photo,
  photo IS NOT NULL AS has_photo, created_at`;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const fail = (status, message) => { throw new HttpError(status, message); };
const json = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store", ...headers } });

const text = (value, max, label, required = true) => {
  const s = typeof value === "string" ? value.trim() : "";
  if (required && !s) fail(400, `${label} is required.`);
  if (s.length > max) fail(400, `${label} is too long (max ${max}).`);
  return s;
};
const password = (value) => {
  if (typeof value !== "string" || value.length < 8 || value.length > 200) {
    fail(400, "Password must be at least 8 characters.");
  }
  return value;
};

async function throttle(db, key, limit) {
  const since = Date.now() - 15 * 60 * 1000;
  await db.prepare("DELETE FROM throttle WHERE at < ?").bind(since).run();
  const { n } = await db.prepare("SELECT COUNT(*) AS n FROM throttle WHERE key = ?").bind(key).first();
  if (n >= limit) fail(429, "Too many attempts. Wait 15 minutes and try again.");
  await db.prepare("INSERT INTO throttle (key, at) VALUES (?, ?)").bind(key, Date.now()).run();
}

function cookie(request, value, maxAge) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `guild_session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

async function startSession(env, request, userId, masterKey) {
  const token = randomHex(32);
  await env.DB.prepare("DELETE FROM sessions WHERE expires < ?").bind(Date.now()).run();
  await env.DB.prepare("INSERT INTO sessions (token_hash, user_id, master_key, expires) VALUES (?, ?, ?, ?)")
    .bind(await sha256(token), userId, masterKey, Date.now() + SESSION_DAYS * 86400000).run();
  return cookie(request, token, SESSION_DAYS * 86400);
}

const isMasterName = (env, name) => name.toLowerCase() === (env.MASTER_USERNAME || "Master").toLowerCase();

async function createStudent(env, body, status) {
  const username = text(body.username, 100, "Username");
  const name = text(body.name, 60, "Name");
  const pass = password(body.password);
  if (isMasterName(env, username)) fail(409, "That username is taken.");
  const salt = randomHex(16);
  const res = await env.DB.prepare(
    "INSERT OR IGNORE INTO users (username, name, pass_hash, salt, status, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).bind(username, name, await hashPassword(pass, salt), salt, status, Date.now()).run();
  if (!res.meta.changes) fail(409, "That username is taken.");
}

function summarize(rows) {
  const trials = rows.map((r) => ({ ...r, earned: Math.round((r.xp * r.correct) / r.total) }));
  const xp = Math.min(XP_CAP, trials.reduce((sum, r) => sum + r.earned, 0));
  return { xp, rank: rankFor(xp), trials };
}

const RESULT_ROWS = `SELECT r.user_id, r.quiz_id, r.correct, r.total, r.attempts, r.last_at, q.title, q.xp
  FROM results r JOIN quizzes q ON q.id = r.quiz_id`;

async function progress(db, userId) {
  const { results } = await db.prepare(`${RESULT_ROWS} WHERE r.user_id = ? ORDER BY r.last_at DESC`)
    .bind(userId).all();
  return summarize(results);
}

function parseQuiz(body) {
  const xp = Number(body.xp);
  if (!Number.isInteger(xp) || xp < 0 || xp > XP_CAP) fail(400, `XP must be a whole number from 0 to ${XP_CAP}.`);
  if (!Array.isArray(body.questions) || !body.questions.length || body.questions.length > 50) {
    fail(400, "Add between 1 and 50 questions.");
  }
  const questions = body.questions.map((item, i) => {
    const label = `Question ${i + 1}`;
    const options = Array.isArray(item?.options) ? item.options.map((o) => text(o, 300, `${label} option`)) : [];
    if (options.length < 2 || options.length > 6) fail(400, `${label} needs 2 to 6 options.`);
    if (!Number.isInteger(item.answer) || !options[item.answer]) fail(400, `${label} needs a correct answer.`);
    return { q: text(item.q, 500, label), options, answer: item.answer, why: text(item.why, 500, "Explanation", false) };
  });
  return [
    text(body.title, 100, "Title"),
    text(body.subtitle, 100, "Subtitle", false),
    xp,
    JSON.stringify(questions),
    body.published === false ? 0 : 1,
  ];
}

// The photo arrives as a data URL already resized by the dashboard.
function decodePhoto(dataUrl) {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || "");
  if (!match) fail(400, "Photo must be a JPG, PNG or WebP image.");
  if (match[2].length > MAX_PHOTO_BYTES * 1.4) fail(413, "Photo is too large.");
  const bytes = Uint8Array.from(atob(match[2]), (c) => c.charCodeAt(0));
  if (bytes.length > MAX_PHOTO_BYTES) fail(413, "Photo is too large.");
  return { type: match[1], bytes };
}

function parseTrade(body) {
  const price = (value, label) => {
    if (value === "" || value === null || value === undefined) return null;
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) fail(400, `${label} must be a positive number.`);
    return n;
  };
  if (!SETUPS.includes(body.setup)) fail(400, "Pick what you expect the stock to do.");
  const reverses = body.setup.endsWith("_reverse");
  const target = price(body.target, "Target price");
  const thenTarget = reverses ? price(body.then_target, "Reversal target") : null;
  if (body.setup !== "watch" && target === null) fail(400, "Target price is required.");
  const date = new Date(`${body.watch_date}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== body.watch_date) {
    fail(400, "Pick the trading date.");
  }
  return [
    text(body.ticker, 12, "Ticker").toUpperCase(),
    body.setup,
    target,
    thenTarget,
    body.watch_date,
    text(body.description, 3000, "Description"),
  ];
}

const routes = [];
const route = (method, pattern, access, handler) =>
  routes.push({ method, regex: new RegExp(`^${pattern.replace(/:id/g, "(\\d+)")}$`), access, handler });

route("GET", "health", "public", async ({ env }) => json({ ok: true, database: true, master: !!env.MASTER_PASSWORD }));

route("POST", "signup", "public", async ({ env, request, body }) => {
  await throttle(env.DB, `signup:${request.headers.get("CF-Connecting-IP")}`, 5);
  await createStudent(env, body, "pending");
  return json({ success: true }, 201);
});

route("POST", "login", "public", async ({ env, request, body }) => {
  const username = text(body.username, 100, "Username");
  const pass = typeof body.password === "string" ? body.password.slice(0, 200) : "";
  const key = `login:${request.headers.get("CF-Connecting-IP")}:${username.toLowerCase()}`;
  await throttle(env.DB, key, 8);
  const success = async (userId, masterKey, role) => {
    await env.DB.prepare("DELETE FROM throttle WHERE key = ?").bind(key).run();
    return json({ success: true, role }, 200, { "Set-Cookie": await startSession(env, request, userId, masterKey) });
  };

  if (isMasterName(env, username)) {
    if (!env.MASTER_PASSWORD || await sha256(pass) !== await sha256(env.MASTER_PASSWORD)) {
      fail(401, "Invalid username or password.");
    }
    return success(null, await sha256(env.MASTER_PASSWORD), "master");
  }

  const user = await env.DB.prepare("SELECT * FROM users WHERE username = ?").bind(username).first();
  if (!user || await hashPassword(pass, user.salt) !== user.pass_hash) fail(401, "Invalid username or password.");
  if (user.status === "pending") fail(403, "Your entry is awaiting the Guild Master's approval.");
  if (user.status !== "active") fail(403, "Your membership is suspended. Contact the Guild Master.");
  return success(user.id, null, "student");
});

route("POST", "logout", "public", async ({ env, request, session }) => {
  if (session) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(session.tokenHash).run();
  return json({ success: true }, 200, { "Set-Cookie": cookie(request, "", 0) });
});

route("GET", "me", "member", async ({ env, session }) => {
  const base = { name: session.name, master: session.master, cap: XP_CAP, ranks: RANKS };
  return json(session.master ? base : { ...base, ...await progress(env.DB, session.id) });
});

route("GET", "quizzes", "member", async ({ env, session }) => {
  const { results } = await env.DB.prepare(
    `SELECT q.id, q.title, q.subtitle, q.xp, q.questions, r.correct, r.total, r.attempts
     FROM quizzes q LEFT JOIN results r ON r.quiz_id = q.id AND r.user_id = ?
     WHERE q.published = 1 ORDER BY q.id`,
  ).bind(session.id ?? 0).all();
  // Answers never leave the server before a trial is submitted.
  return json(results.map((q) => ({
    ...q,
    questions: JSON.parse(q.questions).map(({ q: question, options }) => ({ q: question, options })),
  })));
});

route("POST", "quizzes/:id/submit", "member", async ({ env, session, params, body }) => {
  const quiz = await env.DB.prepare("SELECT * FROM quizzes WHERE id = ? AND published = 1").bind(params[0]).first();
  if (!quiz) fail(404, "That trial no longer exists.");
  const questions = JSON.parse(quiz.questions);
  if (!Array.isArray(body.answers) || body.answers.length !== questions.length) fail(400, "Answer every question.");
  const review = questions.map((q, i) => ({ correct: body.answers[i] === q.answer, answer: q.answer, why: q.why }));
  const correct = review.filter((r) => r.correct).length;
  if (session.master) return json({ correct, total: questions.length, review });

  const before = (await progress(env.DB, session.id)).xp;
  // Only the best score counts, so a retake can never lower XP.
  const better = "excluded.correct * results.total >= results.correct * excluded.total";
  await env.DB.prepare(
    `INSERT INTO results (user_id, quiz_id, correct, total, attempts, last_at) VALUES (?, ?, ?, ?, 1, ?)
     ON CONFLICT (user_id, quiz_id) DO UPDATE SET
       correct = CASE WHEN ${better} THEN excluded.correct ELSE results.correct END,
       total = CASE WHEN ${better} THEN excluded.total ELSE results.total END,
       attempts = results.attempts + 1, last_at = excluded.last_at`,
  ).bind(session.id, quiz.id, correct, questions.length, Date.now()).run();
  const { xp, rank } = await progress(env.DB, session.id);
  return json({ correct, total: questions.length, review, xp, rank, gained: xp - before });
});

route("GET", "trades", "member", async ({ env, session }) => {
  const { results } = await env.DB.prepare(
    `SELECT ${TRADE_COLUMNS} FROM trades ORDER BY watch_date DESC, id DESC LIMIT 100`,
  ).all();
  return json(results.map((t) => (session.master || t.show_photo ? t : { ...t, has_photo: 0 })));
});

route("GET", "trades/:id/photo", "member", async ({ env, session, params }) => {
  const row = await env.DB.prepare("SELECT photo, photo_type, show_photo FROM trades WHERE id = ?")
    .bind(params[0]).first();
  if (!row?.photo || (!row.show_photo && !session.master)) fail(404, "No photo.");
  return new Response(new Uint8Array(row.photo), {
    headers: { "Content-Type": row.photo_type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
});

route("POST", "admin/trades", "master", async ({ env, body }) => {
  const fields = parseTrade(body);
  const photo = body.photo ? decodePhoto(body.photo) : null;
  const res = await env.DB.prepare(
    `INSERT INTO trades (ticker, setup, target, then_target, watch_date, description, show_photo, photo, photo_type, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(...fields, photo && body.show_photo ? 1 : 0, photo?.bytes ?? null, photo?.type ?? null, Date.now()).run();
  return json({ id: res.meta.last_row_id }, 201);
});

route("PUT", "admin/trades/:id", "master", async ({ env, params, body }) => {
  const fields = parseTrade(body);
  const photo = body.photo ? decodePhoto(body.photo) : null;
  if (!TRADE_STATUSES.includes(body.status)) fail(400, "Unknown status.");
  const res = await env.DB.prepare(
    `UPDATE trades SET ticker = ?, setup = ?, target = ?, then_target = ?, watch_date = ?, description = ?,
       status = ?, show_photo = ?, photo = COALESCE(?, photo), photo_type = COALESCE(?, photo_type) WHERE id = ?`,
  ).bind(...fields, body.status, body.show_photo ? 1 : 0, photo?.bytes ?? null, photo?.type ?? null, params[0]).run();
  if (!res.meta.changes) fail(404, "Trade not found.");
  return json({ success: true });
});

route("DELETE", "admin/trades/:id", "master", async ({ env, params }) => {
  await env.DB.prepare("DELETE FROM trades WHERE id = ?").bind(params[0]).run();
  return json({ success: true });
});

route("GET", "admin/students", "master", async ({ env }) => {
  const [users, results] = await env.DB.batch([
    env.DB.prepare("SELECT id, username, name, status, created_at, last_seen FROM users ORDER BY created_at DESC"),
    env.DB.prepare(`${RESULT_ROWS} ORDER BY r.last_at DESC`),
  ]);
  return json(users.results.map((user) => ({
    ...user,
    ...summarize(results.results.filter((r) => r.user_id === user.id)),
  })));
});

route("POST", "admin/students", "master", async ({ env, body }) => {
  await createStudent(env, body, "active");
  return json({ success: true }, 201);
});

route("PUT", "admin/students/:id", "master", async ({ env, params, body }) => {
  const changes = [];
  if (body.status !== undefined) {
    if (!STUDENT_STATUSES.includes(body.status)) fail(400, "Unknown status.");
    changes.push(env.DB.prepare("UPDATE users SET status = ? WHERE id = ?").bind(body.status, params[0]));
  }
  if (body.password !== undefined) {
    const salt = randomHex(16);
    changes.push(env.DB.prepare("UPDATE users SET pass_hash = ?, salt = ? WHERE id = ?")
      .bind(await hashPassword(password(body.password), salt), salt, params[0]));
  }
  if (!changes.length) fail(400, "Nothing to change.");
  if (body.password !== undefined || body.status !== "active") {
    changes.push(env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(params[0]));
  }
  await env.DB.batch(changes);
  return json({ success: true });
});

route("DELETE", "admin/students/:id", "master", async ({ env, params }) => {
  await env.DB.batch(["DELETE FROM sessions WHERE user_id = ?", "DELETE FROM results WHERE user_id = ?",
    "DELETE FROM users WHERE id = ?"].map((sql) => env.DB.prepare(sql).bind(params[0])));
  return json({ success: true });
});

route("GET", "admin/quizzes", "master", async ({ env }) => {
  const { results } = await env.DB.prepare("SELECT * FROM quizzes ORDER BY id").all();
  return json(results.map((q) => ({ ...q, questions: JSON.parse(q.questions) })));
});

route("POST", "admin/quizzes", "master", async ({ env, body }) => {
  const res = await env.DB.prepare("INSERT INTO quizzes (title, subtitle, xp, questions, published) VALUES (?, ?, ?, ?, ?)")
    .bind(...parseQuiz(body)).run();
  return json({ id: res.meta.last_row_id }, 201);
});

route("PUT", "admin/quizzes/:id", "master", async ({ env, params, body }) => {
  const res = await env.DB.prepare("UPDATE quizzes SET title = ?, subtitle = ?, xp = ?, questions = ?, published = ? WHERE id = ?")
    .bind(...parseQuiz(body), params[0]).run();
  if (!res.meta.changes) fail(404, "Quiz not found.");
  return json({ success: true });
});

route("DELETE", "admin/quizzes/:id", "master", async ({ env, params }) => {
  await env.DB.batch(["DELETE FROM results WHERE quiz_id = ?", "DELETE FROM quizzes WHERE id = ?"]
    .map((sql) => env.DB.prepare(sql).bind(params[0])));
  return json({ success: true });
});

export async function handleApi(request, env) {
  try {
    const url = new URL(request.url);
    const path = url.pathname.replace(/^\/api\//, "").replace(/\/$/, "");
    let match;
    const found = routes.find((r) => r.method === request.method && (match = r.regex.exec(path)));
    if (!found) fail(404, "Not found.");
    if (!env.DB) fail(503, "The database is not connected yet (add the D1 binding named DB).");
    await initDb(env.DB);

    let body = {};
    if (request.method !== "GET") {
      // Blocks cross-site requests from using a signed-in member's cookie.
      const origin = request.headers.get("Origin");
      if (origin && origin !== url.origin) fail(403, "Cross-site request blocked.");
      if (request.method !== "DELETE") {
        if (!request.headers.get("Content-Type")?.startsWith("application/json")) fail(415, "JSON required.");
        body = await request.json().catch(() => fail(400, "Invalid JSON."));
        if (!body || typeof body !== "object") fail(400, "Invalid JSON.");
      }
    }

    const session = await getSession(request, env);
    if (found.access !== "public" && !session) fail(401, "Please sign in.");
    if (found.access === "master" && !session.master) fail(403, "Guild Master only.");
    return await found.handler({ env, request, session, body, params: match.slice(1) });
  } catch (err) {
    if (err instanceof HttpError) return json({ error: err.message }, err.status);
    console.error(err);
    return json({ error: "Something went wrong in the Guild." }, 500);
  }
}
