'use strict';

const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const express = require('express');
const { OAuth2Client } = require('google-auth-library');

const PORT = Number(process.env.PORT) || 3000;
const GOOGLE_CLIENT_ID = (process.env.GOOGLE_CLIENT_ID || '').trim();
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'games.db');
const COOKIE_SECURE = process.env.COOKIE_SECURE === '1';
const SESSION_DAYS = 30;
const GAMES = ['snake', 'blocks'];

// ---------- База данных ----------
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    email         TEXT UNIQUE,
    name          TEXT NOT NULL,
    password_hash TEXT,
    google_sub    TEXT UNIQUE,
    avatar_url    TEXT,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token      TEXT PRIMARY KEY,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS scores (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    game       TEXT NOT NULL,
    score      INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_scores_game ON scores(game, score DESC);
`);

// ---------- Пароли и сессии ----------
function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

function verifyPassword(password, stored) {
  if (!stored) return false;
  const [algo, saltHex, hashHex] = stored.split('$');
  if (algo !== 'scrypt') return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

function createSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = Date.now() + SESSION_DAYS * 24 * 3600 * 1000;
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, userId, expires);
  res.cookie('sid', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: COOKIE_SECURE,
    maxAge: SESSION_DAYS * 24 * 3600 * 1000,
  });
}

function parseCookies(header) {
  const out = {};
  (header || '').split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}

function publicUser(u) {
  return u && { id: u.id, name: u.name, email: u.email, avatarUrl: u.avatar_url, google: !!u.google_sub };
}

// ---------- Приложение ----------
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));

// Текущий пользователь по cookie
app.use((req, _res, next) => {
  const token = parseCookies(req.headers.cookie).sid;
  if (token) {
    const row = db.prepare(`
      SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token = ? AND s.expires_at > ?`).get(token, Date.now());
    if (row) { req.user = row; req.sessionToken = token; }
  }
  next();
});

function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Нужно войти' });
  next();
}

// Простейшее ограничение частоты для входа/регистрации
const attempts = new Map();
function rateLimit(req, res, next) {
  const key = req.ip;
  const now = Date.now();
  const list = (attempts.get(key) || []).filter((t) => now - t < 60_000);
  list.push(now);
  attempts.set(key, list);
  if (list.length > 20) return res.status(429).json({ error: 'Слишком много попыток, подождите минуту' });
  next();
}

app.get('/api/config', (_req, res) => {
  res.json({ googleClientId: GOOGLE_CLIENT_ID || null });
});

app.get('/api/me', (req, res) => {
  res.json({ user: publicUser(req.user) || null });
});

app.post('/api/register', rateLimit, (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  if (name.length < 2 || name.length > 40) return res.status(400).json({ error: 'Имя: от 2 до 40 символов' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Некорректный email' });
  if (password.length < 6) return res.status(400).json({ error: 'Пароль: минимум 6 символов' });
  const existing = db.prepare('SELECT id, password_hash FROM users WHERE email = ?').get(email);
  if (existing) {
    return res.status(409).json({
      error: existing.password_hash
        ? 'Этот email уже зарегистрирован'
        : 'Этот email уже привязан к входу через Google — войдите через Google',
    });
  }
  const info = db.prepare('INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?)')
    .run(email, name, hashPassword(password));
  createSession(res, Number(info.lastInsertRowid));
  res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid)) });
});

app.post('/api/login', rateLimit, (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Неверный email или пароль' });
  }
  createSession(res, user.id);
  res.json({ user: publicUser(user) });
});

const googleClient = GOOGLE_CLIENT_ID ? new OAuth2Client(GOOGLE_CLIENT_ID) : null;

app.post('/api/auth/google', rateLimit, async (req, res) => {
  if (!googleClient) return res.status(503).json({ error: 'Вход через Google не настроен на сервере' });
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: String(req.body?.credential || ''),
      audience: GOOGLE_CLIENT_ID,
    });
    const p = ticket.getPayload();
    if (!p?.sub) throw new Error('no sub');
    const email = p.email_verified ? String(p.email).toLowerCase() : null;
    const name = (p.name || p.given_name || (email ? email.split('@')[0] : 'Игрок')).slice(0, 40);

    let user = db.prepare('SELECT * FROM users WHERE google_sub = ?').get(p.sub);
    if (!user && email) {
      // Есть аккаунт с тем же подтверждённым email — привязываем Google к нему
      user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
      if (user) {
        db.prepare('UPDATE users SET google_sub = ?, avatar_url = COALESCE(avatar_url, ?) WHERE id = ?')
          .run(p.sub, p.picture || null, user.id);
      }
    }
    if (!user) {
      const info = db.prepare('INSERT INTO users (email, name, google_sub, avatar_url) VALUES (?, ?, ?, ?)')
        .run(email, name, p.sub, p.picture || null);
      user = { id: Number(info.lastInsertRowid) };
    }
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    createSession(res, user.id);
    res.json({ user: publicUser(user) });
  } catch (err) {
    console.warn('Google sign-in failed:', err.message);
    res.status(401).json({ error: 'Не удалось проверить вход через Google' });
  }
});

app.post('/api/logout', (req, res) => {
  if (req.sessionToken) db.prepare('DELETE FROM sessions WHERE token = ?').run(req.sessionToken);
  res.clearCookie('sid');
  res.json({ ok: true });
});

app.post('/api/scores', requireAuth, (req, res) => {
  const game = String(req.body?.game || '');
  const score = Number(req.body?.score);
  if (!GAMES.includes(game)) return res.status(400).json({ error: 'Неизвестная игра' });
  if (!Number.isInteger(score) || score < 0 || score > 10_000_000) {
    return res.status(400).json({ error: 'Некорректный счёт' });
  }
  const prev = db.prepare('SELECT MAX(score) AS best FROM scores WHERE user_id = ? AND game = ?')
    .get(req.user.id, game).best;
  if (score > 0) {
    db.prepare('INSERT INTO scores (user_id, game, score) VALUES (?, ?, ?)').run(req.user.id, game, score);
  }
  const best = Math.max(prev ?? 0, score);
  const rank = db.prepare(`
    SELECT COUNT(*) + 1 AS rank FROM (
      SELECT user_id, MAX(score) AS best FROM scores WHERE game = ? GROUP BY user_id
    ) WHERE best > ?`).get(game, best).rank;
  res.json({ best, isNewBest: score > (prev ?? 0) && score > 0, rank });
});

app.get('/api/leaderboard/:game', (req, res) => {
  const game = req.params.game;
  if (!GAMES.includes(game)) return res.status(404).json({ error: 'Неизвестная игра' });
  const rows = db.prepare(`
    SELECT u.id AS userId, u.name, u.avatar_url AS avatarUrl, MAX(s.score) AS score,
           MIN(s.created_at) AS firstAt
    FROM scores s JOIN users u ON u.id = s.user_id
    WHERE s.game = ?
    GROUP BY s.user_id
    ORDER BY score DESC, firstAt ASC
    LIMIT 10`).all(game);
  let me = null;
  if (req.user) {
    me = db.prepare('SELECT MAX(score) AS best, COUNT(*) AS games FROM scores WHERE user_id = ? AND game = ?')
      .get(req.user.id, game);
  }
  res.json({ game, top: rows, me });
});

app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.get('*', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

// Чистка просроченных сессий
setInterval(() => db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now()), 3600_000).unref();

app.listen(PORT, () => {
  console.log(`Игровой сайт запущен: http://localhost:${PORT}`);
  if (!GOOGLE_CLIENT_ID) console.log('GOOGLE_CLIENT_ID не задан — кнопка «Войти через Google» будет скрыта.');
});
