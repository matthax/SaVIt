/* Savit's Edit tab. Every area of the save that Save Garage edits, one area at a time. A change you make is queued in
   the bar at the bottom, and nothing is written until you review the queue and apply it: then the server makes every
   queued change in one go (lib/sg/apply.mjs, in Save Garage's order), checkpoints the save first and writes it once.
   Shares app.js's globals (S, $, esc, api, ask, toast, run, ...). */
'use strict';

const ED = { area: 'money', cache: {}, loading: new Set(), open: {} };
S.pends = {};                                         // slot -> Map(key -> {label, exp, area, put(edits), val})
const pend = (slot = S.sel?.slot) => (S.pends[slot] ||= new Map());
const queued = (key) => pend().get(key);
// a queue remembers the version of the save it was made against, to flag a save the game wrote since
function enqueue(key, entry) {
  S.pendSha ||= {}; if (!pend().size) S.pendSha[S.sel.slot] = slotOf(S.sel.slot)?.sha;
  pend().set(key, entry); paintBar(); paintAreaCounts();
}
function dequeue(key) { pend().delete(key); paintBar(); paintAreaCounts(); }
// helpers that fill the edits object in Save Garage's shape
const pushTo = (e, k, v) => (e[k] ||= []).push(v);
const setIn = (e, path, v) => { let o = e; for (const k of path.slice(0, -1)) o = (o[k] ||= {}); o[path.at(-1)] = v; };
function buildEdits(slot = S.sel.slot) { const e = {}; for (const x of pend(slot).values()) x.put(e); return e; }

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
    put: (e) => pushTo(e, 'money', { kind: it.kind, character: it.character || undefined, to: v }) });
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
      enqueue(key, { area: 'character', label: `${c.name}'s criminal profile: ${c.profile ?? '—'} to ${v}`, val: v, put: (e) => pushTo(e, 'savit', { type: 'profile', character: k, score: v }) });
    } else {
      if (v === c.profileLevel) return dequeue(key), paintArea();
      enqueue(key, { area: 'character', label: `${c.name}'s breaking points: ${c.profileLevel} to ${v}`, val: v, put: (e) => pushTo(e, 'savit', { type: 'profileLevel', character: k, level: v }) });
    }
    return paintArea();
  }
  if (el.dataset.meter) {
    const k = el.dataset.meter, c = ch[k], key = `char:${k}:meter`;
    if (!el.checked) return dequeue(key);
    return enqueue(key, { area: 'character', label: `${c.name}'s special meter: ${c.meter} to ${L.meter}`, val: L.meter, put: (e) => pushTo(e, 'savit', { type: 'meter', character: k, value: L.meter }) });
  }
  if (el.dataset.skill2) {
    const [k, slot] = el.dataset.skill2.split(':'); el.nextElementSibling.textContent = el.value;
    setSkills(k, { ...(queued(`char:${k}:skills`)?.val || {}), [slot]: Number(el.value) });
  }
  if (el.dataset.rel || el.dataset.relforce) {
    const rel = d.summary.relationship, key = 'char:relationship';
    if (el.dataset.relforce) {
      if (!el.checked) return dequeue(key), paintArea();
      enqueue(key, { area: 'character', kind: 'force', exp: true, label: `Relationship override: ${rel.value} to ${rel.cap}, level ${rel.level} to ${L.relForceLevel || 4}${rel.locked ? ', unlocked' : ''}`, put: (e) => pushTo(e, 'savit', { type: 'relationshipForce' }) });
      return paintArea();
    }
    const v = Math.round(Number(el.value));
    if (!Number.isFinite(v) || v === rel.value) return dequeue(key);
    if (v < rel.lowerCap || v > rel.cap) { toast(`The relationship goes from ${rel.lowerCap} to ${rel.cap} at this point`, { err: true }); el.value = rel.value; return; }
    enqueue(key, { area: 'character', kind: 'set', val: v, label: `Relationship: ${rel.value} to ${v}`, put: (e) => pushTo(e, 'savit', { type: 'relationship', value: v }) });
    paintArea();
  }
}
function setSkills(k, want) {
  const c = S.detail.summary.characters[k], key = `char:${k}:skills`;
  const up = c.skills.filter((s) => want[s.slot] !== undefined && want[s.slot] > s.value);
  if (!up.length) return dequeue(key);
  const val = Object.fromEntries(up.map((s) => [s.slot, want[s.slot]]));
  enqueue(key, { area: 'character', val, label: up.length > 3 ? `${c.name}'s skills: ${up.length} raised` : `${c.name}'s ${up.map((s) => `skill ${s.slot} ${s.value} to ${val[s.slot]}`).join(', ')}`,
    put: (e) => up.forEach((s) => pushTo(e, 'savit', { type: 'skill', character: k, slot: s.slot, value: val[s.slot] })) });
}

// ---- Completion ----
function areaCompletion(r) {
  return `${gymsPanel(r.gyms)}${bad(r.completion) ? partNote('The 100% checklist', r.completion) : genericPanel('The 100% checklist', r.completion)}`;
}
function gymsPanel(g) {
  if (bad(g)) return partNote('Gyms', g);
  const q = queued('completion:gyms'), picked = new Set(q?.val || []);
  const rows = g.gyms.map((x) => `<label class="pick-row${x.owned ? ' done' : ''}"><input type="checkbox" data-gym="${esc(x.id)}" ${x.owned ? 'checked disabled' : picked.has(x.id) ? 'checked' : ''}>
      <span><b>${esc(x.label)}</b><small>${esc(x.area)}${x.owned ? ', a member' : ''}</small></span>${x.grade !== 'confirmed' ? `<span class="faint" title="Save Garage's evidence for this gym's item: ${esc(x.grade)}">${esc(x.grade)}</span>` : ''}</label>`).join('');
  return `<section class="panel"><h3>Gym memberships<small>${g.owned} of ${g.possible}${g.counter ? `, ${esc(g.counter.label || 'counter')} ${g.counter.value} of ${g.counter.of}` : ''}</small></h3>
    <div class="pick-grid">${rows}</div>
    <div class="row" style="margin-top:10px"><button class="small" data-gyms-all="1" ${g.owned >= g.possible ? 'disabled' : ''}>Pick every gym</button>${g.risk ? `<span class="faint">${esc(g.risk)}</span>` : ''}</div>
    ${(g.notes || []).map((n) => `<p class="faint">${esc(n)}</p>`).join('')}</section>`;
}
function onGym(all) {
  const r = reads(), g = r.gyms, key = 'completion:gyms';
  const ids = all ? g.gyms.filter((x) => !x.owned).map((x) => x.id) : [...document.querySelectorAll('[data-gym]:checked:not(:disabled)')].map((x) => x.dataset.gym);
  if (!ids.length) return dequeue(key), paintArea();
  const names = ids.map((id) => g.gyms.find((x) => x.id === id));
  enqueue(key, { area: 'completion', val: ids, exp: names.some((x) => x.grade !== 'confirmed'), label: `Gym memberships: ${names.length > 3 ? `${names.length} gyms` : names.map((x) => x.label).join(', ')}`,
    put: (e) => setIn(e, ['completion', 'gyms'], { gyms: ids }) });
  paintArea();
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
    pend(slot).clear(); delete S.pendSha?.[slot];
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
  if (t.id === 'edClear') { pend().clear(); paintBar(); paintAreaCounts(); paintArea(); return; }
  if (t.id === 'edApply') return edApply();
  if (d.moneyMax) { const el = t.parentElement.querySelector('[data-money]'); el.value = JSON.parse(el.dataset.money).max; onMoney(el); return; }
  if (d.skillsMax) { const k = d.skillsMax, top = S.detail.summary.limits?.skill ?? 99; setSkills(k, Object.fromEntries(S.detail.summary.characters[k].skills.map((s) => [s.slot, top]))); paintArea(); return; }
  if (d.gymsAll) return onGym(true);
});
document.addEventListener('change', (e) => {
  const el = e.target; if (!el.closest?.('.ed')) return;
  if (el.dataset.money) return onMoney(el);
  if (el.dataset.gym) return onGym(false);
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
