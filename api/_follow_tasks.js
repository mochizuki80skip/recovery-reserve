// 公式LINE の友だち追加を Google のタスクに知らせる（2026-11-07 社長決定。写し元: mitsukaru-schedule の api/_follow_tasks.js）
//   スタッフが LINE のチャットで「未来店」タグを付けるための知らせ（タグは Messaging API では付けられないので、知らせだけ自動）
//   書き込み先: SNS自動投稿ツール（sns-auto-post）の本番 /api/tasks（Google タスクの「ミツカル接骨院」「リカバリー鍼灸院」のリスト）
//   形: 店ごと・日ごと（日本時間）に1件。題名「未来店タグ 11/7 ミツカル 2人」（頭の【事業】は /api/tasks が付ける）、メモに LINE の表示名を1行ずつ
//       同じ日に追加があれば人数を増やしてメモに足す。翌日は新しいタスク。開いたままにする（チェックは人が付ける）。AI の印は付けない
//       その日のタスクがチェック済み・削除済みのあとに追加があれば、同じ日の新しいタスクにする（タグを付け終えた人と混ぜない）
//   数えるのは新しい友だちだけ: follow.isUnblocked が true（ブロック解除）は呼び出し側で除く。同じ日の同じ userId は1回だけ（LINE の再送も同じ）
//   リカバリーは三島・裾野とも「リカバリー鍼灸院」のリストに入るので、題名の店（三島／裾野）で見分ける
//   env: TASKS_ADMIN_PASSWORD（sns-auto-post の管理パスワード）。無ければこのサイトの ADMIN_PASSWORD を使う（同じ値なら入れなくてよい）
//        TASKS_API_URL（試験用。既定は sns-auto-post の本番）
//   保存（Redis。無いローカルではメモリ）: recovery:follow_task:{院 192|193}:{日}（{ taskId, names }）・…:users（その日の userId）・recovery:follow_task:last（最後の結果。名前は入れない）
//   LINE には何も送らない
import { cleanEnv, getRedis } from './_store.js';

const PREFIX = 'recovery:follow_task'; // キーは recovery: で始める（ミツカルと同じ Redis）
const KEEP_SEC = 3 * 86400;
const DEFAULT_URL = 'https://sns-auto-post-virid.vercel.app/api/tasks';

const mem = (globalThis.__followTaskMem ||= new Map());
const db = {
  async addMember(key, v) {
    const r = getRedis();
    if (r) { const n = await r.sadd(key, v); await r.expire(key, KEEP_SEC); return n === 1; }
    const s = mem.get(key) || new Set(); mem.set(key, s);
    if (s.has(v)) return false; s.add(v); return true;
  },
  async removeMember(key, v) { const r = getRedis(); if (r) await r.srem(key, v); else mem.get(key)?.delete(v); },
  async get(key) { const r = getRedis(); if (r) { const v = await r.get(key); return v && typeof v === 'object' ? v : null; } return mem.get(key) || null; },
  async set(key, v) { const r = getRedis(); if (r) await r.set(key, v, { ex: KEEP_SEC }); else mem.set(key, v); },
  async lock(key) { const r = getRedis(); if (r) return (await r.set(key, '1', { nx: true, ex: 30 })) === 'OK'; if (mem.has(key)) return false; mem.set(key, 1); return true; },
  async unlock(key) { const r = getRedis(); if (r) await r.del(key); else mem.delete(key); },
};

function tasksApi(method, query = '', body) {
  const pw = cleanEnv(process.env.TASKS_ADMIN_PASSWORD) || cleanEnv(process.env.ADMIN_PASSWORD);
  if (!pw) return Promise.reject(new Error('TASKS_ADMIN_PASSWORD が未設定です'));
  const base = cleanEnv(process.env.TASKS_API_URL) || DEFAULT_URL;
  return fetch(`${base}${query}`, {
    method,
    headers: { 'x-admin-password': pw, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  }).then(async (res) => {
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`tasks ${res.status} ${j.error || ''}`.trim());
    return j;
  });
}

// 日本時間の日付（YYYY-MM-DD）
export function jstDate(ms) { return new Date(Number(ms || Date.now()) + 9 * 3600e3).toISOString().slice(0, 10); }
export function followTaskTitle(date, label, n) {
  const [, m, d] = date.split('-').map(Number);
  return `未来店タグ ${m}/${d} ${label} ${n}人`;
}

async function withLock(key, fn) {
  let got = false;
  for (let i = 0; i < 20 && !got; i++) {
    got = await db.lock(key);
    if (!got) await new Promise((r) => setTimeout(r, 500));
  }
  // 10秒待っても空かなければそのまま進む（知らせを落とすより、まれに2件に分かれるほうがよい）
  try { return await fn(); } finally { if (got) await db.unlock(key); }
}

// items: [{ userId, name, timestamp }]（新しい友だちの follow だけ）。store = /api/tasks の店（mitsukaru / recovery）、key = 保存の見分け、label = 題名の店の表記
export async function notifyFollows({ store, key, label, items }) {
  const results = [];
  for (const it of items || []) {
    if (!it?.userId) continue;
    const date = jstDate(it.timestamp);
    const base = `${PREFIX}:${key}:${date}`;
    if (!(await db.addMember(`${base}:users`, it.userId))) { results.push({ date, skipped: 'dup' }); continue; }
    try {
      const r = await withLock(`${base}:lock`, async () => {
        let st = (await db.get(base)) || {};
        if (st.taskId) {
          const j = await tasksApi('GET', `?store=${store}`);
          const t = ((j.lists || {})[store] || []).find((x) => x.id === st.taskId);
          if (!t || t.status === 'completed') st = {}; // チェック済み・削除済み → 同じ日の新しいタスクにする
        }
        const names = [...(st.names || []), String(it.name || '').trim() || '（表示名なし）'];
        const title = followTaskTitle(date, label, names.length);
        const notes = names.join('\n');
        if (st.taskId) await tasksApi('POST', '', { action: 'update', store, id: st.taskId, title, notes });
        else st.taskId = (await tasksApi('POST', '', { action: 'create', store, title, notes, due: date })).id;
        await db.set(base, { taskId: st.taskId, names });
        return { date, taskId: st.taskId, count: names.length };
      });
      results.push(r);
      await db.set(`${PREFIX}:last`, { at: new Date().toISOString(), ok: true, key, date, count: r.count }).catch(() => {});
    } catch (e) {
      await db.removeMember(`${base}:users`, it.userId).catch(() => {}); // 失敗したら数えなかったことにする（LINE の再送で入り直せる）
      console.error('follow task failed:', e && e.message);
      await db.set(`${PREFIX}:last`, { at: new Date().toISOString(), ok: false, key, date, error: String(e && e.message).slice(0, 200) }).catch(() => {});
      results.push({ date, error: String(e && e.message) });
    }
  }
  return results;
}
