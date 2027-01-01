import { SEED_QUIZZES } from "./seed-quizzes.js";

export const XP_CAP = 200;
export const RANKS = [
  [0, "Initiate"],
  [25, "Squire"],
  [50, "Apprentice"],
  [80, "Journeyman"],
  [120, "Strategist"],
  [160, "Champion"],
  [200, "Dragonslayer"],
];
export const rankFor = (xp) => RANKS.filter(([min]) => xp >= min).pop()[1];

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL, pass_hash TEXT NOT NULL, salt TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
    created_at INTEGER NOT NULL, last_seen INTEGER)`,
  `CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER, master_key TEXT, expires INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS throttle (key TEXT NOT NULL, at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS quizzes (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, subtitle TEXT NOT NULL DEFAULT '',
    xp INTEGER NOT NULL, questions TEXT NOT NULL, published INTEGER NOT NULL DEFAULT 1)`,
  `CREATE TABLE IF NOT EXISTS results (user_id INTEGER NOT NULL, quiz_id INTEGER NOT NULL, correct INTEGER NOT NULL,
    total INTEGER NOT NULL, attempts INTEGER NOT NULL, last_at INTEGER NOT NULL, PRIMARY KEY (user_id, quiz_id))`,
  `CREATE TABLE IF NOT EXISTS trades (id INTEGER PRIMARY KEY AUTOINCREMENT, ticker TEXT NOT NULL, setup TEXT NOT NULL,
    target REAL, then_target REAL, watch_date TEXT NOT NULL, description TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'watching',
    show_photo INTEGER NOT NULL DEFAULT 0, photo BLOB, photo_type TEXT, created_at INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)`,
];

const ready = new WeakMap();

async function migrate(db) {
  await db.batch(SCHEMA.map((sql) => db.prepare(sql)));
  // Seed once only, so trials the Master deletes stay deleted.
  if (await db.prepare("SELECT value FROM meta WHERE key = 'seeded'").first()) return;
  const insert = db.prepare(
    `INSERT INTO quizzes (title, subtitle, xp, questions) SELECT ?1, ?2, ?3, ?4
     WHERE NOT EXISTS (SELECT 1 FROM quizzes WHERE title = ?1)`,
  );
  await db.batch([
    ...SEED_QUIZZES.map((q) => insert.bind(q.title, q.subtitle, q.xp, JSON.stringify(q.questions))),
    db.prepare("INSERT OR IGNORE INTO meta (key, value) VALUES ('seeded', '1')"),
  ]);
}

export function initDb(db) {
  if (!ready.has(db)) {
    ready.set(db, migrate(db).catch((err) => {
      ready.delete(db);
      throw err;
    }));
  }
  return ready.get(db);
}

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
export const randomHex = (bytes) => hex(crypto.getRandomValues(new Uint8Array(bytes)));
export const sha256 = async (text) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));

export async function hashPassword(password, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  // 100,000 is the highest iteration count Cloudflare Workers allows.
  return hex(await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 100000 }, key, 256));
}

export async function getSession(request, env) {
  const token = /(?:^|;\s*)guild_session=([a-f0-9]{64})/.exec(request.headers.get("Cookie") || "")?.[1];
  if (!token || !env.DB) return null;
  await initDb(env.DB);
  const tokenHash = await sha256(token);
  const row = await env.DB.prepare("SELECT * FROM sessions WHERE token_hash = ? AND expires > ?")
    .bind(tokenHash, Date.now()).first();
  if (!row) return null;
  if (row.master_key) {
    // Changing MASTER_PASSWORD signs out every old Master session.
    if (!env.MASTER_PASSWORD || row.master_key !== await sha256(env.MASTER_PASSWORD)) return null;
    return { tokenHash, master: true, name: "Guild Master" };
  }
  const user = await env.DB.prepare("SELECT id, username, name, status, last_seen FROM users WHERE id = ?")
    .bind(row.user_id).first();
  if (!user || user.status !== "active") return null;
  if (!user.last_seen || Date.now() - user.last_seen > 60000) {
    await env.DB.prepare("UPDATE users SET last_seen = ? WHERE id = ?").bind(Date.now(), user.id).run();
  }
  return { tokenHash, master: false, id: user.id, username: user.username, name: user.name };
}
