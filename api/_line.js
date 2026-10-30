// 公式LINE（Messaging API）との連携。ミツカルの予約システム「マルミ」の api/_line.js を院ごと（2院）に直したもの
//   env（院ごとに別のアカウント）:
//     192 長泉三島院 … LINE_TOKEN_RECOVERY_MISHIMA / LINE_SECRET_RECOVERY_MISHIMA
//     193 裾野長泉院 … LINE_TOKEN_RECOVERY_SUSONO  / LINE_SECRET_RECOVERY_SUSONO
//     TOKEN = チャネルアクセストークン（プロフィール取得・友だち一覧・送信）、SECRET = Channel secret（Webhook の署名検証）
//   保存（Redis。キーは必ず recovery:line: で始める）:
//     recovery:line:users:{clinic}          ハッシュ userId → { name, lastAt, lastText, followed, ... }  LINE の表示名と最後の文
//     recovery:line:links:{clinic}          ハッシュ userId → [{ id, name, code }]   結んだお客様（名前とカルテ番号も持つ＝一覧で Threease を読まない）
//     recovery:line:sent:{clinic}           ハッシュ customerId → [{ at, kind, userId, head }]  管理画面から送った記録（新しい順・20件）
//     recovery:line:msgs:{clinic}:{userId}  リスト  やり取り（受信は Webhook、送信は管理画面から送った分だけ。100件・180日）
//   Redis が無いローカル確認では .local-line-{clinic}.json に読み書きする（git に入らない）
import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { cleanEnv, getRedis } from './_store.js';

const ENV = {
  '192': { token: 'LINE_TOKEN_RECOVERY_MISHIMA', secret: 'LINE_SECRET_RECOVERY_MISHIMA' },
  '193': { token: 'LINE_TOKEN_RECOVERY_SUSONO', secret: 'LINE_SECRET_RECOVERY_SUSONO' },
};
export const USER_ID_RE = /^U[0-9a-f]{32}$/;

export function lineConfig(clinic) {
  const e = ENV[String(clinic)];
  if (!e) return { token: '', secret: '' };
  return { token: cleanEnv(process.env[e.token]), secret: cleanEnv(process.env[e.secret]) };
}
// 画面に出す設定の状態（値は返さない）
export function lineStatus(clinic) {
  const c = lineConfig(clinic);
  const e = ENV[String(clinic)] || {};
  return { token: !!c.token, secret: !!c.secret, tokenEnv: e.token || '', secretEnv: e.secret || '' };
}

// Webhook の署名検証（X-Line-Signature = base64(HMAC-SHA256(channel secret, 本文)))
export function verifyLineSignature(clinic, rawBody, signature) {
  const { secret } = lineConfig(clinic);
  if (!secret || !signature) return false;
  const expected = createHmac('sha256', secret).update(rawBody).digest('base64');
  const a = Buffer.from(String(signature)), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function fetchLineProfile(clinic, userId) {
  const { token } = lineConfig(clinic);
  if (!token) return null;
  const res = await fetch(`https://api.line.me/v2/bot/profile/${encodeURIComponent(userId)}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) return null;
  const j = await res.json();
  return { name: j.displayName || '' };
}

// 友だち全員の userId（認証済み／プレミアムアカウントのみ。未認証は 403）
export async function fetchFollowerIds(clinic) {
  const { token } = lineConfig(clinic);
  const userIds = [];
  let start = '';
  for (let i = 0; i < 50; i++) {
    const url = `https://api.line.me/v2/bot/followers/ids?limit=1000${start ? `&start=${encodeURIComponent(start)}` : ''}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return { ok: false, status: res.status, userIds };
    const j = await res.json();
    userIds.push(...(j.userIds || []));
    if (!j.next) break;
    start = j.next;
  }
  return { ok: true, status: 200, userIds };
}

export async function pushLineText(clinic, userId, text) {
  const { token } = lineConfig(clinic);
  const res = await fetch('https://api.line.me/v2/bot/message/push', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ to: userId, messages: [{ type: 'text', text }] }),
  });
  if (!res.ok) {
    let detail = '';
    try { const j = await res.json(); detail = String(j.message || '').slice(0, 80); } catch { /* 無視 */ }
    const e = new Error(`LINE 送信に失敗しました (HTTP ${res.status}${detail ? `: ${detail}` : ''})`);
    e.code = 'line_push_failed';
    throw e;
  }
}

// ---- 保存 ----
const K = {
  users: (c) => `recovery:line:users:${c}`,
  links: (c) => `recovery:line:links:${c}`,
  sent: (c) => `recovery:line:sent:${c}`,
  msgs: (c, u) => `recovery:line:msgs:${c}:${u}`,
};
const parse = (v) => { if (v == null) return null; if (typeof v === 'object') return v; try { return JSON.parse(v); } catch { return null; } };

const useLocalFile = () => !getRedis() && !process.env.VERCEL;
function redisOrThrow() {
  const r = getRedis();
  if (!r) { const e = new Error('storage_unconfigured'); e.code = 'storage_unconfigured'; throw e; }
  return r;
}
const localFile = (clinic) => new URL(`../.local-line-${clinic}.json`, import.meta.url);
async function readLocal(clinic) {
  try { const j = JSON.parse(await readFile(localFile(clinic), 'utf8')); return { users: j.users || {}, links: j.links || {}, sent: j.sent || {}, msgs: j.msgs || {} }; }
  catch { return { users: {}, links: {}, sent: {}, msgs: {} }; }
}
async function writeLocal(clinic, data) { await writeFile(localFile(clinic), JSON.stringify(data, null, 2)); }

export async function getLineUser(clinic, userId) {
  if (useLocalFile()) return (await readLocal(clinic)).users[userId] || null;
  return parse(await redisOrThrow().hget(K.users(clinic), userId));
}
export async function upsertLineUser(clinic, userId, patch) {
  const cur = (await getLineUser(clinic, userId)) || {};
  const next = { ...cur, ...patch };
  if (useLocalFile()) { const d = await readLocal(clinic); d.users[userId] = next; await writeLocal(clinic, d); return next; }
  await redisOrThrow().hset(K.users(clinic), { [userId]: JSON.stringify(next) });
  return next;
}
// 友だちの取り込み用: 何人分もまとめて書く（Redis への往復を減らす）
export async function putLineUsers(clinic, map) {
  const entries = Object.entries(map);
  if (!entries.length) return;
  if (useLocalFile()) { const d = await readLocal(clinic); Object.assign(d.users, map); await writeLocal(clinic, d); return; }
  const redis = redisOrThrow();
  for (let i = 0; i < entries.length; i += 200) {
    await redis.hset(K.users(clinic), Object.fromEntries(entries.slice(i, i + 200).map(([k, v]) => [k, JSON.stringify(v)])));
  }
}
export async function listLineUsers(clinic) {
  let entries;
  if (useLocalFile()) entries = Object.entries((await readLocal(clinic)).users);
  else entries = Object.entries((await redisOrThrow().hgetall(K.users(clinic))) || {}).map(([k, v]) => [k, parse(v)]);
  return entries.filter(([, v]) => v).map(([userId, v]) => ({ userId, ...v }));
}

// 保存形式をそろえる（重複・不正な ID を落とす）
function normalizeCustomers(list) {
  const out = [];
  for (const x of list || []) {
    const c = typeof x === 'object' && x ? x : { id: x };
    const id = Number(c.id);
    if (!Number.isFinite(id) || id <= 0 || out.some((o) => o.id === id)) continue;
    out.push({ id, name: String(c.name || '').slice(0, 60), code: String(c.code || '').slice(0, 12) });
  }
  return out;
}
export async function setLinks(clinic, userId, customers) {
  const list = normalizeCustomers(customers);
  if (useLocalFile()) {
    const d = await readLocal(clinic);
    if (list.length) d.links[userId] = list; else delete d.links[userId];
    await writeLocal(clinic, d);
    return list;
  }
  const redis = redisOrThrow();
  if (list.length) await redis.hset(K.links(clinic), { [userId]: JSON.stringify(list) });
  else await redis.hdel(K.links(clinic), userId);
  return list;
}
export async function listLinks(clinic) {
  const raw = useLocalFile() ? (await readLocal(clinic)).links : ((await redisOrThrow().hgetall(K.links(clinic))) || {});
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, normalizeCustomers(parse(v) || [])]));
}
// お客様 ID → 結んである LINE の userId 一覧
export async function findUserIdsByCustomer(clinic, customerId) {
  const all = await listLinks(clinic);
  return Object.entries(all).filter(([, cs]) => cs.some((c) => c.id === Number(customerId))).map(([userId]) => userId);
}

// 送った記録: customerId → [{ at, kind, userId, head }]（新しい順・20件）
export async function addSentLog(clinic, customerId, entry) {
  const key = String(customerId);
  if (useLocalFile()) {
    const d = await readLocal(clinic);
    d.sent[key] = [entry, ...(d.sent[key] || [])].slice(0, 20);
    await writeLocal(clinic, d);
    return d.sent[key];
  }
  const redis = redisOrThrow();
  const cur = parse(await redis.hget(K.sent(clinic), key)) || [];
  const next = [entry, ...cur].slice(0, 20);
  await redis.hset(K.sent(clinic), { [key]: JSON.stringify(next) });
  return next;
}
export async function listSentLog(clinic) {
  const raw = useLocalFile() ? (await readLocal(clinic)).sent : ((await redisOrThrow().hgetall(K.sent(clinic))) || {});
  return Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, parse(v) || []]));
}

// やり取り: userId → [{ at, dir: 'in'|'out', text, kind }]
const MSG_MAX = 100;
const MSG_TTL = 180 * 86400;
export async function addMessage(clinic, userId, entry) {
  const e = { at: entry.at || new Date().toISOString(), dir: entry.dir === 'out' ? 'out' : 'in', text: String(entry.text || '').slice(0, 2000), kind: String(entry.kind || '').slice(0, 30) };
  if (useLocalFile()) {
    const d = await readLocal(clinic);
    d.msgs[userId] = [e, ...(d.msgs[userId] || [])].slice(0, MSG_MAX);
    await writeLocal(clinic, d);
    return;
  }
  const redis = redisOrThrow();
  const key = K.msgs(clinic, userId);
  await redis.lpush(key, JSON.stringify(e));
  await redis.ltrim(key, 0, MSG_MAX - 1);
  await redis.expire(key, MSG_TTL);
}
export async function listMessages(clinic, userId) {
  const list = useLocalFile()
    ? ((await readLocal(clinic)).msgs[userId] || [])
    : (((await redisOrThrow().lrange(K.msgs(clinic, userId), 0, MSG_MAX - 1)) || []).map(parse).filter(Boolean));
  return [...list].reverse(); // 古い順（トーク画面と同じ並び）
}
