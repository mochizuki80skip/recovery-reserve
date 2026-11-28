(function () {
  'use strict';

  const STORAGE_KEY = 'recovery-admin-pass';

  function $(id) { return document.getElementById(id); }

  function showAuthView() {
    $('login-card').hidden = true;
    $('auth-view').hidden = false;
    applyKindUI();
    refreshTargetCourseOptions();
    bindPromoFilters();
    bindAdminNav();
    renderStatsMonthChips();
    renderSummaryChips();
    bindCustomerUiOnce();
    showSection(sessionStorage.getItem(SECTION_KEY) || 'home');
    loadPromos();
    loadStats();
    loadTemplates();
    loadCustomersCachedForHome();
  }
  let _churnBound = false;
  function bindCustomerUiOnce() { if (_churnBound) return; _churnBound = true; bindCustomerUi(); bindBlockUi(); bindMonthlyUi(); bindLiffUi(); bindInviteUi(); bindLineUi(); }

  // ---- メニュー（左メニュー / スマホはピル型タブ）----
  const SECTION_KEY = 'recovery-admin-section';
  const SECTIONS = {
    home: { title: 'ホーム', help: '離反リスト・キャンペーン・Threease との通信状況をまとめて確認できます。' },
    retention: { title: '離反対策リスト', help: '最終来院から60日以内の既存のお客様。次回予約が無い方に早めにご案内します。' },
    churn: { title: '離反リスト', help: '最終来院から60日以上あいていて次回予約が無いお客様。連絡する文面をその場で作れます。' },
    invite: { title: '空き枠の案内', help: '埋めたい日時を選ぶと、その時間帯に来そうなお客様が合う順に並びます。文面をコピーして送り、連絡済みを記録します。' },
    line: { title: 'LINE連携', help: '公式LINE の友だちとお客様を結びます。結んだお客様には、空き枠の案内などから LINE で直接送れます。' },
    summary: { title: '月次まとめ', help: '月を選ぶと、その月の新規・離反・来院・担当別・離反した人・曜日×時間帯・症状が1画面で見られます。' },
    stats: { title: '新規継続率', help: '新規のお客様が何回目まで続いているか、担当スタッフごとに見ます。' },
    rates: { title: '離反率・継続率', help: '最後に担当した人ごとの離反率と、既存のお客様の継続率（次回予約の有無）。' },
    symptoms: { title: '症状別', help: 'お客様情報の「症状」ごとに、人数・継続率・離反率・新規の到達率を見ます。' },
    monthly: { title: '月次の数字', help: '月ごとの新規・離反・来院人数・来院回数・既存人数。売上の見通しに使います。' },
    block: { title: '手動ブロック', help: 'スタッフごとに時間帯を塞ぐと、お客様向けの空き状況から消えます。' },
    campaigns: { title: 'キャンペーン管理', help: 'チラシや紹介用の限定メニューを登録し、専用URL（?promo=コード）を発行します。' },
    log: { title: '通信ログ', help: 'お客様向けサイトが Threease を読みに行った回数・成功率・キャッシュ率（直近3日）。' },
  };

  function showSection(name) {
    if (!SECTIONS[name]) name = 'home';
    document.querySelectorAll('.admin-section').forEach((s) => { s.hidden = s.dataset.section !== name; });
    document.querySelectorAll('.nav-item[data-section]').forEach((b) => { b.classList.toggle('is-active', b.dataset.section === name); });
    const t = $('admin-title'); if (t) t.textContent = SECTIONS[name].title;
    const h = $('admin-help-text'); if (h) h.textContent = SECTIONS[name].help;
    sessionStorage.setItem(SECTION_KEY, name);
    window.scrollTo({ top: 0 });
    if (LIST_SECTIONS.includes(name)) loadCustomers(cust.clinic);
    if (name === 'block') loadBlockDay();
    if (name === 'summary' && !patternLoaded(cust.clinic) && !monthly.loading) loadMonthly();
    if (name === 'invite') loadInvite();
    if (LINE_SECTIONS.includes(name)) loadLine(cust.clinic);
    if (name === 'line') renderLine();
    if (name === 'monthly') loadMonthly();
  }

  let _adminNavBound = false;
  function bindAdminNav() {
    if (_adminNavBound) return;
    _adminNavBound = true;
    document.querySelectorAll('.nav-item[data-section]').forEach((btn) => {
      btn.addEventListener('click', () => showSection(btn.dataset.section));
    });
    // ホームのショートカット（data-goto）。data-focus があればその入力欄へ
    document.querySelectorAll('[data-goto]').forEach((btn) => {
      btn.addEventListener('click', () => {
        showSection(btn.dataset.goto);
        if (btn.dataset.focus) {
          const el = $(btn.dataset.focus);
          if (el) setTimeout(() => { el.focus(); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 50);
        }
      });
    });
  }

  // ---- ホーム ----
  function renderHome() {
    renderHomeChurn();
    const items = window.__lastPromoItems || null;
    const statsBox = $('home-promo-stats');
    const recentBox = $('home-promo-recent');
    if (statsBox && items) {
      const counts = { override: 0, shortcut: 0, addon: 0, auto: 0, newLine: 0 };
      for (const p of items) { counts[detectKind(p)]++; if (p.autoOpen) counts.auto++; if (p.useNewCustomerLine) counts.newLine++; }
      statsBox.innerHTML = `
        <div class="home-stat"><div class="home-stat-num"><b>${items.length}</b><span>件</span></div><small>登録中のキャンペーン<br><b>${counts.override}</b> 価格上書き ／ <b>${counts.shortcut}</b> 直行 ／ <b>${counts.addon}</b> 新メニュー</small></div>
        <div class="home-stat"><div class="home-stat-num"><b>${counts.auto}</b><span>件</span></div><small>URLを開くと自動入力されるもの</small></div>
        <div class="home-stat"><div class="home-stat-num"><b>${counts.newLine}</b><span>件</span></div><small>初回予約を新規集客用LINEに送るもの</small></div>`;
      const recent = items.slice(0, 3);
      recentBox.innerHTML = recent.length
        ? recent.map((p) => {
          const kind = detectKind(p);
          const title = buildPromoTitle(p, kind, findCourseNameSync(p.targetCourseId, p.forClinic, p.forFirstTime));
          return `<div class="home-recent-item k-${kind}"><span class="t">${escapeHtml(title)}</span><span class="c">?promo=${escapeHtml(p.code)}</span></div>`;
        }).join('')
        : '<p class="admin-help">まだキャンペーンはありません。「キャンペーン管理」から追加できます。</p>';
    }
    const st = window.__lastStats;
    const box = $('home-stats');
    if (box && st) {
      const days = Object.keys(st).sort().reverse();
      const day = days[0];
      const api = day ? (st[day].api || null) : null;
      const c = day ? (st[day].courses || null) : null;
      const apiLive = api ? (api.ok || 0) + (api.fail || 0) : 0;
      if (!apiLive) {
        box.innerHTML = '<p class="admin-help">まだ今日の計測データがありません。</p>';
      } else {
        const rate = api.successRate == null ? 'good' : api.successRate >= 99 ? 'good' : api.successRate >= 95 ? 'warn' : 'bad';
        const blockLive = c ? (c.ok || 0) + (c.fail || 0) : 0;
        box.innerHTML = `
          <div class="home-stat"><div class="home-stat-num"><b>${apiLive.toLocaleString()}</b><span>回</span></div><small>Threease API 呼び出し（${escapeHtml(day)}）<br>うち空き状況の更新 ${blockLive} 回・保存済みで返した回数 ${c ? (c.cacheHit || 0) : 0}</small></div>
          <div class="home-stat"><div class="home-stat-num ${rate}"><b>${api.successRate != null ? api.successRate : '-'}</b><span>%</span></div><small>成功率（失敗 ${api.fail || 0} 件・平均 ${api.avgMs != null ? api.avgMs + 'ms' : '-'}）</small></div>`;
      }
    }
  }

  // ---- お客様データ（離反対策リスト・離反リスト・継続率/離反率） ----
  const CLINICS = {
    '192': { name: '長泉三島院', phone: '055-950-8703' },
    '193': { name: '裾野長泉院', phone: '055-993-6877' },
  };
  const DEFAULT_TEMPLATES = [
    { id: 'osashiburi', name: 'お久しぶりのご様子うかがい', body:
`{name}様

リカバリー鍼灸院 {clinic}です。
前回のご来院（{last}）から{elapsed}日ほど経ちましたが、その後お身体の調子はいかがでしょうか。

季節の変わり目は、肩こりや腰の重さ、疲れが抜けにくいといった不調が出やすい時期です。
気になることがあれば、お気軽にご相談ください。

ご予約は公式LINEまたはお電話（{phone}）で承ります。
空き状況はこちらからご覧いただけます。
{url}

リカバリー鍼灸院 {clinic}` },
    { id: 'maintenance', name: '定期メンテナンスのご案内', body:
`{name}様

リカバリー鍼灸院 {clinic}です。
前回のご来院から{elapsed}日が経ちました。

施術で整えたお身体も、日々の生活の中で少しずつ元の状態に戻っていきます。
つらくなる前の定期的なメンテナンスが、良い状態を長く保つコツです。

ご都合の良い日があれば、公式LINEまたはお電話（{phone}）でお知らせください。
空き状況はこちらです。
{url}

リカバリー鍼灸院 {clinic}` },
    { id: 'nextvisit', name: '次回のご案内（既存の方）', body:
`{name}様

リカバリー鍼灸院 {clinic}です。先日はご来院ありがとうございました。
前回（{last}）の施術の状態を保つため、次回は2〜3週間以内のご来院をおすすめしています。

ご都合の良い日時があれば、公式LINEまたはお電話（{phone}）でお知らせください。
空き状況はこちらからご覧いただけます。
{url}

リカバリー鍼灸院 {clinic}` },
    { id: 'short', name: '短い声かけ', body:
`{name}様、リカバリー鍼灸院 {clinic}です。
前回（{last}）から{elapsed}日ほど経ちましたが、その後お身体はいかがですか？
気になることがあればいつでもご連絡ください。ご予約はこちらから → {url}` },
  ];
  const LIST_SECTIONS = ['retention', 'churn', 'stats', 'rates', 'symptoms', 'summary', 'invite', 'line'];

  const cust = {
    clinic: '192', data: {}, loading: {}, templates: null, selected: null, templateId: null,
    filters: { retNext: 'none', retMin: 0, churnRange: '60-90', statsMonth: '', summaryMonth: '', invScope: 'both', invNext: 'none', invLast: 'all', invWd: 'same', symMonths: 6, symMin: 3, wd: 'all', band: 'all' },
  };

  function fmtMD(ymd) { return ymd ? `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}` : ''; }
  function fmtBuiltAt(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  function daysBetween(a, b) { return Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86400000); }
  function addDays(ymd, n) { const d = new Date(`${ymd}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
  function addMonths(ymd, n) { const d = new Date(`${ymd}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); }
  function currentSection() { return sessionStorage.getItem(SECTION_KEY) || 'home'; }

  async function loadCustomers(clinic, { force = false } = {}) {
    cust.clinic = clinic;
    document.querySelectorAll('.clinic-tab').forEach((b) => b.classList.toggle('is-active', b.dataset.clinic === clinic));
    if (cust.data[clinic] && !force) { renderCustomerViews(); return; }
    if (cust.loading[clinic]) return;
    cust.loading[clinic] = true;
    renderCustomerViews();
    try {
      let r = force ? null : await apiFetch(`/api/admin/customers?clinic=${clinic}&cached=1`).then((x) => x.json());
      if (!r || !r.data) {
        setCustStatus('Threease から読み込み中…（15〜40秒かかります）');
        r = await apiFetch(`/api/admin/customers?clinic=${clinic}${force ? '&force=1' : ''}`).then((x) => x.json());
      }
      if (r.error) throw new Error(r.message || r.error);
      cust.data[clinic] = r.data;
    } catch (e) {
      if (e && e.message !== 'unauthorized') cust.data[clinic] = { error: (e && e.message) || String(e) };
    } finally {
      cust.loading[clinic] = false;
      renderCustomerViews();
      renderHome();
    }
  }

  function setCustStatus(text) {
    document.querySelectorAll('.cust-status-text').forEach((el) => { el.textContent = text; });
  }

  // 経過日数つきの行（today はスナップショットの日付ではなく今日で計算する）
  function rowsWithElapsed(d) {
    const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    return d.rows.map((r) => ({ ...r, elapsed: r.last ? daysBetween(r.last, today) : null, today }));
  }
  function retentionRows(d) {
    const f = cust.filters;
    return applyTimeFilter(rowsWithElapsed(d)
      .filter((r) => r.elapsed != null && r.elapsed < 60 && r.elapsed >= Number(f.retMin))
      .filter((r) => f.retNext === 'all' ? true : f.retNext === 'has' ? !!r.next : !r.next))
      .sort((a, b) => b.elapsed - a.elapsed || a.kana.localeCompare(b.kana, 'ja'));
  }
  function churnRows(d) {
    const [lo, hi] = cust.filters.churnRange.split('-').map(Number);
    return applyTimeFilter(rowsWithElapsed(d)
      .filter((r) => r.elapsed != null && !r.next && r.elapsed >= lo && r.elapsed <= hi))
      .sort((a, b) => a.elapsed - b.elapsed || a.kana.localeCompare(b.kana, 'ja'));
  }

  // ---- いつも通う曜日・時間帯（月次の来院データ = 直近12か月の予約から） ----
  const WD_JP = ['日', '月', '火', '水', '木', '金', '土'];
  const bandOf = (hour) => (hour < 12 ? 'am' : hour < 15 ? 'noon' : 'pm');
  const BAND_JP = { am: '午前', noon: '昼', pm: '夕方' };
  function patternLoaded(clinic) {
    const md = monthly.data[clinic] || {};
    return monthList(monthly.months).every((m) => md[m]);
  }
  // { total, wd, wdN, hour, hourN, band, bandN, counts: Map('wd-band' → n) } または null
  function visitPattern(clinic, customerId) {
    const md = monthly.data[clinic] || {};
    const wdC = new Map(); const hourC = new Map(); const bandC = new Map(); const combo = new Map();
    let total = 0;
    for (const m of monthList(monthly.months)) {
      const list = md[m] && md[m].slots ? md[m].slots[customerId] : null;
      if (!list) continue;
      for (const s of list) {
        const [wd, hour] = s.split('-').map(Number);
        total++;
        wdC.set(wd, (wdC.get(wd) || 0) + 1);
        hourC.set(hour, (hourC.get(hour) || 0) + 1);
        const band = bandOf(hour);
        bandC.set(band, (bandC.get(band) || 0) + 1);
        const key = `${wd}-${band}`;
        combo.set(key, (combo.get(key) || 0) + 1);
      }
    }
    if (!total) return null;
    const top = (map) => [...map.entries()].sort((a, b) => b[1] - a[1])[0];
    const [wd, wdN] = top(wdC); const [hour, hourN] = top(hourC); const [band, bandN] = top(bandC);
    return { total, wd, wdN, hour, hourN, band, bandN, combo };
  }
  function patternHtml(r) {
    if (!patternLoaded(cust.clinic)) return '';
    const p = visitPattern(cust.clinic, r.id);
    if (!p) return '<br><span class="pattern muted">通院時間帯: 直近12か月の来院なし</span>';
    const f = cust.filters;
    let match = '';
    if (f.wd !== 'all' || f.band !== 'all') {
      let n = 0;
      for (const [k, v] of p.combo) { const [wd, band] = k.split('-'); if ((f.wd === 'all' || wd === f.wd) && (f.band === 'all' || band === f.band)) n += v; }
      match = `・条件に合う来院 <b>${n}</b>/${p.total}回`;
    }
    return `<br><span class="pattern">いつも <b>${WD_JP[p.wd]}曜</b>（${p.wdN}/${p.total}回）・<b>${BAND_JP[p.band]}</b>（${p.bandN}/${p.total}回）、多い時刻 <b>${p.hour}時台</b>${match}</span>`;
  }
  // 曜日・時間帯フィルター: 条件に合う来院が 2 回以上、または来院の 3 割以上
  function applyTimeFilter(rows) {
    const f = cust.filters;
    if (f.wd === 'all' && f.band === 'all') return rows;
    if (!patternLoaded(cust.clinic)) return rows;
    return rows.filter((r) => {
      const p = visitPattern(cust.clinic, r.id);
      if (!p) return false;
      let n = 0;
      for (const [k, v] of p.combo) { const [wd, band] = k.split('-'); if ((f.wd === 'all' || wd === f.wd) && (f.band === 'all' || band === f.band)) n += v; }
      return n >= 2 || n >= Math.ceil(p.total * 0.3);
    });
  }

  function renderCustomerViews() {
    const clinic = cust.clinic;
    const d = cust.data[clinic];
    const lists = document.querySelectorAll('.cust-list');
    if (cust.loading[clinic] && !d) {
      lists.forEach((l) => { l.innerHTML = '<p class="admin-help">読み込み中…</p>'; });
      $('stats-tables').innerHTML = '<p class="admin-help">読み込み中…</p>';
      setCustStatus('読み込み中…');
      return;
    }
    if (!d) return;
    if (d.error) {
      lists.forEach((l) => { l.innerHTML = `<p class="admin-error">取得できませんでした: ${escapeHtml(d.error)}</p>`; });
      $('stats-tables').innerHTML = '';
      setCustStatus('');
      return;
    }
    setCustStatus(`Threease 読み込み ${fmtBuiltAt(d.builtAt)}（毎朝 9時ごろ自動・${d.stats.total.toLocaleString()}人中 直近${d.keepDays}日以内 ${d.stats.kept.toLocaleString()}人）`);
    renderList('retention', retentionRows(d), (r) => r.elapsed >= 45);
    renderList('churn', churnRows(d), (r) => r.elapsed <= 67);
    renderStats(d);
    renderRates(d);
    renderSymptoms(d);
    if (currentSection() === 'monthly') renderMonthly();
    if (currentSection() === 'summary') renderSummary();
    if (currentSection() === 'invite') renderInviteList();
    if (currentSection() === 'line') renderLine();
  }

  function renderList(kind, rows, isHot) {
    const list = document.querySelector(`.cust-list[data-list="${kind}"]`);
    if (!list) return;
    if (!rows.length) { list.innerHTML = `<p class="churn-summary">${patternNoteHtml()}</p><div class="churn-empty">該当するお客様はいません</div>`; return; }
    const hot = rows.filter(isHot).length;
    const hotLabel = kind === 'retention' ? '45日以上' : '60日を超えて1週間以内';
    let html = `<p class="churn-summary"><b>${rows.length}</b> 人${hot ? `（うち ${hotLabel}: <b>${hot}</b> 人）` : ''}${patternNoteHtml()}</p>`;
    for (const r of rows) {
      const cls = ['churn-row'];
      if (cust.selected && cust.selected.id === r.id) cls.push('is-selected');
      if (isHot(r)) cls.push('is-soon');
      const next = r.next ? `次回予約 <b>${fmtMD(r.next)}</b>` : '<span class="no-next">次回予約なし</span>';
      html += `<div class="${cls.join(' ')}" data-id="${r.id}">
        <div class="churn-name">${escapeHtml(r.name || '(名前なし)')} 様 <small>カルテ ${escapeHtml(r.code || '-')}</small> ${lineTagHtml(r.id)}</div>
        <button type="button" class="admin-btn-mini" data-compose="${r.id}">文面を作る</button>
        <div class="churn-meta">最終来院 <b>${fmtMD(r.last)}</b>（<span class="elapsed">${r.elapsed}日</span> 経過）／ ${next} ／ 来院 <b>${r.count}</b> 回${r.ls ? ` ／ 担当 ${escapeHtml(r.ls)}` : ''}${r.first ? ` ／ 初回 ${fmtMD(r.first)}${r.fs ? `（${escapeHtml(r.fs)}）` : ''}` : ''}${r.sym && r.sym.length ? `<br>症状: ${escapeHtml(r.sym.join('・'))}` : ''}${patternHtml(r)}</div>
      </div>`;
    }
    list.innerHTML = html;
    list.querySelectorAll('button[data-compose]').forEach((b) => {
      b.addEventListener('click', () => openCompose(rows.find((r) => String(r.id) === b.dataset.compose), kind));
    });
    list.querySelectorAll('button.pattern-load').forEach((b) => b.addEventListener('click', () => loadMonthly()));
  }

  // ---- 継続率・離反率 ----
  function pct(n, d) { return d ? Math.round((n / d) * 1000) / 10 : null; }
  function pctCell(n, d) {
    const p = pct(n, d);
    if (p == null) return '<td class="num muted">–</td>';
    const cls = p >= 70 ? 'good' : p >= 40 ? 'warn' : 'bad';
    return `<td class="num ${cls}">${p}%<small>${n}</small></td>`;
  }
  function groupBy(rows, key) {
    const m = new Map();
    for (const r of rows) { const k = r[key] || (key === 'menu' ? '（不明）' : '（担当なし）'); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
  }
  function continuationTable(rows, key, title) {
    const visits = (r) => Math.max(0, r.count - (r.next ? 1 : 0));
    // 担当名はボタン。タップでその人が担当した新規の一覧を下に開く（bindStaffRows で動きを付ける）
    const line = (label, list) => `<tr class="staff-row"><th><button type="button" class="staff-btn" data-key="${key}" data-staff="${escapeHtml(label)}">${escapeHtml(label)} <span class="caret">▾</span></button></th><td class="num">${list.length}</td>${[2, 3, 4, 5, 6].map((k) => pctCell(list.filter((r) => visits(r) >= k).length, list.length)).join('')}</tr>`;
    return `<div class="stats-block"><h3>${escapeHtml(title)}<small>担当の名前をタップすると、その方が担当した新規の一覧が開きます</small></h3>
      <div class="stats-table-wrap"><table class="stats-table cohort-table" data-key="${key}"><thead><tr><th>担当</th><th>新規</th><th>2回目</th><th>3回目</th><th>4回目</th><th>5回目</th><th>6回目</th></tr></thead>
      <tbody>${line('全体', rows)}${groupBy(rows, key).map(([k, list]) => line(k, list)).join('')}</tbody></table></div></div>`;
  }
  // 初回メニュー（月次データの firsts から。初回来院の月のデータが読み込み済みの時だけ分かる）
  function firstMenuOf(clinic, r) {
    const md = monthly.data[clinic] || {};
    const m = r.first ? r.first.slice(0, 7) : '';
    const f = md[m] && md[m].firsts ? md[m].firsts[r.id] : null;
    if (f) return f;
    for (const mo of monthList(monthly.months)) { const x = md[mo] && md[mo].firsts ? md[mo].firsts[r.id] : null; if (x) return x; }
    return null;
  }
  const yen = (n) => `¥${Number(n || 0).toLocaleString('ja-JP')}`;
  function firstMenuHtml(r) {
    const f = firstMenuOf(cust.clinic, r);
    if (!f) return patternLoaded(cust.clinic) ? '<span class="menu muted">初回メニュー不明</span>' : '';
    const one = f.menu === 'ワンコイン';
    return `<span class="menu ${one ? 'onecoin' : ''}">${escapeHtml(f.menu)} ${yen(f.price)}</span>${f.total > f.price ? `<span class="muted">（会計 ${yen(f.total)}）</span>` : ''}`;
  }
  // 担当名タップ → その担当の新規一覧（名前・カルテ・初回・来院回数・いまの状態）を行の下に開く
  function cohortStatus(r) {
    if (r.next) return `<span class="st good">次回予約あり ${fmtMD(r.next)}</span>`;
    if (r.elapsed != null && r.elapsed >= 60) return `<span class="st bad">離反（最終来院 ${fmtMD(r.last)}・${r.elapsed}日）</span>`;
    return `<span class="st">通院中（最終来院 ${fmtMD(r.last)}・${r.elapsed}日前）</span>`;
  }
  const openStaffRows = new Set(); // 開いている担当行（表を描き直しても開いたままにする）
  function bindStaffRows(box, cohort) {
    const visits = (r) => Math.max(0, r.count - (r.next ? 1 : 0));
    const toggle = (btn, forceOpen) => {
      const tr = btn.closest('tr');
      const next = tr.nextElementSibling;
      const key = btn.dataset.key; const staff = btn.dataset.staff;
      if (next && next.classList.contains('cohort-detail')) { if (forceOpen) return; next.remove(); tr.classList.remove('is-open'); openStaffRows.delete(key + '|' + staff); return; }
      openStaffRows.add(key + '|' + staff);
      const list = (staff === '全体' ? cohort : cohort.filter((r) => (r[key] || '（担当なし）') === staff))
        .slice().sort((a, b) => (a.first < b.first ? -1 : a.first > b.first ? 1 : 0));
      const cols = tr.children.length;
      const rowsHtml = list.map((r) => `<div class="cohort-person">
          <div class="cp-name">${escapeHtml(r.name || '(名前なし)')} 様 <small>カルテ ${escapeHtml(r.code || '-')}</small></div>
          <div class="cp-meta">初回 <b>${fmtMD(r.first)}</b>${r.fs ? `（${escapeHtml(r.fs)}）` : ''} ${firstMenuHtml(r)} ／ 来院 <b>${visits(r)}</b> 回 ／ ${cohortStatus(r)}${r.ls && r.ls !== r.fs ? ` ／ 最終担当 ${escapeHtml(r.ls)}` : ''}${r.sym && r.sym.length ? ` ／ ${escapeHtml(r.sym.join('・'))}` : ''}</div>
          <button type="button" class="admin-btn-mini" data-compose-stats="${r.id}">文面を作る</button>
        </div>`).join('');
      const detail = document.createElement('tr');
      detail.className = 'cohort-detail';
      const note = patternLoaded(cust.clinic) ? '' : `<p class="admin-help cohort-note">初回メニューと料金（ワンコインなど）は、来院データを読み込むと各行に出ます。${patternNoteHtml()}</p>`;
      detail.innerHTML = `<td colspan="${cols}">${note}<div class="cohort-list">${rowsHtml || '<p class="admin-help">該当なし</p>'}</div></td>`;
      tr.after(detail);
      tr.classList.add('is-open');
      detail.querySelectorAll('button[data-compose-stats]').forEach((b) => b.addEventListener('click', () => openCompose(list.find((r) => String(r.id) === b.dataset.composeStats), 'stats')));
      detail.querySelectorAll('button.pattern-load').forEach((b) => b.addEventListener('click', () => loadMonthly()));
    };
    box.querySelectorAll('.staff-btn').forEach((btn) => btn.addEventListener('click', () => toggle(btn, false)));
    for (const k of openStaffRows) {
      const [key, staff] = k.split('|');
      const btn = [...box.querySelectorAll('.staff-btn')].find((x) => x.dataset.key === key && x.dataset.staff === staff);
      if (btn) toggle(btn, true);
    }
  }
  function churnTable(rows, key, title) {
    const line = (label, list) => { const churned = list.filter((r) => !r.next).length; const p = pct(churned, list.length); const cls = p == null ? 'muted' : p <= 30 ? 'good' : p <= 50 ? 'warn' : 'bad';
      return `<tr><th>${escapeHtml(label)}</th><td class="num">${list.length}</td><td class="num">${churned}</td><td class="num ${cls}">${p == null ? '–' : p + '%'}</td></tr>`; };
    return `<div class="stats-block"><h3>${escapeHtml(title)}</h3>
      <div class="stats-table-wrap"><table class="stats-table"><thead><tr><th>担当</th><th>対象</th><th>離反</th><th>離反率</th></tr></thead>
      <tbody>${line('全体', rows)}${groupBy(rows, key).map(([k, list]) => line(k, list)).join('')}</tbody></table></div></div>`;
  }
  function renderStats(d) {
    const box = $('stats-tables');
    if (!box) return;
    const rows = rowsWithElapsed(d);
    const today = rows[0] ? rows[0].today : new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    const judged = addDays(today, -60);
    if (!cust.filters.statsMonth) cust.filters.statsMonth = defaultStatsMonth(judged);
    const sel = cust.filters.statsMonth;
    let cohort; let summary;
    if (sel === 'all') {
      const from = addMonths(today, -12);
      cohort = rows.filter((r) => r.first && r.first >= from && r.first <= judged);
      summary = `対象: 初回来院 ${from.replace(/-/g, '/')}〜${judged.replace(/-/g, '/')} の新規 <b>${cohort.length}</b> 人（${fmtMD(judged)} 以降に初めて来た方は判定できないため除外）`;
    } else {
      cohort = rows.filter((r) => r.first && r.first.slice(0, 7) === sel);
      const partial = monthEnd(sel) > judged;
      summary = `対象: ${sel.replace('-', '/')} に初めて来院した新規 <b>${cohort.length}</b> 人${partial ? `<br><span class="muted">※ 初回から60日経っていない方を含むため、数字はまだ途中です（${fmtMD(judged)} 以降に初めて来た方）</span>` : ''}`;
    }
    // 初回メニュー（月次データが読み込み済みなら付ける）
    const loaded = patternLoaded(cust.clinic);
    if (loaded) cohort = cohort.map((r) => { const f = firstMenuOf(cust.clinic, r); return { ...r, menu: f ? f.menu : '（不明）' }; });
    const menuTable = loaded
      ? continuationTable(cohort, 'menu', '継続率（初回メニュー別）')
      : `<div class="stats-block"><h3>継続率（初回メニュー別）<small>初回のメニュー（ワンコイン・コンビネーション・オールインワン…）ごとの継続率</small></h3><p class="admin-help">来院データ（直近12か月）を読み込むと出ます。${patternNoteHtml()}</p></div>`;
    box.innerHTML = `<p class="churn-summary">${summary}</p>`
      + menuTable
      + continuationTable(cohort, 'fs', '継続率（初回担当スタッフ別）')
      + continuationTable(cohort, 'ls', '継続率（最終担当スタッフ別）')
      + cohortByMonthTable(rows, judged);
    bindStaffRows(box, cohort);
    box.querySelectorAll('button.pattern-load').forEach((b) => b.addEventListener('click', () => loadMonthly()));
  }
  // 「初回来院の月」チップ（今月→過去12か月→12か月すべて）。判定しきれない月は（途中）
  function defaultStatsMonth(judged) {
    return monthList(13).find((m) => monthEnd(m) <= judged) || 'all';
  }
  function renderStatsMonthChips() {
    const box = $('stats-month-chips');
    if (!box) return;
    const today = todayYmd();
    const judged = addDays(today, -60);
    if (!cust.filters.statsMonth) cust.filters.statsMonth = defaultStatsMonth(judged);
    const months = monthList(13);
    box.innerHTML = months.map((m) => `<button type="button" data-value="${m}" class="${m === cust.filters.statsMonth ? 'is-active' : ''}">${Number(m.slice(5, 7))}月${monthEnd(m) > judged ? '<small>（途中）</small>' : ''}</button>`).join('')
      + `<button type="button" data-value="all" class="${cust.filters.statsMonth === 'all' ? 'is-active' : ''}">12か月すべて</button>`;
  }
  // 初回来院の月ごとに「その月に来た新規がどうなったか」（直近12か月、判定できる月まで）
  function cohortByMonthTable(rows, judged) {
    const visits = (r) => Math.max(0, r.count - (r.next ? 1 : 0));
    const months = monthList(12).filter((m) => `${m}-01` <= judged);
    const line = (m) => {
      const list = rows.filter((r) => r.first && r.first.slice(0, 7) === m && r.first <= judged);
      const churned = list.filter((r) => r.elapsed != null && r.elapsed >= 60 && !r.next).length;
      const booked = list.filter((r) => !!r.next).length;
      const p = pct(churned, list.length);
      const cls = p == null ? 'muted' : p <= 30 ? 'good' : p <= 50 ? 'warn' : 'bad';
      return `<tr><th>${m.replace('-', '/')}</th><td class="num">${list.length}</td>${[2, 3, 4, 5, 6].map((k) => pctCell(list.filter((r) => visits(r) >= k).length, list.length)).join('')}<td class="num">${booked}</td><td class="num ${cls}">${p == null ? '–' : p + '%'}<small>${churned}</small></td></tr>`;
    };
    return `<div class="stats-block"><h3>初回来院の月別<small>その月に初めて来た方が、何回目まで来たか・いま予約があるか・離れたか</small></h3>
      <div class="stats-table-wrap"><table class="stats-table"><thead><tr><th>初回来院月</th><th>新規</th><th>2回目</th><th>3回目</th><th>4回目</th><th>5回目</th><th>6回目</th><th>次回予約あり</th><th>離反<br><small>60日以上・予約なし</small></th></tr></thead>
      <tbody>${months.map(line).join('')}</tbody></table></div></div>`;
  }

  // ---- 文面 ----
  // 一覧上部の案内: 通院時間帯が未読み込みなら読み込みボタン、読み込み中なら進み具合
  function patternNoteHtml() {
    const clinic = cust.clinic;
    if (patternLoaded(clinic)) return '';
    if (monthly.loading) return ` <span class="muted">／ 通院時間帯を読み込み中…（${($('monthly-status') || {}).textContent || ''}）</span>`;
    return ` <button type="button" class="link-btn pattern-load">いつも通う曜日・時間帯を読み込む（直近12か月）›</button>`;
  }
  function getTemplates() { return cust.templates && cust.templates.length ? cust.templates : DEFAULT_TEMPLATES; }
  async function loadTemplates() {
    try {
      const r = await apiFetch('/api/admin/settings');
      if (!r.ok) return;
      const d = await r.json();
      cust.templates = (d.settings && d.settings.churnTemplates && d.settings.churnTemplates.length) ? d.settings.churnTemplates : null;
      cust.liffId = (d.settings && d.settings.liffId) || '';
      const inp = $('f-liff-id'); if (inp) inp.value = cust.liffId;
      if (window.__lastPromoItems) renderPromos(window.__lastPromoItems);
    } catch { /* 既定を使う */ }
  }
  function liffUrlFor(code) { return `https://liff.line.me/${cust.liffId}?promo=${encodeURIComponent(code)}`; }
  function bindLiffUi() {
    const btn = $('f-liff-save'); if (!btn) return;
    btn.addEventListener('click', async () => {
      const id = $('f-liff-id').value.trim();
      const info = $('f-liff-info');
      if (id && !/^\d{10}-[A-Za-z0-9]{6,12}$/.test(id)) { info.textContent = 'LIFF ID の形が違います（例: 1234567890-AbCdEfGh）'; info.hidden = false; return; }
      try {
        const r = await apiFetch('/api/admin/settings', { method: 'PUT', body: { churnTemplates: cust.templates || [], liffId: id } });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || '保存に失敗');
        cust.liffId = d.settings.liffId || '';
        info.textContent = cust.liffId ? '保存しました。各キャンペーンに「公式LINE用 (LIFF)」の URL が出ます。' : 'LIFF ID を消しました。';
        info.hidden = false;
        if (window.__lastPromoItems) renderPromos(window.__lastPromoItems);
        setTimeout(() => { info.hidden = true; }, 3000);
      } catch (e) { info.textContent = '保存できませんでした: ' + ((e && e.message) || e); info.hidden = false; }
    });
  }
  function fillTemplate(body, person) {
    const c = CLINICS[cust.clinic] || { name: '', phone: '' };
    return String(body)
      .replace(/\{name\}/g, person.name || '')
      .replace(/\{last\}/g, fmtMD(person.last))
      .replace(/\{elapsed\}/g, String(person.elapsed))
      .replace(/\{count\}/g, String(person.count))
      .replace(/\{clinic\}/g, c.name)
      .replace(/\{phone\}/g, c.phone)
      .replace(/\{url\}/g, location.origin + '/');
  }
  function openCompose(person, kind) {
    if (!person) return;
    cust.selected = person;
    const panel = $('compose-panel');
    const slot = document.querySelector(`.admin-section[data-section="${kind}"] .compose-slot`);
    if (slot && panel.parentElement !== slot) slot.appendChild(panel);
    panel.hidden = false;
    document.querySelectorAll('.churn-layout').forEach((l) => l.classList.toggle('has-compose', l.contains(panel)));
    $('compose-person').textContent = `${person.name} 様（カルテ ${person.code}）・最終来院 ${fmtMD(person.last)}・${person.elapsed}日経過・来院 ${person.count}回${person.next ? `・次回予約 ${fmtMD(person.next)}` : ''}`;
    const templates = getTemplates();
    if (!cust.templateId || !templates.some((t) => t.id === cust.templateId)) cust.templateId = kind === 'retention' && templates.some((t) => t.id === 'nextvisit') ? 'nextvisit' : templates[0].id;
    renderTemplateChips();
    applyTemplate();
    updateComposeLineButton();
    renderCustomerViews();
    if (window.innerWidth < 1000) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  function closeCompose() { cust.selected = null; const p = $('compose-panel'); if (p) p.hidden = true; updateComposeLineButton(); document.querySelectorAll('.churn-layout').forEach((l) => l.classList.remove('has-compose')); }
  function renderTemplateChips() {
    const wrap = $('compose-templates');
    wrap.innerHTML = getTemplates().map((t) => `<button type="button" data-tpl="${escapeHtml(t.id)}" class="${t.id === cust.templateId ? 'is-active' : ''}">${escapeHtml(t.name)}</button>`).join('');
    wrap.querySelectorAll('button[data-tpl]').forEach((b) => b.addEventListener('click', () => { cust.templateId = b.dataset.tpl; renderTemplateChips(); applyTemplate(); }));
  }
  function applyTemplate() {
    const t = getTemplates().find((x) => x.id === cust.templateId) || getTemplates()[0];
    if (cust.selected) $('compose-text').value = fillTemplate(t.body, cust.selected);
  }
  function renderTemplateEditor() {
    $('template-fields').innerHTML = getTemplates().map((t) => `<div class="template-field">
      <input type="text" value="${escapeHtml(t.name)}" data-tpl-name="${escapeHtml(t.id)}" placeholder="テンプレート名">
      <textarea rows="7" data-tpl-body="${escapeHtml(t.id)}">${escapeHtml(t.body)}</textarea>
    </div>`).join('');
  }

  function bindCustomerUi() {
    document.querySelectorAll('.clinic-tab').forEach((b) => b.addEventListener('click', () => { closeCompose(); loadCustomers(b.dataset.clinic).then(() => { if (currentSection() === 'monthly') loadMonthly(); if (currentSection() === 'invite') loadInvite(); }); if (LINE_SECTIONS.includes(currentSection())) { line.picking = null; line.talk = null; loadLine(b.dataset.clinic); } }));
    document.querySelectorAll('.cust-refresh').forEach((b) => b.addEventListener('click', () => loadCustomers(cust.clinic, { force: true })));
    document.querySelectorAll('.filter-group').forEach((g) => {
      g.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        // 同じ名前のフィルター（曜日・時間帯は離反対策／離反の両方にある）は全部そろえる
        document.querySelectorAll(`.filter-group[data-filter="${g.dataset.filter}"] button`).forEach((x) => x.classList.toggle('is-active', x.dataset.value === b.dataset.value));
        cust.filters[g.dataset.filter] = b.dataset.value;
        closeCompose();
        renderCustomerViews();
      }));
    });
    $('compose-close').addEventListener('click', () => { closeCompose(); renderCustomerViews(); });
    $('compose-copy').addEventListener('click', async () => {
      const ok = await copyToClipboard($('compose-text').value);
      const info = $('compose-info');
      info.textContent = ok ? 'コピーしました。公式LINEやSMSに貼り付けてください。' : 'コピーできませんでした。文面を選択してコピーしてください。';
      info.hidden = false;
      setTimeout(() => { info.hidden = true; }, 2500);
    });
    $('compose-edit-toggle').addEventListener('click', () => {
      const ed = $('template-editor');
      ed.hidden = !ed.hidden;
      if (!ed.hidden) renderTemplateEditor();
    });
    $('template-save').addEventListener('click', async () => {
      const list = getTemplates().map((t) => ({
        id: t.id,
        name: (document.querySelector(`[data-tpl-name="${CSS.escape(t.id)}"]`) || {}).value || t.name,
        body: (document.querySelector(`[data-tpl-body="${CSS.escape(t.id)}"]`) || {}).value || t.body,
      }));
      try {
        const r = await apiFetch('/api/admin/settings', { method: 'PUT', body: { churnTemplates: list, liffId: cust.liffId || '' } });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || '保存に失敗');
        cust.templates = d.settings.churnTemplates;
        renderTemplateChips(); applyTemplate();
        const info = $('compose-info'); info.textContent = 'テンプレートを保存しました'; info.hidden = false;
        setTimeout(() => { info.hidden = true; }, 2000);
      } catch (e) { alert('保存できませんでした: ' + ((e && e.message) || e)); }
    });
    $('template-reset').addEventListener('click', async () => {
      if (!confirm('テンプレートを初期の文面に戻しますか？')) return;
      try {
        await apiFetch('/api/admin/settings', { method: 'PUT', body: { churnTemplates: DEFAULT_TEMPLATES, liffId: cust.liffId || '' } });
        cust.templates = null;
        renderTemplateEditor(); renderTemplateChips(); applyTemplate();
      } catch { /* ignore */ }
    });
  }

  function renderHomeChurn() {
    const box = $('home-churn');
    if (!box) return;
    box.innerHTML = ['192', '193'].map((c) => {
      const d = cust.data[c];
      if (!d || d.error) return `<div class="home-stat"><div class="home-stat-num"><b>–</b></div><small><b>${CLINICS[c].name}</b><br>未読み込み（リストを開くと読み込みます）</small></div>`;
      const saveF = { ...cust.filters };
      const saveC = cust.clinic;
      cust.clinic = c; cust.filters = { ...saveF, retNext: 'none', retMin: 0, churnRange: '60-90' };
      const ret = retentionRows(d).length;
      const ch = churnRows(d).length;
      cust.filters = saveF; cust.clinic = saveC;
      return `<div class="home-stat"><div class="home-stat-num"><b>${ret}</b><span>人</span></div><small><b>${CLINICS[c].name}</b> 次回予約なし（60日以内）<br>離反 60〜90日 <b>${ch}</b> 人・読み込み ${fmtBuiltAt(d.builtAt)}</small></div>`;
    }).join('');
  }

  // ホーム用: 保存済みがある院だけ取り込む（Threease は読みに行かない）
  async function loadCustomersCachedForHome() {
    await Promise.all(['192', '193'].map(async (c) => {
      if (cust.data[c]) return;
      try {
        const r = await apiFetch(`/api/admin/customers?clinic=${c}&cached=1`).then((x) => x.json());
        if (r && r.data) cust.data[c] = r.data;
      } catch { /* ignore */ }
    }));
    renderHomeChurn();
  }

  // ---- 離反率・継続率（最終担当別） ----
  function renderRates(d) {
    const box = $('rates-tables');
    if (!box) return;
    const rows = rowsWithElapsed(d);
    const churnBase = rows.filter((r) => r.elapsed != null && r.elapsed <= 120); // 120日以内に担当した人
    const isChurned = (r) => r.elapsed >= 60 && !r.next;             // うち 60〜120日・次回予約なし
    const existBase = rows.filter((r) => r.elapsed != null && r.elapsed < 60);
    const totalChurned = churnBase.filter(isChurned).length;
    const churnLine = (label, list) => {
      const churned = list.filter(isChurned).length;
      const p = pct(churned, list.length);
      const cls = p == null ? 'muted' : p <= 20 ? 'good' : p <= 35 ? 'warn' : 'bad';
      const share = pct(churned, totalChurned);
      return `<tr><th>${escapeHtml(label)}</th><td class="num">${list.length}</td><td class="num">${churned}</td><td class="num ${cls}">${p == null ? '–' : p + '%'}</td><td class="num muted">${share == null ? '–' : share + '%'}</td></tr>`;
    };
    const contLine = (label, list) => {
      const booked = list.filter((r) => !!r.next).length;
      const p = pct(booked, list.length);
      const cls = p == null ? 'muted' : p >= 60 ? 'good' : p >= 40 ? 'warn' : 'bad';
      return `<tr><th>${escapeHtml(label)}</th><td class="num">${list.length}</td><td class="num">${booked}</td><td class="num ${cls}">${p == null ? '–' : p + '%'}</td></tr>`;
    };
    box.innerHTML = `
      <div class="stats-block"><h3>離反率（最後に担当した人別）<small>最終来院が120日以内: ${churnBase.length}人、うち60日以上あいて次回予約なし（離反）: ${totalChurned}人</small></h3>
        <div class="stats-table-wrap"><table class="stats-table"><thead><tr><th>最終担当</th><th>担当した人<br><small>最終来院120日以内</small></th><th>離反<br><small>60〜120日・次回予約なし</small></th><th>離反率</th><th>離反全体に<br>占める割合</th></tr></thead>
        <tbody>${churnLine('全体', churnBase)}${groupBy(churnBase, 'ls').map(([k, list]) => churnLine(k, list)).join('')}</tbody></table></div></div>
      <div class="stats-block"><h3>継続率（前回の担当別）<small>最終来院が60日以内: ${existBase.length}人</small></h3>
        <div class="stats-table-wrap"><table class="stats-table"><thead><tr><th>前回の担当</th><th>人数</th><th>次回予約あり</th><th>継続率</th></tr></thead>
        <tbody>${contLine('全体', existBase)}${groupBy(existBase, 'ls').map(([k, list]) => contLine(k, list)).join('')}</tbody></table></div></div>`;
  }

  // ---- 症状別 ----
  function renderSymptoms(d) {
    const box = $('symptom-tables');
    if (!box) return;
    const rows = rowsWithElapsed(d);
    const today = rows[0] ? rows[0].today : new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    const from = addMonths(today, -Number(cust.filters.symMonths || 6));
    const judged = addDays(today, -60);
    const minPeople = Number(cust.filters.symMin || 3);
    const visits = (r) => Math.max(0, r.count - (r.next ? 1 : 0));

    // 症状 → 人の一覧（複数症状は各症状に数える。未記入は「（未記入）」）
    const groups = new Map();
    for (const r of rows) {
      const syms = r.sym && r.sym.length ? r.sym : ['（未記入）'];
      for (const s of syms) { if (!groups.has(s)) groups.set(s, []); groups.get(s).push(r); }
    }
    const line = (label, list, isTotal) => {
      const existing = list.filter((r) => r.elapsed != null && r.elapsed < 60);
      const booked = existing.filter((r) => !!r.next).length;
      const within120 = list.filter((r) => r.elapsed != null && r.elapsed <= 120);
      const churned = within120.filter((r) => r.elapsed >= 60 && !r.next).length;
      const cohort = list.filter((r) => r.first && r.first >= from && r.first <= judged);
      const avg = list.length ? Math.round((list.reduce((a, r) => a + visits(r), 0) / list.length) * 10) / 10 : null;
      const cont = pct(booked, existing.length);
      const churn = pct(churned, within120.length);
      const contCls = cont == null ? 'muted' : cont >= 60 ? 'good' : cont >= 40 ? 'warn' : 'bad';
      const churnCls = churn == null ? 'muted' : churn <= 20 ? 'good' : churn <= 35 ? 'warn' : 'bad';
      return `<tr${isTotal ? ' class="total"' : ''}><th>${escapeHtml(label)}</th>
        <td class="num">${list.length}</td>
        <td class="num">${avg == null ? '–' : avg}</td>
        <td class="num ${contCls}">${cont == null ? '–' : cont + '%'}<small>${booked}/${existing.length}</small></td>
        <td class="num ${churnCls}">${churn == null ? '–' : churn + '%'}<small>${churned}/${within120.length}</small></td>
        <td class="num">${cohort.length}</td>
        ${[2, 3, 6].map((k) => pctCell(cohort.filter((r) => visits(r) >= k).length, cohort.length)).join('')}
      </tr>`;
    };
    const entries = [...groups.entries()].filter(([k, list]) => k === '（未記入）' || list.length >= minPeople)
      .sort((a, b) => (a[0] === '（未記入）') - (b[0] === '（未記入）') || b[1].length - a[1].length);
    const withSym = rows.filter((r) => r.sym && r.sym.length).length;
    box.innerHTML = `<p class="churn-summary">症状の登録あり <b>${withSym}</b> 人 ／ 未記入 <b>${rows.length - withSym}</b> 人（最終来院が${d.keepDays}日以内の ${rows.length} 人中）</p>
      <div class="stats-block"><h3>症状別<small>新規の対象期間: 初回来院 ${fmtMD(from)}〜${fmtMD(judged)}</small></h3>
      <div class="stats-table-wrap"><table class="stats-table sym-table"><thead><tr>
        <th>症状</th><th>人数</th><th>平均<br>来院回数</th><th>継続率<br><small>既存・次回予約あり</small></th><th>離反率<br><small>60〜120日・予約なし</small></th><th>新規</th><th>2回目</th><th>3回目</th><th>6回目</th>
      </tr></thead><tbody>${line('全体', rows, true)}${entries.map(([k, list]) => line(k, list)).join('')}</tbody></table></div></div>`;
  }

  // ---- 月次の数字 ----
  const monthly = { data: {}, loading: false, months: 12 };

  function monthList(n) {
    const today = todayYmd();
    const [y, m] = today.split('-').map(Number);
    const out = [];
    for (let i = 0; i < n; i++) {
      const d = new Date(Date.UTC(y, m - 1 - i, 1));
      out.push(d.toISOString().slice(0, 7));
    }
    return out; // 新しい月が先頭
  }
  function prevMonth(month) { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7); }
  function monthEnd(month) { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); }
  function monthStart(month) { return `${month}-01`; }

  async function loadMonthly({ force = false } = {}) {
    const clinic = cust.clinic;
    if (!cust.data[clinic]) await loadCustomers(clinic);
    if (monthly.loading) return;
    monthly.loading = true;
    monthly.data[clinic] = monthly.data[clinic] || {};
    const months = monthList(monthly.months + 1); // 前月分の来院者も要るので 1 か月余分に
    try {
      for (const month of months) {
        const cur = month === months[0];
        if (monthly.data[clinic][month] && !(force && cur)) continue;
        setMonthlyStatus(`${month.replace('-', '/')} の来院データを Threease から読み込み中…`);
        renderMonthly();
        if (currentSection() !== 'monthly') renderCustomerViews();
        const r = await apiFetch(`/api/admin/monthly?clinic=${clinic}&month=${month}${force && cur ? '&force=1' : ''}`);
        const d = await r.json();
        if (!r.ok) throw new Error(d.message || d.error || 'error');
        monthly.data[clinic][month] = d;
      }
      setMonthlyStatus('');
    } catch (e) {
      if (e && e.message !== 'unauthorized') setMonthlyStatus('取得できませんでした: ' + ((e && e.message) || e));
    } finally {
      monthly.loading = false;
      renderMonthly();
      renderCustomerViews(); // 一覧の「いつも通う時間帯」も更新
    }
  }
  function setMonthlyStatus(t) { const el = $('monthly-status'); if (el) el.textContent = t; }

  function renderMonthly() {
    const box = $('monthly-table');
    if (!box) return;
    const clinic = cust.clinic;
    const cd = cust.data[clinic];
    const md = monthly.data[clinic] || {};
    if (!cd || cd.error) { box.innerHTML = '<p class="admin-help">お客様データを読み込み中…</p>'; return; }
    const rows = cd.rows;
    const months = monthList(monthly.months);
    let html = `<div class="stats-block"><div class="stats-table-wrap"><table class="stats-table monthly-table"><thead><tr>
      <th>月</th><th>新規</th><th>離反</th><th>純増</th><th>来院人数</th><th>来院回数</th><th>一人当たり<br><small>通院日数</small></th><th>既存人数<br><small>直近2か月に来院</small></th>
    </tr></thead><tbody>`;
    for (const month of months) {
      const s = monthStart(month); const e = monthEnd(month);
      const newN = rows.filter((r) => r.first && r.first >= s && r.first <= e).length;
      // 離反: 最終来院 + 60 日がこの月に入る人（その後の来院なし・次回予約なし）
      const cs = addDays(s, -60); const ce = addDays(e, -60);
      const churnN = rows.filter((r) => r.last && r.last >= cs && r.last <= ce && !r.next).length;
      const m = md[month];
      const pm = md[prevMonth(month)];
      let active = null;
      if (m && pm) active = new Set([...m.visitorIds, ...pm.visitorIds]).size;
      else if (m) active = m.visitors;
      const per = m && m.visitors ? Math.round((m.visits / m.visitors) * 100) / 100 : null;
      const net = newN - churnN;
      const cur = month === months[0];
      html += `<tr${cur ? ' class="total"' : ''}><th>${month.replace('-', '/')}${cur ? '<small>（今月・途中）</small>' : ''}</th>
        <td class="num">${newN}</td><td class="num">${churnN}</td>
        <td class="num ${net > 0 ? 'good' : net < 0 ? 'bad' : ''}">${net > 0 ? '+' : ''}${net}</td>
        <td class="num">${m ? m.visitors : '<span class="muted">…</span>'}</td>
        <td class="num">${m ? m.visits : '<span class="muted">…</span>'}</td>
        <td class="num">${per != null ? per : '<span class="muted">…</span>'}</td>
        <td class="num">${active != null ? active : '<span class="muted">…</span>'}</td>
      </tr>`;
    }
    html += '</tbody></table></div></div>';
    const loaded = months.filter((mo) => md[mo]).length;
    html += `<p class="admin-help">来院データ: ${loaded}/${months.length} か月分（終わった月は保存済み、今月は12時間ごとに更新）。新規・離反はお客様データ（${fmtBuiltAt(cd.builtAt)} 読み込み）から計算。</p>`;
    box.innerHTML = html;
  }

  function bindMonthlyUi() {
    $('monthly-refresh').addEventListener('click', () => loadMonthly({ force: true }));
  }

  // ---- 月次まとめ（その月の成績を1画面に） ----
  function renderSummaryChips() {
    const box = $('summary-month-chips');
    if (!box) return;
    const months = monthList(13);
    if (!cust.filters.summaryMonth) cust.filters.summaryMonth = months[1] || months[0]; // 初期は前月
    box.innerHTML = months.map((m) => `<button type="button" data-value="${m}" class="${m === cust.filters.summaryMonth ? 'is-active' : ''}">${Number(m.slice(5, 7))}月${m === months[0] ? '<small>（今月）</small>' : ''}</button>`).join('');
  }
  // invert=true は「減るほど良い」指標（離反）
  const diffHtml = (cur, prev, unit = '', invert = false) => {
    if (prev == null || cur == null) return '';
    const d = Math.round((cur - prev) * 100) / 100;
    if (!d) return '<small class="diff flat">前月と同じ</small>';
    const good = invert ? d < 0 : d > 0;
    return `<small class="diff ${good ? 'up' : 'down'}">前月比 ${d > 0 ? '+' : ''}${d}${unit}</small>`;
  };
  function monthMetrics(rows, md, month) {
    const s = monthStart(month); const e = monthEnd(month);
    const newN = rows.filter((r) => r.first && r.first >= s && r.first <= e).length;
    const cs = addDays(s, -60); const ce = addDays(e, -60);
    const churnRows = rows.filter((r) => r.last && r.last >= cs && r.last <= ce && !r.next);
    const m = md[month]; const pm = md[prevMonth(month)];
    const active = m && pm ? new Set([...m.visitorIds, ...pm.visitorIds]).size : (m ? m.visitors : null);
    const per = m && m.visitors ? Math.round((m.visits / m.visitors) * 100) / 100 : null;
    return { newN, churnN: churnRows.length, churnRows, net: newN - churnRows.length, visitors: m ? m.visitors : null, visits: m ? m.visits : null, per, active };
  }
  function renderSummary() {
    const box = $('summary-body');
    if (!box) return;
    const clinic = cust.clinic;
    const cd = cust.data[clinic];
    if (!cd || cd.error) { box.innerHTML = '<p class="admin-help">お客様データを読み込み中…</p>'; return; }
    const md = monthly.data[clinic] || {};
    const month = cust.filters.summaryMonth || monthList(13)[1];
    const rows = rowsWithElapsed(cd);
    const today = rows[0] ? rows[0].today : todayYmd();
    const judged = addDays(today, -60);
    const s = monthStart(month); const e = monthEnd(month);
    const cur = monthMetrics(rows, md, month);
    const prev = monthMetrics(rows, md, prevMonth(month));
    const loaded = patternLoaded(clinic);
    const partial = e > judged;
    const label = `${month.slice(0, 4)}年${Number(month.slice(5, 7))}月`;
    const visits = (r) => Math.max(0, r.count - (r.next ? 1 : 0));

    // 1) 要約
    const tile = (num, unit, name, diff, cls = '') => `<div class="sum-tile ${cls}"><div class="sum-num"><b>${num == null ? '…' : num}</b><span>${unit}</span></div><div class="sum-name">${name}</div>${diff}</div>`;
    let html = `<div class="stats-block sum-head"><h3>${label} の要約${e >= today ? '<small>今月は途中の数字です</small>' : ''}</h3>
      <div class="sum-tiles">
        ${tile(cur.newN, '人', '新規', diffHtml(cur.newN, prev.newN, '人'))}
        ${tile(cur.churnN, '人', '離反', diffHtml(cur.churnN, prev.churnN, '人', true), 'bad')}
        ${tile((cur.net > 0 ? '+' : '') + cur.net, '人', '純増', diffHtml(cur.net, prev.net, '人'), cur.net >= 0 ? 'good' : 'bad')}
        ${tile(cur.active, '人', '既存人数', diffHtml(cur.active, prev.active, '人'))}
        ${tile(cur.visitors, '人', '来院人数', diffHtml(cur.visitors, prev.visitors, '人'))}
        ${tile(cur.visits, '回', '来院回数', diffHtml(cur.visits, prev.visits, '回'))}
        ${tile(cur.per, '回', '一人当たり', diffHtml(cur.per, prev.per, '回'))}
      </div>
      ${loaded ? '' : `<p class="admin-help">来院人数・来院回数・既存人数・初回メニュー・曜日×時間帯は、来院データを読み込むと出ます。${patternNoteHtml()}</p>`}
    </div>`;

    // 2) 新規の内訳（初回メニュー別）
    const cohort = rows.filter((r) => r.first && r.first >= s && r.first <= e)
      .map((r) => { const f = loaded ? firstMenuOf(clinic, r) : null; return { ...r, menu: f ? f.menu : (loaded ? '（不明）' : '…') }; });
    const partialNote = partial ? `<small>初回から60日経っていない方を含むため、2回目以降は途中の数字です</small>` : '';
    if (loaded) {
      html += `<div class="stats-block"><h3>新規 ${cohort.length} 人の内訳（初回メニュー別）${partialNote}</h3>
        <div class="stats-table-wrap"><table class="stats-table cohort-table" data-key="menu"><thead><tr><th>初回メニュー</th><th>人数</th><th>2回目</th><th>3回目</th><th>6回目</th><th>次回予約あり</th><th>離反</th></tr></thead><tbody>
        ${[['全体', cohort], ...groupBy(cohort, 'menu')].map(([k, list]) => `<tr class="staff-row"><th><button type="button" class="staff-btn" data-key="menu" data-staff="${escapeHtml(k)}">${escapeHtml(k)} <span class="caret">▾</span></button></th><td class="num">${list.length}</td>${[2, 3, 6].map((n) => pctCell(list.filter((r) => visits(r) >= n).length, list.length)).join('')}<td class="num">${list.filter((r) => !!r.next).length}</td><td class="num bad">${list.filter((r) => r.elapsed >= 60 && !r.next).length}</td></tr>`).join('')}
        </tbody></table></div></div>`;
    }

    // 3) 担当別
    html += `<div class="stats-block"><h3>担当別${partialNote}</h3>
      <div class="sum-2col">
        <div><h4>初回担当（その月の新規をどれだけ残したか）</h4><div class="stats-table-wrap"><table class="stats-table cohort-table" data-key="fs"><thead><tr><th>担当</th><th>新規</th><th>2回目</th><th>3回目</th><th>次回予約あり</th></tr></thead><tbody>
        ${[['全体', cohort], ...groupBy(cohort, 'fs')].map(([k, list]) => `<tr class="staff-row"><th><button type="button" class="staff-btn" data-key="fs" data-staff="${escapeHtml(k)}">${escapeHtml(k)} <span class="caret">▾</span></button></th><td class="num">${list.length}</td>${[2, 3].map((n) => pctCell(list.filter((r) => visits(r) >= n).length, list.length)).join('')}<td class="num">${list.filter((r) => !!r.next).length}</td></tr>`).join('')}
        </tbody></table></div></div>
        <div><h4>最終担当（その月に離反した人の最後の担当）</h4><div class="stats-table-wrap"><table class="stats-table"><thead><tr><th>担当</th><th>離反</th><th>割合</th></tr></thead><tbody>
        ${[['全体', cur.churnRows], ...groupBy(cur.churnRows, 'ls')].map(([k, list]) => `<tr><th>${escapeHtml(k)}</th><td class="num">${list.length}</td><td class="num muted">${pct(list.length, cur.churnRows.length) == null ? '–' : pct(list.length, cur.churnRows.length) + '%'}</td></tr>`).join('')}
        </tbody></table></div></div>
      </div></div>`;

    // 4) 離反した人
    const churnList = cur.churnRows.slice().sort((a, b) => (a.last < b.last ? -1 : a.last > b.last ? 1 : 0));
    html += `<div class="stats-block"><h3>${label} に離反した人 <small>最終来院 ${fmtMD(addDays(s, -60))}〜${fmtMD(addDays(e, -60))}・その後の来院も次回予約も無い ${churnList.length} 人</small></h3>
      <div class="cohort-list">${churnList.map((r) => `<div class="cohort-person">
          <div class="cp-name">${escapeHtml(r.name || '(名前なし)')} 様 <small>カルテ ${escapeHtml(r.code || '-')}</small></div>
          <div class="cp-meta">最終来院 <b>${fmtMD(r.last)}</b>${r.ls ? `（${escapeHtml(r.ls)}）` : ''} ／ 来院 <b>${visits(r)}</b> 回 ／ 初回 ${fmtMD(r.first)}${r.fs ? `（${escapeHtml(r.fs)}）` : ''} ${loaded ? firstMenuHtml(r) : ''}${r.sym && r.sym.length ? ` ／ ${escapeHtml(r.sym.join('・'))}` : ''}</div>
          <button type="button" class="admin-btn-mini" data-compose-sum="${r.id}">文面を作る</button>
        </div>`).join('') || '<p class="admin-help">いません</p>'}</div></div>`;

    // 5) 曜日×時間帯
    if (loaded && md[month] && md[month].slots) {
      const grid = {}; let max = 0; const hours = [];
      for (const list of Object.values(md[month].slots)) for (const sl of list) { const [wd, h] = sl.split('-').map(Number); grid[wd] ||= {}; grid[wd][h] = (grid[wd][h] || 0) + 1; max = Math.max(max, grid[wd][h]); if (!hours.includes(h)) hours.push(h); }
      hours.sort((a, b) => a - b);
      const order = [1, 2, 3, 4, 5, 6, 0];
      html += `<div class="stats-block"><h3>曜日 × 時間帯の来院数<small>濃いほど多い（${label}・${md[month].visits} 回）</small></h3>
        <div class="stats-table-wrap"><table class="stats-table heat-table"><thead><tr><th></th>${hours.map((h) => `<th>${h}時</th>`).join('')}<th>計</th></tr></thead><tbody>
        ${order.map((wd) => { const row = grid[wd] || {}; const tot = Object.values(row).reduce((a, b) => a + b, 0); return `<tr><th>${WD_JP[wd]}</th>${hours.map((h) => { const n = row[h] || 0; const a = max ? n / max : 0; return `<td class="num heat" style="background: rgba(156,135,83,${(a * 0.75).toFixed(2)}); color: ${a > 0.55 ? '#fff' : 'inherit'}">${n || ''}</td>`; }).join('')}<td class="num"><b>${tot}</b></td></tr>`; }).join('')}
        </tbody></table></div></div>`;
    }

    // 6) 症状
    const symC = new Map();
    for (const r of cohort) for (const sy of (r.sym || [])) symC.set(sy, (symC.get(sy) || 0) + 1);
    const top = [...symC.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
    html += `<div class="stats-block"><h3>新規の症状 トップ5<small>${cohort.length} 人中、症状の登録あり ${cohort.filter((r) => r.sym && r.sym.length).length} 人</small></h3>
      ${top.length ? `<div class="sym-bars">${top.map(([k, n]) => `<div class="sym-bar"><span class="sym-label">${escapeHtml(k)}</span><span class="sym-track"><span class="sym-fill" style="width:${Math.round((n / top[0][1]) * 100)}%"></span></span><span class="sym-n">${n}</span></div>`).join('')}</div>` : '<p class="admin-help">登録がありません</p>'}</div>`;

    box.innerHTML = html;
    bindStaffRows(box, cohort);
    box.querySelectorAll('button[data-compose-sum]').forEach((b) => b.addEventListener('click', () => openCompose(churnList.find((r) => String(r.id) === b.dataset.composeSum), 'summary')));
    box.querySelectorAll('button.pattern-load').forEach((b) => b.addEventListener('click', () => loadMonthly()));
  }

  // ---- 空き枠の案内（埋めたい日と時間帯 → その時間帯に来る人 → 文面コピー → 連絡済み → 結果） ----
  const DEFAULT_INVITE_TEMPLATE =
`【空き枠のご案内】
リカバリー鍼灸院 {clinic}です。いつもご利用ありがとうございます。

{date} の{time}に空きがあります。
最近、お身体の調子はいかがでしょうか。ご都合が合えば、この機会にぜひご利用ください。

ご予約は、このトークへのご返信、またはお電話（{phone}）で承ります。
空き状況はこちらからもご覧いただけます。
{url}

※ 先着順のため、埋まってしまった場合はご容赦ください。`;

  const BANDS = [
    { id: 'am', name: '午前', range: '9〜12時', from: 9, to: 12 },
    { id: 'noon', name: '昼', range: '12〜15時', from: 12, to: 15 },
    { id: 'pm', name: '夕方', range: '15時〜', from: 15, to: 24 },
  ];
  const bandInfo = (id) => BANDS.find((b) => b.id === id) || BANDS[0];
  const inv = { date: '', band: 'am', day: null, loadingDay: false, contacted: {}, template: null };

  async function loadInvite({ date, band } = {}) {
    if (date) inv.date = date;
    if (band) inv.band = band;
    if (!inv.date) { const d = new Date(`${todayYmd()}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); inv.date = d.toISOString().slice(0, 10); }
    $('inv-date').value = inv.date;
    if (inv.template == null) await loadInviteTemplate();
    renderInviteText();
    renderBandButtons();
    await Promise.all([loadInviteDay(), loadContacted()]);
    renderInviteList();
    if (!patternLoaded(cust.clinic) && !monthly.loading) loadMonthly();
  }

  async function loadInviteTemplate() {
    try {
      const r = await apiFetch('/api/admin/settings');
      const d = await r.json();
      inv.template = (d.settings && d.settings.inviteTemplate) || DEFAULT_INVITE_TEMPLATE;
    } catch { inv.template = DEFAULT_INVITE_TEMPLATE; }
  }
  const invDateLabel = () => `${fmtMD(inv.date)}（${WD_JP[new Date(`${inv.date}T00:00:00Z`).getUTCDay()]}）`;
  const invBandLabel = () => { const b = bandInfo(inv.band); return `${b.name}（${b.range}）`; };
  function fillInvite(body) {
    const c = CLINICS[cust.clinic] || { name: '', phone: '' };
    return String(body)
      .replace(/\{date\}/g, invDateLabel())
      .replace(/\{time\}/g, invBandLabel())
      .replace(/\{clinic\}/g, c.name)
      .replace(/\{phone\}/g, c.phone)
      .replace(/\{url\}/g, location.origin + '/');
  }
  function renderInviteText() { const ta = $('inv-text'); if (ta) ta.value = fillInvite(inv.template || DEFAULT_INVITE_TEMPLATE); }

  // 時間帯ボタン（その時間帯の空き枠数つき）
  function renderBandButtons() {
    const box = $('inv-bands');
    if (!box) return;
    const free = bandFreeCounts();
    box.innerHTML = BANDS.map((b) => `<button type="button" data-value="${b.id}" class="${b.id === inv.band ? 'is-active' : ''}">${b.name}<small>${b.range}${free ? `・空き ${free[b.id]} 枠` : ''}</small></button>`).join('');
    box.querySelectorAll('button').forEach((btn) => btn.addEventListener('click', () => { inv.band = btn.dataset.value; renderBandButtons(); renderInviteText(); renderInviteGrid(); renderInviteList(); }));
  }
  function bandFreeCounts() {
    const d = inv.day;
    if (!d || d.error || d.outOfRange || !d.staff || !d.staff.length) return null;
    const allBlocks = d.blocks['*'] || [];
    const out = { am: 0, noon: 0, pm: 0 };
    for (const slot of d.axis) for (const s of d.staff) {
      let st = cellState(d, s.id, slot);
      if (st === 'free' && allBlocks.includes(slot)) st = 'block-all';
      if (st === 'free') out[bandOf(Number(slot.slice(0, 2)))]++;
    }
    return out;
  }

  async function loadInviteDay() {
    inv.loadingDay = true; inv.day = null;
    renderInviteGrid();
    try {
      const r = await apiFetch(`/api/busy?clinic=${cust.clinic}&date=${inv.date}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.message || d.error || 'error');
      inv.day = d;
    } catch (e) { inv.day = { error: (e && e.message) || String(e) }; }
    finally { inv.loadingDay = false; renderInviteGrid(); renderBandButtons(); }
  }
  // その日の空き（スタッフ×30分）。選んだ時間帯の行を強調。目安表示（タップで時間帯を選べる）
  function renderInviteGrid() {
    const box = $('inv-grid');
    if (!box) return;
    const d = inv.day;
    if (inv.loadingDay && !d) { box.innerHTML = '<p class="admin-help">空き状況を読み込み中…</p>'; return; }
    if (!d) return;
    if (d.error) { box.innerHTML = `<p class="admin-error">${escapeHtml(d.error)}</p>`; return; }
    if (d.outOfRange || !d.staff.length) { box.innerHTML = '<div class="churn-empty">この日はシフトが入っていないか、表示できる範囲外です</div>'; return; }
    const allBlocks = d.blocks['*'] || [];
    let html = '<table class="blk-grid"><thead><tr><th></th>' + d.staff.map((s) => `<th>${escapeHtml(s.name)}</th>`).join('') + '</tr></thead><tbody>';
    for (const slot of d.axis) {
      const band = bandOf(Number(slot.slice(0, 2)));
      html += `<tr class="${band === inv.band ? 'inv-selected' : 'inv-dim'}"><th>${slot}</th>`;
      for (const s of d.staff) {
        let st = cellState(d, s.id, slot);
        if (st === 'free' && allBlocks.includes(slot)) st = 'block-all';
        html += st === 'free'
          ? `<td class="blk-cell blk-free"><button type="button" data-pick="${band}" title="この時間帯を選ぶ">空き</button></td>`
          : `<td class="blk-cell blk-${st}">${st === 'res' ? '予約' : st === 'block' || st === 'block-all' ? 'ブロック' : ''}</td>`;
      }
      html += '</tr>';
    }
    html += '</tbody></table>';
    const free = bandFreeCounts();
    box.innerHTML = `<p class="churn-summary">${invDateLabel()} 出勤 ${d.staff.length} 人 ／ 空き: 午前 <b>${free.am}</b>・昼 <b>${free.noon}</b>・夕方 <b>${free.pm}</b> 枠（30分単位）</p>` + html;
    box.querySelectorAll('button[data-pick]').forEach((b) => b.addEventListener('click', () => { inv.band = b.dataset.pick; renderBandButtons(); renderInviteText(); renderInviteGrid(); renderInviteList(); }));
  }

  async function loadContacted() {
    try {
      const r = await apiFetch(`/api/admin/customers?clinic=${cust.clinic}&contacted=1`);
      const d = await r.json();
      inv.contacted = d.contacted || {};
    } catch { inv.contacted = {}; }
  }
  function lastContact(id) { const l = inv.contacted[String(id)]; return l && l.length ? l[l.length - 1] : null; }

  // 候補: 次回予約なしで、選んだ時間帯に来ている人。既存＝最終来院 14〜56 日、離反＝60〜365 日
  //   「曜日も合わせる」ON: その曜日×時間帯に来たことがある人。OFF: 曜日を問わずその時間帯に来ている人
  function inviteCandidates() {
    const d = cust.data[cust.clinic];
    if (!d || d.error || !patternLoaded(cust.clinic)) return [];
    const scope = cust.filters.invScope;
    const sameWd = cust.filters.invWd !== 'any';
    const wd = String(new Date(`${inv.date}T00:00:00Z`).getUTCDay());
    const band = inv.band;
    const today = todayYmd();
    const staffNames = inv.day && inv.day.staff ? inv.day.staff.map((s) => s.name) : [];
    const nextF = cust.filters.invNext || 'none';
    const lastF = cust.filters.invLast || 'all';
    return rowsWithElapsed(d)
      .filter((r) => r.elapsed != null && (nextF === 'all' ? true : nextF === 'has' ? !!r.next : !r.next))
      .filter((r) => (scope !== 'churn' && r.elapsed >= 14 && r.elapsed <= 56) || (scope !== 'existing' && r.elapsed >= 60 && r.elapsed <= 365))
      .map((r) => {
        const p = visitPattern(cust.clinic, r.id);
        if (!p) return null;
        let inBand = 0; let inWdBand = 0;
        for (const [k, v] of p.combo) { const [w, b] = k.split('-'); if (b === band) { inBand += v; if (w === wd) inWdBand += v; } }
        if (sameWd ? !inWdBand : !inBand) return null;
        const share = inBand / p.total;
        let score = (sameWd ? inWdBand * 2 : 0) + inBand + share * 3;
        const why = [];
        why.push(sameWd ? `${WD_JP[wd]}曜の${bandInfo(band).name}に ${inWdBand} 回` : `${bandInfo(band).name}に ${inBand}/${p.total} 回`);
        if (sameWd) why.push(`${bandInfo(band).name}は全体で ${inBand}/${p.total} 回`);
        if (r.elapsed >= 14 && r.elapsed <= 56) score += 2;
        if (r.ls && staffNames.includes(r.ls)) { score += 1; why.push(`前回の担当 ${r.ls} が出勤`); }
        const lc = lastContact(r.id);
        const recent = lc && lc.at.slice(0, 10) >= addDays(today, -14);
        return { ...r, score, why, lc, recent, inBand, inWdBand, total: p.total, mainBand: p.band === band };
      })
      .filter(Boolean)
      .filter((r) => {
        const days = r.lc ? daysBetween(r.lc.at.slice(0, 10), today) : null;
        if (lastF === 'never') return !r.lc;
        if (lastF === 'over14') return !r.lc || days >= 14;
        if (lastF === 'over30') return !r.lc || days >= 30;
        if (lastF === 'within14') return !!r.lc && days < 14;
        return true;
      })
      .sort((a, b) => (a.recent - b.recent) || (b.score - a.score) || (a.elapsed - b.elapsed));
  }

  function renderInviteList() {
    const list = $('inv-list');
    if (!list) return;
    const d = cust.data[cust.clinic];
    if (!d || d.error) { list.innerHTML = '<p class="admin-help">お客様データを読み込み中…</p>'; return; }
    if (!patternLoaded(cust.clinic)) { list.innerHTML = `<p class="admin-help">来院の傾向（直近12か月）を読み込み中…${monthly.loading ? '' : patternNoteHtml()}</p>`; return; }
    const rows = inviteCandidates();
    const b = bandInfo(inv.band);
    const wd = WD_JP[new Date(`${inv.date}T00:00:00Z`).getUTCDay()];
    const main = rows.filter((r) => r.mainBand && !r.recent).length;
    let html = `<p class="churn-summary">${cust.filters.invWd !== 'any' ? `${wd}曜の` : ''}<b>${b.name}（${b.range}）</b>に来ている人 <b>${rows.length}</b> 人${main ? `（うち${b.name}が一番多い人: <b>${main}</b> 人）` : ''}</p>`;
    for (const r of rows) {
      const cls = ['churn-row', 'inv-row'];
      if (r.recent) cls.push('is-contacted');
      if (r.mainBand && !r.recent) cls.push('is-soon');
      const kind = r.elapsed >= 60 ? `<span class="tag tag-churn">離反 ${r.elapsed}日</span>` : `<span class="tag tag-exist">既存 ${r.elapsed}日</span>`;
      const lc = r.lc ? `<span class="contacted-mark">連絡済 ${fmtMD(r.lc.at.slice(0, 10))}${r.lc.date ? `（${fmtMD(r.lc.date)} ${escapeHtml(r.lc.time)} の案内）` : ''}</span>` : '';
      html += `<div class="${cls.join(' ')}" data-id="${r.id}">
        <div class="churn-name">${escapeHtml(r.name || '(名前なし)')} 様 <small>カルテ ${escapeHtml(r.code || '-')}</small> ${kind}${lineTagHtml(r.id)}${r.mainBand ? `<span class="tag tag-main">${b.name}が多い</span>` : ''}</div>
        <div class="inv-actions">
          ${lineSendable(r.id) ? `<button type="button" class="admin-btn-mini primary-mini" data-line-send="${r.id}">LINE で送る</button><button type="button" class="admin-btn-mini" data-contact="${r.id}">コピーして連絡済みに</button>` : `<button type="button" class="admin-btn-mini primary-mini" data-contact="${r.id}">コピーして連絡済みに</button>`}
          ${r.lc ? `<button type="button" class="admin-btn-mini" data-uncontact="${r.id}">取り消す</button>` : ''}
        </div>
        <div class="churn-meta">最終来院 <b>${fmtMD(r.last)}</b>${r.ls ? `（${escapeHtml(r.ls)}）` : ''} ／ ${r.next ? `次回予約 <b>${fmtMD(r.next)}</b>` : '<span class="no-next">次回予約なし</span>'} ／ 来院 <b>${r.count}</b> 回${r.sym && r.sym.length ? ` ／ ${escapeHtml(r.sym.join('・'))}` : ''}<br><span class="pattern">${escapeHtml(r.why.join('・'))}</span>${lc ? `<br>${lc}` : ''}</div>
      </div>`;
    }
    if (!rows.length) html += '<div class="churn-empty">該当するお客様はいません（「曜日を問わない」や「最後に案内した時」の条件を広げると増えます）</div>';
    list.innerHTML = html;
    list.querySelectorAll('button[data-contact]').forEach((x) => x.addEventListener('click', () => markContacted(x.dataset.contact, true)));
    list.querySelectorAll('button[data-uncontact]').forEach((x) => x.addEventListener('click', () => markContacted(x.dataset.uncontact, false)));
    list.querySelectorAll('button[data-line-send]').forEach((x) => x.addEventListener('click', () => sendInviteLine(rows.find((r) => String(r.id) === x.dataset.lineSend))));
    list.querySelectorAll('button.pattern-load').forEach((x) => x.addEventListener('click', () => loadMonthly()));
    renderInviteResults();
  }

  // 空き枠の案内を LINE で送る → 送れたら「連絡済み」にも自動で入る（サーバー側で記録）
  async function sendInviteLine(person) {
    if (!person) return;
    const d = await sendLineTo(person, $('inv-text').value, { kind: 'invite', contact: true, date: inv.date, time: bandInfo(inv.band).name });
    if (!d) return;
    if (d.contacted) inv.contacted = d.contacted; else await loadContacted();
    const info = $('inv-info'); info.textContent = `${person.name} 様に LINE で送り、連絡済みにしました。`; info.hidden = false; setTimeout(() => { info.hidden = true; }, 3000);
    renderInviteList();
  }

  async function markContacted(id, on) {
    if (on) {
      const ok = await copyToClipboard($('inv-text').value);
      const info = $('inv-info');
      info.textContent = ok ? '文面をコピーしました。公式LINEやSMSに貼って送ってください。' : 'コピーできませんでした。文面を選択してコピーしてください。';
      info.hidden = false; setTimeout(() => { info.hidden = true; }, 2500);
    }
    try {
      const r = await apiFetch('/api/admin/customers', { method: 'POST', body: { clinic: cust.clinic, action: on ? 'contact' : 'uncontact', customerId: id, date: inv.date, time: bandInfo(inv.band).name } });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || '保存に失敗');
      inv.contacted = d.contacted || {};
    } catch (e) { alert('連絡済みを保存できませんでした: ' + ((e && e.message) || e)); }
    renderInviteList();
  }

  // 結果: 直近90日に連絡した人のうち、次回予約が入った／来院した人
  function renderInviteResults() {
    const box = $('inv-results');
    if (!box) return;
    const d = cust.data[cust.clinic];
    if (!d || d.error) return;
    const byId = new Map(rowsWithElapsed(d).map((r) => [String(r.id), r]));
    const since = addDays(todayYmd(), -90);
    const items = [];
    for (const [id, list] of Object.entries(inv.contacted)) {
      const lc = list[list.length - 1];
      if (!lc || lc.at.slice(0, 10) < since) continue;
      const r = byId.get(id);
      if (!r) continue;
      const booked = !!r.next || (r.last && r.last >= lc.at.slice(0, 10));
      items.push({ r, lc, booked });
    }
    items.sort((a, b) => (a.lc.at < b.lc.at ? 1 : -1));
    const n = items.length; const ok = items.filter((x) => x.booked).length;
    box.innerHTML = n
      ? `<p class="churn-summary">連絡 <b>${n}</b> 人 → 予約・来院 <b>${ok}</b> 人（${pct(ok, n)}%）</p><div class="inv-results">${items.map(({ r, lc, booked }) => `<div class="inv-result ${booked ? 'ok' : ''}"><span>${fmtMD(lc.at.slice(0, 10))} 連絡</span><b>${escapeHtml(r.name)}</b><span>${lc.date ? `${fmtMD(lc.date)} ${escapeHtml(lc.time)} の案内` : ''}</span><span class="res">${booked ? (r.next ? `予約あり ${fmtMD(r.next)}` : `来院 ${fmtMD(r.last)}`) : 'まだ'}</span></div>`).join('')}</div>`
      : '<p class="admin-help">まだ連絡の記録がありません。</p>';
  }

  function bindInviteUi() {
    if (!$('inv-date')) return;
    const shift = (n) => { const dt = new Date(`${inv.date || todayYmd()}T00:00:00Z`); dt.setUTCDate(dt.getUTCDate() + n); loadInvite({ date: dt.toISOString().slice(0, 10) }); };
    $('inv-prev').addEventListener('click', () => shift(-1));
    $('inv-next').addEventListener('click', () => shift(1));
    $('inv-date').addEventListener('change', (e) => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) loadInvite({ date: e.target.value }); });
    $('inv-copy').addEventListener('click', async () => {
      const ok = await copyToClipboard($('inv-text').value);
      const info = $('inv-info'); info.textContent = ok ? 'コピーしました。' : 'コピーできませんでした。'; info.hidden = false; setTimeout(() => { info.hidden = true; }, 2000);
    });
    const saveTpl = async (body) => {
      const r = await apiFetch('/api/admin/settings');
      const cur = (await r.json()).settings || {};
      const w = await apiFetch('/api/admin/settings', { method: 'PUT', body: { ...cur, inviteTemplate: body } });
      if (!w.ok) throw new Error('保存に失敗');
    };
    $('inv-save-template').addEventListener('click', async () => {
      // 入力欄は差し込み済みなので、日付・時間帯・院名などを差し込み記号に戻してテンプレートにする
      const c = CLINICS[cust.clinic] || { name: '', phone: '' };
      const body = $('inv-text').value
        .split(invDateLabel()).join('{date}').split(invBandLabel()).join('{time}')
        .split(c.name).join('{clinic}').split(c.phone).join('{phone}').split(location.origin + '/').join('{url}');
      try { await saveTpl(body); inv.template = body; const info = $('inv-info'); info.textContent = 'テンプレートを保存しました。'; info.hidden = false; setTimeout(() => { info.hidden = true; }, 2000); }
      catch (e) { alert('保存できませんでした: ' + ((e && e.message) || e)); }
    });
    $('inv-reset-template').addEventListener('click', async () => {
      if (!confirm('案内の文面を初期に戻しますか？')) return;
      try { await saveTpl(''); inv.template = DEFAULT_INVITE_TEMPLATE; renderInviteText(); } catch { /* ignore */ }
    });
  }

  // ---- LINE連携（ミツカル「マルミ」の LINE連携を院ごとに写したもの）----
  //   LINE の一覧は Webhook（友だち追加・メッセージ）と「友だち一覧を取り込む」で増える。お客様と手で結ぶ
  //   API はすべて /api/admin/customers に相乗り（?line=1 / action:'line_*'）。お客様は保存済みのお客様データから探す
  const LINE_SECTIONS = ['line', 'invite', 'retention', 'churn', 'stats', 'summary'];
  const line = { data: {}, loading: {}, mode: 'customer', q: '', onlyUnlinked: true, onlyMessaged: true, picking: null, pickQ: '', talk: null, talkMsgs: null, sending: false };
  const LINE_SHOW_MAX = 200;
  const toHira = (s) => String(s || '').normalize('NFKC').replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[\s　]/g, '').toLowerCase();
  function fmtDT(iso) { if (!iso) return ''; const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; }

  async function loadLine(clinic, { force = false } = {}) {
    clinic = clinic || cust.clinic;
    if (line.data[clinic] && !force) { afterLineLoad(); return; }
    if (line.loading[clinic]) return;
    line.loading[clinic] = true;
    try {
      const r = await apiFetch(`/api/admin/customers?clinic=${clinic}&line=1`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || 'error');
      line.data[clinic] = d;
    } catch (e) {
      if (e && e.message !== 'unauthorized') line.data[clinic] = { error: (e && e.message) || String(e), users: [], sent: {}, status: {} };
    } finally { line.loading[clinic] = false; afterLineLoad(); }
  }
  function afterLineLoad() {
    const s = currentSection();
    if (s === 'line') renderLine();
    else if (s === 'invite') renderInviteList();
    else if (s === 'retention' || s === 'churn') renderCustomerViews();
    if (cust.selected) updateComposeLineButton();
  }
  // お客様 ID → 結んだ LINE（[{ userId, name, followed }]）
  function lineUsersOf(customerId) {
    const d = line.data[cust.clinic];
    if (!d || !d.users) return [];
    return d.users.filter((u) => u.customers.some((c) => c.id === Number(customerId)));
  }
  function lineSendable(customerId) { return lineUsersOf(customerId).some((u) => u.followed !== false); }
  function lastLineSent(customerId) { const d = line.data[cust.clinic]; const l = d && d.sent ? d.sent[String(customerId)] : null; return l && l.length ? l[0] : null; }
  function lineTagHtml(customerId) {
    const us = lineUsersOf(customerId);
    if (!us.length) return '';
    const s = lastLineSent(customerId);
    return `<span class="tag tag-line" title="LINE: ${escapeHtml(us.map((u) => u.name || '（表示名なし）').join('・'))}">LINE${s ? ` 送信 ${fmtMD(s.at.slice(0, 10))}` : ''}</span>`;
  }

  // 1人に送る（送る前に確認）。opts: { kind, contact, date, time }
  async function sendLineTo(person, text, opts = {}) {
    if (line.sending) return null;
    const us = lineUsersOf(person.id).filter((u) => u.followed !== false);
    if (!us.length) { alert('このお客様は LINE と結びついていないか、ブロック中です。'); return null; }
    if (!String(text || '').trim()) { alert('文面が空です。'); return null; }
    const names = us.map((u) => `「${u.name || '表示名なし'}」`).join('と');
    const head = String(text).trim().split('\n').slice(0, 3).join('\n');
    if (!confirm(`${person.name || ''} 様の LINE ${names} に、この文面を送ります。\n（1通として数えます。取り消しはできません）\n\n${head}${String(text).trim().split('\n').length > 3 ? '\n…' : ''}\n\n送りますか？`)) return null;
    line.sending = true;
    try {
      const r = await apiFetch('/api/admin/customers', { method: 'POST', body: { clinic: cust.clinic, action: 'line_send', customerId: person.id, text, kind: opts.kind || '', contact: !!opts.contact, date: opts.date || '', time: opts.time || '' } });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || '送れませんでした');
      const ld = line.data[cust.clinic];
      if (ld) { ld.sent = ld.sent || {}; ld.sent[String(person.id)] = [{ at: d.at, kind: opts.kind || '' }, ...(ld.sent[String(person.id)] || [])]; }
      return d;
    } catch (e) { alert('LINE で送れませんでした: ' + ((e && e.message) || e)); return null; }
    finally { line.sending = false; }
  }

  function renderLineConfig() {
    const box = $('line-config');
    if (!box) return;
    const d = line.data[cust.clinic];
    const st = (d && d.status) || {};
    const hook = `${location.origin}/api/line-webhook?clinic=${cust.clinic}`;
    const missing = [!st.token && st.tokenEnv, !st.secret && st.secretEnv].filter(Boolean);
    const stops = [!st.token && '友だちの取り込み・LINE で送る・表示名の取得', !st.secret && 'Webhook（友だち追加・メッセージの受け取り）'].filter(Boolean).join('、');
    box.innerHTML = `${d && d.error ? `<p class="admin-error">LINE の一覧を読めませんでした: ${escapeHtml(d.error)}</p>` : ''}
      ${d && !d.error && missing.length ? `<p class="admin-error">LINE の鍵が未設定です（${missing.map((x) => `<code class="admin-code">${escapeHtml(x)}</code>`).join('・')}）。Vercel の環境変数に入れるまで、${stops} は動きません。</p>` : ''}
      <p class="admin-help line-hook">Webhook URL（${escapeHtml(CLINICS[cust.clinic].name)}の LINE Official Account Manager → 設定 → Messaging API に入れる）: <code class="admin-code">${escapeHtml(hook)}</code> <button type="button" class="admin-btn-mini" id="line-hook-copy">コピー</button></p>`;
    $('line-hook-copy').addEventListener('click', async () => { const ok = await copyToClipboard(hook); showLineInfo(ok ? 'Webhook URL をコピーしました。' : 'コピーできませんでした。'); });
  }
  function showLineInfo(text, ms = 3000) { const el = $('line-info'); if (!el) return; el.textContent = text; el.hidden = false; clearTimeout(showLineInfo._t); showLineInfo._t = setTimeout(() => { el.hidden = true; }, ms); }

  function renderLine() {
    renderLineConfig();
    const list = $('line-list');
    if (!list) return;
    const d = line.data[cust.clinic];
    document.querySelectorAll('#line-mode button').forEach((b) => b.classList.toggle('is-active', b.dataset.value === line.mode));
    $('line-q').placeholder = line.mode === 'customer' ? 'お名前・ふりがな・カルテ番号で探す' : '表示名・最後の文・お名前・カルテ番号で探す';
    $('line-only-messaged-wrap').hidden = line.mode !== 'line';
    if (!d) { list.innerHTML = '<p class="admin-help">LINE の一覧を読み込み中…</p>'; return; }
    const users = d.users || [];
    $('line-count').textContent = `LINE ${users.length.toLocaleString()}件・結んだ LINE ${users.filter((u) => u.customers.length).length}件`;
    $('line-import').disabled = !(d.status && d.status.token);
    if (line.mode === 'customer') renderLineByCustomer(list, users); else renderLineByLine(list, users);
  }

  // お客様から結ぶ: 保存済みのお客様（最終来院が近い順）→「LINEを選ぶ」
  function renderLineByCustomer(list, users) {
    const cd = cust.data[cust.clinic];
    if (!cd || cd.error) { list.innerHTML = cd && cd.error ? `<p class="admin-error">お客様データを読めませんでした: ${escapeHtml(cd.error)}</p>` : '<p class="admin-help">お客様データを読み込み中…</p>'; return; }
    const k = toHira(line.q);
    const rows = rowsWithElapsed(cd).filter((r) => {
      if (line.onlyUnlinked && lineUsersOf(r.id).length) return false;
      if (!k) return true;
      return toHira(r.name).includes(k) || toHira(r.kana).includes(k) || String(r.code || '').includes(k);
    });
    let html = `<p class="churn-summary">${cd.rows.length.toLocaleString()}人中 <b>${rows.length.toLocaleString()}</b> 人（最終来院が近い順${rows.length > LINE_SHOW_MAX ? `・先頭 ${LINE_SHOW_MAX} 人を表示。名前で絞ってください` : ''}）</p>`;
    for (const r of rows.slice(0, LINE_SHOW_MAX)) {
      const linked = lineUsersOf(r.id);
      html += `<div class="churn-row line-row" data-id="${r.id}">
        <div class="churn-name">${escapeHtml(r.name || '(名前なし)')} 様 <small>カルテ ${escapeHtml(r.code || '-')}</small></div>
        <button type="button" class="admin-btn-mini primary-mini" data-pick-line="${r.id}">${linked.length ? '＋ 別の LINE' : 'LINEを選ぶ'}</button>
        <div class="churn-meta">最終来院 <b>${fmtMD(r.last)}</b>（${r.elapsed}日前）／ 来院 <b>${r.count}</b> 回
          <div class="line-links">${linked.length ? linked.map((u) => `<span class="line-chip">LINE: ${escapeHtml(u.name || '（表示名なし）')}${u.followed === false ? '（ブロック中）' : ''}<button type="button" data-unlink="${escapeHtml(u.userId)}" data-cid="${r.id}" aria-label="外す" title="結びを外す">×</button></span>`).join('') : '<span class="line-none">LINE 未連携</span>'}</div>
          ${line.picking === `c:${r.id}` ? '<div class="line-picker"><div class="line-toolbar"><input type="search" class="line-pick-q" placeholder="LINE の表示名・最後の文で探す" autocomplete="off"><button type="button" class="admin-btn-mini line-pick-close">閉じる</button></div><div class="line-choices"></div></div>' : ''}
        </div>
      </div>`;
    }
    if (!rows.length) html += '<div class="churn-empty">該当するお客様はいません</div>';
    list.innerHTML = html;
    list.querySelectorAll('[data-pick-line]').forEach((b) => b.addEventListener('click', () => { line.picking = `c:${b.dataset.pickLine}`; line.pickQ = ''; renderLine(); focusPicker(); }));
    bindUnlinkButtons(list);
    bindPicker(list, users);
  }

  // LINE の一覧: 表示名・最後の文・最終日時・結んだお客様 →「お客様を選ぶ」
  function renderLineByLine(list, users) {
    const k = toHira(line.q);
    const rows = users.filter((u) => {
      if (line.onlyUnlinked && u.customers.length) return false;
      if (line.onlyMessaged && !k && !u.lastText && !u.customers.length) return false;
      if (!k) return true;
      return toHira(u.name).includes(k) || toHira(u.lastText).includes(k) || u.customers.some((c) => toHira(c.name).includes(k) || String(c.code).includes(k));
    });
    let html = `<p class="churn-summary"><b>${rows.length.toLocaleString()}</b> 件（新しく動いた順${rows.length > LINE_SHOW_MAX ? `・先頭 ${LINE_SHOW_MAX} 件を表示` : ''}）</p>`;
    if (!users.length) html += '<div class="churn-empty">まだ LINE がありません。Webhook を設定すると友だち追加・メッセージがあった LINE から順に並びます。「友だち一覧を取り込む」で今の友だちをまとめて入れられます。</div>';
    for (const u of rows.slice(0, LINE_SHOW_MAX)) {
      const cls = ['churn-row', 'line-row'];
      if (u.customers.length) cls.push('is-linked');
      html += `<div class="${cls.join(' ')}">
        <div class="churn-name">${escapeHtml(u.name || '（表示名なし）')}${u.followed === false ? ' <span class="tag tag-churn">ブロック中</span>' : ''}</div>
        <div class="inv-actions">
          <button type="button" class="admin-btn-mini primary-mini" data-pick-cust="${escapeHtml(u.userId)}">${u.customers.length ? '＋ お客様' : 'お客様を選ぶ'}</button>
          <button type="button" class="admin-btn-mini" data-talk="${escapeHtml(u.userId)}">${line.talk === u.userId ? 'やり取りを閉じる' : 'やり取り'}</button>
        </div>
        <div class="churn-meta">${u.lastAt ? `最終 ${fmtDT(u.lastAt)}` : ''}${u.lastText ? `「${escapeHtml(u.lastText)}」` : ''}${!u.lastAt && !u.lastText ? '<span class="muted">メッセージなし</span>' : ''}
          <div class="line-links">${u.customers.length ? u.customers.map((c) => `<span class="line-chip">${escapeHtml(c.name || '')} 様（カルテ ${escapeHtml(c.code || '-')}）<button type="button" data-unlink="${escapeHtml(u.userId)}" data-cid="${c.id}" aria-label="外す" title="結びを外す">×</button></span>`).join('') : '<span class="line-none">未連携</span>'}</div>
          ${line.picking === `u:${u.userId}` ? '<div class="line-picker"><div class="line-toolbar"><input type="search" class="line-pick-q" placeholder="お名前・ふりがな・カルテ番号で探す" autocomplete="off"><button type="button" class="admin-btn-mini line-pick-close">閉じる</button></div><div class="line-choices"></div></div>' : ''}
          ${line.talk === u.userId ? `<div class="line-talk">${line.talkMsgs == null ? '<p class="admin-help">読み込み中…</p>' : line.talkMsgs.length ? line.talkMsgs.map((m) => `<div class="line-msg ${m.dir}"><small>${fmtDT(m.at)} ${m.dir === 'out' ? '送信' : '受信'}</small>${escapeHtml(m.text)}</div>`).join('') : '<p class="admin-help">記録されたやり取りはありません（Webhook で受けた分と、ここから送った分だけ残ります）</p>'}</div>` : ''}
        </div>
      </div>`;
    }
    list.innerHTML = html;
    list.querySelectorAll('[data-pick-cust]').forEach((b) => b.addEventListener('click', () => { line.picking = `u:${b.dataset.pickCust}`; line.pickQ = ''; renderLine(); focusPicker(); }));
    list.querySelectorAll('[data-talk]').forEach((b) => b.addEventListener('click', () => openTalk(b.dataset.talk)));
    bindUnlinkButtons(list);
    bindPicker(list, users);
  }

  async function openTalk(userId) {
    if (line.talk === userId) { line.talk = null; renderLine(); return; }
    line.talk = userId; line.talkMsgs = null; renderLine();
    try {
      const r = await apiFetch(`/api/admin/customers?clinic=${cust.clinic}&talk=${encodeURIComponent(userId)}`);
      const d = await r.json();
      line.talkMsgs = r.ok ? (d.messages || []) : [];
    } catch { line.talkMsgs = []; }
    if (line.talk === userId) renderLine();
  }
  function focusPicker() { const el = document.querySelector('#line-list .line-pick-q'); if (el) el.focus(); }

  // 選ぶ欄（候補だけを描き直して、入力欄のフォーカスを保つ）
  function bindPicker(list, users) {
    const box = list.querySelector('.line-picker');
    if (!box) return;
    const input = box.querySelector('.line-pick-q');
    const out = box.querySelector('.line-choices');
    box.querySelector('.line-pick-close').addEventListener('click', () => { line.picking = null; renderLine(); });
    const draw = () => {
      const k = toHira(line.pickQ);
      if (line.picking.startsWith('c:')) {
        const cid = Number(line.picking.slice(2));
        const cands = users.filter((u) => !k || toHira(u.name).includes(k) || toHira(u.lastText).includes(k)).slice(0, 30);
        out.innerHTML = cands.length ? cands.map((u) => `<button type="button" data-choose-user="${escapeHtml(u.userId)}"${u.customers.some((c) => c.id === cid) ? ' disabled' : ''}><b>${escapeHtml(u.name || '（表示名なし）')}</b><small>${u.lastAt ? fmtDT(u.lastAt) : ''}${u.lastText ? `「${escapeHtml(u.lastText.slice(0, 24))}」` : ''}${u.customers.length ? `　結び済み: ${escapeHtml(u.customers.map((c) => c.name || c.code).join('・'))}` : ''}${u.followed === false ? '　ブロック中' : ''}</small></button>`).join('') : '<p class="admin-help">該当する LINE がありません</p>';
        out.querySelectorAll('[data-choose-user]').forEach((b) => b.addEventListener('click', () => {
          const u = users.find((x) => x.userId === b.dataset.chooseUser);
          const r = (cust.data[cust.clinic].rows || []).find((x) => x.id === cid);
          if (u && r) saveLink(u, [...u.customers, { id: r.id, name: r.name, code: r.code }]);
        }));
      } else {
        const userId = line.picking.slice(2);
        const u = users.find((x) => x.userId === userId);
        const cd = cust.data[cust.clinic];
        if (!cd || cd.error) { out.innerHTML = '<p class="admin-help">お客様データを読み込み中…</p>'; return; }
        const cands = k ? cd.rows.filter((r) => toHira(r.name).includes(k) || toHira(r.kana).includes(k) || String(r.code || '').includes(k)).slice(0, 30) : [];
        out.innerHTML = !k ? '<p class="admin-help">お名前・ふりがな・カルテ番号を入れてください（最終来院 400 日以内の方から探します）</p>'
          : cands.length ? cands.map((r) => `<button type="button" data-choose-cust="${r.id}"${u && u.customers.some((c) => c.id === r.id) ? ' disabled' : ''}><b>${escapeHtml(r.name)} 様</b><small>カルテ ${escapeHtml(r.code || '-')}・最終来院 ${fmtMD(r.last)}${lineUsersOf(r.id).length ? '・別の LINE と結び済み' : ''}</small></button>`).join('') : '<p class="admin-help">該当するお客様がいません</p>';
        out.querySelectorAll('[data-choose-cust]').forEach((b) => b.addEventListener('click', () => {
          const r = cd.rows.find((x) => String(x.id) === b.dataset.chooseCust);
          if (u && r) saveLink(u, [...u.customers, { id: r.id, name: r.name, code: r.code }]);
        }));
      }
    };
    input.value = line.pickQ;
    input.addEventListener('input', () => { line.pickQ = input.value; draw(); });
    draw();
  }
  function bindUnlinkButtons(list) {
    list.querySelectorAll('[data-unlink]').forEach((b) => b.addEventListener('click', () => {
      const users = (line.data[cust.clinic] || {}).users || [];
      const u = users.find((x) => x.userId === b.dataset.unlink);
      if (!u) return;
      const c = u.customers.find((x) => String(x.id) === b.dataset.cid);
      if (!confirm(`LINE「${u.name || '表示名なし'}」と ${c ? c.name : ''} 様の結びを外しますか？`)) return;
      saveLink(u, u.customers.filter((x) => String(x.id) !== b.dataset.cid));
    }));
  }
  async function saveLink(u, customers) {
    try {
      const r = await apiFetch('/api/admin/customers', { method: 'POST', body: { clinic: cust.clinic, action: 'line_link', userId: u.userId, customers, name: u.name || '' } });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || '保存に失敗');
      u.customers = d.customers || [];
      line.picking = null;
      showLineInfo('保存しました。');
    } catch (e) { alert('保存できませんでした: ' + ((e && e.message) || e)); }
    renderLine();
  }

  function bindLineUi() {
    if (!$('line-list')) return;
    document.querySelectorAll('#line-mode button').forEach((b) => b.addEventListener('click', () => { line.mode = b.dataset.value; line.picking = null; line.talk = null; renderLine(); }));
    $('line-q').addEventListener('input', (e) => { line.q = e.target.value; line.picking = null; renderLine(); });
    $('line-only-unlinked').addEventListener('change', (e) => { line.onlyUnlinked = e.target.checked; renderLine(); });
    $('line-only-messaged').addEventListener('change', (e) => { line.onlyMessaged = e.target.checked; renderLine(); });
    $('line-reload').addEventListener('click', () => loadLine(cust.clinic, { force: true }));
    $('line-import').addEventListener('click', async () => {
      if (!confirm('公式LINE の友だち全員を LINE の一覧に取り込みます（約1,000人で1〜2分。送信はしません）。よろしいですか？')) return;
      const btn = $('line-import'); btn.disabled = true; btn.textContent = '取り込み中…';
      try {
        const r = await apiFetch('/api/admin/customers', { method: 'POST', body: { clinic: cust.clinic, action: 'line_import' } });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || '取り込めませんでした');
        showLineInfo(`友だち ${d.total.toLocaleString()} 人のうち、新しく ${d.added.toLocaleString()} 人を取り込みました。`, 6000);
        await loadLine(cust.clinic, { force: true });
      } catch (e) { showLineInfo((e && e.message) || String(e), 10000); }
      finally { btn.textContent = '友だち一覧を取り込む'; btn.disabled = false; renderLine(); }
    });
    $('compose-line').addEventListener('click', async () => {
      const p = cust.selected;
      if (!p) return;
      const d = await sendLineTo(p, $('compose-text').value, { kind: currentSection() });
      if (!d) return;
      const info = $('compose-info'); info.textContent = 'LINE で送りました。'; info.hidden = false; setTimeout(() => { info.hidden = true; }, 3000);
      renderCustomerViews();
    });
  }
  function updateComposeLineButton() {
    const b = $('compose-line');
    if (!b) return;
    const p = cust.selected;
    b.hidden = !(p && lineSendable(p.id));
  }

  // ---- 手動ブロック ----
  const blk ={ clinic: '192', date: '', data: null, loading: false, saving: false };
  function todayYmd() { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); }

  async function loadBlockDay(clinic, date) {
    if (clinic) blk.clinic = clinic;
    if (date) blk.date = date;
    if (!blk.date) blk.date = todayYmd();
    document.querySelectorAll('.blk-clinic-tab').forEach((b) => b.classList.toggle('is-active', b.dataset.clinic === blk.clinic));
    const input = $('blk-date'); if (input) input.value = blk.date;
    blk.loading = true; blk.data = null;
    renderBlockGrid();
    try {
      const r = await apiFetch(`/api/busy?clinic=${blk.clinic}&date=${blk.date}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.message || d.error || 'error');
      blk.data = d;
    } catch (e) {
      if (e && e.message !== 'unauthorized') blk.data = { error: (e && e.message) || String(e) };
    } finally {
      blk.loading = false;
      renderBlockGrid();
    }
  }

  function cellState(d, staffId, slotLabel) {
    const t = toMinutes(slotLabel);
    const tEnd = t + d.step;
    const ranges = d.work[staffId] || [];
    if (!ranges.some(([s, e]) => s <= t && tEnd <= e)) return 'off';
    if (d.reservations.some((r) => r.staffId === staffId && r.start < tEnd && t < r.end)) return 'res';
    if ((d.blocks[String(staffId)] || []).includes(slotLabel)) return 'block';
    return 'free';
  }
  function toMinutes(hhmm) { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; }

  function renderBlockGrid() {
    const box = $('blk-grid');
    const status = $('blk-status');
    if (!box) return;
    const d = blk.data;
    if (blk.loading && !d) { box.innerHTML = '<p class="admin-help">読み込み中…</p>'; status.textContent = ''; return; }
    if (!d) return;
    if (d.error) { box.innerHTML = `<p class="admin-error">取得できませんでした: ${escapeHtml(d.error)}</p>`; return; }
    const wd = ['日', '月', '火', '水', '木', '金', '土'][new Date(`${blk.date}T00:00:00+09:00`).getDay()];
    const label = `${fmtMD(blk.date)}（${wd}）`;
    if (d.outOfRange) { box.innerHTML = '<div class="churn-empty">この日は表示できません（本日から約2か月先まで）</div>'; status.textContent = label; return; }
    if (!d.staff.length) { box.innerHTML = '<div class="churn-empty">この日はシフトが入っていません</div>'; status.textContent = label; return; }
    const allBlocks = d.blocks['*'] || [];
    let nBlocks = allBlocks.length;
    for (const s of d.staff) nBlocks += (d.blocks[String(s.id)] || []).length;
    status.innerHTML = `${label} ／ 出勤 <b>${d.staff.length}</b> 人 ／ 手動ブロック <b>${nBlocks}</b> 枠${d.stale ? '（Threease の予約は前回取得分）' : ''}`;
    let html = '<table class="blk-grid"><thead><tr><th></th>';
    for (const s of d.staff) html += `<th>${escapeHtml(s.name)}</th>`;
    html += '<th class="blk-all">全員</th></tr></thead><tbody>';
    for (const slot of d.axis) {
      html += `<tr><th>${slot}</th>`;
      for (const s of d.staff) {
        let st = cellState(d, s.id, slot);
        const allBlocked = allBlocks.includes(slot);
        if (st === 'free' && allBlocked) st = 'block-all';
        const clickable = st === 'free' || st === 'block';
        const text = st === 'res' ? '予約' : st === 'block' ? 'ブロック' : st === 'block-all' ? '全員' : st === 'off' ? '' : '';
        html += clickable
          ? `<td class="blk-cell blk-${st}"><button type="button" data-staff="${s.id}" data-slot="${slot}">${text || '&nbsp;'}</button></td>`
          : `<td class="blk-cell blk-${st}">${text}</td>`;
      }
      const anyWorking = d.staff.some((s) => cellState(d, s.id, slot) !== 'off');
      html += anyWorking
        ? `<td class="blk-cell blk-all ${allBlocks.includes(slot) ? 'blk-block' : 'blk-free'}"><button type="button" data-staff="*" data-slot="${slot}">${allBlocks.includes(slot) ? '解除' : '塞ぐ'}</button></td>`
        : '<td class="blk-cell blk-off"></td>';
      html += '</tr>';
    }
    html += '</tbody></table>';
    box.innerHTML = html;
    box.querySelectorAll('button[data-slot]').forEach((b) => b.addEventListener('click', () => toggleBlock(b.dataset.staff, b.dataset.slot)));
  }

  async function toggleBlock(staffKey, slot) {
    const d = blk.data;
    if (!d || blk.saving) return;
    const blocks = JSON.parse(JSON.stringify(d.blocks || {}));
    const list = blocks[staffKey] || [];
    const i = list.indexOf(slot);
    if (i >= 0) list.splice(i, 1); else list.push(slot);
    list.sort();
    if (list.length) blocks[staffKey] = list; else delete blocks[staffKey];
    d.blocks = blocks;
    renderBlockGrid();
    blk.saving = true;
    try {
      const r = await apiFetch('/api/busy', { method: 'PUT', body: { clinic: blk.clinic, date: blk.date, blocks } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.message || j.error || '保存に失敗');
      d.blocks = j.blocks || {};
    } catch (e) {
      alert('保存できませんでした: ' + ((e && e.message) || e));
      await loadBlockDay();
    } finally {
      blk.saving = false;
      renderBlockGrid();
    }
  }

  function bindBlockUi() {
    document.querySelectorAll('.blk-clinic-tab').forEach((b) => b.addEventListener('click', () => loadBlockDay(b.dataset.clinic)));
    const shift = (n) => { const dt = new Date(`${blk.date || todayYmd()}T00:00:00Z`); dt.setUTCDate(dt.getUTCDate() + n); loadBlockDay(null, dt.toISOString().slice(0, 10)); };
    $('blk-prev').addEventListener('click', () => shift(-1));
    $('blk-next').addEventListener('click', () => shift(1));
    $('blk-today').addEventListener('click', () => loadBlockDay(null, todayYmd()));
    $('blk-date').addEventListener('change', (e) => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) loadBlockDay(null, e.target.value); });
  }

  async function loadStats() {
    const panel = document.getElementById('stats-panel');
    if (!panel) return;
    try {
      const r = await apiFetch('/api/admin/stats?days=3');
      if (!r.ok) {
        panel.innerHTML = '<p class="admin-help">統計情報を取得できませんでした。</p>';
        return;
      }
      const data = await r.json();
      const stats = data.stats || {};
      window.__lastStats = stats;
      renderHome();
      const days = Object.keys(stats).sort().reverse();
      if (days.length === 0) {
        panel.innerHTML = '<p class="admin-help">まだ計測データがありません。</p>';
        return;
      }
      let html = '';
      const live = (k) => k ? ((k.ok || 0) + (k.fail || 0)) : 0;
      for (const day of days) {
        const kinds = stats[day] || {};
        const api = kinds.api || null;
        const c = kinds.courses || null;
        const apiLive = live(api);
        if (!apiLive && !live(c) && !(c && c.total)) continue;
        const parts = [
          ['予約', live(kinds.api_reservations)], ['お客様', live(kinds.api_customers)],
          ['シフト', live(kinds.api_shifts)], ['その他', live(kinds.api_other)],
        ].filter(([, n]) => n).map(([l, n]) => `${l} ${n.toLocaleString()}`).join(' ／ ');
        const rate = api && api.successRate != null ? api.successRate : null;
        const rateColor = rate == null ? 'good' : rate >= 99 ? 'good' : rate >= 95 ? 'warn' : 'bad';
        const blockLive = live(c);
        const cacheHit = c ? (c.cacheHit || 0) : 0;
        html += `<div class="stats-day">
          <div class="stats-day-head">${escapeHtml(day)}</div>
          <div class="stats-day-body">
            <div class="stats-item">
              <div class="stats-label">Threease API 呼び出し <small>(実数)</small></div>
              <div class="stats-value">${apiLive.toLocaleString()}</div>
              <div class="stats-sub">${escapeHtml(parts || '—')}</div>
            </div>
            <div class="stats-item">
              <div class="stats-label">成功率</div>
              <div class="stats-value stats-${rateColor}">${rate != null ? rate + '%' : '-'}</div>
              <div class="stats-sub">失敗 ${api ? (api.fail || 0) : 0} 件</div>
            </div>
            <div class="stats-item">
              <div class="stats-label">空き状況の更新 <small>(Threease を読んだ回数)</small></div>
              <div class="stats-value">${blockLive.toLocaleString()}</div>
              <div class="stats-sub">保存済みで返した回数 ${cacheHit.toLocaleString()}</div>
            </div>
            <div class="stats-item">
              <div class="stats-label">平均応答 <small>(1呼び出し)</small></div>
              <div class="stats-value">${api && api.avgMs != null ? api.avgMs + 'ms' : '-'}</div>
            </div>
          </div>
        </div>`;
      }
      panel.innerHTML = html || '<p class="admin-help">まだ計測データがありません。</p>';
    } catch (e) {
      panel.innerHTML = '<p class="admin-help">統計情報を取得できませんでした。</p>';
    }
  }

  let _promoFiltersBound = false;
  function bindPromoFilters() {
    if (_promoFiltersBound) return;
    _promoFiltersBound = true;
    document.querySelectorAll('.promo-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.promo-tab').forEach((b) => b.classList.toggle('is-active', b === btn));
        promoFilter.kind = btn.dataset.kind;
        rerenderFiltered();
      });
    });
    const search = document.getElementById('promo-search');
    if (search) {
      search.addEventListener('input', () => {
        promoFilter.q = search.value;
        rerenderFiltered();
      });
    }
    const clinicSel = document.getElementById('promo-clinic-filter');
    if (clinicSel) {
      clinicSel.addEventListener('change', () => {
        promoFilter.clinic = clinicSel.value;
        rerenderFiltered();
      });
    }
  }
  function rerenderFiltered() {
    if (window.__lastPromoItems) renderPromos(window.__lastPromoItems);
  }

  function showLoginView() {
    $('login-card').hidden = false;
    $('auth-view').hidden = true;
    sessionStorage.removeItem(STORAGE_KEY);
  }

  function getPass() {
    return sessionStorage.getItem(STORAGE_KEY) || '';
  }

  async function apiFetch(path, opts = {}) {
    const headers = Object.assign(
      { 'Accept': 'application/json' },
      opts.headers || {},
      { 'X-Admin-Password': getPass() }
    );
    if (opts.body && typeof opts.body !== 'string') {
      opts.body = JSON.stringify(opts.body);
      headers['Content-Type'] = 'application/json';
    }
    const r = await fetch(path, Object.assign({}, opts, { headers }));
    if (r.status === 401) {
      showLoginView();
      $('login-error').textContent = 'セッション切れです。再ログインしてください。';
      $('login-error').hidden = false;
      throw new Error('unauthorized');
    }
    return r;
  }

  // --- Course list (for target dropdown) ---

  const courseCache = {}; // key = clinic + ':' + forNew(true/false) -> courses[]

  async function getCourses(clinic, forNew) {
    const key = `${clinic}:${forNew}`;
    if (courseCache[key]) return courseCache[key];
    try {
      const r = await fetch(`/api/courses?clinic=${clinic}&for_new=${forNew}`, {
        headers: { 'Accept': 'application/json' },
      });
      if (!r.ok) return [];
      const d = await r.json();
      courseCache[key] = d.courses || [];
      return courseCache[key];
    } catch { return []; }
  }

  async function refreshTargetCourseOptions(preserveValue) {
    const sel = $('f-targetCourseId');
    const help = $('f-target-help');
    const clinic = $('f-forClinic').value;
    const ft = $('f-forFirstTime').value;
    const kind = getKind();
    if (clinic === 'both' || ft === 'both') {
      sel.innerHTML = '<option value="">— 対象既存メニューは指定しません —</option>';
      sel.disabled = true;
      if (kind === 'shortcut' && clinic !== 'both' && ft === 'both') {
        // 院だけ pre-select したいケース：対象コース未指定でOK
        help.innerHTML = 'このまま保存すると、URLを開いたユーザーは <strong>院だけ自動選択された状態</strong> でスタートします（来院・コース・日時はユーザーが選択）。';
      } else {
        help.textContent = '対象既存メニューを指定する場合は、対象院と対象来院を1つずつ選んでください。';
      }
      return;
    }
    sel.disabled = false;
    help.textContent = '読み込み中…';
    // 3ヶ月モードと2回目以降モードはどちらも threease 側では for_new=false
    const forNew = ft === 'true';
    let courses = await getCourses(clinic, forNew);
    // 3ヶ月モードは【久しぶり】コースだけ、2回目以降モードは【久しぶり】以外だけに絞る
    if (ft === 'three_months') {
      courses = courses.filter((c) => /^【久しぶり】/.test(c.name));
    } else if (ft === 'false') {
      courses = courses.filter((c) => !/^【久しぶり】/.test(c.name));
    }
    let html = '<option value="">— 選択してください —</option>';
    for (const c of courses) {
      const meta = [];
      if (c.duration) meta.push(`${c.duration}分`);
      if (typeof c.price === 'number') meta.push('¥' + Number(c.price).toLocaleString('ja-JP'));
      const label = `${c.name}${meta.length ? ' (' + meta.join('・') + ')' : ''}`;
      html += `<option value="${c.id}">${escapeHtml(label)}</option>`;
    }
    sel.innerHTML = html;
    if (preserveValue != null) sel.value = String(preserveValue);
    help.textContent = courses.length ? `${courses.length}件のコースがあります。` : 'コースが取得できませんでした。';
  }

  function getKind() {
    return document.querySelector('input[name="kind"]:checked')?.value || 'override';
  }
  function detectKind(p) {
    const hasTarget = typeof p.targetCourseId === 'number';
    const hasOverrideValues = (typeof p.price === 'number')
      || (typeof p.name === 'string' && p.name.trim() !== '')
      || (typeof p.description === 'string' && p.description.trim() !== '');
    if (hasTarget) {
      return hasOverrideValues ? 'override' : 'shortcut';
    }
    // 対象既存メニュー未指定:
    //   表示内容なし & autoOpen ON → 院だけ自動入力（shortcut の派生）
    //   表示内容あり → 新メニュー追加
    if (!hasOverrideValues && p.autoOpen) return 'shortcut';
    return 'addon';
  }
  function setKind(kind) {
    const r = document.querySelector(`input[name="kind"][value="${kind}"]`);
    if (r) r.checked = true;
    applyKindUI();
  }
  function applyKindUI() {
    const kind = getKind();
    const isOverride = kind === 'override';
    const isShortcut = kind === 'shortcut';
    const isAddon = kind === 'addon';

    // Target course is shown for override and shortcut
    $('f-target-wrap').hidden = isAddon;
    $('f-targetCourseId').required = false;

    // Pricing/name/description fields hidden in shortcut mode
    $('f-name-wrap').hidden = isShortcut;
    $('f-description-wrap').hidden = isShortcut;
    // Price: hidden in shortcut mode only
    $('f-price-wrap').hidden = isShortcut;
    $('f-shortcut-help').hidden = !isShortcut;

    // autoOpen: hidden in shortcut mode (forced true on submit)
    $('f-autoopen-wrap').hidden = isShortcut;

    // 「通常メニューも残す」は価格変更（override）のときだけ表示
    $('f-keeporiginal-wrap').hidden = !isOverride;

    // Name required only for addon
    $('f-name').required = isAddon;
    $('f-name-label').innerHTML = isOverride
      ? '表示名 <small>(任意・空欄なら元のコース名を使用)</small>'
      : 'メニュー名';
    const descLabel = document.getElementById('f-description-label');
    if (descLabel) {
      descLabel.innerHTML = isOverride
        ? '説明 <small>(任意・空欄なら元のコースの説明を使用)</small>'
        : '説明 <small>(任意)</small>';
    }
    applyAutoOpenLevelUI();
    // shortcut + 院のみ pre-select のヘルプ文を即時反映
    refreshTargetCourseOptions(Number($('f-targetCourseId').value) || null);
  }

  // 「自動で進める範囲」セレクトは autoOpen が ON のときだけ表示
  function applyAutoOpenLevelUI() {
    const wrap = $('f-autoopenlevel-wrap');
    if (!wrap) return;
    const isShortcut = getKind() === 'shortcut';
    wrap.hidden = isShortcut || !$('f-autoOpen').checked;
  }

  document.querySelectorAll('input[name="kind"]').forEach((r) => {
    r.addEventListener('change', applyKindUI);
  });
  $('f-autoOpen').addEventListener('change', applyAutoOpenLevelUI);
  $('f-forClinic').addEventListener('change', () => refreshTargetCourseOptions());
  $('f-forFirstTime').addEventListener('change', () => refreshTargetCourseOptions());
  $('f-code-rand').addEventListener('click', () => {
    $('f-code').value = generateRandomCode(6);
    $('f-code').focus();
  });

  // --- Login ---

  $('login-btn').addEventListener('click', async () => {
    const pass = $('login-pass').value;
    $('login-error').hidden = true;
    if (!pass) {
      $('login-error').textContent = 'パスワードを入力してください';
      $('login-error').hidden = false;
      return;
    }
    sessionStorage.setItem(STORAGE_KEY, pass);
    const btn = $('login-btn');
    const orig = btn.textContent;
    btn.textContent = '確認中…';
    btn.disabled = true;
    try {
      const r = await apiFetch('/api/admin/promos');
      if (r.ok) {
        showAuthView();
      } else {
        const data = await r.json().catch(() => ({}));
        const msg = data.error || `ログインに失敗しました (HTTP ${r.status})`;
        const detail = data.message ? `\n${data.message}` : '';
        $('login-error').textContent = msg + detail;
        $('login-error').hidden = false;
        sessionStorage.removeItem(STORAGE_KEY);
      }
    } catch (e) {
      if (e && e.message !== 'unauthorized') {
        $('login-error').textContent = '通信に失敗しました: ' + ((e && e.message) || e);
        $('login-error').hidden = false;
      }
    } finally {
      btn.textContent = orig;
      btn.disabled = false;
    }
  });

  $('login-pass').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('login-btn').click();
  });

  $('logout-btn').addEventListener('click', () => {
    showLoginView();
    $('login-pass').value = '';
  });

  // --- Promo CRUD ---

  async function loadPromos() {
    // 一覧表示で対象コース名を解決するため、4 つの (clinic × for_new) を
    // バックグラウンドで事前ロードしておく。
    Promise.all([
      getCourses('192', true).catch(() => []),
      getCourses('192', false).catch(() => []),
      getCourses('193', true).catch(() => []),
      getCourses('193', false).catch(() => []),
    ]).then(() => {
      // 名前が後で解決できたらもう一度描画し直す
      if (window.__lastPromoItems) renderPromos(window.__lastPromoItems);
    });
    try {
      const r = await apiFetch('/api/admin/promos');
      if (!r.ok) {
        renderPromos([], 'コース取得に失敗');
        return;
      }
      const data = await r.json();
      renderPromos(data.items || []);
    } catch (e) {
      renderPromos([], (e && e.message) || 'エラー');
    }
  }

  function clinicLabel(forClinic) {
    if (forClinic === '192') return '三島院';
    if (forClinic === '193') return '裾野院';
    return '両院';
  }
  function visitLabel(forFt) {
    if (forFt === 'true') return '初回';
    if (forFt === 'false') return '2回目以降';
    if (forFt === 'three_months') return '3ヶ月ぶり';
    return '来院問わず';
  }
  function findCourseNameSync(targetCourseId, forClinic, forFt) {
    if (typeof targetCourseId !== 'number') return null;
    const clinics = forClinic === '192' || forClinic === '193' ? [forClinic] : ['192', '193'];
    // 3ヶ月モードと2回目以降モードはどちらも threease 側では for_new=false
    const fts = forFt === 'true' ? [true]
      : (forFt === 'false' || forFt === 'three_months') ? [false]
      : [true, false];
    for (const c of clinics) {
      for (const f of fts) {
        const cached = courseCache[`${c}:${f}`];
        if (cached) {
          const found = cached.find((co) => co.id === targetCourseId);
          if (found) return found.name;
        }
      }
    }
    return null;
  }
  function kindLabel(kind, p) {
    if (kind === 'override') return '価格上書き';
    if (kind === 'shortcut') {
      return (p && typeof p.targetCourseId === 'number') ? '空き状況へ直行' : '院だけ自動入力';
    }
    return '新メニュー';
  }
  function buildPromoTitle(p, kind, courseName) {
    const segments = [];
    segments.push(clinicLabel(p.forClinic));
    segments.push(visitLabel(p.forFirstTime));
    if (kind === 'addon') {
      const nm = p.name && p.name.trim() ? p.name.trim() : '(無題のキャンペーン)';
      return `${segments.join(' / ')} / ${nm}`;
    }
    if (kind === 'shortcut' && typeof p.targetCourseId !== 'number') {
      segments.push('院だけ自動入力');
      return segments.join(' / ');
    }
    if (courseName) segments.push(courseName);
    else if (typeof p.targetCourseId === 'number') segments.push(`コースID:${p.targetCourseId}`);
    else segments.push('対象未指定');
    return segments.join(' / ');
  }

  // ----- Filter state -----
  const promoFilter = { kind: 'all', clinic: 'all', q: '' };

  function applyPromoFilter(items) {
    const q = promoFilter.q.trim().toLowerCase();
    return items.filter((p) => {
      const kind = detectKind(p);
      if (promoFilter.kind !== 'all' && promoFilter.kind !== kind) return false;
      if (promoFilter.clinic !== 'all') {
        if (promoFilter.clinic === 'both' && p.forClinic !== 'both') return false;
        if (promoFilter.clinic === '192' && p.forClinic !== '192') return false;
        if (promoFilter.clinic === '193' && p.forClinic !== '193') return false;
      }
      if (q) {
        const courseName = findCourseNameSync(p.targetCourseId, p.forClinic, p.forFirstTime) || '';
        const haystack = [
          p.code,
          p.name,
          p.description,
          courseName,
          buildPromoTitle(p, kind, courseName),
        ].filter(Boolean).join(' ').toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }

  function updateFilterCounts(items) {
    const counts = { all: items.length, override: 0, shortcut: 0, addon: 0 };
    for (const p of items) counts[detectKind(p)]++;
    document.querySelectorAll('[data-count]').forEach((el) => {
      el.textContent = String(counts[el.dataset.count] || 0);
    });
  }

  function renderPromos(items, errorMsg) {
    const list = $('promo-list');
    const filterBar = document.getElementById('promo-filters');
    const emptyMsg = document.getElementById('promo-filter-empty');
    if (errorMsg) {
      list.innerHTML = `<p class="admin-error">${escapeHtml(errorMsg)}</p>`;
      if (filterBar) filterBar.hidden = true;
      return;
    }
    if (!items.length) {
      list.innerHTML = '<p class="admin-help">登録されているキャンペーンはありません。</p>';
      if (filterBar) filterBar.hidden = true;
      window.__lastPromoItems = items;
    renderHome();
      return;
    }
    // 更新日時の新しい順に並べる
    items = items.slice().sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    window.__lastPromoItems = items;
    renderHome();

    if (filterBar) filterBar.hidden = false;
    updateFilterCounts(items);
    const visible = applyPromoFilter(items);

    if (visible.length === 0) {
      list.innerHTML = '';
      if (emptyMsg) emptyMsg.hidden = false;
      return;
    }
    if (emptyMsg) emptyMsg.hidden = true;
    items = visible;

    let html = '';
    for (const p of items) {
      const kind = detectKind(p);
      const courseName = findCourseNameSync(p.targetCourseId, p.forClinic, p.forFirstTime);
      const title = buildPromoTitle(p, kind, courseName);
      const fullUrl = location.origin + '/?promo=' + encodeURIComponent(p.code);
      // LINE のカード型メッセージなどで ?promo= 部分が剥がされる経路
      // 用に、# 形式の URL も用意する（ハッシュは絶対に剥がされない）
      const lineUrl = location.origin + '/#promo=' + encodeURIComponent(p.code);
      const liffId = cust.liffId || '';
      const chips = [];
      if (p.endDate) {
        const ended = p.endDate < new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
        const md = `${Number(p.endDate.slice(5, 7))}/${Number(p.endDate.slice(8, 10))}`;
        chips.push(`<span class="tag">${ended ? `⏹ ${md} で終了` : `⏰ ${md} まで`}</span>`);
      }
      if (p.autoOpen) chips.push(`<span class="tag tag-auto">⚡ 自動進行</span>`);
      if (p.useNewCustomerLine) chips.push(`<span class="tag">💬 初回は新規集客用LINEへ</span>`);
      if (p.customFieldLabel) {
        chips.push(`<span class="tag">📝 ${escapeHtml(p.customFieldLabel)}${p.customFieldRequired ? '(必須)' : ''}</span>`);
      }
      if (kind === 'override' && typeof p.price === 'number') {
        chips.push(`<span class="tag tag-price">¥${Number(p.price).toLocaleString('ja-JP')}</span>`);
      }
      if (kind === 'addon') {
        if (p.duration != null) chips.push(`<span class="tag">${p.duration}分</span>`);
        if (typeof p.price === 'number') chips.push(`<span class="tag tag-price">¥${Number(p.price).toLocaleString('ja-JP')}</span>`);
      }
      const descShort = p.description && p.description.trim()
        ? `<p class="promo-item-desc">${escapeHtml(p.description.trim())}</p>`
        : '';
      html += `<div class="promo-item promo-item--${kind}" data-code="${escapeHtml(p.code)}">
        <div class="promo-item-head">
          <span class="promo-kind-badge promo-kind-${kind}">${escapeHtml(kindLabel(kind, p))}</span>
          <h3 class="promo-item-title">${escapeHtml(title)}</h3>
        </div>
        ${descShort}
        ${chips.length ? `<div class="promo-item-tags">${chips.join('')}</div>` : ''}
        <div class="promo-item-url-row">
          <input type="text" readonly value="${escapeHtml(fullUrl)}" data-url-for="${escapeHtml(p.code)}">
          <button type="button" class="admin-btn-mini" data-act="copy" data-code="${escapeHtml(p.code)}">コピー</button>
          <button type="button" class="admin-btn-mini" data-act="open" data-code="${escapeHtml(p.code)}">開く</button>
        </div>
        <div class="promo-item-url-row promo-item-url-line">
          <span class="promo-item-url-label" title="LINE カードメッセージなど ? が剥がれる経路向け">LINE 用 (# 形式)</span>
          <input type="text" readonly value="${escapeHtml(lineUrl)}" data-url-line-for="${escapeHtml(p.code)}">
          <button type="button" class="admin-btn-mini" data-act="copy-line" data-code="${escapeHtml(p.code)}">コピー</button>
        </div>
        ${liffId ? `<div class="promo-item-url-row promo-item-url-line">
          <span class="promo-item-url-label liff" title="LINE のトーク・リッチメニューから押すと LINE の中で開く">公式LINE用 (LIFF)</span>
          <input type="text" readonly value="${escapeHtml(liffUrlFor(p.code))}">
          <button type="button" class="admin-btn-mini" data-act="copy-liff" data-code="${escapeHtml(p.code)}">コピー</button>
        </div>` : ''}
        <div class="promo-item-footer">
          <span class="promo-item-code-mini">?promo=<strong>${escapeHtml(p.code)}</strong></span>
          <div class="promo-item-actions">
            <button type="button" class="admin-btn-mini" data-act="edit" data-code="${escapeHtml(p.code)}">編集</button>
            <button type="button" class="admin-btn-mini admin-btn-danger" data-act="del" data-code="${escapeHtml(p.code)}">削除</button>
          </div>
        </div>
      </div>`;
    }
    list.innerHTML = html;
    list.querySelectorAll('button[data-act]').forEach((b) => {
      b.addEventListener('click', () => onItemAction(b.dataset.act, b.dataset.code, items));
    });
    list.querySelectorAll('input[data-url-for]').forEach((i) => {
      i.addEventListener('focus', () => i.select());
    });
  }

  async function copyToClipboard(text) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch { return false; }
  }

  function generateRandomCode(len = 6) {
    // Lowercase letters + digits, excluding visually confusing chars (0/o/1/l/i)
    const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
    let out = '';
    const buf = new Uint32Array(len);
    crypto.getRandomValues(buf);
    for (let i = 0; i < len; i++) out += chars[buf[i] % chars.length];
    return out;
  }

  function onItemAction(act, code, items) {
    const fullUrl = location.origin + '/?promo=' + encodeURIComponent(code);
    const lineUrl = location.origin + '/#promo=' + encodeURIComponent(code);
    if (act === 'open') {
      window.open(fullUrl, '_blank', 'noopener');
      return;
    }
    if (act === 'copy') {
      const btn = document.querySelector(`.promo-item[data-code="${CSS.escape(code)}"] button[data-act="copy"]`);
      copyToClipboard(fullUrl).then((ok) => {
        if (btn) {
          const o = btn.textContent;
          btn.textContent = ok ? 'コピー済' : '失敗';
          setTimeout(() => { btn.textContent = o; }, 1200);
        }
      });
      return;
    }
    if (act === 'copy-line') {
      const btn = document.querySelector(`.promo-item[data-code="${CSS.escape(code)}"] button[data-act="copy-line"]`);
      copyToClipboard(lineUrl).then((ok) => {
        if (btn) {
          const o = btn.textContent;
          btn.textContent = ok ? 'コピー済' : '失敗';
          setTimeout(() => { btn.textContent = o; }, 1200);
        }
      });
      return;
    }
    if (act === 'copy-liff') {
      const btn = document.querySelector(`.promo-item[data-code="${CSS.escape(code)}"] button[data-act="copy-liff"]`);
      copyToClipboard(liffUrlFor(code)).then((ok) => {
        if (btn) { const o = btn.textContent; btn.textContent = ok ? 'コピー済' : '失敗'; setTimeout(() => { btn.textContent = o; }, 1200); }
      });
      return;
    }
    if (act === 'edit') {
      const p = items.find((x) => x.code === code);
      if (!p) return;
      $('f-code').value = p.code;
      $('f-name').value = p.name || '';
      $('f-description').value = p.description || '';
      $('f-price').value = p.price ?? '';
      $('f-forClinic').value = p.forClinic || 'both';
      $('f-forFirstTime').value = p.forFirstTime || 'both';
      $('f-autoOpen').checked = !!p.autoOpen;
      $('f-autoOpenLevel').value = ['clinic', 'visit', 'course'].includes(p.autoOpenLevel) ? p.autoOpenLevel : 'course';
      $('f-keepOriginalMenu').checked = !!p.keepOriginalMenu;
      $('f-useNewCustomerLine').checked = !!p.useNewCustomerLine;
      $('f-cf-label').value = p.customFieldLabel || '';
      $('f-cf-required').checked = !!p.customFieldRequired;
      $('f-cf-placeholder').value = p.customFieldPlaceholder || '';
      $('f-endDate').value = p.endDate || '';
      setKind(detectKind(p));
      refreshTargetCourseOptions(p.targetCourseId || null);
      $('f-code').scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    if (act === 'del') {
      if (!confirm(`「${code}」を削除しますか？`)) return;
      apiFetch('/api/admin/promos?code=' + encodeURIComponent(code), { method: 'DELETE' })
        .then((r) => r.json())
        .then((data) => renderPromos(data.items || []))
        .catch(() => alert('削除に失敗しました'));
    }
  }

  $('promo-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const kind = getKind();
    const targetRaw = $('f-targetCourseId').value;
    const nameTrim = $('f-name').value.trim();
    const wantsTarget = kind === 'override' || kind === 'shortcut';
    const targetCourseId = wantsTarget && targetRaw !== '' ? Number(targetRaw) : null;
    const cfLabel = $('f-cf-label').value.trim();
    const body = {
      code: $('f-code').value.trim(),
      name: kind === 'shortcut' ? '' : nameTrim,
      description: kind === 'shortcut' ? '' : $('f-description').value.trim(),
      duration: null,
      price: kind === 'shortcut' || $('f-price').value === '' ? null : Number($('f-price').value),
      forClinic: $('f-forClinic').value,
      forFirstTime: $('f-forFirstTime').value,
      targetCourseId,
      autoOpen: kind === 'shortcut' ? true : $('f-autoOpen').checked,
      autoOpenLevel: $('f-autoOpenLevel').value,
      keepOriginalMenu: kind === 'override' ? $('f-keepOriginalMenu').checked : false,
      useNewCustomerLine: $('f-useNewCustomerLine').checked,
      customFieldLabel: cfLabel,
      customFieldRequired: cfLabel ? $('f-cf-required').checked : false,
      customFieldPlaceholder: cfLabel ? $('f-cf-placeholder').value.trim() : '',
      endDate: $('f-endDate').value || '',
    };
    $('form-error').hidden = true;
    $('form-info').hidden = true;
    if (kind === 'override' && targetCourseId == null && !nameTrim) {
      $('form-error').textContent = '対象既存メニューを選ぶか、種別を「新メニュー追加」に切り替えてメニュー名を入力してください。';
      $('form-error').hidden = false;
      return;
    }
    try {
      const r = await apiFetch('/api/admin/promos', { method: 'POST', body });
      const data = await r.json();
      if (!r.ok) {
        $('form-error').textContent = data.error || '保存に失敗しました';
        $('form-error').hidden = false;
        return;
      }
      $('form-info').textContent = '保存しました';
      $('form-info').hidden = false;
      $('promo-form').reset();
      $('f-autoOpen').checked = false;
      setKind('override');
      refreshTargetCourseOptions();
      renderPromos(data.items || []);
      setTimeout(() => { $('form-info').hidden = true; }, 2000);
    } catch (e) {
      // unauthorized handler will redirect
    }
  });

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  // --- Init: try to use stored password silently ---
  (async () => {
    if (getPass()) {
      try {
        const r = await apiFetch('/api/admin/promos');
        if (r.ok) showAuthView();
      } catch {}
    }
  })();
})();
