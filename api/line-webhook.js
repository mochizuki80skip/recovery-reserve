// 公式LINE の Webhook（友だち追加・ブロック・メッセージの時に LINE から呼ばれる）
//   POST /api/line-webhook?clinic=192（長泉三島院） / ?clinic=193（裾野長泉院）  X-Line-Signature をその院の Channel secret で検証
//   やること: その LINE の userId・表示名・最後の文・やり取り（受信）を控えるだけ。返信はしない（チャットは今まで通り手動）
//   応答: 署名が正しくない → 401。院の鍵が未設定 → 503。処理中のエラーでも LINE には 200（再送の嵐を避ける）
//   友だち追加（新しい友だちだけ）は Google のタスクに知らせる（_follow_tasks.js。2026-11-07。返信はしない）
//   本文の生データで署名を確かめるため、自動の本文解析は切る
//   写し元: ミツカル「マルミ」の api/_line_webhook.js（確認コードでの自動の結びつけは、リカバリーでは作っていない）
import { verifyLineSignature, lineConfig, getLineUser, upsertLineUser, fetchLineProfile, addMessage } from './_line.js';
import { CLINIC_IDS } from './_pro.js';
import { notifyFollows } from './_follow_tasks.js';

const CLINIC_LABEL = { '192': '三島', '193': '裾野' }; // タスクの題名の店の表記（2026-11-07 社長決定）
export const config = { api: { bodyParser: false } };

function readRaw(req) {
  return new Promise((resolve, reject) => {
    if (typeof req.body === 'string') return resolve(req.body);
    if (Buffer.isBuffer(req.body)) return resolve(req.body.toString('utf8'));
    // 解析済みの本文（オブジェクト）は使わない（並びや書き方が変わると署名が合わない）。sns-auto-post の本番で動いている読み方と同じ
    const chunks = [];
    req.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const PROFILE_REFRESH_MS = 7 * 86400000;
const KIND_JP = { image: '画像', sticker: 'スタンプ', video: '動画', audio: '音声', file: 'ファイル', location: '位置情報' };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'method not allowed' }); }
  const clinic = String(new URL(req.url, 'http://x').searchParams.get('clinic') || '');
  if (!CLINIC_IDS.has(clinic)) return res.status(400).json({ error: 'clinic を 192 か 193 で指定してください' });
  if (!lineConfig(clinic).secret) return res.status(503).json({ error: 'LINE が未設定です（Channel secret）' });
  let raw;
  try { raw = await readRaw(req); } catch { return res.status(200).json({ ok: false }); }
  if (!verifyLineSignature(clinic, raw, req.headers['x-line-signature'])) return res.status(401).json({ error: 'bad signature' });
  try {
    const body = JSON.parse(raw || '{}');
    const events = Array.isArray(body.events) ? body.events : [];
    const follows = []; // 新しい友だち（ブロック解除は除く）
    for (const ev of events) {
      const userId = ev.source && ev.source.userId;
      if (!userId || ev.source.type !== 'user') continue; // グループ・ルームは対象外
      const now = ev.timestamp ? new Date(Number(ev.timestamp)).toISOString() : new Date().toISOString();
      const cur = await getLineUser(clinic, userId);
      const patch = { lastAt: now };
      if (ev.type === 'follow') { patch.followed = true; patch.followedAt = now; }
      if (ev.type === 'unfollow') { patch.followed = false; patch.unfollowedAt = now; }
      if (ev.type === 'message') {
        patch.followed = true;
        const m = ev.message || {};
        const text = m.type === 'text' ? String(m.text || '') : `（${KIND_JP[m.type] || 'メッセージ'}）`;
        patch.lastText = text.slice(0, 60);
        await addMessage(clinic, userId, { at: now, dir: 'in', text }).catch(() => {});
      }
      // 表示名は初回と、1週間以上たっていたら取り直す（ブロック時は取れない）
      if (ev.type !== 'unfollow' && (!cur || !cur.name || !cur.nameAt || Date.now() - Date.parse(cur.nameAt) > PROFILE_REFRESH_MS)) {
        const p = await fetchLineProfile(clinic, userId).catch(() => null);
        if (p && p.name) { patch.name = p.name; patch.nameAt = new Date().toISOString(); }
      }
      await upsertLineUser(clinic, userId, patch);
      if (ev.type === 'follow' && !(ev.follow && ev.follow.isUnblocked === true)) follows.push({ userId, name: patch.name || (cur && cur.name) || '', timestamp: ev.timestamp });
    }
    // 新しい友だちを Google のタスクに知らせる。応答を先に返し、書き込みは裏で続ける（Vercel の waitUntil。無い所ではそのまま待つ）
    if (follows.length) {
      const job = notifyFollows({ store: 'recovery', key: clinic, label: CLINIC_LABEL[clinic], items: follows }).catch((e) => console.error('follow tasks failed:', e && e.message));
      try { (await import('@vercel/functions')).waitUntil(job); } catch { await job; }
    }
    return res.status(200).json({ ok: true, events: events.length });
  } catch (err) {
    console.error('line-webhook failed:', err && err.message);
    return res.status(200).json({ ok: false }); // LINE には 200 を返す
  }
}
