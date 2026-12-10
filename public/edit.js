/* Savit's Edit tab. Every area of the save that Save Garage edits, one area at a time. A change you make is queued in
   the bar at the bottom, and nothing is written until you review the queue and apply it: then the server makes every
   queued change in one go (lib/sg/apply.mjs, in Save Garage's order), checkpoints the save first and writes it once.
   Shares app.js's globals (S, $, esc, api, ask, toast, run, ...). */
'use strict';

const ED = { area: 'money', cache: {}, loading: new Set(), open: {} };
// The queue: per slot, key -> {area, label, exp, val, kind, edit}. edit is data (ops below), so a queue survives a
// reload or a restart of the app: it is kept in localStorage with the version of the save it was made against, and a
// queue made against an older version is flagged ("The game saved since") rather than dropped.
S.pends = {}; S.pendSha = {};
const QKEY = (slot) => `savit.queue.${slot}`;
function pend(slot = S.sel?.slot) {
  if (!S.pends[slot]) {
    S.pends[slot] = new Map();
    try { const j = JSON.parse(localStorage.getItem(QKEY(slot)) || 'null'); if (j?.entries?.length) { S.pends[slot] = new Map(j.entries); S.pendSha[slot] = j.sha; } } catch { /* a queue from an older Savit */ }
  }
  return S.pends[slot];
}
function keepQueue(slot = S.sel.slot) {
  const m = pend(slot);
  try { if (m.size) localStorage.setItem(QKEY(slot), JSON.stringify({ sha: S.pendSha[slot], entries: [...m] })); else localStorage.removeItem(QKEY(slot)); } catch { /* storage full or off */ }
}
const queued = (key) => pend().get(key);
function enqueue(key, entry) {
  if (!pend().size) S.pendSha[S.sel.slot] = slotOf(S.sel.slot)?.sha;
  pend().set(key, entry); keepQueue(); paintBar(); paintAreaCounts();
}
function dequeue(key) { pend().delete(key); keepQueue(); paintBar(); paintAreaCounts(); }
function clearQueue(slot = S.sel.slot) { pend(slot).clear(); delete S.pendSha[slot]; keepQueue(slot); }
// An edit is one op or a list: {push: path, value} appends to the array at path, {set: path, value} sets it, and
// {merge: path, value} copies value's keys into the object at path. Paths are lists of keys into the edits object,
// which takes Save Garage's shape (lib/sg/apply.mjs).
function applyOps(e, ops) {
  for (const op of [].concat(ops || [])) {
    const path = op.push || op.set || op.merge; let o = e;
    for (const k of path.slice(0, -1)) o = (o[k] ||= {});
    const last = path.at(-1);
    if (op.push) (o[last] ||= []).push(op.value); else if (op.set) o[last] = op.value; else o[last] = { ...(o[last] || {}), ...op.value };
  }
  return e;
}
function buildEdits(slot = S.sel.slot) { const e = {}; for (const x of pend(slot).values()) applyOps(e, x.edit); return e; }

// The areas, in the order the tab shows them. public/areas/*.js replace an area's parts and render with edArea().
const AREAS = [
  { id: 'money', name: 'Money', parts: ['money'], render: areaMoney },
  { id: 'character', name: 'Character', parts: ['player', 'levels', 'growth'], render: areaCharacter },
  { id: 'weapons', name: 'Weapons and ammo', parts: ['guns', 'ammo', 'consumables', 'gunGear'], render: areaWeapons },
  { id: 'wardrobe', name: 'Wardrobe', parts: ['items', 'outfits'], render: areaWardrobe },
  { id: 'garage', name: 'Garage', parts: ['garage'], render: areaGarage },
  { id: 'completion', name: 'Completion', parts: ['completion', 'gyms'], render: areaCompletion },
  { id: 'world', name: 'World', parts: ['world', 'fog', 'teleport', 'radio', 'contacts'], render: areaWorld },
  { id: 'stats', name: 'Stats', parts: ['stats'], render: areaStats },
];
const areaOf = (id) => AREAS.find((a) => a.id === id) || AREAS[0];
function edArea(def) { const i = AREAS.findIndex((a) => a.id === def.id); if (i >= 0) AREAS[i] = { ...AREAS[i], ...def }; else AREAS.push(def); }

// ---- reads, cached per save version (the slot list carries each slot's sha) ----
function reads(slot = S.sel.slot) {
  const sha = slotOf(slot)?.sha, c = ED.cache[slot];
  return c && c.sha === sha ? c.parts : null;
}
async function loadParts(slot, parts) {
  const sha = slotOf(slot)?.sha, have = reads(slot) || {}, want = parts.filter((p) => !(p in have));
  const key = `${slot}|${sha}|${want.join()}`;
  if (!want.length || ED.loading.has(key)) return;
  ED.loading.add(key);
  try {
    const r = await api('GET', `/api/sg/read?src=slot:${slot}&parts=${want.join(',')}`);
    const c = ED.cache[slot]?.sha === r.sha ? ED.cache[slot] : (ED.cache[slot] = { sha: r.sha, parts: {} });
    Object.assign(c.parts, r.parts);
  } catch (e) {
    const c = ED.cache[slot]?.sha === sha ? ED.cache[slot] : (ED.cache[slot] = { sha, parts: {} });
    for (const p of want) c.parts[p] = { error: e.message };
  } finally { ED.loading.delete(key); }
  if (S.tab === 'edit' && S.sel?.slot === slot) paintArea();
}

// ---- the view ----
function viewEdit() {
  if (S.sel?.kind !== 'slot') return `<div class="head"><div><h1>Edit</h1></div></div>
    <div class="note-box">Edits go into a slot. Pick a slot on the left, or restore this checkpoint into a slot and edit it there.</div>`;
  const sl = slotOf(S.sel.slot);
  if (!sl?.exists) return `<div class="head"><div><h1>Edit ${esc(label(S.sel.slot))}</h1></div></div><div class="note-box">This slot is empty: there is nothing to edit.</div>`;
  return `<div class="ed">
    <div class="head"><div><h1>Edit ${esc(sl.label)}</h1><div class="sub">${esc(sl.title)}, saved ${esc(when(sl.savedAt))}. Changes wait in the bar below until you apply them, and the save is checkpointed first.</div></div></div>
    <div class="note-box warn" id="edGame" ${canWrite() ? 'hidden' : ''}>The game is running. You can queue changes now; apply them after you quit to the desktop, or the game will overwrite them.</div>
    <nav class="ed-areas" id="edAreas" aria-label="Areas of the save">${AREAS.map((a) => `<button data-area="${a.id}" aria-current="${a.id === ED.area}">${esc(a.name)}<span class="n" data-n="${a.id}"></span></button>`).join('')}</nav>
    <div id="edArea" class="ed-area"></div>
    <div id="edBar" class="ed-bar" role="region" aria-label="Queued changes"></div></div>`;
}
function bindEdit() { if ($('#edArea')) { paintArea(); paintBar(); paintAreaCounts(); } }
function paintAreaCounts() {
  const counts = {}; for (const x of pend().values()) counts[x.area] = (counts[x.area] || 0) + 1;
  document.querySelectorAll('[data-n]').forEach((el) => { const n = counts[el.dataset.n] || 0; el.textContent = n ? String(n) : ''; });
}
function paintArea() {
  const box = $('#edArea'); if (!box) return;
  const a = areaOf(ED.area), r = reads();
  document.querySelectorAll('#edAreas button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.area === a.id)));
  if (!r || a.parts.some((p) => !(p in r))) { box.innerHTML = '<p class="muted">Reading the save…</p>'; loadParts(S.sel.slot, a.parts); return; }
  const y = box.closest('.view')?.scrollTop;
  box.innerHTML = a.render(r);
  if (y !== undefined) box.closest('.view').scrollTop = y;
}
function paintBar() {
  const bar = $('#edBar'); if (!bar) return;
  const p = pend(), n = p.size, sl = slotOf(S.sel.slot), stale = n && S.pendSha?.[S.sel.slot] && S.pendSha[S.sel.slot] !== sl?.sha;
  if (!n) { bar.innerHTML = '<span class="muted">Nothing queued. Changes you make here wait in this bar until you apply them.</span>'; bar.classList.remove('has'); return; }
  bar.classList.add('has');
  const exp = [...p.values()].filter((x) => x.exp).length;
  bar.innerHTML = `<details class="ed-list" ${ED.open.bar ? 'open' : ''}><summary><b>${plural(n, 'change', 'changes')}</b> queued for ${esc(sl.label)}${exp ? `, <span class="exp-text">${exp} experimental</span>` : ''}${stale ? ' <span class="chip warn-text" title="Look the changes over: the values they start from may have moved">The game saved since</span>' : ''}</summary>
      <ul>${[...p.entries()].map(([k, x]) => `<li><span>${esc(x.label)}</span>${x.exp ? '<em class="exp">experimental</em>' : ''}<button class="quiet small" data-unq="${esc(k)}" title="Take this change out of the queue">Remove</button></li>`).join('')}</ul></details>
    <div class="row"><button class="quiet" id="edClear">Clear all</button><button class="primary" id="edApply" ${canWrite() ? '' : 'disabled title="Quit the game to the desktop first"'}>Review and apply…</button></div>`;
}

// ---- shared bits for areas ----
const expPill = (why = 'Save Garage marks this experimental: tested less, or not on PC yet') => `<span class="pill-exp" title="${esc(why)}">Experimental</span>`;
function partNote(name, v) {
  if (v?.missing) return `<div class="note-box">${esc(name)}: this part of the editor is still being ported from Save Garage.</div>`;
  return `<div class="note-box bad">${esc(name)} couldn't be read from this save: ${esc(v?.error || 'unknown error')}${v?.detail ? ` (${esc(v.detail)})` : ''}</div>`;
}
const bad = (v) => !v || v.error;
const chars = { jason: 'Jason', lucia: 'Lucia' };

// ---- Money ----
function areaMoney(r) {
  const m = r.money; if (bad(m)) return partNote('Money', m);
  const card = (it) => {
    const key = `money:${it.kind}:${it.character || ''}`, q = queued(key);
    const name = it.kind === 'cash' ? `${chars[it.character]}'s wallet` : { stash: 'Safehouse stash', bank: 'Checking account', savings: 'Family Savings' }[it.kind] || it.kind;
    const note = it.kind === 'cash' && it.empty ? 'Empty: the game dropped the cash entry. Adding cash puts it back.' : it.tier ? `BuckMe ${esc(it.tier)}` : '';
    return `<div class="mcard${q ? ' queued' : ''}"><div class="mtop"><span>${esc(name)}</span>${it.experimental ? expPill() : ''}</div>
      <b>${money(it.value)}</b>${q ? `<i class="to">to ${money(q.val)}</i>` : '<i class="to"></i>'}
      <div class="row"><input type="number" min="0" max="${it.max}" step="1" value="${q ? q.val : it.value}" data-money="${esc(JSON.stringify({ kind: it.kind, character: it.character, value: it.value, max: it.max, exp: it.experimental, name }))}" aria-label="${esc(name)}">
        <button class="small" data-money-max="${key}">Max</button></div>
      <small class="faint">Up to ${money(it.max)} here${note ? `. ${note}` : ''}</small></div>`;
  };
  const order = { cash: 0, stash: 1, bank: 2, savings: 3 };
  const items = [...m.items].sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9) || String(a.character).localeCompare(String(b.character)));
  const missing = ['bank', 'savings'].filter((k) => !items.some((x) => x.kind === k));
  return `<div class="mgrid">${items.map(card).join('')}</div>
    ${missing.length ? `<p class="faint">${missing.map((k) => (k === 'bank' ? 'No checking account boxes yet: the game adds them as the story goes on.' : 'No Family Savings yet: the game opens it later in the story.')).join(' ')}</p>` : ''}
    <p class="faint">The money stats, the totals the game shows and the bank's ledger move with each change, as Save Garage does it.</p>`;
}
function onMoney(el) {
  const it = JSON.parse(el.dataset.money), key = `money:${it.kind}:${it.character || ''}`;
  const v = Math.round(Number(el.value));
  if (el.value === '' || !Number.isFinite(v) || v === it.value) return dequeue(key), paintArea();
  if (v < 0 || v > it.max) { toast(`${it.name} goes from $0 to ${money(it.max)} here`, { err: true }); el.value = queued(key)?.val ?? it.value; return; }
  enqueue(key, { area: 'money', label: `${it.name}: ${money(it.value)} to ${money(v)}`, exp: it.exp, val: v,
    edit: { push: ['money'], value: { kind: it.kind, character: it.character || undefined, to: v } } });
  paintArea();
}

// ---- Character: Savit's own edits until the Save Garage player modules land ----
function areaCharacter(r) {
  const d = S.detail;
  if (!d || d.kind !== 'slot' || d.slot !== S.sel.slot || !d.summary) { if (!d) loadDetail().then(paintArea); return '<p class="muted">Reading the save…</p>'; }
  const ch = d.summary.characters, rel = d.summary.relationship, L = d.summary.limits || { skill: 99, meter: 100, profileLevel: 3 };
  const who = (k) => {
    const c = ch[k], q = (n) => queued(`char:${k}:${n}`);
    const profOpts = [['4', 'Professional, +4'], ['-25', 'Hardened, −25'], ['-42', 'Psycho, −42'], ['-100', 'Lowest, −100']];
    const pq = q('profile'), lq = q('profileLevel'), sq = q('skills'), mq = q('meter');
    return `<section class="panel who-card"><h3>${esc(c.name)}<small>${c.profile === null ? 'no criminal profile yet' : `criminal profile ${c.profile.toFixed(1)}`}</small></h3>
      ${scale(pq ? pq.val : c.profile)}
      <div class="row"><label class="row">Criminal profile <select data-char="${k}:profile">
        <option value="">Keep ${c.profile === null ? '' : `(${c.profile.toFixed(1)})`}</option>${profOpts.map(([v, t]) => `<option value="${v}" ${pq && String(pq.val) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
      <div class="row"><label class="row">Breaking points <select data-char="${k}:profileLevel"><option value="">Keep (${c.profileLevel ?? '—'})</option>
        ${[0, 1, 2, 3].filter((n) => n <= L.profileLevel).map((n) => `<option value="${n}" ${lq && lq.val === n ? 'selected' : ''}>${n}${n === 0 ? ', no hold' : ''}</option>`).join('')}</select></label></div>
      <div class="skillbars">${c.skills.map((s) => {
        const to = sq?.val?.[s.slot] ?? s.value;
        return `<label class="sk"><span>Skill ${s.slot}</span><input type="range" min="${s.value}" max="${L.skill}" value="${to}" data-skill2="${k}:${s.slot}" ${s.value >= L.skill ? 'disabled' : ''}><b>${to}</b></label>`;
      }).join('')}</div>
      <div class="row"><button class="small" data-skills-max="${k}">All skills to ${L.skill}</button>
        <label class="check"><input type="checkbox" data-meter="${k}" ${mq ? 'checked' : ''} ${c.meter >= L.meter ? 'disabled' : ''}> Fill the special meter (${c.meter ?? '—'} of ${L.meter})</label></div>
      <p class="faint">Skills only go up, as in Save Garage. The game's own names for them aren't known yet, so they're numbered by their slot.</p></section>`;
  };
  const rq = queued('char:relationship');
  const relHtml = !rel ? '' : `<section class="panel"><h3>Relationship<small>Jason and Lucia</small></h3>
    ${rel.disabled || rel.locked ? `<p class="muted">${rel.locked ? 'The story has locked the relationship at this point' : 'The relationship is switched off at this point in the story'} (value ${rel.value}).</p>`
      : `<div class="row"><label class="row">Value <input type="number" min="${rel.lowerCap}" max="${rel.cap}" step="1" value="${rq?.kind === 'set' ? rq.val : rel.value}" data-rel="1"></label><span class="faint">${rel.lowerCap} to ${rel.cap} at this point in the story</span></div>`}
    <label class="check"><input type="checkbox" data-relforce="1" ${rq?.kind === 'force' ? 'checked' : ''}> Override: ${rel.locked ? 'unlock it, ' : ''}set it to ${rel.cap} and level ${L.relForceLevel || 4} ${expPill('The game may set it back when the save loads')}</label></section>`;
  return `<div class="cols">${who('jason')}${who('lucia')}</div><div class="cols">${relHtml}</div>`;
}
function onChar(el) {
  const d = S.detail, ch = d.summary.characters, L = d.summary.limits || { skill: 99, meter: 100 };
  if (el.dataset.char) {
    const [k, what] = el.dataset.char.split(':'), key = `char:${k}:${what}`, c = ch[k];
    if (el.value === '') return dequeue(key), paintArea();
    const v = Number(el.value);
    if (what === 'profile') {
      if (v === c.profile) return dequeue(key), paintArea();
      enqueue(key, { area: 'character', label: `${c.name}'s criminal profile: ${c.profile ?? '—'} to ${v}`, val: v, edit: { push: ['savit'], value: { type: 'profile', character: k, score: v } } });
    } else {
      if (v === c.profileLevel) return dequeue(key), paintArea();
      enqueue(key, { area: 'character', label: `${c.name}'s breaking points: ${c.profileLevel} to ${v}`, val: v, edit: { push: ['savit'], value: { type: 'profileLevel', character: k, level: v } } });
    }
    return paintArea();
  }
  if (el.dataset.meter) {
    const k = el.dataset.meter, c = ch[k], key = `char:${k}:meter`;
    if (!el.checked) return dequeue(key);
    return enqueue(key, { area: 'character', label: `${c.name}'s special meter: ${c.meter} to ${L.meter}`, val: L.meter, edit: { push: ['savit'], value: { type: 'meter', character: k, value: L.meter } } });
  }
  if (el.dataset.skill2) {
    const [k, slot] = el.dataset.skill2.split(':'); el.nextElementSibling.textContent = el.value;
    setSkills(k, { ...(queued(`char:${k}:skills`)?.val || {}), [slot]: Number(el.value) });
  }
  if (el.dataset.rel || el.dataset.relforce) {
    const rel = d.summary.relationship, key = 'char:relationship';
    if (el.dataset.relforce) {
      if (!el.checked) return dequeue(key), paintArea();
      enqueue(key, { area: 'character', kind: 'force', exp: true, label: `Relationship override: ${rel.value} to ${rel.cap}, level ${rel.level} to ${L.relForceLevel || 4}${rel.locked ? ', unlocked' : ''}`, edit: { push: ['savit'], value: { type: 'relationshipForce' } } });
      return paintArea();
    }
    const v = Math.round(Number(el.value));
    if (!Number.isFinite(v) || v === rel.value) return dequeue(key);
    if (v < rel.lowerCap || v > rel.cap) { toast(`The relationship goes from ${rel.lowerCap} to ${rel.cap} at this point`, { err: true }); el.value = rel.value; return; }
    enqueue(key, { area: 'character', kind: 'set', val: v, label: `Relationship: ${rel.value} to ${v}`, edit: { push: ['savit'], value: { type: 'relationship', value: v } } });
    paintArea();
  }
}
function setSkills(k, want) {
  const c = S.detail.summary.characters[k], key = `char:${k}:skills`;
  const up = c.skills.filter((s) => want[s.slot] !== undefined && want[s.slot] > s.value);
  if (!up.length) return dequeue(key);
  const val = Object.fromEntries(up.map((s) => [s.slot, want[s.slot]]));
  enqueue(key, { area: 'character', val, label: up.length > 3 ? `${c.name}'s skills: ${up.length} raised` : `${c.name}'s ${up.map((s) => `skill ${s.slot} ${s.value} to ${val[s.slot]}`).join(', ')}`,
    edit: up.map((s) => ({ push: ['savit'], value: { type: 'skill', character: k, slot: s.slot, value: val[s.slot] } })) });
}

// ---- Completion ----
function areaCompletion(r) {
  return `${gymsPanel(r.gyms)}${bad(r.completion) ? partNote('The 100% checklist', r.completion) : genericPanel('The 100% checklist', r.completion)}`;
}
function gymsPanel(g) {
  if (bad(g)) return partNote('Gyms', g);
  const items = g.gyms.map((x) => ({ id: x.id, label: x.label, sub: `${x.area}${x.owned ? ', a member' : ''}`, done: x.owned,
    exp: x.grade !== 'confirmed' && `Save Garage's evidence for this gym's membership item: ${x.grade}` }));
  const n = (v) => (Array.isArray(v) ? v.length : v);
  return K.panel('Gym memberships', `${n(g.owned)} of ${n(g.possible)} owned${g.counter ? `, the game's count says ${g.counter.value}` : ''}`,
    K.pick({ key: 'completion:gyms', area: 'completion', items, all: 'Pick every gym', put: (ids) => ({ set: ['completion', 'gyms'], value: { gyms: ids } }),
      text: (c) => `Gym memberships: ${c.length > 3 ? `${c.length} gyms` : c.map((x) => x.label).join(', ')}` })
    + (g.risk ? `<p class="faint">Save Garage rates the risk of this edit ${esc(g.risk)}.</p>` : '') + (g.notes || []).map((n) => `<p class="faint">${esc(n)}</p>`).join(''));
}

// ---- areas still to be laid out: what the save holds, read-only ----
function genericPanel(title, v) {
  return `<section class="panel"><h3>${esc(title)}<small>read from the save</small></h3><details><summary>What Savit read</summary><pre class="mono raw">${esc(JSON.stringify(v, null, 1).slice(0, 20000))}</pre></details></section>`;
}
function areaParts(r, names) { return Object.entries(names).map(([p, t]) => (bad(r[p]) ? partNote(t, r[p]) : genericPanel(t, r[p]))).join(''); }
function areaWeapons(r) { return areaParts(r, { guns: 'Weapons', ammo: 'Ammo', consumables: 'Consumables', gunGear: 'Weapon gear' }); }
function areaWardrobe(r) { return areaParts(r, { items: 'Wardrobe and gear', outfits: 'Saved outfits' }); }
function areaGarage(r) { return areaParts(r, { garage: 'Garage' }); }
function areaWorld(r) { return areaParts(r, { world: 'Time, health and armour', fog: 'Map', teleport: 'Where you load in', radio: 'Radio', contacts: 'Phone contacts' }); }
function areaStats(r) { return areaParts(r, { stats: 'Stats' }); }

// ---- review and apply ----
function logHtml(log) {
  const ft = (v) => (v === undefined || v === null || v === '' ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
  return `<ul class="log">${log.map((x) => {
    const from = ft(x.from), to = ft(x.to);
    return `<li>${esc(x.label || x.what)}${from || to ? ` <span class="faint">${esc(from)}${from && to ? ' to ' : ''}${esc(to)}</span>` : ''}${x.experimental ? ' <em class="exp">experimental</em>' : ''}</li>`;
  }).join('')}</ul>`;
}
async function edApply() {
  const slot = S.sel.slot, sl = slotOf(slot), edits = buildEdits(slot);
  await run('Edit', async () => {
    const dry = await api('POST', '/api/sg/apply', { slot, edits, sha: sl.sha, dryRun: true });
    if (dry.unchanged) { toast('Nothing to change: the save already holds these values'); return; }
    const newest = newestSlot();
    const ok = await ask(`Apply ${plural(pend(slot).size, 'change', 'changes')} to ${sl.label}?`, `
      <p class="muted">What the edit does, as worked out on the save now (${plural(dry.sections.length, 'section', 'sections')} change):</p>${logHtml(dry.log)}
      <p class="muted">${esc(sl.label)} gets a new version on disk. The save as it is now is checkpointed first, so Undo or History can always bring it back.</p>
      ${newest !== slot ? `<div class="note-box warn">Continue in the game loads ${esc(label(newest))}, not this slot: load this one from the Load menu.</div>` : ''}`, 'Apply');
    if (!ok) return;
    const r = await api('POST', '/api/sg/apply', { slot, edits, sha: sl.sha });
    clearQueue(slot);
    toast(r.unchanged ? 'No change needed' : `Applied as v${r.version}. Checkpoint #${r.before} has the save from before.`, {
      undo: r.before ? () => run('Undo', async () => { await api('POST', '/api/restore', { id: r.before, target: slot, makeNewest: false }); toast('Put back as it was'); await loadSlots(); await loadDetail(); render(); }) : null });
    await loadSlots(); await loadDetail(); render();
  });
}

// ---- events ----
document.addEventListener('click', (e) => {
  const t = e.target.closest('button'); if (!t || !t.closest('.ed')) return;
  const d = t.dataset;
  if (d.area) { ED.area = d.area; paintArea(); return; }
  if (d.unq) { dequeue(d.unq); paintArea(); return; }
  if (t.id === 'edClear') { clearQueue(); paintBar(); paintAreaCounts(); paintArea(); return; }
  if (t.id === 'edApply') return edApply();
  if (d.moneyMax) { const el = t.parentElement.querySelector('[data-money]'); el.value = JSON.parse(el.dataset.money).max; onMoney(el); return; }
  if (d.skillsMax) { const k = d.skillsMax, top = S.detail.summary.limits?.skill ?? 99; setSkills(k, Object.fromEntries(S.detail.summary.characters[k].skills.map((s) => [s.slot, top]))); paintArea(); return; }
});
document.addEventListener('change', (e) => {
  const el = e.target; if (!el.closest?.('.ed')) return;
  if (el.dataset.money) return onMoney(el);
  if (el.dataset.char || el.dataset.meter || el.dataset.skill2 || el.dataset.rel || el.dataset.relforce) return onChar(el);
});
document.addEventListener('input', (e) => { const el = e.target; if (el.dataset?.skill2 && el.nextElementSibling) el.nextElementSibling.textContent = el.value; });
document.addEventListener('toggle', (e) => { if (e.target.classList?.contains('ed-list')) ED.open.bar = e.target.open; }, true);

// ---- credits ----
function viewCredits() {
  return `<div class="settings credits">
    <div class="head"><div><h1>Credits</h1><div class="sub">Savit ${esc(S.status?.version || '')}, free software under the GNU GPL version 3.</div></div></div>
    <div class="panel"><h3>Save Garage</h3>
      <p class="attr">Based on Save Garage by NotHGM (<a href="https://github.com/NotHGM/save-garage" target="_blank" rel="noopener">https://github.com/NotHGM/save-garage</a>)</p>
      <p>Savit's editor is a port of Save Garage's engine from Python to JavaScript. What the save holds, where it holds it and what the game accepts was worked out by NotHGM and the people Save Garage credits: the research, the reference saves and the tests are theirs.</p>
      <p>Savit is a modified version of Save Garage, not the official one, and NotHGM doesn't make, check or support it. Report Savit's problems at <a href="https://github.com/matthax/savit/issues" target="_blank" rel="noopener">github.com/matthax/savit</a>, not to Save Garage.</p>
      <p>Save Garage's own credits, and its notice with the terms the port follows, ship with Savit in <span class="mono">CREDITS-save-garage.md</span> and <span class="mono">NOTICE</span>.</p></div>
    <div class="panel"><h3>Savit</h3>
      <p>The vault, background capture, exact restores and the PC save format are Savit's own, built on Node.js alone.</p>
      <p>Grand Theft Auto VI is a trademark of Take-Two Interactive. Savit is a fan-made tool, not made, approved or endorsed by Rockstar Games or Take-Two Interactive.</p></div></div>`;
}

/* ---- the control kit: what every area builds its controls from ----
   Each control takes a queue key (unique in the slot's queue), the area id, what the save holds now, and put(v), which
   returns the edit as ops (applyOps above), e.g. put: (v) => ({ set: ['world', 'health'], value: v }). A control whose value goes back to what the save
   holds takes itself out of the queue. Controls render as HTML strings; their handlers live in CTL by key. */
const CTL = new Map(), PICKS = new Map();
const K = {
  q: (key) => queued(key),
  // a number, with a Max button when max is given
  num({ key, area, label, value, min = 0, max, step = 1, exp, put, text, fmt = (v) => Number(v).toLocaleString(), hint = '', maxLabel = 'Max', disabled }) {
    const q = queued(key), cur = q ? q.val : value;
    CTL.set(key, (el, ev) => {
      if (ev.type === 'click' && el.tagName !== 'BUTTON') return;
      if (ev.type === 'click') { el = el.parentElement.querySelector('input'); el.value = max; } else if (ev.type !== 'change') return;
      const v = Number(el.value);
      if (el.value === '' || v === value) { dequeue(key); return paintArea(); }
      if (!Number.isFinite(v) || v < min || (max !== undefined && v > max) || (Number.isInteger(step) && !Number.isInteger(v))) {
        toast(`${label}: ${fmt(min)} to ${max === undefined ? 'more' : fmt(max)}`, { err: true }); el.value = cur; return;
      }
      enqueue(key, { area, exp, val: v, label: text ? text(value, v) : `${label}: ${fmt(value)} to ${fmt(v)}`, edit: put(v) });
      paintArea();
    });
    return `<div class="k-num${q ? ' queued' : ''}"><span class="k-l">${esc(label)}${exp ? ` ${expPill()}` : ''}</span><span class="row">
      <input type="number" data-ctl="${esc(key)}" aria-label="${esc(label)}" min="${min}" ${max !== undefined ? `max="${max}"` : ''} step="${step}" value="${cur ?? ''}" ${disabled ? 'disabled' : ''}>
      ${max !== undefined ? `<button type="button" class="small" data-ctl="${esc(key)}" ${disabled ? 'disabled' : ''}>${esc(maxLabel)}</button>` : ''}</span>${hint ? `<small class="faint">${hint}</small>` : ''}</div>`;
  },
  // a switch for a one-way change (unlock, add, fill): queued while it's on. done: the save has it already
  check({ key, area, label, exp, put, text, done = false, disabled = false, hint = '' }) {
    const q = queued(key);
    CTL.set(key, (el, ev) => {
      if (ev.type !== 'change') return;
      if (!el.checked) return dequeue(key);
      enqueue(key, { area, exp, val: true, label: text || label, edit: put(true) });
    });
    return `<label class="check k-check${done ? ' done' : ''}"><input type="checkbox" data-ctl="${esc(key)}" ${done || q ? 'checked' : ''} ${done || disabled ? 'disabled' : ''}><span>${esc(label)}${exp ? ` ${expPill()}` : ''}${hint ? `<small class="faint">${hint}</small>` : ''}</span></label>`;
  },
  // one of a few values
  select({ key, area, label, value, options, exp, put, text, hint = '' }) {
    const q = queued(key), cur = q ? q.val : value, name = (v) => options.find(([x]) => String(x) === String(v))?.[1] ?? String(v);
    CTL.set(key, (el, ev) => {
      if (ev.type !== 'change') return;
      const raw = el.value, v = options.find(([x]) => String(x) === raw)?.[0];
      if (v === undefined || String(v) === String(value)) { dequeue(key); return paintArea(); }
      enqueue(key, { area, exp, val: v, label: text ? text(value, v) : `${label}: ${name(value)} to ${name(v)}`, edit: put(v) });
      paintArea();
    });
    return `<label class="k-sel${q ? ' queued' : ''}"><span class="k-l">${esc(label)}${exp ? ` ${expPill()}` : ''}</span><select data-ctl="${esc(key)}">${options.map(([v, t]) => `<option value="${esc(String(v))}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>${hint ? `<small class="faint">${hint}</small>` : ''}</label>`;
  },
  // a list to pick from: items [{id, label, sub, done, exp, note, group}]. put(ids) returns the ops. Searchable when long; only
  // the first `limit` matches are drawn, so catalogs of thousands stay quick.
  pick({ key, area, items, put, text, all = 'Pick all', limit = 300, cols = 240, search = items.length > 16, empty = 'Nothing here.' }) {
    PICKS.set(key, { key, area, items, put, text, limit, cols });
    CTL.set(key, (el, ev) => {
      const d = PICKS.get(key), q = queued(key), ids = new Set(q?.val || []);
      if (ev.type === 'input' && el.type === 'search') { ED.search[key] = el.value; return paintPick(key); }
      if (ev.type === 'click' && el.dataset.pickAll) { for (const x of visible(d)) if (!x.done) ids.add(x.id); }
      else if (ev.type === 'click' && el.dataset.pickNone) ids.clear();
      else if (ev.type === 'change' && el.dataset.id !== undefined) { if (el.checked) ids.add(el.dataset.id); else ids.delete(el.dataset.id); }
      else return;
      setPick(d, [...ids]);
    });
    const avail = items.filter((x) => !x.done).length;
    return `<div class="k-pick" id="pk-${esc(key)}">${search || avail ? `<div class="row k-pick-bar">${search ? `<input type="search" data-ctl="${esc(key)}" placeholder="Search ${items.length.toLocaleString()}" value="${esc(ED.search[key] || '')}">` : ''}
        ${avail ? `<button type="button" class="small" data-ctl="${esc(key)}" data-pick-all="1">${esc(all)}</button><button type="button" class="small quiet" data-ctl="${esc(key)}" data-pick-none="1">None</button>` : ''}<span class="faint k-pick-n"></span></div>` : ''}
      <div class="pick-grid" style="--cols:${cols}px">${items.length ? pickRows(key) : `<p class="muted">${esc(empty)}</p>`}</div></div>`;
  },
  panel: (title, small, body, { exp = false, id = '' } = {}) => `<section class="panel"${id ? ` id="${esc(id)}"` : ''}><h3><span>${esc(title)}${exp ? ` ${expPill()}` : ''}</span>${small ? `<small>${small}</small>` : ''}</h3>${body}</section>`,
  figs: (list) => `<div class="figs">${list.filter(Boolean).map(([l, v, cls = '', sub = '']) => `<div class="fig ${cls}"><span>${esc(l)}</span><b>${v}</b>${sub ? `<i>${sub}</i>` : ''}</div>`).join('')}</div>`,
  note: (html, kind = '') => `<div class="note-box ${kind}">${html}</div>`,
  // a part of the read: its panel, or why it can't be shown
  part: (r, name, title, fn) => (bad(r[name]) ? partNote(title, r[name]) : fn(r[name])),
};
ED.search = {};
const visible = (d) => { const s = (ED.search[d.key] || '').trim().toLowerCase(); return s ? d.items.filter((x) => `${x.label} ${x.sub || ''} ${x.group || ''} ${x.id}`.toLowerCase().includes(s)) : d.items; };
function pickRows(key) {
  const d = PICKS.get(key), ids = new Set(queued(key)?.val || []), vis = visible(d), shown = vis.slice(0, d.limit);
  let g = null;
  const rows = shown.map((x) => {
    const head = x.group !== undefined && x.group !== g ? `<h4 class="pick-group">${esc((g = x.group))}</h4>` : '';
    return `${head}<label class="pick-row${x.done ? ' done' : ''}"><input type="checkbox" data-ctl="${esc(key)}" data-id="${esc(x.id)}" ${x.done || ids.has(x.id) ? 'checked' : ''} ${x.done ? 'disabled' : ''}>
      <span><b>${esc(x.label)}</b>${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span>${x.exp ? expPill(typeof x.exp === 'string' ? x.exp : undefined) : ''}${x.note ? `<span class="faint">${esc(x.note)}</span>` : ''}</label>`;
  }).join('');
  return rows + (vis.length > shown.length ? `<p class="faint pick-more">${(vis.length - shown.length).toLocaleString()} more: search to narrow the list.</p>` : '') + (!vis.length ? '<p class="muted">Nothing matches.</p>' : '');
}
function paintPick(key) { const box = document.querySelector(`#pk-${CSS.escape(key)} .pick-grid`); if (box) box.innerHTML = pickRows(key); }
function setPick(d, ids) {
  if (!ids.length) { dequeue(d.key); paintPick(d.key); return; }
  const chosen = ids.map((id) => d.items.find((x) => x.id === id)).filter(Boolean);
  enqueue(d.key, { area: d.area, val: ids, exp: chosen.some((x) => x.exp), edit: d.put(ids),
    label: d.text ? d.text(chosen) : chosen.length > 3 ? `${chosen.length} picked` : chosen.map((x) => x.label).join(', ') });
  paintPick(d.key);
}
const ctlEvent = (ev) => { const el = ev.target.closest?.('[data-ctl]'); if (!el || !el.closest('.ed')) return; const h = CTL.get(el.dataset.ctl); if (h) h(el, ev); };
for (const t of ['click', 'change', 'input']) document.addEventListener(t, ctlEvent);
