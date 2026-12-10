/* The Stats area of the Edit tab (lib/sg/savedit.mjs, savedit_more.mjs): the stats the game shows on its stats screens,
   grouped as Save Garage groups them, then every stat row in the save with a search. Each changed row is one entry of
   edits.stats: {group, row, base, qual, owner, value (what it holds now), newValue, label}. A row's queue key is
   stat:<group>:<row>, the same in both lists. The game-wide total (owner 0) follows Lucia + Jason on its own. */
'use strict';
(() => {
  const OWNER = { 0: 'Total', 1: 'Lucia', 2: 'Jason' };
  const MONEY_GROUP = '$0x97232209';
  const CATS = [
    ['progress', 'Progress', 'Percentages and counters from the stats screen. Changing them doesn’t unlock anything.'],
    ['skills', 'Skills', 'Overpowers and buffs for health, stamina and focus, plus workouts and meditations.'],
    ['time', 'Time and distance', 'Time played and how you got around. Times are in hours, distances in km.'],
    ['earnings', 'Money earned', 'Records of money earned. Changing these doesn’t add money: that’s the Money area.'],
    ['wanted', 'Wanted levels', 'How often and how long the police were after you. Times are in hours.'],
    ['records', 'Records', 'Combat, vehicle and other counters.'],
    ['trophies', 'Trophy counters', 'Counters behind some trophies. Raising one can make the game award its trophy the next time the counter goes up, and trophy sites may flag that. What a counter counts isn’t changed, so the numbers can stop matching.'],
    ['gadgets', 'Gadgets', 'Flags for gadgets picked up.']];
  // [unit shown, decimals]
  const UNIT = { percent: ['%', 2], ms: ['hours', 2], distance: ['km', 2], money: ['$', 0], count: ['', 0], level: ['', 0], flag: ['', 0], raw: ['', 0] };
  const TYPE_MAX = { int32: 2147483647, u32: 4294967295, int64: 9007199254740991, int16: 32767, u8: 127, float: 1e12 };
  const SAFE_MAX = { int64: 999999999999, int32: 9999999, u32: 9999999, int16: 9999, u8: 99, float: 999999999 };
  const ST = { fq: '', q: '', varies: true, named: true, game: false, limit: 150, slot: null };
  const VARIES = new Map();          // `${slot}|${sha}` -> {slots, groups} or 'loading'
  const INDEX = new WeakMap();       // stats read -> rows of the All stats list
  const ROWS = new Map();            // queue key -> {e: {group, row, base, qual, owner, type, value}, unit, label, exp}

  const toShown = (raw, unit) => (unit === 'ms' ? raw / 3600000 : unit === 'distance' ? raw / 1000 : Number(raw));
  const fromShown = (v, unit, type) => (unit === 'ms' ? Math.round(v * 3600000) : unit === 'distance' ? v * 1000 : type === 'float' ? v : Number.isInteger(v) ? v : null);
  const shownStr = (raw, unit, type) => { const v = toShown(raw, unit); return type === 'float' || unit === 'ms' || unit === 'distance' ? String(Number(v.toFixed(UNIT[unit]?.[1] ?? 2))) : String(v); };
  function words(raw, unit, type) {
    if (type === 'bool') return raw ? 'on' : 'off';
    const n = toShown(raw, unit), d = UNIT[unit]?.[1] ?? (type === 'float' ? 2 : 0);
    const s = n.toLocaleString(undefined, { maximumFractionDigits: d });
    return unit === 'percent' ? `${s}%` : unit === 'ms' ? `${s} h` : unit === 'distance' ? `${s} km` : unit === 'money' ? `$${s}` : s;
  }
  const same = (type, a, b) => (type === 'bool' ? !!a === !!b : type === 'float' ? Math.abs(Number(a) - Number(b)) <= Math.max(1e-6, Math.abs(Number(b)) * 1e-6) : Number(a) === Number(b));
  const keyOf = (e) => `stat:${e.group}:${e.row}`;

  // one input for one stat row; ROWS keeps what the handler needs
  function input(e, { unit = 'raw', label, exp = false, max = null, aria }) {
    const key = keyOf(e), q = queued(key), cur = q ? q.val : e.value;
    ROWS.set(key, { e, unit, label, exp });
    if (typeof e.value === 'string') return `<span class="faint" title="Too large to edit here">${esc(e.value)}</span>`;
    if (e.type === 'bool') return `<label class="check st-in${q ? ' queued' : ''}"><input type="checkbox" data-ctl="st" data-k="${esc(key)}" ${cur ? 'checked' : ''} aria-label="${esc(aria || label)}"><span>${cur ? 'On' : 'Off'}</span></label>`;
    const step = e.type === 'float' || unit === 'ms' || unit === 'distance' ? 'any' : 1;
    return `<span class="st-in${q ? ' queued' : ''}"><input type="number" data-ctl="st" data-k="${esc(key)}" step="${step}" min="0" ${max !== null ? `max="${max}"` : ''} value="${esc(shownStr(cur, unit, e.type))}" aria-label="${esc(aria || label)}">
      <small class="st-was">${q ? `was ${esc(words(e.value, unit, e.type))}` : ''}</small></span>`;
  }

  function setStat(key, nv) {
    const x = ROWS.get(key); if (!x) return;
    const { e, unit, label, exp } = x;
    if (same(e.type, nv, e.value)) dequeue(key);
    else enqueue(key, { area: 'stats', exp, val: nv, label: `${label}: ${words(e.value, unit, e.type)} to ${words(nv, unit, e.type)}`,
      edit: { push: ['stats'], value: { group: e.group, row: e.row, base: e.base, qual: e.qual, owner: e.owner, value: e.value, newValue: nv, label } } });
    // in place, so tabbing through the fields keeps its place
    const q = queued(key);
    for (const el of document.querySelectorAll(`[data-ctl="st"][data-k="${CSS.escape(key)}"]`)) {
      const box = el.closest('.st-in'); box?.classList.toggle('queued', !!q);
      if (el.type === 'checkbox') { el.checked = !!(q ? q.val : e.value); el.nextElementSibling.textContent = el.checked ? 'On' : 'Off'; }
      else { if (document.activeElement !== el) el.value = shownStr(q ? q.val : e.value, unit, e.type); const w = box?.querySelector('.st-was'); if (w) w.textContent = q ? `was ${words(e.value, unit, e.type)}` : ''; }
    }
    paintMax();
  }
  CTL.set('st', (el, ev) => {
    if (ev.type !== 'change') return;
    const key = el.dataset.k, x = ROWS.get(key); if (!x) return;
    if (el.type === 'checkbox') return setStat(key, el.checked);
    if (el.value === '') { el.value = shownStr(x.e.value, x.unit, x.e.type); return setStat(key, x.e.value); }
    const nv = fromShown(Number(el.value), x.unit, x.e.type);
    const top = x.e.type === 'float' ? TYPE_MAX.float : TYPE_MAX[x.e.type];
    if (nv === null || !Number.isFinite(nv) || nv < 0 || nv > top) { toast(`${x.label}: a whole number from 0`, { err: true }); el.value = shownStr(queued(key)?.val ?? x.e.value, x.unit, x.e.type); return; }
    setStat(key, nv);
  });

  // ---- the featured stats
  const maxShown = (f) => (f.max === null || f.max === undefined ? null : f.unit === 'ms' ? Math.floor(f.max / 3600000) : f.unit === 'distance' ? Math.floor(f.max / 1000) : f.max);
  const limitText = (f) => (f.max === null || f.max === undefined ? '' : `Max ${words(f.max, f.unit, 'int')}${f.maxWhy ? `, ${f.maxWhy}` : ''}`);
  // Max all: every featured stat with a limit goes up to it, never down; Progress is left to the Completion area, a
  // game-wide total to follow Lucia + Jason, and flags as they are (Save Garage's boostPlan)
  const plan = (F) => F.flatMap((f) => (f.category === 'progress' || f.max === null || f.max === undefined ? []
    : f.entries.filter((e) => e.type !== 'bool' && typeof e.value === 'number' && !(e.owner === 0 && f.entries.some((x) => x.owner !== 0))).map((e) => ({ f, e }))));
  let PLAN = [];
  function paintMax() {
    const btn = document.querySelector('[data-ctl="st-max"]'); if (!btn) return;
    const raise = PLAN.filter(({ f, e }) => e.value < f.max && queued(keyOf(e))?.val !== f.max).length;
    const undo = PLAN.some(({ f, e }) => e.value < f.max && queued(keyOf(e))?.val === f.max);
    btn.disabled = !raise; btn.nextElementSibling.hidden = !undo;
    btn.closest('.st-max').querySelector('.faint').textContent = raise ? `${raise.toLocaleString()} below their limit` : 'Every stat with a limit is at it or above';
  }
  CTL.set('st-max', (el, ev) => {
    if (ev.type !== 'click') return;
    for (const { f, e } of PLAN) if (e.value < f.max) { ROWS.has(keyOf(e)) && setStat(keyOf(e), f.max); }
  });
  CTL.set('st-max-undo', (el, ev) => {
    if (ev.type !== 'click') return;
    for (const { f, e } of PLAN) if (queued(keyOf(e))?.val === f.max) setStat(keyOf(e), e.value);
  });
  CTL.set('st-fq', (el, ev) => {
    if (ev.type !== 'input') return;
    ST.fq = el.value; const q = ST.fq.trim().toLowerCase();
    for (const li of document.querySelectorAll('.st-feat [data-hay]')) li.hidden = !!q && !li.dataset.hay.includes(q);
    for (const g of document.querySelectorAll('.st-cat')) g.hidden = ![...g.querySelectorAll('[data-hay]')].some((li) => !li.hidden);
    const none = document.querySelector('.st-none'); if (none) none.hidden = !!document.querySelector('.st-cat:not([hidden])');
  });

  function featured(F) {
    PLAN = plan(F);
    const q = ST.fq.trim().toLowerCase();
    const cats = CATS.map(([id, name, help]) => [id, name, help, F.filter((f) => f.category === id)]).filter((x) => x[3].length);
    const row = (f, cat) => {
      const hay = `${f.label} ${cat} ${f.id}`.toLowerCase(), exp = f.risk !== 'tested';
      const ents = f.entries.filter((e) => !(f.autoTotal && e.owner === 0));
      const total = f.autoTotal ? f.entries.find((e) => e.owner === 0) : null;
      const unit = UNIT[f.unit]?.[0];
      return `<li class="st-row" data-hay="${esc(hay)}" ${q && !hay.includes(q) ? 'hidden' : ''}>
        <div class="st-name"><span class="st-title"><b>${esc(f.label)}</b>${exp ? ` ${expPill(f.risk === 'danger' ? 'Risky' : 'Not tried on a console yet')}` : ''}</span>
          <small class="faint">${esc(limitText(f))}</small>
          <details class="st-more"><summary>About</summary><p>${esc(f.help)}</p></details></div>
        <div class="st-vals">${ents.map((e) => `<label class="st-val"><span class="k-l">${OWNER[e.owner]}${unit ? `, ${unit}` : ''}</span>
          ${input(e, { unit: f.unit === 'flag' ? 'flag' : f.unit, label: `${f.label}${f.entries.length > 1 ? ` (${OWNER[e.owner]})` : ''}`, exp, max: maxShown(f), aria: `${f.label}, ${OWNER[e.owner]}` })}</label>`).join('')}
          ${total ? `<div class="st-val auto"><span class="k-l">Total</span><span class="st-auto">${esc(words(total.value, f.unit, total.type))}</span><small class="faint">follows Lucia + Jason</small></div>` : ''}</div></li>`;
    };
    return K.panel('Stats screens', `${F.length} stats the game shows`, `
      <div class="st-tools"><input type="search" data-ctl="st-fq" placeholder="Search stats, e.g. kills or time" value="${esc(ST.fq)}" aria-label="Search the stats">
        <nav class="st-jump" aria-label="Groups">${cats.map(([id, name]) => `<a class="chip" href="#st-${id}">${esc(name)}</a>`).join('')}</nav></div>
      <div class="st-max"><button type="button" class="small" data-ctl="st-max">Max all stats</button><button type="button" class="small quiet" data-ctl="st-max-undo" hidden>Undo</button><span class="faint"></span>
        <small class="faint">Raises every stat below with a limit up to it. Never lowers one; leaves Progress to the Completion area.</small></div>
      <div class="st-feat">${cats.map(([id, name, help, list]) => `<section class="st-cat" id="st-${id}" ${q && !list.some((f) => `${f.label} ${name} ${f.id}`.toLowerCase().includes(q)) ? 'hidden' : ''}>
        <h4>${esc(name)}</h4>${id === 'trophies' ? K.note(esc(help), 'warn') : `<p class="faint">${esc(help)}</p>`}<ul>${list.map((f) => row(f, name)).join('')}</ul></section>`).join('')}
        <p class="muted st-none" ${cats.some(([, name, , list]) => !q || list.some((f) => `${f.label} ${name} ${f.id}`.toLowerCase().includes(q))) ? 'hidden' : ''}>No stats match this search.</p></div>`);
  }

  // ---- every stat row
  function index(T) {
    let rows = INDEX.get(T); if (rows) return rows;
    const n = T.names, ql = n.qual_labels || {}, ol = n.owner_labels || {}, bm = n.base_meanings || {};
    const mq = new Set((n.meaning || {}).qual || []), mo = new Set((n.meaning || {}).owner || []);
    const qn = (i) => (i === 0 ? '' : n.qual[i] || (ql[i] ? (ql[i] === ql[i].toUpperCase() ? ql[i].toLowerCase() : ql[i]) : `#${i}`));
    const on = (i) => ol[i] || n.owner[i] || `#${i}`;
    const pretty = (l) => (l ? (l.charAt(0) + l.slice(1).toLowerCase()).replace(/\b(lucia|jason)\b/g, (w) => w[0].toUpperCase() + w.slice(1)) : '');
    const prot = new Set((T.protected[MONEY_GROUP] || []).map(String));
    rows = [];
    for (const g of T.groups) for (let r = 0; r < g.value.length; r++) {
      const b = g.base[r], q = g.qual[r], o = g.owner[r], desc = !n.base[b] && bm[b];
      const name = desc ? bm[b] + (qn(q) ? ` (${qn(q)})` : '') : (n.base[b] || `#${b}`) + (qn(q) ? `.${qn(q)}` : '');
      const game = pretty(T.labels[`${g.key}:${r}`]), means = T.means[`${g.key}:${r}`];
      rows.push({ e: { group: g.key, row: r, base: b, qual: q, owner: o, type: g.type, value: g.value[r] }, name, game, means, owner: on(o),
        named: !!(n.base[b] || n.qual[q] || game || desc), described: (!!desc || (!n.qual[q] && mq.has(q)) || mo.has(o)) && !game,
        locked: g.key === MONEY_GROUP && prot.has(String(b)),
        text: `${game} ${name} ${ql[q] || ''} ${on(o)} ${means?.text || ''} #${b} #${q}`.toLowerCase() });
    }
    rows.sort((a, b) => (!!b.game - !!a.game) || (b.named - a.named) || (a.game || a.name).localeCompare(b.game || b.name) || a.e.base - b.e.base || a.e.qual - b.e.qual || a.e.owner - b.e.owner);
    INDEX.set(T, rows);
    return rows;
  }
  const vkey = () => `${S.sel.slot}|${slotOf(S.sel.slot)?.sha}`;
  function filtered(T) {
    const v = VARIES.get(vkey()), vs = v && v !== 'loading' && v.slots > 1 && ST.varies ? v.sets || (v.sets = Object.fromEntries(Object.entries(v.groups).map(([g, rs]) => [g, new Set(rs)]))) : null;
    const w = ST.q.toLowerCase().split(/\s+/).filter(Boolean);
    return index(T).filter((x) => (!vs || vs[x.e.group]?.has(x.e.row)) && (!ST.named || x.named) && (!ST.game || x.game) && w.every((t) => x.text.includes(t)));
  }
  const capOf = (x) => (Math.abs(Number(x.e.value)) > (SAFE_MAX[x.e.type] ?? Infinity) ? TYPE_MAX[x.e.type] : SAFE_MAX[x.e.type] ?? TYPE_MAX[x.e.type]);
  function allRows(T) {
    const list = filtered(T), shown = list.slice(0, ST.limit);
    if (!list.length) return `<p class="muted">No stats match. Clear the search or turn off a filter.</p>`;
    return `<p class="faint st-count" role="status">${list.length.toLocaleString()} ${list.length === 1 ? 'stat' : 'stats'}</p><ul class="st-raws">${shown.map((x) => {
      const label = `${x.game || x.name} (${x.owner})`;
      const val = x.locked ? `<span class="faint">${esc(String(x.e.value))}, set in the Money area</span>` : input(x.e, { unit: x.e.type === 'bool' ? 'flag' : 'raw', label, exp: true, max: x.e.type === 'bool' ? null : capOf(x), aria: label });
      return `<li><div class="st-rn"><span class="${x.described ? 'described' : ''}">${esc(x.game || x.name)}</span><small class="faint">${esc(x.owner)}, ${x.game ? `${esc(x.name)}, ` : ''}#${x.e.base}${x.e.qual ? ` / #${x.e.qual}` : ''}, ${esc(x.e.type)}</small>
        ${x.means ? `<small class="st-means">${esc(x.means.kind)}: ${esc(x.means.text)}</small>` : ''}</div><div class="st-rv">${val}</div></li>`;
    }).join('')}</ul>${list.length > shown.length ? `<button type="button" class="small" data-ctl="st-more">Show ${Math.min(150, list.length - shown.length)} more (${(list.length - shown.length).toLocaleString()} left)</button>` : ''}`;
  }
  let LAST = null;
  const repaintRows = () => { const el = document.getElementById('st-all-rows'); if (el && LAST) el.innerHTML = allRows(LAST); };
  CTL.set('st-q', (el, ev) => { if (ev.type !== 'input') return; ST.q = el.value; ST.limit = 150; repaintRows(); });
  CTL.set('st-f', (el, ev) => { if (ev.type !== 'change') return; ST[el.dataset.f] = el.checked; ST.limit = 150; repaintRows(); });
  CTL.set('st-more', (el, ev) => { if (ev.type !== 'click') return; ST.limit += 150; repaintRows(); });

  function all(T) {
    LAST = T;
    const k = vkey(), v = VARIES.get(k);
    if (!v) {
      VARIES.set(k, 'loading');
      api('GET', `/api/sg/varies?src=slot:${S.sel.slot}`).then((x) => { VARIES.set(k, x); if (vkey() === k) repaintFilters(); }).catch(() => VARIES.set(k, { slots: 0, groups: {} }));
    }
    const total = index(T).length;
    return K.panel('All stats', `${total.toLocaleString()} in this save`, `
      <p class="muted">Every stat row. Names the game shows on its stats screens use its own words; others were matched by hash. Where the real name is unknown but the saves show what a stat holds, it's described <i>in italics</i>. Change one thing at a time.</p>
      <div class="st-tools"><input type="search" data-ctl="st-q" placeholder="Search, e.g. kills, running or #103" value="${esc(ST.q)}" aria-label="Search every stat">
        <div class="st-filters" id="st-filters">${filters()}</div></div>
      <div id="st-all-rows">${allRows(T)}</div>`, { exp: true });
  }
  function filters() {
    const v = VARIES.get(vkey());
    const vary = v === 'loading' || !v ? '<span class="faint">Comparing your saves…</span>'
      : v.slots > 1 ? `<label class="check"><input type="checkbox" data-ctl="st-f" data-f="varies" ${ST.varies ? 'checked' : ''}><span>Only stats that change between my saves</span></label>` : '';
    return `${vary}<label class="check"><input type="checkbox" data-ctl="st-f" data-f="named" ${ST.named ? 'checked' : ''}><span>Only named stats</span></label>
      <label class="check"><input type="checkbox" data-ctl="st-f" data-f="game" ${ST.game ? 'checked' : ''}><span>Only stats the game shows</span></label>`;
  }
  function repaintFilters() { const el = document.getElementById('st-filters'); if (el) el.innerHTML = filters(); repaintRows(); }

  function render(r) {
    if (bad(r.stats)) return partNote('Stats', r.stats);
    ROWS.clear();
    const html = `${featured(r.stats.featured)}${all(r.stats.table)}`;
    setTimeout(paintMax);
    return html;
  }

  edArea({ id: 'stats', name: 'Stats', parts: ['stats'], render });
})();
