(function () {
  'use strict';
  const DATA = window.OPIOID_DATA;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- Data prep ----------
  const rows = DATA.rows.map((r) => {
    const has = r.received != null && r.expended != null;
    return Object.assign({}, r, {
      balance: has ? Math.round((r.received - r.expended) * 100) / 100 : null,
      pct: has && r.received > 0 ? r.expended / r.received : null,
      over: has && r.expended - r.received > 0.005,
      multi: r.counties.length > 1,
    });
  });
  const STATUS = [
    ['reported', 'Reported amounts'],
    ['nodata', 'No data reported'],
    ['followup', 'Flagged: needs follow-up'],
    ['excluded', 'Non-participating / reallocated'],
  ];
  const TYPES = ['County', 'City', 'Township', 'Village', 'Other'].filter((t) => rows.some((r) => r.type === t));
  const COUNTIES = [...new Set(rows.flatMap((r) => r.counties))].sort();
  const BUCKETS = [
    ['all', 'All governments', () => true],
    ['none', 'Nothing spent (0%)', (r) => r.pct === 0],
    ['lt25', 'Under 25%', (r) => r.pct > 0 && r.pct < 0.25],
    ['mid', '25% to under 50%', (r) => r.pct >= 0.25 && r.pct < 0.5],
    ['hi', '50% to 100%', (r) => r.pct >= 0.5 && r.pct <= 1],
    ['over', 'Over 100%', (r) => r.pct > 1 || r.over],
    ['na', 'No percentage available', (r) => r.pct == null && !r.over],
  ];
  const reportedRows = rows.filter((r) => r.status === 'reported');
  const baseReceived = reportedRows.reduce((s, r) => s + (r.received || 0), 0);
  const rankByReceived = [...reportedRows].sort((a, b) => b.received - a.received);

  // ---------- Formatting ----------
  const money = (v) => (v == null ? '—' : v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }));
  const money2 = (v) => (v == null ? '—' : v.toLocaleString('en-US', { style: 'currency', currency: 'USD' }));
  const compact = (v) => (v == null ? '—' : (v < 0 ? '-' : '') + '$' + Math.abs(v).toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 }));
  const pctFmt = (v) => (v == null ? '—' : (v * 100).toLocaleString('en-US', { maximumFractionDigits: 1 }) + '%');

  // ---------- State ----------
  const DEFAULTS = () => ({
    q: '', county: '', minRec: 0, bucket: 'all', view: 'gov',
    types: new Set(TYPES), statuses: new Set(['reported', 'nodata']),
    sortKey: 'received', sortDir: 'desc', cSortKey: 'received', cSortDir: 'desc',
    page: 1, pageSize: 25, chartMetric: 'received', chartN: 15,
  });
  const S = DEFAULTS();

  // ---------- Filtering ----------
  function filtered(opts = {}) {
    const q = S.q.trim().toLowerCase();
    const b = BUCKETS.find((x) => x[0] === S.bucket)[2];
    return rows.filter((r) =>
      S.statuses.has(r.status) && S.types.has(r.type) &&
      (opts.skipCounty || !S.county || r.counties.includes(S.county)) &&
      (!q || r.name.toLowerCase().includes(q) || r.county.toLowerCase().includes(q)) &&
      (S.minRec <= 0 || (r.received != null && r.received >= S.minRec)) &&
      (opts.skipBucket || b(r)));
  }
  const sum = (arr, k) => arr.reduce((s, r) => s + (r[k] || 0), 0);
  function sortRows(arr, key, dir) {
    const m = dir === 'asc' ? 1 : -1;
    return [...arr].sort((a, b) => {
      const x = a[key], y = b[key];
      if (x == null && y == null) return 0;
      if (x == null) return 1; // blanks always last
      if (y == null) return -1;
      return (typeof x === 'string' ? x.localeCompare(y) : x - y) * m;
    });
  }

  // ---------- Controls setup ----------
  $('#county').innerHTML = '<option value="">All counties</option>' + COUNTIES.map((c) => `<option>${esc(c)}</option>`).join('');
  function renderChecks() {
    const cnt = (k, v) => rows.filter((r) => r[k] === v).length;
    $('#typeBoxes').innerHTML = TYPES.map((t) =>
      `<label><input type="checkbox" data-type="${t}" ${S.types.has(t) ? 'checked' : ''}> ${{ County: 'County governments', City: 'Cities', Township: 'Townships', Village: 'Villages', Other: 'Other (authority)' }[t]}<span class="n">${cnt('type', t)}</span></label>`).join('');
    $('#statusBoxes').innerHTML = STATUS.map(([k, l]) =>
      `<label><input type="checkbox" data-status="${k}" ${S.statuses.has(k) ? 'checked' : ''}> ${l}<span class="n">${cnt('status', k)}</span></label>`).join('');
  }
  $('#srcFile').textContent = DATA.sourceFile;
  $('#gen').textContent = DATA.generated;

  // ---------- Rendering ----------
  function renderBuckets() {
    const base = filtered({ skipBucket: true });
    const total = Math.max(1, base.length);
    $('#buckets').innerHTML = BUCKETS.map(([k, l, fn]) => {
      const n = base.filter(fn).length;
      return `<button type="button" class="bucket" data-bucket="${k}" aria-pressed="${S.bucket === k}"><i class="fill" style="width:${k === 'all' ? 0 : (n / total) * 100}%"></i><span>${l}</span><span class="n">${n}</span></button>`;
    }).join('');
  }

  function renderKpis(data) {
    const rec = sum(data, 'received'), exp = sum(data, 'expended');
    const withData = data.filter((r) => r.received != null).length;
    const kp = (k, v, s) => `<div class="kpi"><div class="k">${k}</div><div class="v">${v}</div><div class="s">${s}</div></div>`;
    $('#kpis').innerHTML =
      kp('Money received', compact(rec), money2(rec)) +
      kp('Money expended', compact(exp), money2(exp)) +
      kp('Unspent balance', compact(rec - exp), money2(rec - exp)) +
      kp('Share spent', rec > 0 ? pctFmt(exp / rec) : '—', 'expended ÷ received') +
      kp('Governments', data.length.toLocaleString(), `${withData} with reported amounts`);
    const flags = [];
    if (S.statuses.has('followup')) flags.push('includes rows the source flags “needs follow-up”, where totals may be unreliable');
    $('#scopeNote').textContent = `Showing ${data.length} of ${rows.length} records` + (flags.length ? '; ' + flags.join('; ') : '') + '.';
  }

  function renderChart(data) {
    const key = S.chartMetric;
    const label = { received: 'received', expended: 'expended', balance: 'unspent balance' }[key];
    const top = sortRows(data.filter((r) => r[key] != null), key, 'desc').slice(0, S.chartN);
    $('#chartTitle').textContent = `Top ${top.length} by money ${label}`;
    if (!top.length) { $('#chart').innerHTML = '<div class="empty">No governments match these filters.</div>'; return; }
    const scale = Math.max(...top.map((r) => Math.max(r.received, r.expended))) || 1;
    $('#chart').innerHTML = top.map((r) => `
      <button type="button" class="bar-row" data-id="${r.id}" title="${esc(r.name)}: received ${money(r.received)}, expended ${money(r.expended)}">
        <span class="lbl">${esc(r.name)} <small>${esc(r.multi ? 'Multi-county' : r.county.replace(' County', ''))}</small></span>
        <span class="track" aria-hidden="true">
          <i class="seg total" style="width:${(r.received / scale) * 100}%"></i>
          <i class="seg ${r.over ? 'over' : 'spent'}" style="width:${(r.expended / scale) * 100}%"></i>
        </span>
        <span class="val">${compact(r[key])}</span>
      </button>`).join('');
  }

  function buildTable(el, cols, data, sortKey, sortDir, footerHtml) {
    const head = cols.map((c) => {
      const active = c.key === sortKey;
      const aria = active ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none';
      return `<th scope="col" class="${c.num ? 'num' : ''}" aria-sort="${aria}"><button type="button" data-sort="${c.key}">${c.label}<span class="arr" aria-hidden="true">${active ? (sortDir === 'asc' ? '▲' : '▼') : '↕'}</span></button></th>`;
    }).join('');
    const body = data.length
      ? data.map((r) => `<tr class="click" tabindex="0" data-id="${r.id ?? ''}" data-county="${esc(r.countyKey ?? '')}">${cols.map((c) => `<td class="${c.num ? 'num' : ''} ${c.cls || ''}">${c.cell(r)}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${cols.length}" class="empty">No records match these filters.</td></tr>`;
    el.innerHTML = `<thead><tr>${head}</tr></thead><tbody>${body}</tbody>${footerHtml || ''}`;
  }

  const pctCell = (r) => r.pct == null && !r.over ? '—' :
    `<span class="pct"><span class="mini"><i class="${r.over ? 'over' : ''}" style="width:${Math.min(100, (r.pct ?? 1) * 100)}%"></span></span>${r.pct == null ? 'n/a' : pctFmt(r.pct)}</span>`;

  const GOV_COLS = [
    { key: 'name', label: 'Government', cls: 'name', cell: (r) => esc(r.name) + (r.status === 'followup' ? ' <span class="tag followup">follow-up</span>' : r.status === 'excluded' ? ' <span class="tag">excluded</span>' : '') },
    { key: 'county', label: 'County', cell: (r) => esc(r.county) },
    { key: 'type', label: 'Type', cell: (r) => esc(r.type) },
    { key: 'received', label: 'Received', num: true, cell: (r) => money(r.received) },
    { key: 'expended', label: 'Expended', num: true, cell: (r) => money(r.expended) },
    { key: 'balance', label: 'Balance', num: true, cell: (r) => money(r.balance) },
    { key: 'pct', label: '% spent', num: true, cell: pctCell },
  ];

  function renderTable(data) {
    const sorted = sortRows(data, S.sortKey, S.sortDir);
    const pages = Math.max(1, Math.ceil(sorted.length / S.pageSize));
    S.page = Math.min(S.page, pages);
    const slice = sorted.slice((S.page - 1) * S.pageSize, S.page * S.pageSize);
    const rec = sum(data, 'received'), exp = sum(data, 'expended');
    const foot = `<tfoot><tr><td colspan="3">Total, all ${data.length} matching</td><td class="num">${money(rec)}</td><td class="num">${money(exp)}</td><td class="num">${money(rec - exp)}</td><td class="num">${rec > 0 ? pctFmt(exp / rec) : '—'}</td></tr></tfoot>`;
    buildTable($('#govTable'), GOV_COLS, slice, S.sortKey, S.sortDir, foot);
    $('#count').textContent = `(${data.length})`;
    $('#pager').innerHTML = pages > 1
      ? `<button class="btn" type="button" data-page="-1" ${S.page <= 1 ? 'disabled' : ''}>← Prev</button><span>Page ${S.page} of ${pages}</span><button class="btn" type="button" data-page="1" ${S.page >= pages ? 'disabled' : ''}>Next →</button>` : '';
  }

  function countyRollup() {
    const data = filtered({ skipCounty: true });
    const g = new Map();
    data.forEach((r) => {
      const k = r.multi ? 'Multi-county' : r.county;
      if (!g.has(k)) g.set(k, { id: null, countyKey: k, county: k, n: 0, received: 0, expended: 0 });
      const o = g.get(k); o.n++; o.received += r.received || 0; o.expended += r.expended || 0;
    });
    return [...g.values()].map((o) => Object.assign(o, { balance: o.received - o.expended, pct: o.received > 0 ? o.expended / o.received : null, over: false }));
  }
  const C_COLS = [
    { key: 'county', label: 'County', cls: 'name', cell: (r) => esc(r.county) },
    { key: 'n', label: 'Governments', num: true, cell: (r) => r.n },
    { key: 'received', label: 'Received', num: true, cell: (r) => money(r.received) },
    { key: 'expended', label: 'Expended', num: true, cell: (r) => money(r.expended) },
    { key: 'balance', label: 'Balance', num: true, cell: (r) => money(r.balance) },
    { key: 'pct', label: '% spent', num: true, cell: pctCell },
  ];
  function renderCounty() {
    const data = sortRows(countyRollup(), S.cSortKey, S.cSortDir);
    buildTable($('#countyTable'), C_COLS, data, S.cSortKey, S.cSortDir);
    if (S.county) $('#countyTable').querySelectorAll('tbody tr').forEach((tr) => tr.classList.toggle('sel', tr.dataset.county === S.county));
  }

  function renderAll() {
    const data = filtered();
    renderBuckets(); renderKpis(data); renderChart(data); renderTable(data);
    if (S.view === 'county') renderCounty();
    document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.view === S.view));
    $('#view-gov').hidden = S.view !== 'gov';
    $('#view-county').hidden = S.view !== 'county';
    writeHash();
  }

  // ---------- Detail dialog ----------
  function openDetail(id) {
    const r = rows.find((x) => x.id === +id); if (!r) return;
    const rank = rankByReceived.findIndex((x) => x.id === r.id) + 1;
    const share = r.status === 'reported' && baseReceived ? r.received / baseReceived : null;
    let extra = '';
    if (r.note) extra += `<div class="callout"><strong>Note in source data:</strong> ${esc(r.note)}</div>`;
    if (r.over) extra += `<div class="callout">This government reports spending more than it received, so its balance is negative. Treat these figures with caution.</div>`;
    if (r.received == null) extra += `<div class="callout">The source lists no received or expended amounts for this government. That does not mean $0 was spent.</div>`;
    $('#detail').innerHTML = `
      <form method="dialog" style="float:right"><button class="btn" aria-label="Close">Close</button></form>
      <h2>${esc(r.name)}</h2>
      <div class="muted">${esc(r.county)} · ${esc(r.type)}</div>
      ${r.received != null ? `<div class="big-track" role="img" aria-label="${pctFmt(r.pct)} spent"><i class="${r.over ? 'over' : ''}" style="width:${Math.min(100, (r.pct ?? (r.over ? 1 : 0)) * 100)}%"></i></div>` : ''}
      <dl class="dl">
        <dt>Money received</dt><dd>${money2(r.received)}</dd>
        <dt>Money expended</dt><dd>${money2(r.expended)}</dd>
        <dt>Unspent balance</dt><dd>${money2(r.balance)}</dd>
        <dt>Share spent</dt><dd>${r.pct == null ? 'n/a' : pctFmt(r.pct)}</dd>
        ${share != null ? `<dt>Share of statewide local total</dt><dd>${(share * 100).toFixed(2)}%</dd><dt>Rank by money received</dt><dd>${rank} of ${rankByReceived.length}</dd>` : ''}
      </dl>${extra}`;
    const d = $('#detail'); if (!d.open) d.showModal();
  }
  $('#detail').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

  // ---------- CSV ----------
  function downloadCsv() {
    const data = sortRows(filtered(), S.sortKey, S.sortDir);
    const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
    const lines = [['Government', 'County', 'Type', 'Status', 'Money received', 'Money expended', 'Balance', 'Percent expended', 'Note'].map(q).join(',')]
      .concat(data.map((r) => [r.name, r.county, r.type, r.status, r.received ?? '', r.expended ?? '', r.balance ?? '', r.pct == null ? '' : r.pct.toFixed(4), r.note ?? ''].map((v, i) => (i >= 4 && i <= 7 ? v : q(v))).join(',')));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv' }));
    a.download = 'michigan_opioid_settlement_local_filtered.csv';
    a.click(); URL.revokeObjectURL(a.href);
  }

  // ---------- URL hash (shareable state) ----------
  function writeHash() {
    const d = DEFAULTS(), p = new URLSearchParams();
    ['q', 'county', 'minRec', 'bucket', 'view', 'sortKey', 'sortDir'].forEach((k) => { if (S[k] !== d[k]) p.set(k, S[k]); });
    if ([...S.types].sort().join() !== [...d.types].sort().join()) p.set('types', [...S.types].join());
    if ([...S.statuses].sort().join() !== [...d.statuses].sort().join()) p.set('status', [...S.statuses].join());
    history.replaceState(null, '', p.toString() ? '#' + p : location.pathname + location.search);
  }
  function readHash() {
    const p = new URLSearchParams(location.hash.slice(1));
    if (p.has('q')) S.q = p.get('q');
    if (p.get('county') && COUNTIES.includes(p.get('county'))) S.county = p.get('county');
    if (p.has('minRec')) S.minRec = +p.get('minRec') || 0;
    if (BUCKETS.some((b) => b[0] === p.get('bucket'))) S.bucket = p.get('bucket');
    if (['gov', 'county'].includes(p.get('view'))) S.view = p.get('view');
    if (GOV_COLS.some((c) => c.key === p.get('sortKey'))) S.sortKey = p.get('sortKey');
    if (['asc', 'desc'].includes(p.get('sortDir'))) S.sortDir = p.get('sortDir');
    if (p.has('types')) S.types = new Set(p.get('types').split(',').filter((t) => TYPES.includes(t)));
    if (p.has('status')) S.statuses = new Set(p.get('status').split(',').filter((t) => STATUS.some((s) => s[0] === t)));
  }
  function syncControls() {
    $('#q').value = S.q; $('#county').value = S.county; $('#minRec').value = String(S.minRec);
    $('#pageSize').value = String(S.pageSize); $('#chartMetric').value = S.chartMetric; $('#chartN').value = String(S.chartN);
    renderChecks();
  }

  // ---------- Events ----------
  let t;
  $('#q').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { S.q = e.target.value; S.page = 1; renderAll(); }, 150); });
  $('#county').addEventListener('change', (e) => { S.county = e.target.value; S.page = 1; renderAll(); });
  $('#minRec').addEventListener('change', (e) => { S.minRec = +e.target.value; S.page = 1; renderAll(); });
  $('#pageSize').addEventListener('change', (e) => { S.pageSize = +e.target.value; S.page = 1; renderAll(); });
  $('#chartMetric').addEventListener('change', (e) => { S.chartMetric = e.target.value; renderAll(); });
  $('#chartN').addEventListener('change', (e) => { S.chartN = +e.target.value; renderAll(); });
  $('#csv').addEventListener('click', downloadCsv);
  $('#reset').addEventListener('click', () => { Object.assign(S, DEFAULTS()); syncControls(); renderAll(); });
  $('#typeBoxes').addEventListener('change', (e) => { const k = e.target.dataset.type; e.target.checked ? S.types.add(k) : S.types.delete(k); S.page = 1; renderAll(); });
  $('#statusBoxes').addEventListener('change', (e) => { const k = e.target.dataset.status; e.target.checked ? S.statuses.add(k) : S.statuses.delete(k); S.page = 1; renderAll(); });
  $('#buckets').addEventListener('click', (e) => { const b = e.target.closest('[data-bucket]'); if (b) { S.bucket = b.dataset.bucket; S.page = 1; renderAll(); } });
  document.querySelector('.tabs').addEventListener('click', (e) => { const b = e.target.closest('[data-view]'); if (b) { S.view = b.dataset.view; renderAll(); } });
  $('#chart').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) openDetail(b.dataset.id); });
  $('#pager').addEventListener('click', (e) => { const b = e.target.closest('[data-page]'); if (b) { S.page += +b.dataset.page; renderAll(); } });

  function tableHandlers(sel, isCounty) {
    const el = $(sel);
    el.addEventListener('click', (e) => {
      const sb = e.target.closest('[data-sort]');
      if (sb) {
        const kk = isCounty ? 'cSortKey' : 'sortKey', dd = isCounty ? 'cSortDir' : 'sortDir', key = sb.dataset.sort;
        if (S[kk] === key) S[dd] = S[dd] === 'asc' ? 'desc' : 'asc';
        else { S[kk] = key; S[dd] = ['name', 'county', 'type'].includes(key) ? 'asc' : 'desc'; }
        S.page = 1; renderAll(); el.querySelector(`[data-sort="${key}"]`)?.focus(); return;
      }
      const tr = e.target.closest('tbody tr.click'); if (!tr) return;
      if (isCounty) {
        if (tr.dataset.county && tr.dataset.county !== 'Multi-county') { S.county = tr.dataset.county; S.view = 'gov'; S.page = 1; $('#county').value = S.county; renderAll(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
      } else if (tr.dataset.id) openDetail(tr.dataset.id);
    });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('tr.click')) e.target.click(); });
  }
  tableHandlers('#govTable', false); tableHandlers('#countyTable', true);

  readHash(); syncControls(); renderAll();
})();
