(function () {
'use strict';
var D = window.RADAR, app = document.getElementById('app');
if (!D) { app.innerHTML = '<p class="empty">data.js was not found beside the dashboard folder. Run <code>node main.ts</code>, then open dashboard/index.html from its output.</p>'; return; }
var A = D.assumptions, rows = D.rows, N = rows.length, by = {}, ranked = rows.slice().sort(function (a, b) { return a.rank - b.rank; });
rows.forEach(function (r) { by[r.slug] = r; });

/* ---------- formatting ---------- */
function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function usd(x) {
  var a = Math.abs(x), s = x < 0 ? '-' : '';
  if (a >= 1e12) return s + '$' + (a / 1e12).toFixed(2) + 'T';
  if (a >= 1e9) return s + '$' + (a / 1e9).toFixed(2) + 'B';
  if (a >= 1e8) return s + '$' + (a / 1e6).toFixed(0) + 'M';
  if (a >= 1e6) return s + '$' + (a / 1e6).toFixed(1) + 'M';
  if (a >= 1e4) return s + '$' + (a / 1e3).toFixed(0) + 'K';
  if (a >= 1e3) return s + '$' + (a / 1e3).toFixed(1) + 'K';
  return s + '$' + (a < 10 && a % 1 ? a.toFixed(2) : a.toFixed(0));
}
function usd0(x) { return (x < 0 ? '-$' : '$') + Math.round(Math.abs(x)).toLocaleString('en-US'); }
function pct(x, d) { return (x * 100).toFixed(d === undefined ? 0 : d) + '%'; }
function chg(x) { return x === null ? '<span class="mu">n/a</span>' : '<span class="' + (x >= 0 ? 'up' : 'dn') + '">' + (x >= 0 ? '+' : '') + x.toFixed(1) + '%</span>'; }
function age(d) { return d === null ? 'n/a' : d < 365 ? d + 'd' : (d / 365).toFixed(1) + 'y'; }
function ratio(x) { return x >= 10 ? x.toFixed(1) : x >= 1 ? x.toFixed(2) : x.toFixed(3); }
function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
function signed(x) { return (x >= 0 ? '+' : '') + usd0(x); }

/* ---------- state kept in the address so every view can be linked and screenshotted ---------- */
var Q = new URLSearchParams(location.search);
var S = { view: Q.get('view') || 'board', id: Q.get('id'), q: Q.get('q') || '', sort: Q.get('sort') || 'rank', dir: Q.get('dir'), scope: null, cat: [], chain: [], grade: [] };
(Q.get('filter') || '').split(',').forEach(function (t) {
  if (!t) return;
  var i = t.indexOf(':'), k = i < 0 ? t : t.slice(0, i), v = i < 0 ? '' : t.slice(i + 1);
  if (k === 'watchlist' || k === 'early') S.scope = k;
  else if (k === 'cat') S.cat.push(v);
  else if (k === 'chain') S.chain.push(v);
  else if (k === 'grade') S.grade.push(v);
});
function urlFor() {
  var p = ['view=' + S.view], f = [];
  if (S.view === 'detail' && S.id) p.push('id=' + encodeURIComponent(S.id));
  if (S.view === 'board') {
    if (S.scope) f.push(S.scope);
    S.cat.forEach(function (c) { f.push('cat:' + c); });
    S.chain.forEach(function (c) { f.push('chain:' + c); });
    S.grade.forEach(function (g) { f.push('grade:' + g); });
    if (f.length) p.push('filter=' + encodeURIComponent(f.join(',')));
    if (S.q) p.push('q=' + encodeURIComponent(S.q));
    if (S.sort !== 'rank') p.push('sort=' + S.sort);
    if (S.dir) p.push('dir=' + S.dir);
  }
  return 'index.html?' + p.join('&');
}
function sync(push) { try { (push ? history.pushState : history.replaceState).call(history, null, '', urlFor()); } catch (e) { /* file:// pages may refuse; the view still works */ } }

/* ---------- board ---------- */
var SORTS = {
  rank: function (r) { return r.rank; }, name: function (r) { return r.name.toLowerCase(); },
  tvl: function (r) { return r.tvl_usd; }, chg: function (r) { return r.change_7d === null ? -1e9 : r.change_7d; }, age: function (r) { return r.value.age_days === null ? -1 : r.value.age_days; },
  value: function (r) { return r.implied_value_usd; }, pool: function (r) { return r.value.pool_usd; }, per1k: function (r) { return r.value.per_1k_base; },
  p: function (r) { return r.value.launch_p; }, cost: function (r) { return r.plan.total_cost_usd; }, net: function (r) { return r.plan.net_ev_usd; },
  priority: function (r) { return r.priority; }, conf: function (r) { return r.value.confidence; }
};
var ASC = { rank: 1, name: 1, cost: 1 };
var COLS = [['rank', '#', 'rk', 'Rank by implied launch value'], ['name', 'Protocol', 'l', 'Protocol, category and chains'], ['tvl', 'TVL', '', 'Total value locked'], ['chg', '7d TVL', '', 'TVL change over 7 days, with the 7-day move drawn'], ['age', 'Age', '', 'Time DefiLlama has tracked it with no token'], ['value', 'Implied FDV', '', 'Implied launch FDV: base value, with the low to high range drawn'], ['pool', 'Airdrop pool', '', 'Community share of the base FDV'], ['per1k', 'Per $1k', '', 'Airdrop value per $1,000 deposited, if a token launches'], ['p', 'P(launch)', '', 'Modelled chance of a token inside 12 months'], ['cost', 'Cost', '', 'Gas, time and capital cost of the 12-week plan'], ['net', 'Net EV', '', 'Expected payout minus cost'], ['priority', 'Grade', '', 'Payoff grade and farm priority rank'], ['conf', 'Confidence', '', 'How far the inputs can be trusted']];
var lo = Math.log10(Math.min.apply(null, rows.map(function (r) { return r.value.fdv_low; }))), hi = Math.log10(Math.max.apply(null, rows.map(function (r) { return r.value.fdv_high; })));
function sx(v) { return 3 + (Math.log10(v) - lo) / (hi - lo) * 114; }
function dirOf() { return S.dir ? (S.dir === 'asc' ? 1 : -1) : (ASC[S.sort] ? 1 : -1); }

function matches(r) {
  if (S.scope === 'watchlist' && !r.watchlist) return false;
  if (S.scope === 'early' && r.watchlist) return false;
  if (S.cat.length && S.cat.indexOf(r.category || '(none)') < 0) return false;
  if (S.chain.length && !r.chains.some(function (c) { return S.chain.indexOf(c) >= 0; })) return false;
  if (S.grade.length && S.grade.indexOf(r.grade) < 0) return false;
  if (S.q) { var h = (r.name + ' ' + r.slug + ' ' + (r.category || '') + ' ' + r.chains.join(' ')).toLowerCase(); if (h.indexOf(S.q.toLowerCase()) < 0) return false; }
  return true;
}
function visible() {
  var f = SORTS[S.sort] || SORTS.rank, d = dirOf();
  return rows.filter(matches).sort(function (a, b) { var x = f(a), y = f(b); return x < y ? -d : x > y ? d : a.rank - b.rank; });
}
function counts(key) {
  var m = {};
  rows.forEach(function (r) { (key === 'cat' ? [r.category || '(none)'] : r.chains).forEach(function (v) { m[v] = (m[v] || 0) + 1; }); });
  return Object.keys(m).map(function (k) { return [k, m[k]]; }).sort(function (a, b) { return b[1] - a[1] || (a[0] < b[0] ? -1 : 1); });
}
function sparkline(r) {
  var c = r.change_7d, d = c === null ? 0 : Math.max(-1, Math.min(1, c / 25)), y0 = 7 + d * 5, y1 = 7 - d * 5, col = c === null ? '#5b6c7c' : c >= 0 ? '#46e0a0' : '#ff7272';
  return '<svg width="40" height="14" viewBox="0 0 40 14"><title>TVL about 7 days ago: ' + usd(c === null ? r.tvl_usd : r.tvl_usd / (1 + c / 100)) + ', now: ' + usd(r.tvl_usd) + '</title><path d="M2 ' + y0.toFixed(1) + ' L38 ' + y1.toFixed(1) + '" stroke="' + col + '" stroke-width="1.6" fill="none" stroke-linecap="round"/><circle cx="38" cy="' + y1.toFixed(1) + '" r="2.2" fill="' + col + '"/></svg>';
}
function rangeBar(r) {
  var v = r.value;
  return '<svg width="120" height="14" viewBox="0 0 120 14"><title>Low ' + usd(v.fdv_low) + ', base ' + usd(v.fdv_base) + ', high ' + usd(v.fdv_high) + '</title><rect x="3" y="6" width="114" height="2" rx="1" fill="#202c39"/><rect x="' + sx(v.fdv_low).toFixed(1) + '" y="3.5" width="' + Math.max(2, sx(v.fdv_high) - sx(v.fdv_low)).toFixed(1) + '" height="7" rx="3" fill="#a58bff" opacity=".6"/><rect x="' + (sx(v.fdv_base) - 1).toFixed(1) + '" y="1" width="2" height="12" rx="1" fill="#e3ecf3"/></svg>';
}
function confBar(c) { var col = c >= 65 ? '#46e0a0' : c >= 45 ? '#f4b94a' : '#ff7272'; return '<span class="conf"><i style="width:' + c + '%;background:' + col + '"></i></span><span class="mono">' + c + '</span>'; }
function rowHtml(r) {
  var v = r.value, p = r.plan, ch = r.chains.slice(0, 3).map(esc).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '');
  return '<tr class="row" data-id="' + esc(r.slug) + '"><td class="rk">' + r.rank + '</td><td class="l nm"><b>' + esc(r.name) + '</b>' + (r.watchlist ? '<span class="tag wl" title="On the sealed watchlist">WL</span>' : '') + '<span class="sub2">' + esc(r.category || 'uncategorised') + ' &middot; ' + ch + '</span></td>' +
    '<td class="num">' + usd(r.tvl_usd) + '</td><td class="num"><span style="display:inline-flex;align-items:center;gap:6px">' + sparkline(r) + chg(r.change_7d) + '</span></td><td class="num">' + age(v.age_days) + '</td>' +
    '<td><span class="vc"><b class="num">' + usd(r.implied_value_usd) + '</b>' + rangeBar(r) + '</span></td><td class="num">' + usd(v.pool_usd) + '</td><td class="num">' + usd(v.per_1k_base) + '</td><td class="num">' + pct(v.launch_p) + '</td>' +
    '<td class="num">' + usd0(p.total_cost_usd) + '</td><td class="num ' + (p.net_ev_usd >= 0 ? 'up' : 'dn') + '">' + signed(p.net_ev_usd) + '</td><td><span class="grade g' + r.grade + '">' + r.grade + '</span><span class="pri">#' + r.priority_rank + '</span></td><td>' + confBar(v.confidence) + '</td></tr>';
}
function chipsHtml(key, list, active, label) {
  return '<div class="grp"><label>' + label + '</label>' + list.map(function (e) { return '<button class="chip' + (active.indexOf(e[0]) >= 0 ? ' on' : '') + '" data-f="' + key + '" data-v="' + esc(e[0]) + '">' + esc(e[0]) + '<small>' + e[1] + '</small></button>'; }).join('') + '</div>';
}
function board() {
  var c = D.counts, pays = rows.filter(function (r) { return r.plan.gross_ev_usd >= r.plan.total_cost_usd; }).length, total = rows.reduce(function (s, r) { return s + r.implied_value_usd; }, 0), wl = rows.filter(function (r) { return r.watchlist; }).length;
  var kp = [['Protocols scanned', c.protocols, 'TVL of $5M or more'], ['Record no token', c.no_token, c.derivative + ' derivative products dropped'], ['Watchlist covered', wl + '/' + c.watchlist, 'all of the sealed watchlist', 1], ['On the radar', N, wl + ' watchlist + ' + c.early + ' early'], ['Token already trades', c.live_peers, 'set aside as value peers'], ['Plans that pay for themselves', pays, 'payout at least 1.0x cost', 1], ['Implied value, board total', usd(total), 'sum of base launch FDV']];
  var scope = [['All', N], ['Watchlist', wl], ['Early', N - wl]];
  app.innerHTML = '<div class="kpis">' + kp.map(function (k) { return '<div class="kpi' + (k[3] ? ' hot' : '') + '"><span>' + k[0] + '</span><b class="num">' + k[1] + '</b><em>' + k[2] + '</em></div>'; }).join('') + '</div>' +
    '<div class="ctl"><input class="search" id="q" type="search" placeholder="Search name, category or chain" value="' + esc(S.q) + '"><div class="grp"><label>Scope</label>' + scope.map(function (s) { var k = s[0].toLowerCase(); return '<button class="chip" data-f="scope" data-v="' + (k === 'all' ? '' : k) + '">' + s[0] + '<small>' + s[1] + '</small></button>'; }).join('') + '</div>' +
    '<div id="gchips"></div><div class="count" id="cnt"></div></div><div class="ctl" id="chips"></div><div class="tw"><table><thead><tr>' + COLS.map(function (c) { return '<th data-s="' + c[0] + '" class="' + (c[2] || '') + '" title="' + c[3] + '">' + c[1] + '</th>'; }).join('') + '</tr></thead><tbody id="tb"></tbody></table></div>' +
    '<p class="hint">WL marks the sealed watchlist. Rank follows implied launch value. Sort by Grade for the plans with the best expected value per dollar and per hour. Click a row for its value model, farm checklist and risks. The 7-day line is the only TVL history the snapshot carries.</p>';
  document.getElementById('q').addEventListener('input', function (e) { S.q = e.target.value; update(); });
  update();
}
function update() {
  var list = visible(), allCats = counts('cat'), allChains = counts('chain'), cats = allCats.slice(0, 9), chains = allChains.slice(0, 8);
  S.cat.forEach(function (c) { if (!cats.some(function (e) { return e[0] === c; })) cats.push(allCats.filter(function (e) { return e[0] === c; })[0] || [c, 0]); });
  S.chain.forEach(function (c) { if (!chains.some(function (e) { return e[0] === c; })) chains.push(allChains.filter(function (e) { return e[0] === c; })[0] || [c, 0]); });
  document.getElementById('chips').innerHTML = chipsHtml('cat', cats, S.cat, 'Category') + chipsHtml('chain', chains, S.chain, 'Chain');
  document.getElementById('gchips').innerHTML = chipsHtml('grade', ['A', 'B', 'C', 'D'].map(function (g) { return [g, rows.filter(function (r) { return r.grade === g; }).length]; }), S.grade, 'Grade');
  Array.prototype.forEach.call(document.querySelectorAll('[data-f="scope"]'), function (b) { b.classList.toggle('on', (S.scope || '') === b.getAttribute('data-v')); });
  Array.prototype.forEach.call(document.querySelectorAll('th'), function (t) { var on = t.getAttribute('data-s') === S.sort; t.classList.toggle('on', on); t.setAttribute('data-d', on ? (dirOf() === 1 ? '▲' : '▼') : ''); });
  document.getElementById('tb').innerHTML = list.length ? list.map(rowHtml).join('') : '<tr><td colspan="13" class="empty">No protocol matches these filters.</td></tr>';
  document.getElementById('cnt').innerHTML = 'Showing <b>' + list.length + '</b> of ' + N + ' protocols' + (list.length ? ' &middot; ' + usd(list.reduce(function (s, r) { return s + r.implied_value_usd; }, 0)) + ' implied' : '');
  sync(false);
}

/* ---------- detail ---------- */
function bar(label, lowV, baseV, highV, fmt, extra) {
  var W = 440, X0 = 4, max = Math.max(highV, extra ? extra.v : 0) * 1.1 || 1;
  function x(v) { return X0 + v / max * (W - 2 * X0); }
  var xl = x(lowV), xb = x(baseV), xh = x(highV), s = '<text x="' + X0 + '" y="8">' + label + '</text>';
  s += '<rect x="' + X0 + '" y="32" width="' + (W - 2 * X0) + '" height="2" rx="1" fill="#202c39"/><rect x="' + xl.toFixed(1) + '" y="27" width="' + Math.max(3, xh - xl).toFixed(1) + '" height="12" rx="4" fill="#a58bff" opacity=".55"/><rect x="' + (xb - 1.5).toFixed(1) + '" y="24" width="3" height="18" rx="1.5" fill="#e3ecf3"/>';
  s += '<text class="v" x="' + Math.min(W - 24, Math.max(24, xb)).toFixed(1) + '" y="22" text-anchor="middle">' + fmt(baseV) + '</text>';
  s += xh - xl < 90 ? '<text x="' + Math.min(xl, W - 90).toFixed(1) + '" y="54">' + fmt(lowV) + ' to ' + fmt(highV) + '</text>' : '<text x="' + xl.toFixed(1) + '" y="54">' + fmt(lowV) + '</text><text x="' + xh.toFixed(1) + '" y="54" text-anchor="end">' + fmt(highV) + '</text>';
  if (extra) s += '<line x1="' + x(extra.v).toFixed(1) + '" x2="' + x(extra.v).toFixed(1) + '" y1="22" y2="44" stroke="' + extra.c + '" stroke-width="1.6" stroke-dasharray="3 2"/><text x="' + Math.min(x(extra.v) + 4, W - 100).toFixed(1) + '" y="54" style="fill:' + extra.c + '">' + extra.t + '</text>';
  return '<svg viewBox="0 0 ' + W + ' 60" width="100%" style="display:block;margin-bottom:2px">' + s + '</svg>';
}
function tape(r) {
  var v = r.value, p = r.plan, peers = v.peer_basis === 'category' ? v.category_n + ' in-category peers' : v.peer_basis === 'blended' ? v.category_n + ' in-category peers blended with all ' + D.peers.global.n : 'all ' + D.peers.global.n + ' peers (none in category)';
  var t = [
    ['', 'TVL', usd(r.tvl_usd), 'snapshot tvl_usd'],
    ['x', 'Peer market cap / TVL', ratio(v.ratio.p50), peers + '; range ' + ratio(v.ratio.p25) + ' to ' + ratio(v.ratio.p75)],
    ['x', 'TVL quality', v.tvl_quality.toFixed(2), 'assumed share that is its own users\' capital'],
    ['x', 'Growth', v.growth_factor.toFixed(3), '1 + 0.35 tanh(' + (r.change_7d === null ? 'n/a, neutral' : (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(1) + '% / 20') + ')'],
    ['x', 'Age', v.age_factor.toFixed(3), v.age_days === null ? 'no listing date, neutral' : age(v.age_days) + ' tracked, no token'],
    ['/', 'Float at launch', pct(v.float), 'assumed circulating on day one'],
    ['=', 'Implied FDV, base', usd(v.fdv_base), 'low ' + usd(v.fdv_low) + ' &middot; high ' + usd(v.fdv_high), 1],
    ['x', 'Community share', pct(v.community_share), 'assumed for ' + esc(A.family_labels[v.family])],
    ['=', 'Airdrop pool', usd(v.pool_usd), 'x ' + pct(v.depositor_share) + ' to depositors'],
    ['/', 'TVL x dilution', usd(r.tvl_usd * v.dilution), 'dilution x' + v.dilution.toFixed(2) + ' from 7-day growth'],
    ['=', 'Value per $1k', usd(v.per_1k_base), 'low ' + usd(v.per_1k_low) + ' &middot; high ' + usd(v.per_1k_high), 1],
    ['x', 'P(launch, 12 months)', pct(v.launch_p), 'prior ' + pct(v.launch_prior) + ', scaled by age, growth, size']
  ];
  return t.map(function (x) { return '<div class="tp' + (x[4] ? ' sum' : '') + '"><u>' + x[0] + '</u><span>' + x[1] + '</span><b>' + x[2] + '</b><i>' + x[3] + '</i></div>'; }).join('');
}
function detail(r) {
  var v = r.value, p = r.plan, i = r.rank - 1, prev = ranked[i - 1], next = ranked[i + 1], done = {};
  try { done = JSON.parse(localStorage.getItem('radar-check:' + r.slug) || '{}'); } catch (e) { done = {}; }
  var perCap = v.launch_p * (1 - p.sybil_haircut) * p.capital_usd / 1000, fixed = p.gas_total_usd + p.time_cost_usd, rate = v.launch_p * v.per_1k_base / 1000 * (1 - p.sybil_haircut) - A.capital_cost_apy * p.weeks / 52;
  var be = rate > 0 ? usd0(Math.ceil(fixed / rate / 100) * 100) : 'none at these inputs';
  var tiles = [['TVL', usd(r.tvl_usd)], ['7-day TVL', r.change_7d === null ? 'n/a' : (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(1) + '%'], ['Tracked, no token', age(v.age_days)], ['Implied FDV', usd(r.implied_value_usd)], ['FDV / TVL', v.fdv_to_tvl.toFixed(2) + 'x'], ['Per $1k deposited', usd(v.per_1k_base)], ['P(launch, 12m)', pct(v.launch_p)], ['Net EV of plan', signed(p.net_ev_usd)]];
  var eco = [['Chain', p.chain, 'cheapest of ' + r.chains.length + ' listed'], ['Capital', usd0(p.capital_usd), 'tier set by TVL'], ['Gas', usd0(p.gas_total_usd), p.txs_total + ' tx at ' + (p.gas_per_tx_usd < 1 ? '$' + p.gas_per_tx_usd.toFixed(2) : usd0(p.gas_per_tx_usd))], ['Time', usd0(p.time_cost_usd), p.hours_total.toFixed(1) + ' h at $' + A.hourly_value_usd + ' (' + p.hours_weekly + ' h a week)'], ['Capital cost', usd0(p.capital_cost_usd), pct(A.capital_cost_apy, 1) + ' a year for ' + p.weeks + ' weeks'], ['Total cost', usd0(p.total_cost_usd), 'gas + time + capital', 1], ['Expected payout', usd0(p.gross_ev_usd), pct(v.launch_p) + ' x ' + usd(v.per_1k_base) + ' per $1k x ' + (p.capital_usd / 1000) + 'k x ' + pct(1 - p.sybil_haircut) + ' kept'], ['Net EV', signed(p.net_ev_usd), (p.ev_per_dollar * 100).toFixed(2) + '% per $ at work, ' + usd0(p.ev_per_hour) + ' an hour', 1], ['Break-even capital', be, 'where payout covers gas and time']];
  var h = '<div class="crumb"><button class="btn" data-go="board">&larr; Board</button>' + (prev ? '<button class="btn" data-go="detail" data-id="' + prev.slug + '">&lsaquo; #' + prev.rank + ' ' + esc(prev.name) + '</button>' : '') + (next ? '<button class="btn" data-go="detail" data-id="' + next.slug + '">#' + next.rank + ' ' + esc(next.name) + ' &rsaquo;</button>' : '') + '<span>Rank ' + r.rank + ' of ' + N + ' by implied value &middot; farm priority #' + r.priority_rank + ' &middot; payoff ' + (p.gross_ev_usd / p.total_cost_usd).toFixed(2) + 'x cost</span></div>';
  h += '<div class="dh"><h1>' + esc(r.name) + '</h1><span class="grade g' + r.grade + '">' + r.grade + '</span><div class="sub">' + esc(r.category || 'uncategorised') + ' on ' + r.chains.slice(0, 5).map(esc).join(', ') + (r.chains.length > 5 ? ' +' + (r.chains.length - 5) : '') + ' &middot; ' + (r.watchlist ? 'on the watchlist' : 'early row below the watchlist floor') + ' &middot; DefiLlama records no token &middot; confidence ' + v.confidence + ' (' + v.confidence_band + ')</div></div>';
  h += '<div class="tiles">' + tiles.map(function (t) { return '<div class="tile"><span>' + t[0] + '</span><b class="num">' + t[1] + '</b></div>'; }).join('') + '</div><div class="grid3"><div>';
  h += '<div class="card"><h3>Implied value range <em>peer p25, median, p75</em></h3>' + bar('Launch FDV, TVL marked', v.fdv_low, v.fdv_base, v.fdv_high, usd, { v: r.tvl_usd, c: '#58c4ff', t: 'TVL ' + usd(r.tvl_usd) }) + bar('Airdrop pool, ' + pct(v.community_share) + ' of supply', v.fdv_low * v.community_share, v.pool_usd, v.fdv_high * v.community_share, usd) + bar('Value per $1k deposited, if a token launches', v.per_1k_low, v.per_1k_base, v.per_1k_high, usd) +
    bar('Your plan: payout vs cost, ' + usd0(p.capital_usd) + ' deployed', v.per_1k_low * perCap, v.per_1k_base * perCap, v.per_1k_high * perCap, usd, { v: p.total_cost_usd, c: '#ff7272', t: 'cost ' + usd0(p.total_cost_usd) }) + '</div>';
  h += '<div class="card"><h3>How the value is built <em>each step from the snapshot</em></h3><div class="tapes">' + tape(r) + '</div></div></div><div>';
  h += '<div class="card"><h3>Farm plan <em id="prog"></em></h3><ol class="chk">' + r.farm_steps.map(function (s, k) { return '<li' + (done[k] ? ' class="done"' : '') + '><input type="checkbox" data-k="' + k + '"' + (done[k] ? ' checked' : '') + '><span>' + esc(s) + '</span></li>'; }).join('') + '</ol></div></div><div>';
  h += '<div class="card"><h3>Plan economics <em>' + p.weeks + ' weeks</em></h3><div class="tapes">' + eco.map(function (x) { return '<div class="tp eco' + (x[3] ? ' sum' : '') + '"><span>' + x[0] + '</span><b>' + x[1] + '</b><i>' + x[2] + '</i></div>'; }).join('') + '</div></div>';
  h += '<div class="card"><h3>Risks <em>from the snapshot and the plan</em></h3>' + p.risks.map(function (k) { return '<div class="risk"><b>' + esc(k.kind) + '</b><span class="lv ' + k.level + '">' + k.level + '</span><span class="t">' + esc(k.note) + '</span></div>'; }).join('') + '</div>';
  h += '<div class="card"><h3>Launch signals <em>model readings, not confirmations</em></h3>' + (v.launch_signals.length ? '<ul class="plain">' + v.launch_signals.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>' : '<p class="mu">No strong signal either way.</p>') + '<h3 style="margin-top:10px">Missing inputs <em>confidence is cut for these</em></h3>' + v.missing.map(function (m) { return '<span class="pill miss">' + esc(m) + '</span>'; }).join('') + '</div>';
  h += '<div class="card"><h3>Sources</h3><ul class="plain"><li>Snapshot of ' + esc(D.as_of) + ': ' + esc(D.source) + '. Fields used: slug, name, category, chains, tvl_usd, change_7d, mcap_usd, listed_at, gecko_id, symbol.</li><li>Peer ratios: mcap_usd / tvl_usd of ' + D.peers.global.n + ' protocols whose token trades. Reference page, text only: defillama.com/protocol/' + esc(r.slug) + '</li><li>Every other figure is a stated assumption (Methodology). None is a make.fun claim or a promise of a token.</li></ul></div></div></div>';
  app.innerHTML = h;
  function prog() { document.getElementById('prog').textContent = app.querySelectorAll('.chk input:checked').length + ' of ' + r.farm_steps.length + ' steps done'; }
  prog();
  app.querySelector('.chk').addEventListener('change', function (e) { e.target.closest('li').classList.toggle('done', e.target.checked); done[e.target.getAttribute('data-k')] = e.target.checked; try { localStorage.setItem('radar-check:' + r.slug, JSON.stringify(done)); } catch (x) { /* storage may be blocked */ } prog(); });
}

/* ---------- methodology ---------- */
function method() {
  var F = A.families, fam = Object.keys(F), peers = D.peers.categories.slice().sort(function (a, b) { return b.n - a.n; }).slice(0, 12), g = D.peers.global;
  var gas = Object.keys(A.gas_usd).filter(function (k) { return ['ethereum', 'base', 'arbitrum', 'solana', 'bsc', 'tron', 'polygon', 'optimism'].indexOf(k) >= 0; });
  app.innerHTML = '<div class="crumb"><button class="btn" data-go="board">&larr; Board</button><span>Methodology: every number on the board comes from these steps</span></div><div class="meth"><div>' +
    '<div class="card"><h2>1. Scope: what is on the radar</h2><p>The snapshot lists ' + D.counts.protocols + ' protocols with at least $5M of TVL. <b>' + D.counts.no_token + '</b> record no token (both <code>gecko_id</code> and <code>symbol</code> null). Of those, ' + D.counts.derivative + ' are dropped as wrapped, staked, bridged, exchange-branded or versioned products, whose value sits in a parent. The rest, ' + N + ', are scored: the ' + D.counts.watchlist + ' on the sealed watchlist plus ' + D.counts.early + ' early protocols below its $' + (D.floor_usd / 1e6) + 'M floor. DefiLlama\'s record is not proof, so a row says "no token recorded", never "no token".</p>' +
    '<p><b>Token already trades.</b> ' + D.counts.live_peers + ' protocols carry a market cap. They are not launches to come: the radar sets them aside and uses them as the price list on the right. ' + D.counts.token_recorded_no_mcap + ' more record a token but no market cap and are left off the board.</p></div>' +
    '<div class="card"><h2>2. Implied launch value</h2><p>For each pre-token protocol the radar asks what the market pays per dollar of TVL for tokens of the same category, then applies it to this protocol\'s TVL.</p><div class="formula">FDV(x) = peer mcap/TVL(x) * TVL * tvl_quality * growth * age / float\nx = p25, median, p75 of the peers  ->  low, base, high\ngrowth = 1 + 0.35 tanh(change_7d / 20)        0.65 to 1.35\nage    = 0.85 + 0.30 (1 - e^(-years / 1.2))    0.85 to 1.15\nfloat  = ' + pct(A.float_at_launch) + ' circulating on day one</div><p>With 6 or more in-category peers the category speaks for itself; with 2 to 5 its log ratios are blended with all ' + g.n + ' peers by n / (n + 4); with fewer, all peers are used and the range is widened (low x0.7, high x1.4). The base FDV is the row\'s <code>implied_value_usd</code> and sets its rank.</p></div>' +
    '<div class="card"><h2>3. Airdrop value and farm economics</h2><div class="formula">pool     = community_share * FDV(base)\nper $1k  = pool * ' + pct(A.depositor_share) + ' * 1000 / (TVL * dilution)\ndilution = 1 + max(0, change_7d) / 100 * ' + A.dilution_per_growth + '\ngross EV = P(launch) * per $1k * capital / 1000 * (1 - sybil haircut)\ncost     = gas + hours * $' + A.hourly_value_usd + ' + capital * ' + pct(A.capital_cost_apy, 1) + ' * weeks / 52\nnet EV   = gross EV - cost          ' + A.weeks + '-week window</div><p>Capital steps up with TVL ($1.5K to $20K). Gas uses the cheapest chain the protocol lists. Grade is the payoff multiple, gross over cost: A at 1.6x or more, B at 1.0x, C at 0.5x, D below. <b>Priority</b> blends the percentile of EV per dollar (40%), EV per hour (30%) and confidence (30%), cut by a quarter when net EV is not positive.</p></div>' +
    '<div class="card"><h2>4. Confidence and what is missing</h2><p>Start at 78. Subtract 12 when the ratios are blended and 28 when only global; 10 for no listing date; 6 for no 7-day figure; 8 under $20M of TVL; 8 when most TVL is curated or issuer-held; 6 under 90 days old. The snapshot carries no fees, revenue, funding, investors, points programs, active users or TVL history past 7 days, so no row can exceed 78 and each row lists these as missing. Those inputs would sharpen the range, not remove the assumptions.</p></div></div><div>' +
    '<div class="card"><h3>Peer price list <em>mcap / TVL of tokens that trade</em></h3><table class="kv mini"><tr><th>Category</th><th>n</th><th>p25</th><th>median</th><th>p75</th></tr><tr><td><b>All peers</b></td><td>' + g.n + '</td><td>' + ratio(g.p25) + '</td><td>' + ratio(g.p50) + '</td><td>' + ratio(g.p75) + '</td></tr>' + peers.map(function (c) { return '<tr><td>' + esc(c.category) + '</td><td>' + c.n + '</td><td>' + ratio(c.p25) + '</td><td>' + ratio(c.p50) + '</td><td>' + ratio(c.p75) + '</td></tr>'; }).join('') + '</table></div>' +
    '<div class="card"><h3>Assumptions by protocol kind <em>edit lib/assumptions.ts</em></h3><table class="kv mini"><tr><th>Kind</th><th>Airdrop</th><th>Launch</th><th>TVL q.</th><th>Sybil</th><th>h/wk</th></tr>' + fam.map(function (k) { var f = F[k]; return '<tr><td>' + esc(f.label) + '</td><td>' + pct(f.community_share) + '</td><td>' + pct(f.launch_prior) + '</td><td>' + f.tvl_quality.toFixed(2) + '</td><td>' + pct(f.sybil_haircut) + '</td><td>' + f.weekly_hours + '</td></tr>'; }).join('') + '</table><p class="hint">Gas per transaction: ' + gas.map(function (k) { return cap(k) + ' $' + A.gas_usd[k]; }).join(', ') + '; other chains $' + A.default_gas_usd + '.</p></div>' +
    '<div class="card"><h3>Token already trades <em>largest set-aside protocols, not on the board</em></h3><table class="kv mini"><tr><th>Protocol</th><th>Symbol</th><th>Market cap</th><th>TVL</th></tr>' + D.set_aside.slice(0, 8).map(function (s) { return '<tr><td>' + esc(s.name) + '</td><td>' + esc(s.symbol || '') + '</td><td>' + usd(s.mcap_usd) + '</td><td>' + usd(s.tvl_usd) + '</td></tr>'; }).join('') + '</table></div></div></div>';
}

/* ---------- shell ---------- */
function tabs() {
  var t = [['Board', 'board', S.view === 'board' && S.sort !== 'priority'], ['Best farms', 'farms', S.view === 'board' && S.sort === 'priority'], ['Methodology', 'method', S.view === 'method']];
  document.getElementById('tabs').innerHTML = t.map(function (x) { return '<a href="#" data-go="' + x[1] + '" class="' + (x[2] ? 'on' : '') + '">' + x[0] + '</a>'; }).join('');
  var m = /fetched (\S+)/.exec(D.source), at = m ? m[1].replace('T', ' ').slice(0, 16) + ' UTC' : '';
  document.getElementById('asof').innerHTML = '<div><i></i>Data as of <b>' + esc(D.as_of) + '</b></div><div>DefiLlama protocol index, sealed snapshot' + (at ? ', fetched ' + at : '') + '</div>';
  document.getElementById('foot').textContent = 'Implied values are the radar\'s own model claims from a frozen snapshot: not advice, not a prediction that any token launches. Rows say no token recorded, not no token.';
}
function render() {
  tabs();
  if (S.view === 'detail' && by[S.id]) detail(by[S.id]);
  else if (S.view === 'method') method();
  else { S.view = 'board'; board(); }
  window.scrollTo(0, 0);
}
function go(view, id) {
  S.view = view === 'farms' ? 'board' : view; S.id = id || null;
  if (view === 'farms') { S.sort = 'priority'; S.dir = null; } else if (view === 'board' && S.sort === 'priority') { S.sort = 'rank'; S.dir = null; }
  render(); sync(true);
}
document.addEventListener('click', function (e) {
  var t = e.target.closest('[data-go],[data-f],th[data-s],tr.row');
  if (!t) return;
  if (t.hasAttribute('data-go')) { e.preventDefault(); go(t.getAttribute('data-go'), t.getAttribute('data-id')); }
  else if (t.hasAttribute('data-f')) {
    var k = t.getAttribute('data-f'), v = t.getAttribute('data-v');
    if (k === 'scope') S.scope = v || null; else { var a = S[k], at = a.indexOf(v); if (at < 0) a.push(v); else a.splice(at, 1); }
    update();
  } else if (t.hasAttribute('data-s')) {
    var s = t.getAttribute('data-s'), cur = dirOf();
    if (S.sort === s) S.dir = cur === 1 ? 'desc' : 'asc'; else { S.sort = s; S.dir = null; }
    tabs(); update();
  } else go('detail', t.getAttribute('data-id'));
});
window.addEventListener('popstate', function () { location.reload(); });
render();
})();
