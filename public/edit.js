/* Savit's Edit tab. Every area of the save that Save Garage edits, one area at a time. A change you make is queued in
   the bar at the bottom, and nothing is written until you review the queue and apply it: then the server makes every
   queued change in one go (lib/sg/apply.mjs, in Save Garage's order), checkpoints the save first and writes it once.
   Shares app.js's globals (S, $, esc, api, ask, toast, run, ...). */
'use strict';

const ED = { area: 'money', cache: {}, loading: new Set(), open: {}, stacks: {} };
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
// {merge: path, value} copies value's keys into the object at path; {list: path} makes sure an array is there. Paths are lists of keys into the edits object,
// which takes Save Garage's shape (lib/sg/apply.mjs).
function applyOps(e, ops) {
  for (const op of [].concat(ops || [])) {
    const path = op.push || op.set || op.merge || op.list; let o = e;
    for (const k of path.slice(0, -1)) o = (o[k] ||= {});
    const last = path.at(-1);
    if (op.list) o[last] ||= []; else if (op.push) (o[last] ||= []).push(op.value); else if (op.set) o[last] = op.value; else o[last] = { ...(o[last] || {}), ...op.value };
  }
  return e;
}
function buildEdits(slot = S.sel.slot) { const e = {}; for (const x of pend(slot).values()) applyOps(e, x.edit); return e; }

// The areas, in the order the tab shows them. public/areas/*.js replace an area's parts and render with edArea().
const AREAS = [
  { id: 'money', name: 'Money', parts: ['money'], render: areaMoney },
  { id: 'character', name: 'Character', parts: ['player', 'levels', 'growth'], render: (r) => areaParts(r, { player: 'Lucia and Jason' }) },
  { id: 'weapons', fold: true, name: 'Weapons and ammo', parts: ['guns'], render: (r) => areaParts(r, { guns: 'Weapons' }) },
  { id: 'wardrobe', fold: true, name: 'Wardrobe', parts: ['outfits'], render: (r) => areaParts(r, { outfits: 'Saved outfits' }) },
  { id: 'garage', fold: true, name: 'Garage', parts: ['garage'], render: (r) => areaParts(r, { garage: 'Garage' }) },
  { id: 'completion', fold: true, name: 'Completion', parts: ['completion'], render: (r) => areaParts(r, { completion: 'The 100% checklist' }) },
  { id: 'world', name: 'World', parts: ['world', 'fog', 'teleport', 'radio', 'contacts'], render: areaWorld },
  { id: 'stats', fold: true, name: 'Stats', parts: ['stats'], render: (r) => areaParts(r, { stats: 'Stats' }) },
  { id: 'data', name: 'Save data', parts: ['savedata'], render: (r) => areaParts(r, { savedata: 'Save data' }) },
  { id: 'fix', name: 'Fix', parts: ['fixInventory', 'lookRepair', 'storyFixes'], render: (r) => areaParts(r, { fixInventory: 'Inventory repair', lookRepair: 'Look repair', storyFixes: 'Story fixes' }) },
];
const areaOf = (id) => AREAS.find((a) => a.id === id) || AREAS[0];
if (AREAS.some((a) => a.id === S.area0)) ED.area = S.area0;           // the area in the address the page opened with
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
  writeHash();
  document.querySelectorAll('#edAreas button').forEach((b) => b.setAttribute('aria-current', String(b.dataset.area === a.id)));
  if (!r || a.parts.some((p) => !(p in r))) { box.innerHTML = '<p class="muted">Reading the save…</p>'; loadParts(S.sel.slot, a.parts); return; }
  const y = box.closest('.view')?.scrollTop, typing = typingIn(box);
  // a page bug in one area shows itself there, with the rest of the tab still working
  try { box.innerHTML = a.render(r); } catch (e) { console.error(e); box.innerHTML = `<div class="note-box bad">This area couldn't be drawn: ${esc(e.message || String(e))}. The other areas still work; please report it.</div>`; }
  folds(box, a);
  if (y !== undefined) box.closest('.view').scrollTop = y;
  typing?.();
}

// Folding panels. In a long area (fold: true) each panel folds to its title row; the first one and any you've opened
// start open, and the page remembers which you open or fold. Shorter areas keep every panel open.
const FOLD = (() => { try { return JSON.parse(localStorage.getItem('savit:fold') || '{}') || {}; } catch { return {}; } })();
const keepFolds = () => { try { localStorage.setItem('savit:fold', JSON.stringify(FOLD)); } catch { /* private mode */ } };
function foldPanel(title, h3, body, { id = '', cls = '' } = {}) {
  return `<details class="panel${cls ? ` ${cls}` : ''}" open data-fold="${esc(title)}"${id ? ` id="${esc(id)}"` : ''}><summary>${h3}</summary>${body}</details>`;
}
function folds(box, a) {
  const ps = [...box.querySelectorAll('details.panel[data-fold]')], seen = {};
  ps.forEach((p, i) => {
    const k = `${a.id}:${p.dataset.fold}`, n = (seen[k] = (seen[k] || 0) + 1), key = n > 1 ? `${k}#${n}` : k;
    p.dataset.foldKey = key;
    if (!a.fold) { p.classList.add('fixed'); p.firstElementChild.tabIndex = -1; return; }
    p.open = key in FOLD ? FOLD[key] : i === 0;
  });
  if (a.fold && ps.length > 1) {
    const shut = ps.some((p) => !p.open);
    box.insertAdjacentHTML('afterbegin', `<div class="fold-all"><button type="button" class="small quiet" data-fold-all="${shut ? 1 : 0}">${shut ? 'Open every panel' : 'Fold every panel'}</button></div>`);
  }
}
document.addEventListener('click', (e) => {
  const all = e.target.closest?.('#edArea [data-fold-all]');
  if (all) {
    const on = all.dataset.foldAll === '1';
    document.querySelectorAll('#edArea details.panel[data-fold-key]').forEach((p) => { p.open = on; FOLD[p.dataset.foldKey] = on; });
    keepFolds(); all.dataset.foldAll = on ? '0' : '1'; all.textContent = on ? 'Fold every panel' : 'Open every panel';
    return;
  }
  const sum = e.target.closest?.('#edArea details.panel > summary');
  if (!sum || e.defaultPrevented) return;
  const p = sum.parentElement;
  if (p.classList.contains('fixed')) { e.preventDefault(); return; }
  FOLD[p.dataset.foldKey] = !p.open; keepFolds();
  const btn = document.querySelector('#edArea [data-fold-all]');
  if (btn) setTimeout(() => { const shut = [...document.querySelectorAll('#edArea details.panel[data-fold-key]')].some((x) => !x.open); btn.dataset.foldAll = shut ? '1' : '0'; btn.textContent = shut ? 'Open every panel' : 'Fold every panel'; });
});
// the text field being typed in, found again after a redraw by what names it (its data- attributes, name, label), so
// a search that redraws the area keeps the cursor where it was
function typingIn(box) {
  const f = document.activeElement;
  if (!f || !box.contains(f) || !/^(INPUT|TEXTAREA)$/.test(f.tagName) || /^(checkbox|radio|button|submit|file)$/.test(f.type)) return null;
  const sel = f.tagName.toLowerCase() + [...f.attributes].filter((x) => /^(data-|name$|aria-label$|id$)/.test(x.name))
    .map((x) => `[${x.name}="${CSS.escape(x.value)}"]`).join('');
  let at = null; try { at = [f.selectionStart, f.selectionEnd]; } catch { /* number fields have no selection */ }
  return () => {
    const el = box.querySelector(sel); if (!el) return;
    el.focus({ preventScroll: true });
    if (at && at[0] !== null) try { el.setSelectionRange(at[0], at[1]); } catch { /* number fields */ }
  };
}
function paintBar() {
  const bar = $('#edBar'); if (!bar) return;
  const p = pend(), n = p.size, sl = slotOf(S.sel.slot), stale = n && S.pendSha?.[S.sel.slot] && S.pendSha[S.sel.slot] !== sl?.sha;
  if (!n) { bar.innerHTML = '<span class="muted">Nothing queued. Changes you make here wait in this bar until you apply them.</span>'; bar.classList.remove('has'); return; }
  bar.classList.add('has');
  const exp = [...p.values()].filter((x) => x.exp).length;
  bar.innerHTML = `<details class="ed-list" ${ED.open.bar ? 'open' : ''}><summary><b>${plural(n, 'change', 'changes')}</b> queued for ${esc(sl.label)}${exp ? `, <span class="exp-text">${exp} experimental</span>` : ''}${stale ? ' <span class="chip warn-text" title="Look the changes over: the values they start from may have moved">The game saved since</span>' : ''}</summary>
      <ul>${[...p.entries()].map(([k, x]) => `<li><span>${esc(x.label)}</span>${x.exp ? '<em class="exp">experimental</em>' : ''}<button class="quiet small" data-unq="${esc(k)}" title="Take this change out of the queue">Remove</button></li>`).join('')}</ul></details>
    <div class="row"><button class="quiet" id="edClear">Clear all</button><button id="edCopy" ${canWrite() ? 'title="Make the same changes in other saves"' : 'disabled title="Quit the game to the desktop first"'}>Copy to other saves…</button><button class="primary" id="edApply" ${canWrite() ? '' : 'disabled title="Quit the game to the desktop first"'}>Review and apply…</button></div>`;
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
// The bank goes up to what its own money boxes hold (max), which shops spend from. Past them it can take extra $85,000
// stacks (maxStacks), only with the experimental "Allow more": a player couldn't spend them, and with thousands of them
// the game nearly froze whenever it paid, so at most stackCap of them (Save Garage issues #8 and #21). BuckMe pending's
// queue can go past 100 entries of half the BuckMe limit the same way, in larger entries. Save Garage's fixes are here
// too: money stuck in Family Savings boxes under the bank made spendable, a bank past its own boxes brought back to
// them, and the BuckMe limit those boxes raise put back (issue #19).
const MONEY_NAMES = { stash: 'Safehouse stash', bank: 'Checking account', pending: 'BuckMe pending', savings: 'Family Savings' };
const TIERS = { standard: 'Standard', silver: 'Silver', gold: 'Gold', black: 'Premium' };   // the game calls money.py's black Premium
const moneyName = (it) => (it.kind === 'cash' ? `${chars[it.character]}'s wallet` : MONEY_NAMES[it.kind] || it.kind);
const moneyKey = (it) => `money:${it.kind}:${it.character || ''}`;
const moneyItem = (key) => reads()?.money?.items?.find((x) => moneyKey(x) === key);
const canStack = (it) => (it.kind === 'bank' || it.kind === 'pending') && (it.maxStacks ?? 0) > (it.max ?? 0);
// "Allow more" is on: switched on here, queued with it, or a BuckMe queue already past the cap (so an edit isn't cut back)
function stacksOn(it) {
  if (!canStack(it)) return false;
  const k = `${S.sel.slot}|${moneyKey(it)}`;
  if (k in ED.stacks) return ED.stacks[k];
  return Boolean(queued(moneyKey(it))?.edit?.value?.stacks) || (it.kind === 'pending' && it.value > it.max);
}
const moneyLimit = (it) => (stacksOn(it) ? it.maxStacks : it.max);
// queue (or take back) a change of one balance. fix: 'stuck' or 'over' when a Make it spendable button sent it; repair:
// the BuckMe limit fix rides along. An amount past the plain maximum goes as stacks: with "Allow more" on, or when the
// amount the save already holds stays as it is.
function queueMoney(it, to, { fix = null, repair } = {}) {
  const key = moneyKey(it), q = queued(key);
  repair ??= Boolean(q?.repair);
  if (to === it.value && !repair && !(fix && it.stuck > 0)) { dequeue(key); return; }
  const stacks = to > it.max && (stacksOn(it) || to === it.value);
  const why = fix ? 'made spendable' : repair ? 'BuckMe limit fixed' : '';
  const label = `${moneyName(it)}: ${to === it.value ? money(to) : `${money(it.value)} to ${money(to)}`}${why ? ` (${why})` : ''}`;
  enqueue(key, { area: 'money', label, exp: Boolean(it.experimental || stacks || repair), val: to, fix, repair,
    edit: { push: ['money'], value: { kind: it.kind, character: it.character || undefined, to, ...(stacks ? { stacks: true } : {}), ...(repair ? { repair: true } : {}) } } });
}

// what is wrong with the bank, next to it, with the button that fixes it (Save Garage checks in this order)
function moneyProblem(it) {
  if (it.kind !== 'bank') return '';
  const q = queued(moneyKey(it)), box = (what, fix, act, done = false) => `<div class="mprob${done ? ' done' : ''}">
    <p>${what}</p><p class="faint">${fix}</p><div class="row">${act}</div></div>`;
  const undo = `<button class="small" data-money-act="undo" data-key="${esc(moneyKey(it))}">Undo</button>`;
  if (it.stuck > 0) {
    // as much as fits goes into the bank's own boxes; past the safe maximum the rest goes (Save Garage's unstick)
    const to = Math.min(it.value, it.max), lost = it.value - to;
    if (q?.fix === 'stuck') return box(lost ? `The account will be set to ${money(to)}, all in its own money boxes.` : `${money(it.stuck)} will be moved into the bank's own money boxes.`,
      'Apply the queue to make it so.', undo, true);
    return box(`${money(it.stuck)} of the ${money(it.value)} in this account can't be spent. An older version of Save Garage put it in Family Savings boxes under the bank, and the game can't spend from those.`,
      `Make it spendable moves as much as fits into the bank's own money boxes: ${lost ? `the account becomes ${money(to)}, its safe maximum, and the ${money(lost)} above that is taken out` : `all ${money(it.value)} of it`}.${it.foreignBoxes ? ' It also takes the Family Savings boxes out of the bank, so the BuckMe limit is the game\'s own again.' : ''}`,
      `<button class="primary" data-money-act="unstick" data-key="${esc(moneyKey(it))}">Make it spendable</button>`);
  }
  if (it.value > it.max) {
    if (q?.fix === 'over') return box(`The account will be set to ${money(it.max)}, all in its own money boxes.`, 'Apply the queue to make it so.', undo, true);
    const many = (it.stacks || 0) + (it.extraRows || 0) > (it.stackCap ?? 100) ? ' This many stacks can make the game nearly freeze when it pays.' : '';
    return box(`${money(it.value - it.max)} of the ${money(it.value)} here is above the safe maximum of ${money(it.max)}. The game may not let you spend it.${many}`,
      `Make it spendable sets the account to ${money(it.max)}, or type an amount of ${money(it.max)} or less.`,
      `<button class="primary" data-money-act="unstack" data-key="${esc(moneyKey(it))}">Make it spendable</button>`);
  }
  if (it.foreignBoxes > 0) {
    if (q?.repair) return box(`The BuckMe limit will be put back to the game's own.`, 'Apply the queue to make it so.', undo, true);
    return box(`BuckMe shows a limit ${money(it.extraLimit)} higher than the game gives you. An older version of Save Garage put Family Savings boxes under the bank.`,
      'Fix the BuckMe limit takes those boxes out of the bank. The money in the account stays as it is.',
      `<button class="primary" data-money-act="repair" data-key="${esc(moneyKey(it))}">Fix the BuckMe limit</button>${expPill('Save Garage marks this untested')}`);
  }
  return '';
}

function moneyHelp(it) {
  switch (it.kind) {
    case 'cash': return `Up to ${money(it.max)}, what the wallet holds.${it.empty ? ' Empty: the game dropped the cash entry. Adding cash puts it back.' : ''}`;
    case 'stash': return `Cash hidden in the safehouse, up to ${money(it.max)} across ${it.boxes || 10} stash spots.`;
    case 'bank': return it.empty ? `The account is empty. Filling it adds new money entries to the save, which Save Garage hasn't tested in game yet. Safe maximum: ${money(it.max)}.`
      : `Safe maximum: ${money(it.max)}. Shops can spend all of it.`;
    case 'pending': return `Deposits BuckMe hasn't paid in yet, up to ${money(it.max)}. They're split into ${money(it.chunkSize || 0)} entries, and the game pays each into checking as room opens up.`;
    default: return `Up to ${money(it.max)}.`;
  }
}

function moneyCard(it) {
  const key = moneyKey(it), ka = esc(key), q = queued(key), name = moneyName(it), on = stacksOn(it), lim = moneyLimit(it);
  const main = it.kind === 'bank', shown = q ? q.val : it.value;
  const tag = main && TIERS[it.tier] ? `<span class="tier">BuckMe ${TIERS[it.tier]}</span>` : '';
  const pill = it.experimental ? expPill(it.kind === 'pending' ? 'Save Garage marks this experimental: tested on a PS5 by one player, not on PC yet' : undefined) : '';
  const quick = main ? [100000, 1000000].filter(() => shown < lim).map((v) => `<button class="small" data-money-act="add" data-by="${v}" data-key="${ka}">+${money(v)}</button>`).join('') : '';
  const more = !canStack(it) ? '' : `<details class="mmore"${on ? ' open' : ''}><summary>Need more than ${money(it.max)}?</summary>
    <label class="switch"><input type="checkbox" data-money-stacks="${ka}"${on ? ' checked' : ''}>
      <span><b>Allow more than ${money(it.max)}</b>${tip(it.kind === 'pending'
        ? `Up to ${money(it.maxStacks)}. Above ${money(it.max)} the deposits are queued in larger entries, each more than half the BuckMe limit, still at most ${it.maxEntries || 100} of them. The game may refuse them.`
        : `Up to ${money(it.maxStacks)}. Amounts above ${money(it.max)} go into extra stacks the game may not let you spend: a player couldn't make a phone payment with them. At most ${it.stackCap ?? 100} stacks are added, because with thousands of them the game nearly froze whenever it paid.`, `About allowing more`)} ${expPill()}</span></label></details>`;
  return `<div class="mcard${main ? ' main' : ''}${q ? ' queued' : ''}"><div class="mtop"><span>${esc(name)}${tip(moneyHelp(it), `About ${name}`)}</span><span>${tag}${pill}</span></div>
    <b>${money(it.value)}</b>${q ? `<i class="to">to ${money(q.val)}</i>` : '<i class="to"></i>'}
    <div class="row"><input type="number" min="0" max="${lim}" step="1" value="${shown}" data-money="${ka}" aria-label="${esc(name)}">
      <button class="small" data-money-act="max" data-key="${ka}">Max</button>${quick}</div>
    ${moneyProblem(it)}${more}</div>`;
}

function areaMoney(r) {
  const m = r.money; if (bad(m)) return partNote('Money', m);
  const order = { bank: 0, pending: 1, cash: 2, stash: 3, savings: 4 };
  const items = [...m.items].sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9) || String(a.character).localeCompare(String(b.character)));
  const missing = ['bank', 'savings'].filter((k) => !items.some((x) => x.kind === k));
  return `<div class="mgrid">${items.map(moneyCard).join('')}</div>
    ${missing.length ? `<p class="faint">${missing.map((k) => (k === 'bank' ? 'No checking account boxes yet: the game adds them as the story goes on.' : 'No Family Savings yet: the game opens it later in the story.')).join(' ')}</p>` : ''}
    <p class="faint">The money stats, the game’s totals and the bank’s ledger follow each change, as in Save Garage.</p>`;
}
function onMoney(el) {
  const it = moneyItem(el.dataset.money); if (!it) return;
  const v = Math.round(Number(el.value)), lim = moneyLimit(it);
  if (el.value === '' || !Number.isFinite(v)) { el.value = queued(moneyKey(it))?.val ?? it.value; return; }
  if (v < 0 || v > lim) {
    const hint = v > lim && canStack(it) && !stacksOn(it) ? ` Allow more, under the card, goes up to ${money(it.maxStacks)}.` : '';
    toast(`${moneyName(it)} goes from $0 to ${money(lim)} here.${hint}`, { err: true }); el.value = queued(moneyKey(it))?.val ?? it.value; return;
  }
  queueMoney(it, v);
  paintArea();
}
function onMoneyAct(t) {
  const it = moneyItem(t.dataset.key); if (!it) return;
  const key = moneyKey(it), q = queued(key), shown = q ? q.val : it.value, lim = moneyLimit(it);
  switch (t.dataset.moneyAct) {
    case 'max': queueMoney(it, lim); break;
    case 'add': queueMoney(it, Math.min(lim, shown + Number(t.dataset.by))); break;
    case 'unstick': queueMoney(it, Math.min(it.value, it.max), { fix: 'stuck', repair: it.foreignBoxes > 0 }); break;
    case 'unstack': ED.stacks[`${S.sel.slot}|${key}`] = false; queueMoney(it, it.max, { fix: 'over' }); break;
    case 'repair': queueMoney(it, shown, { repair: true }); break;
    case 'undo': if (q?.repair && !q.fix && q.val !== it.value) queueMoney(it, q.val, { repair: false }); else dequeue(key); break;   // an amount typed stays
  }
  paintArea();
}
// switching "Allow more" off brings a queued amount past the plain maximum back to it
function onMoneyStacks(el) {
  const it = moneyItem(el.dataset.moneyStacks); if (!it) return;
  ED.stacks[`${S.sel.slot}|${moneyKey(it)}`] = el.checked;
  const q = queued(moneyKey(it));
  const cut = q && !el.checked && q.val > it.max && q.val !== it.value;   // an amount the save already holds may stay
  if (q) queueMoney(it, cut ? it.max : q.val, { fix: q.fix, repair: q.repair });
  if (cut) toast(`${moneyName(it)} is back to at most ${money(it.max)}.`);
  paintArea();
}

// ---- areas still to be laid out: what the save holds, read-only ----
function genericPanel(title, v) {
  return `<section class="panel"><h3>${esc(title)}<small>read from the save</small></h3><details><summary>What Savit read</summary><pre class="mono raw">${esc(JSON.stringify(v, null, 1).slice(0, 20000))}</pre></details></section>`;
}
function areaParts(r, names) { return Object.entries(names).map(([p, t]) => (bad(r[p]) ? partNote(t, r[p]) : genericPanel(t, r[p]))).join(''); }
function areaWorld(r) { return areaParts(r, { world: 'Time, health and armour', fog: 'Map', teleport: 'Where you load in', radio: 'Radio', contacts: 'Phone contacts' }); }

// ---- review and apply ----
const LOG_WHAT = { stat_total: 'The game-wide total, Lucia plus Jason', stat: 'A stat',
  // collectibles2, gangs: notes on what was left out
  entry_kept: 'A collectible already found kept its own record', hideout_watches_left_out: 'Watches a gang hideout still gives, left to pick up there',
  card_sets_left_open: 'One player per card set left on the map', wyman_shells_reset: 'Wyman’s shells put back to not found',
  hideout_watches_reset: 'Hideout watch keys put back to not found', card_set_percent_unchanged: 'The card sets line left as it was: some cards are still to find',
  card_items_not_added: 'Cards marked found without putting them in a pocket', watch_items_not_added: 'Watches marked found without adding them to the wardrobe',
  store_unlocks_not_verified: 'Magazine styles marked found: whether the store unlocks follow isn’t known', flamingo_percent_not_written: 'The flamingos line left as it was: it also needs the unnamed keys',
  kenton_payment_not_written: 'Kenton’s treasures returned without the money for them', counter_only: 'Only the counter and the percentage were set' };
// a completion part's entry comes wrapped as {what: 'completion', step: its own what} (lib/sg/apply.mjs)
const logLabel = (x) => x.label || LOG_WHAT[x.step] || (x.marked !== undefined ? `Collectibles marked found: ${String(x.step).replace(/_/g, ' ')} (${Number(x.marked).toLocaleString()})` : '') || LOG_WHAT[x.what] || x.what;
function logHtml(log) {
  const ft = (v) => (v === undefined || v === null || v === '' ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
  // a long log (the stunts write over a thousand rows) shows its first lines and folds the rest
  const line = (x) => {
    const from = ft(x.from), to = ft(x.to);
    return `<li>${esc(logLabel(x))}${from || to ? ` <span class="faint">${esc(from)}${from && to ? ' to ' : ''}${esc(to)}</span>` : ''}${x.count > 1 ? ` <span class="faint">and ${(x.count - 1).toLocaleString()} more like it</span>` : ''}${x.experimental ? ' <em class="exp">experimental</em>' : ''}</li>`;
  };
  if (log.length <= 60) return `<ul class="log">${log.map(line).join('')}</ul>`;
  return `<ul class="log">${log.slice(0, 40).map(line).join('')}</ul><details class="log-more"><summary>${(log.length - 40).toLocaleString()} more changes</summary><ul class="log">${log.slice(40, 2000).map(line).join('')}</ul>${log.length > 2040 ? `<p class="faint">and ${(log.length - 2040).toLocaleString()} more</p>` : ''}</details>`;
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

// ---- copy the queue to other saves (Save Garage's copyedits) ----
// why a change was left out of a copy, in words
const COPY_WHY = { not_in_save: 'that save doesn’t have it', not_carried: 'not carried there', not_found: 'not found in this save', not_offered: 'not offered there',
  raw: 'Save data edits name this save’s own rows', own_save: 'repairs and removals name this save’s own things', slot_in_use: 'no empty outfit slot there',
  standout_needs_spot: 'needs a spot picked in that save', bad_request: 'not something Savit can copy', outfits_layout: 'its outfits aren’t laid out as expected',
  outfit_slots: 'edited outfits name this save’s slots: save one to a file and load it in the other save', autosave_too_big: 'the save would get too big', empty: 'the slot is empty', 'does not verify': 'the save doesn’t verify' };
const copyWhy = (w) => COPY_WHY[w] || (String(w).startsWith('tracker_') ? 'the tracker removal isn’t open there' : `that save refused it (${w})`);
const copyLabel = (x) => `${String(x.label || x.part).replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())}${x.count > 1 ? ` (${x.count})` : ''}`;
async function edCopy() {
  const from = S.sel.slot, sl = slotOf(from), edits = buildEdits(from), n = pend(from).size;
  const others = S.slots.filter((x) => x.exists && x.slot !== from);
  if (!others.length) { toast('No other saves to copy to'); return; }
  const pick = await ask(`Copy ${plural(n, 'change', 'changes')} to other saves`, `
    <p class="muted">Each change is matched by what it is in the other save: the same wallet, stat, ammo type or car. What a save can’t take is left out, and you see that before anything is written.</p>
    <div class="copy-pick">${others.map((x) => `<label class="k-check"><input type="checkbox" name="${esc(x.slot)}"><span><b>${esc(x.label)}</b> <small class="faint">${esc(x.title || '')}</small></span></label>`).join('')}</div>`, 'Check what fits');
  const to = pick && others.map((x) => x.slot).filter((s) => pick[s]);
  if (!to?.length) return;
  await run('Copy', async () => {
    const r = await api('POST', '/api/sg/copy', { from, to, edits, sha: sl.sha });
    const ready = r.targets.filter((t) => !t.error && t.count);
    const row = (t) => `<li><b>${esc(t.label)}</b>: ${t.error ? `<span class="warn-text">${esc(copyWhy(t.error))}</span>` : t.count ? plural(t.count, 'change', 'changes') : '<span class="faint">nothing to change, it already matches</span>'}
      ${t.skipped?.length ? `<ul class="faint">${t.skipped.map((x) => `<li>Left out: ${esc(copyLabel(x))}, ${esc(copyWhy(x.why))}</li>`).join('')}</ul>` : ''}</li>`;
    const html = `<ul class="copy-res">${r.targets.map(row).join('')}</ul>
      <p class="muted">Each save gets a new version on disk and is checkpointed first, so History can bring it back. The queue for ${esc(sl.label)} stays as it is.</p>`;
    if (!ready.length) { await ask('Nothing to copy', html, 'Close'); return; }
    if (!(await ask(`Copy to ${plural(ready.length, 'save', 'saves')}?`, html, `Copy to ${plural(ready.length, 'save', 'saves')}`))) return;
    const done = [], failed = [];
    for (const t of ready) {
      try { const w = await api('POST', '/api/sg/apply', { slot: t.slot, edits: t.edits, sha: t.sha }); if (!w.unchanged) done.push({ ...t, before: w.before, version: w.version }); }
      catch (e) { failed.push(`${t.label}: ${e.message}`); }
    }
    const undo = done.some((x) => x.before) ? () => run('Undo', async () => {
      for (const x of done) if (x.before) await api('POST', '/api/restore', { id: x.before, target: x.slot, makeNewest: false });
      toast('Put back as they were'); await loadSlots(); render();
    }) : null;
    if (done.length) toast(`Copied to ${done.map((x) => `${x.label} (v${x.version})`).join(', ')}`, { undo });
    if (failed.length) toast(`Not copied: ${failed.join('; ')}`, { err: true });
    await loadSlots(); render();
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
  if (t.id === 'edCopy') return edCopy();
  if (d.moneyAct) return onMoneyAct(t);
});
document.addEventListener('change', (e) => {
  const el = e.target; if (!el.closest?.('.ed')) return;
  if (el.dataset.money) return onMoney(el);
  if (el.dataset.moneyStacks) return onMoneyStacks(el);
});
document.addEventListener('toggle', (e) => { if (e.target.classList?.contains('ed-list')) ED.open.bar = e.target.open; }, true);

// ---- credits ----
function viewCredits() {
  return `<div class="settings credits">
    <div class="head"><div><h1>Credits</h1><div class="sub">Savit ${esc(S.status?.version || '')}, free software under the GNU GPL version 3.</div></div></div>
    <div class="panel"><h3>Save Garage</h3>
      <p class="attr">Based on Save Garage by NotHGM (<a href="https://github.com/NotHGM/save-garage" target="_blank" rel="noopener">https://github.com/NotHGM/save-garage</a>)</p>
      <p>Savit's editor is a port of Save Garage's engine from Python to JavaScript. What the save holds, where it holds it and what the game accepts was worked out by NotHGM and the people Save Garage credits: the research, the reference saves and the tests are theirs.</p>
      <p>Savit is a modified version of Save Garage, not the official one, and NotHGM doesn't make, check or support it. Report Savit's problems at <a href="https://github.com/matthax/savit/issues" target="_blank" rel="noopener">github.com/matthax/savit</a>, not to Save Garage.</p>
      <p>View in 3D shows Save Garage's 3D assets: models NotHGM exports from the game's files and hosts at savegarage.dev, loaded only while 3D views is on in Settings.</p>
      <p>Save Garage's own credits, and its notice with the terms the port follows, ship with Savit in <span class="mono">CREDITS-save-garage.md</span> and <span class="mono">NOTICE</span>.</p></div>
    <div class="panel"><h3>Savit</h3>
      <p>The vault, background capture, exact restores and the PC save format are Savit's own, built on Node.js alone.</p>
      <p>The 3D views are drawn with <a href="https://threejs.org" target="_blank" rel="noopener">three.js</a> and the decoder from <a href="https://github.com/zeux/meshoptimizer" target="_blank" rel="noopener">meshoptimizer</a>, both MIT licensed.</p>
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
  num({ key, area, label, value, min = 0, max, step = 1, exp, put, text, fmt = (v) => Number(v).toLocaleString(), hint = '', help = '', maxLabel = 'Max', disabled }) {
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
    return `<div class="k-num${q ? ' queued' : ''}"><span class="k-l">${esc(label)}${help ? tip(help, `About ${label}`) : ''}${exp ? ` ${expPill()}` : ''}</span><span class="row">
      <input type="number" data-ctl="${esc(key)}" aria-label="${esc(label)}" min="${min}" ${max !== undefined ? `max="${max}"` : ''} step="${step}" value="${cur ?? ''}" ${disabled ? 'disabled' : ''}>
      ${max !== undefined ? `<button type="button" class="small" data-ctl="${esc(key)}" ${disabled ? 'disabled' : ''}>${esc(maxLabel)}</button>` : ''}</span>${brief(hint, 70)}</div>`;
  },
  // a switch for a one-way change (unlock, add, fill): queued while it's on. done: the save has it already
  check({ key, area, label, exp, put, text, done = false, disabled = false, hint = '', help = '' }) {
    const q = queued(key);
    CTL.set(key, (el, ev) => {
      if (ev.type !== 'change') return;
      if (!el.checked) return dequeue(key);
      enqueue(key, { area, exp, val: true, label: text || label, edit: put(true) });
    });
    return `<label class="check k-check${done ? ' done' : ''}"><input type="checkbox" data-ctl="${esc(key)}" ${done || q ? 'checked' : ''} ${done || disabled ? 'disabled' : ''}><span>${esc(label)}${help ? tip(help, `About ${label}`) : ''}${exp ? ` ${expPill()}` : ''}${brief(hint, 70)}</span></label>`;
  },
  // one of a few values
  select({ key, area, label, value, options, exp, put, text, hint = '', help = '' }) {
    const q = queued(key), cur = q ? q.val : value, name = (v) => options.find(([x]) => String(x) === String(v))?.[1] ?? String(v);
    CTL.set(key, (el, ev) => {
      if (ev.type !== 'change') return;
      const raw = el.value, v = options.find(([x]) => String(x) === raw)?.[0];
      if (v === undefined || String(v) === String(value)) { dequeue(key); return paintArea(); }
      enqueue(key, { area, exp, val: v, label: text ? text(value, v) : `${label}: ${name(value)} to ${name(v)}`, edit: put(v) });
      paintArea();
    });
    return `<label class="k-sel${q ? ' queued' : ''}"><span class="k-l">${esc(label)}${help ? tip(help, `About ${label}`) : ''}${exp ? ` ${expPill()}` : ''}</span><select data-ctl="${esc(key)}">${options.map(([v, t]) => `<option value="${esc(String(v))}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>${brief(hint, 70)}</label>`;
  },
  // a list to pick from: items [{id, label, sub, done, disabled, exp, note, group, extra}] (extra: HTML after the row, a View in 3D button); exp: the whole list is experimental (no pill per row). put(ids) returns the ops. Searchable
  // when long; only the first `limit` matches are drawn, so catalogs of thousands stay quick. max: the most that can be picked.
  pick({ key, area, items, put, text, exp = false, all = 'Pick all', limit = 300, cols = 240, search = items.length > 16, empty = 'Nothing here.', max = Infinity }) {
    PICKS.set(key, { key, area, items, put, text, exp, limit, cols, max });
    CTL.set(key, (el, ev) => {
      const d = PICKS.get(key), q = queued(key), ids = new Set(q?.val || []);
      if (ev.type === 'input' && el.type === 'search') { ED.search[key] = el.value; return paintPick(key); }
      if (ev.type === 'click' && el.dataset.pickAll) { for (const x of visible(d)) if (!x.done && !x.disabled && ids.size < d.max) ids.add(x.id); }
      else if (ev.type === 'click' && el.dataset.pickNone) ids.clear();
      else if (ev.type === 'change' && el.dataset.id !== undefined) {
        if (el.checked && ids.size >= d.max) { el.checked = false; toast(`Only ${d.max} can be picked here.`, { err: true }); return; }
        if (el.checked) ids.add(el.dataset.id); else ids.delete(el.dataset.id);
      }
      else return;
      setPick(d, [...ids]);
    });
    const avail = items.filter((x) => !x.done && !x.disabled).length;
    return `<div class="k-pick" id="pk-${esc(key)}">${search || avail ? `<div class="row k-pick-bar">${search ? `<input type="search" data-ctl="${esc(key)}" placeholder="Search ${items.length.toLocaleString()}" value="${esc(ED.search[key] || '')}">` : ''}
        ${avail ? `<button type="button" class="small" data-ctl="${esc(key)}" data-pick-all="1">${esc(all)}</button><button type="button" class="small quiet" data-ctl="${esc(key)}" data-pick-none="1">None</button>` : ''}<span class="faint k-pick-n"></span></div>` : ''}
      <div class="pick-grid" style="--cols:${cols}px">${items.length ? pickRows(key) : `<p class="muted">${esc(empty)}</p>`}</div></div>`;
  },
  // a panel. help: what it's for, as a tip beside the title; a body that opens with a faint paragraph gives it that
  panel: (title, small, body, { exp = false, id = '', help = '' } = {}) => {
    const m = !help && /^\s*<p class="faint">([\s\S]*?)<\/p>/.exec(body);
    if (m) { help = m[1]; body = body.slice(m[0].length); }
    return foldPanel(title, `<h3><span>${esc(title)}${help ? tip(help, `About ${title}`) : ''}${exp ? ` ${expPill()}` : ''}</span>${small ? `<small>${small}</small>` : ''}</h3>`, body, { id });
  },
  figs: (list) => `<div class="figs">${list.filter(Boolean).map(([l, v, cls = '', sub = '']) => `<div class="fig ${cls}"><span>${esc(l)}</span><b>${v}</b>${sub ? `<i>${sub}</i>` : ''}</div>`).join('')}</div>`,
  note: (html, kind = '') => `<div class="note-box ${kind}">${html}</div>`,
  // a part of the read: its panel, or why it can't be shown
  part: (r, name, title, fn) => (bad(r[name]) ? partNote(title, r[name]) : fn(r[name])),
};
ED.search = {};
const visible = (d) => { const s = (ED.search[d.key] || '').trim().toLowerCase(); return s ? d.items.filter((x) => `${x.label} ${x.sub || ''} ${x.group || ''} ${x.id}`.toLowerCase().includes(s)) : d.items; };
function pickRows(key) {
  const d = PICKS.get(key), ids = new Set(queued(key)?.val || []), vis = visible(d), shown = vis.slice(0, d.limit);
  const row = (x) => `<label class="pick-row${x.done ? ' done' : ''}${x.disabled && !ids.has(x.id) ? ' off' : ''}"><input type="checkbox" data-ctl="${esc(key)}" data-id="${esc(x.id)}" ${x.done || ids.has(x.id) ? 'checked' : ''} ${x.done || (x.disabled && !ids.has(x.id)) ? 'disabled' : ''}>
      <span><b>${esc(x.label)}</b>${x.sub ? brief(esc(x.sub), 70, (h) => `<small>${h}</small>`) : ''}</span>${x.exp ? expPill(typeof x.exp === 'string' ? x.exp : undefined) : ''}${x.note ? brief(esc(x.note), 50, (h) => `<span class="faint">${h}</span>`) : ''}${x.extra || ''}</label>`;
  // grouped lists: a small group is one block in the grid, so groups of one or two sit side by side; a big one spans the width
  const secs = [];
  for (const x of shown) { const l = secs[secs.length - 1]; if (l && l.g === x.group) l.xs.push(x); else secs.push({ g: x.group, xs: [x] }); }
  const rows = secs.some((x) => x.g !== undefined)
    ? secs.map((x) => `<div class="pick-sec${x.xs.length > 4 ? ' wide' : ''}">${x.g !== undefined ? `<h4 class="pick-group">${esc(x.g)}</h4>` : ''}<div class="pick-sec-rows">${x.xs.map(row).join('')}</div></div>`).join('')
    : shown.map(row).join('');
  return rows + (vis.length > shown.length ? `<p class="faint pick-more">${(vis.length - shown.length).toLocaleString()} more: search to narrow the list.</p>` : '') + (!vis.length ? '<p class="muted">Nothing matches.</p>' : '');
}
function paintPick(key) { const box = document.querySelector(`#pk-${CSS.escape(key)} .pick-grid`); if (box) box.innerHTML = pickRows(key); }
function setPick(d, ids) {
  if (!ids.length) { dequeue(d.key); paintPick(d.key); return; }
  const chosen = ids.map((id) => d.items.find((x) => x.id === id)).filter(Boolean);
  enqueue(d.key, { area: d.area, val: ids, exp: d.exp || chosen.some((x) => x.exp), edit: d.put(ids),
    label: d.text ? d.text(chosen) : chosen.length > 3 ? `${chosen.length} picked` : chosen.map((x) => x.label).join(', ') });
  paintPick(d.key);
}
const ctlEvent = (ev) => { const el = ev.target.closest?.('[data-ctl]'); if (!el || !el.closest('.ed')) return; const h = CTL.get(el.dataset.ctl); if (h) h(el, ev); };
for (const t of ['click', 'change', 'input']) document.addEventListener(t, ctlEvent);
document.addEventListener('toggle', ctlEvent, true);   // <details> opening and closing: toggle doesn't bubble
