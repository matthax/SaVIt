/* The Save data area of the Edit tab (lib/sg/savebrowse.mjs): every section of the save, one level at a time, with single
   numbers and true/false values changed in place. Each change is one entry of edits.raw: {section, path, value (the text
   it holds now), newValue, label}. Sections the game runs the story from, and those another area edits, are read-only;
   some fields keep the limits the other areas use. Values come from GET /api/sg/node, 200 members a page. */
'use strict';
(() => {
  const D = { slot: null, sha: null, sec: null, crumbs: [], offset: 0, q: '', node: null, err: null, busy: false };
  const KIND = { int: 'whole number', float: 'number', bool: 'true/false', text: 'text', null: 'empty', object: 'record', array: 'list' };
  const keyOf = (sec, path) => `raw:${sec}:${JSON.stringify(path)}`;
  const pathNow = () => D.crumbs.map((c) => c.key);
  const ITEMS = new Map();     // queue key -> {sec, path, item, label}

  async function load() {
    if (!D.sec) return;
    D.busy = true; paintNode();
    try {
      D.node = await api('GET', `/api/sg/node?src=slot:${encodeURIComponent(S.sel.slot)}&section=0x${D.sec}&path=${encodeURIComponent(JSON.stringify(pathNow()))}&offset=${D.offset}`);
      D.err = null;
    } catch (e) { D.node = null; D.err = e.message || String(e); }
    D.busy = false; paintNode();
  }
  function open(sec, crumbs = [], offset = 0) { D.sec = sec; D.crumbs = crumbs; D.offset = offset; load(); paintList(); }

  // ---- the section list
  function listHtml(secs) {
    const q = D.q.trim().toLowerCase();
    const shown = secs.filter((s) => !q || `${s.hash} ${s.name || ''}`.toLowerCase().includes(q));
    return shown.length ? shown.map((s) => `<button type="button" class="sd-sec${s.hash === D.sec ? ' on' : ''}" data-ctl="sd" data-sec="${s.hash}">
      <span class="sd-sec-name">${esc(s.name || 'Unnamed section')}</span>
      <span class="sd-sec-meta"><span class="mono">${s.hash}</span><span>${fmtBytes(s.bytes)}</span>${s.readOnly ? '<span class="sd-ro">read-only</span>' : ''}${s.risky ? '<span class="sd-risky">risky</span>' : ''}</span></button>`).join('')
      : '<p class="muted">No section matches.</p>';
  }
  const fmtBytes = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n} B`);
  let SECS = [];
  function paintList() { const el = document.getElementById('sd-list'); if (el) el.innerHTML = listHtml(SECS); }

  // ---- one level of the chosen section
  function valueHtml(it, path) {
    const sec = D.sec, label = [...D.crumbs.slice(-1).map((c) => c.label), String(it.label)].join(' / ');
    if (it.kind === 'object' || it.kind === 'array') return `<button type="button" class="small quiet" data-ctl="sd" data-into="${esc(JSON.stringify(it.key))}" data-label="${esc(String(it.label))}">Open, ${it.count.toLocaleString()} ${it.count === 1 ? 'member' : 'members'}</button>`;
    const ro = D.node.readOnly || it.readOnly;
    if (ro || !['int', 'float', 'bool'].includes(it.kind)) return `<span class="sd-raw mono">${esc(it.raw ?? '')}</span>${it.readOnly ? `<small class="faint">${esc(it.readOnly)}</small>` : ''}`;
    if (it.kind === 'int' && !Number.isSafeInteger(Number(it.raw))) return `<span class="sd-raw mono">${esc(it.raw)}</span><small class="faint">too large to edit here</small>`;
    const key = keyOf(sec, path), q = queued(key);
    ITEMS.set(key, { sec, path, item: it, label });
    if (it.kind === 'bool') {
      const on = q ? q.val : it.raw === 'true';
      return `<label class="check sd-in${q ? ' queued' : ''}"><input type="checkbox" data-ctl="sd" data-k="${esc(key)}" ${on ? 'checked' : ''} aria-label="${esc(label)}"><span>${on ? 'true' : 'false'}</span></label>${q ? `<small class="sd-was">was ${esc(it.raw)}</small>` : ''}`;
    }
    const lim = it.min !== undefined ? `min="${it.min}" max="${it.max}"` : '';
    return `<span class="sd-in${q ? ' queued' : ''}"><input type="number" class="mono" data-ctl="sd" data-k="${esc(key)}" step="${it.kind === 'int' ? 1 : 'any'}" ${lim} value="${esc(q ? String(q.val) : it.raw)}" aria-label="${esc(label)}"></span>
      ${it.min !== undefined ? `<small class="faint">${it.min} to ${it.max}</small>` : ''}${q ? `<small class="sd-was">was ${esc(it.raw)}</small>` : ''}`;
  }
  function nodeHtml() {
    if (!D.sec) return `<div class="sd-empty"><p class="muted">Pick a section on the left to look inside it.</p>
      <p class="faint">This is the save as the game wrote it. The other areas change things in step across every place the game keeps them; here you change one value at a time, so use it for what they don't cover.</p></div>`;
    const sec = SECS.find((s) => s.hash === D.sec);
    const crumbs = [`<button type="button" class="linkish" data-ctl="sd" data-crumb="0">${esc(sec?.name || D.sec)}</button>`,
      ...D.crumbs.map((c, i) => `<button type="button" class="linkish" data-ctl="sd" data-crumb="${i + 1}">${esc(String(c.label))}</button>`)].join('<span class="sd-sep" aria-hidden="true">›</span>');
    const head = `<nav class="sd-crumbs" aria-label="Where you are in the section">${crumbs}</nav>`;
    if (D.busy && !D.node) return `${head}<p class="muted">Reading…</p>`;
    if (D.err) return `${head}${K.note(`Couldn't read this part: ${esc(D.err)}`, 'bad')}`;
    const N = D.node; if (!N) return head;
    const notes = `${N.readOnly ? K.note(`Read-only here: ${esc(N.readOnly)}.`) : ''}${N.risky ? K.note('The game uses this section to run missions and the world. A wrong value here can break a save: change one thing, load it, and check.', 'warn') : ''}`;
    const rows = N.items.map((it) => {
      const path = [...pathNow(), it.key];
      const raw = typeof it.key === 'string' && it.label !== it.key ? `<small class="faint mono">${esc(it.key)}</small>` : '';
      return `<tr><th scope="row"><span>${esc(typeof it.key === 'number' ? `#${it.key}` : String(it.label))}</span>${raw}${it.means ? `<small class="sd-means">${esc(it.means.kind)}: ${esc(it.means.text)}</small>` : ''}</th>
        <td class="sd-kind faint">${KIND[it.kind] || it.kind}</td><td class="sd-v">${valueHtml(it, path)}</td></tr>`;
    }).join('');
    const pages = N.total > 200 ? `<div class="sd-pages"><button type="button" class="small quiet" data-ctl="sd" data-page="-1" ${N.offset ? '' : 'disabled'}>Previous</button>
      <span class="faint">${(N.offset + 1).toLocaleString()} to ${Math.min(N.total, N.offset + 200).toLocaleString()} of ${N.total.toLocaleString()}</span>
      <button type="button" class="small quiet" data-ctl="sd" data-page="1" ${N.offset + 200 < N.total ? '' : 'disabled'}>Next</button></div>` : '';
    return `${head}${notes}${N.items.length ? `<table class="sd-table"><thead><tr><th scope="col">Name</th><th scope="col">Kind</th><th scope="col">Value</th></tr></thead><tbody>${rows}</tbody></table>` : '<p class="muted">Nothing here.</p>'}${pages}`;
  }
  function paintNode() { const el = document.getElementById('sd-node'); if (el) el.innerHTML = nodeHtml(); }

  function change(key, el) {
    const x = ITEMS.get(key); if (!x) return;
    const it = x.item;
    let nv;
    if (it.kind === 'bool') nv = el.checked;
    else {
      if (el.value === '') { dequeue(key); return paintNode(); }
      nv = Number(el.value);
      if (!Number.isFinite(nv) || (it.kind === 'int' && !Number.isSafeInteger(nv))) { toast(`${x.label}: ${it.kind === 'int' ? 'a whole number' : 'a number'}`, { err: true }); el.value = it.raw; return; }
      if (it.min !== undefined && (nv < it.min || nv > it.max)) { toast(`${x.label}: ${it.min} to ${it.max}`, { err: true }); el.value = queued(key)?.val ?? it.raw; return; }
    }
    const was = it.kind === 'bool' ? it.raw === 'true' : Number(it.raw);
    if (nv === was) dequeue(key);
    else enqueue(key, { area: 'data', exp: true, val: nv, label: `Save data ${x.label}: ${it.raw} to ${nv}`,
      edit: { push: ['raw'], value: { section: x.sec, path: x.path, value: it.raw, newValue: nv, label: x.label } } });
    paintNode();
    const again = document.querySelector(`[data-ctl="sd"][data-k="${CSS.escape(key)}"]`);
    if (again && el.type !== 'checkbox') { const next = [...document.querySelectorAll('#sd-node input[data-k]')]; const i = next.indexOf(again); (next[i + 1] || again).focus(); }
  }
  CTL.set('sd', (el, ev) => {
    const d = el.dataset;
    if (ev.type === 'input' && d.q !== undefined) { D.q = el.value; return paintList(); }
    if (ev.type === 'change' && d.k) return change(d.k, el);
    if (ev.type !== 'click') return;
    if (d.sec) return open(d.sec);
    if (d.into) return open(D.sec, [...D.crumbs, { key: JSON.parse(d.into), label: d.label }]);
    if (d.crumb !== undefined) return open(D.sec, D.crumbs.slice(0, Number(d.crumb)));
    if (d.page) { D.offset = Math.max(0, D.offset + Number(d.page) * 200); return load(); }
  });

  function render(r) {
    if (bad(r.savedata)) return partNote('Save data', r.savedata);
    SECS = r.savedata.sections;
    const sha = slotOf(S.sel.slot)?.sha;
    if (D.slot !== S.sel.slot || D.sha !== sha) { D.slot = S.sel.slot; D.sha = sha; D.node = null; if (D.sec && !SECS.some((s) => s.hash === D.sec)) D.sec = null; if (D.sec) setTimeout(load); }
    ITEMS.clear();
    const ro = SECS.filter((s) => s.readOnly).length;
    return K.panel('Save data', `${SECS.length} sections, ${ro} read-only`, `
      <p class="muted">Every section of the save, the way the game wrote it. Numbers and true/false values can be changed one at a time; the old value must still be there when you apply, and a number keeps its style.</p>
      <div class="sd">
        <div class="sd-side"><input type="search" data-ctl="sd" data-q="1" placeholder="Search ${SECS.length} sections" value="${esc(D.q)}" aria-label="Search the sections"><div id="sd-list" class="sd-list">${listHtml(SECS)}</div></div>
        <div id="sd-node" class="sd-node">${nodeHtml()}</div></div>`, { exp: true });
  }

  edArea({ id: 'data', name: 'Save data', parts: ['savedata'], render });
})();
