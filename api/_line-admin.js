// 管理画面「LINE連携」と「LINE で送る」の中身（入口は api/admin/customers.js。関数の数を増やさないため相乗り）
//   写し元: ミツカル「マルミ」の api/_line_users.js（院ごとに分けた）
//   戻り値はいつも { status, body }（呼ぶ側がそのまま返す）
import {
  USER_ID_RE, lineConfig, lineStatus, listLineUsers, listLinks, setLinks, getLineUser, upsertLineUser, putLineUsers,
  findUserIdsByCustomer, pushLineText, fetchFollowerIds, fetchLineProfile, addSentLog, listSentLog, addMessage, listMessages,
} from './_line.js';

const ok = (body) => ({ status: 200, body });
const err = (status, error) => ({ status, body: { error } });
const unconfigured = (clinic, what) => err(503, `LINE が未設定です（${what === 'secret' ? lineStatus(clinic).secretEnv : lineStatus(clinic).tokenEnv} を Vercel の環境変数に入れてください）`);

export async function handleLineGet(clinic, query) {
  try {
    if (query.talk) {
      const userId = String(query.talk);
      if (!USER_ID_RE.test(userId)) return err(400, 'userId が不正です');
      return ok({ messages: await listMessages(clinic, userId) });
    }
    const [users, links, sent] = await Promise.all([listLineUsers(clinic), listLinks(clinic), listSentLog(clinic)]);
    const list = users
      .map((u) => ({ ...u, customers: links[u.userId] || [] }))
      .sort((a, b) => String(b.lastAt || '').localeCompare(String(a.lastAt || '')));
    for (const [userId, cs] of Object.entries(links)) if (!users.some((u) => u.userId === userId)) list.push({ userId, name: '', customers: cs });
    return ok({ clinic, status: lineStatus(clinic), users: list, sent });
  } catch (e) {
    if (e && e.code === 'storage_unconfigured') return err(503, 'storage_unconfigured');
    console.error('line get failed:', e && e.message);
    return err(500, 'LINE の一覧を読めませんでした');
  }
}

// opts.recordContact(customerId, date, time) … 空き枠の案内の「連絡済み」に記録する（customers.js の保存を使う）
export async function handleLinePost(clinic, body, opts = {}) {
  try {
    const action = String(body.action || '');

    if (action === 'line_link') {
      const userId = String(body.userId || '').trim();
      if (!USER_ID_RE.test(userId)) return err(400, 'userId が不正です');
      const customers = await setLinks(clinic, userId, body.customers || []);
      if (!(await getLineUser(clinic, userId))) await upsertLineUser(clinic, userId, { name: String(body.name || '').slice(0, 60), lastAt: new Date().toISOString() });
      return ok({ userId, customers });
    }

    if (action === 'line_import') {
      if (!lineConfig(clinic).token) return unconfigured(clinic, 'token');
      const r = await fetchFollowerIds(clinic);
      if (!r.ok) {
        const notVerified = r.status === 403 || r.status === 404;
        return err(notVerified ? 409 : 502, notVerified
          ? '友だち一覧の取り込みは「認証済みアカウント」か「プレミアムアカウント」でだけ使えます。未認証の場合は、メッセージや友だち追加があった LINE から順に一覧に入ります'
          : `LINE から友だち一覧を読めませんでした (HTTP ${r.status})`);
      }
      const known = new Set((await listLineUsers(clinic)).map((u) => u.userId));
      const fresh = r.userIds.filter((id) => USER_ID_RE.test(id) && !known.has(id));
      const now = new Date().toISOString();
      const add = {};
      // プロフィールは 10 人ずつ並べて取る（約1,000人で 1〜2 分）
      for (let i = 0; i < fresh.length; i += 10) {
        const part = fresh.slice(i, i + 10);
        const profiles = await Promise.all(part.map((id) => fetchLineProfile(clinic, id).catch(() => null)));
        part.forEach((id, k) => { add[id] = { name: (profiles[k] && profiles[k].name) || '', nameAt: now, followed: true, importedAt: now }; });
      }
      await putLineUsers(clinic, add);
      return ok({ ok: true, total: r.userIds.length, added: Object.keys(add).length });
    }

    if (action === 'line_send') {
      if (!lineConfig(clinic).token) return unconfigured(clinic, 'token');
      const customerId = Number(body.customerId);
      const text = String(body.text || '').trim();
      if (!Number.isInteger(customerId) || customerId <= 0 || !text) return err(400, '送り先と文面が必要です');
      if (text.length > 5000) return err(400, '文面が長すぎます（5000文字まで）');
      const userIds = await findUserIdsByCustomer(clinic, customerId);
      if (!userIds.length) return err(409, 'このお客様は LINE と結びついていません');
      const targets = [];
      for (const userId of userIds) { const u = await getLineUser(clinic, userId); if (!u || u.followed !== false) targets.push(userId); }
      if (!targets.length) return err(409, '結んだ LINE がブロック中のため送れません');
      const kind = String(body.kind || '').slice(0, 30);
      const at = new Date().toISOString();
      for (const userId of targets) {
        await pushLineText(clinic, userId, text);
        await upsertLineUser(clinic, userId, { lastSentAt: at }).catch(() => {});
        await addMessage(clinic, userId, { at, dir: 'out', text, kind }).catch(() => {});
        await addSentLog(clinic, customerId, { at, kind, userId, head: text.replace(/\s+/g, ' ').slice(0, 40) }).catch(() => {});
      }
      let contacted = null;
      if (body.contact && opts.recordContact) contacted = await opts.recordContact(customerId, body.date, body.time).catch(() => null); // 送れた後なので、記録の失敗では落とさない
      return ok({ ok: true, sent: targets.length, at, contacted });
    }

    return err(400, 'action が不正です');
  } catch (e) {
    if (e && e.code === 'line_push_failed') return err(502, e.message);
    if (e && e.code === 'storage_unconfigured') return err(503, 'storage_unconfigured');
    console.error('line post failed:', e && e.message);
    return err(500, 'LINE の処理に失敗しました');
  }
}
