// The Edit tab's two calls: read(jsav, parts) gathers what each area shows, and apply(jsav, edits) makes every queued
// change in one go, in the order NotHGM/save-garage engine/savedit.py apply() makes them (GPL-3.0, with the additional
// terms in NOTICE): the inventory repair and gun gear first, then ammo, money and stats, the raw Save data edits, the
// garage, guns, items, removals, consumables, missing ammo, outfits, equip, hair, barber, tattoos, the Completion parts
// (and the 100% figure worked out again), then the World parts.
//
// edits is save-garage's shape: {money: [...], ammo: [...], stats: [...], guns: {...}, items: {...}, completion: {...},
// world: {...}, garage: {...}, raw: [...], ...}. money is Savit's own: [{kind: 'cash'|'stash'|'bank'|'savings',
// character?, to}] through lib/money.mjs (which also refills an empty PC wallet). savit: [...] is lib/model.mjs's
// edit list ({type: 'skill'|'meter'|'profile'|'profileLevel'|'relationship'|'relationshipForce', ...}), made first.
import * as fl from './featurelib.mjs';
import * as money from './money.mjs';
import * as M from '../money.mjs';

const mod = (name) => import(`./${name}.mjs`);
export class EditError extends money.SaveError {}

// ---- reads ----
// part -> async (b) => what the area shows. A part whose module throws comes back as {error} and the rest still load.
const READS = {
  money: async (b) => moneyRead(b),
  ammo: async (b) => { const [sa, am] = await Promise.all([mod('savedit_ammo'), mod('ammo')]); return { rows: sa.ammo(new fl.Save(b).text(fl.INVENTORY)), missing: am.read(b) }; },
  guns: async (b) => (await mod('guns')).read(b),
  consumables: async (b) => (await mod('consumables')).read(b),
  gunGear: async (b) => (await mod('gungear')).read(b),
  items: async (b) => (await mod('items')).read(b),
  outfits: async (b) => (await mod('outfits')).read(b),
  // the Wardrobe area: garment counts, the shop cosmetics and the owned garments that can be taken out
  wardrobe: async (b) => { const [it, rc] = await Promise.all([mod('items'), mod('removeclothes')]); return { status: it.clothing_status(b), removable: it.removable_status(b), clothing: rc.status(b) }; },
  // the garage, with the names of parts already on cars that aren't one of their model's options (a part from another
  // car), so the mod shop shows them by name
  garage: async (b) => {
    const r = (await mod('garage')).read(b);
    if (r?.mods?.names) {
      const NAME = (await mod('garagemods')).NAME();
      for (const v of r.vehicles || []) for (const x of Object.values(v.mods?.slots || {})) if (x?.part && !r.mods.names[x.part] && NAME.has(parseInt(x.part, 16))) r.mods.names[x.part] = NAME.get(parseInt(x.part, 16));
    }
    return r;
  },
  completion: async (b) => (await mod('checklist')).read(b),
  player: async (b) => (await mod('player')).read(b),
  levels: async (b) => (await mod('levels')).read(b),
  growth: async (b) => (await mod('growth')).read(b),
  world: async (b) => (await mod('world')).read(b),
  fog: async (b) => (await mod('fog')).read(b),
  teleport: async (b) => (await mod('teleport')).read(b),
  radio: async (b) => (await mod('radio')).read(b),
  contacts: async (b) => (await mod('phonecontacts')).read(b),
  // the Completion area's stunts: how many of each type are done (savedit_more.stunts) and the types offered
  stunts: async (b) => { const sm = await mod('savedit_more'); return { ...sm.stunts(new fl.Save(b).text(fl.STATS)), options: sm.STUNT_OPTIONS, extra: sm.STUNT_EXTRA_OPTION }; },
  stats: async (b) => { const sm = await mod('savedit_more'), txt = new fl.Save(b).text(fl.STATS); return { featured: sm.featured(txt), table: sm.stats_table(txt) }; },
  savedata: async (b) => ({ sections: (await mod('savebrowse')).sections(b) }),
  heistPrep: async (b) => (await mod('heistprep')).read(b),
  trophies: async (b) => (await mod('trophydata')).read(b),
  gyms: async (b) => (await mod('gyms')).read(b),
  // completion parts, the Fix area and the wardrobe extras (a module still being ported reads as {missing: true})
  weaponUnlocks: async (b) => (await mod('weaponunlocks')).status(b),
  challenges: async (b) => (await mod('challenges')).read(b),
  cheats: async (b) => (await mod('challenges')).read_cheats(b),
  awards: async (b) => (await mod('challenges')).read_awards(b),
  compendium: async (b) => (await mod('compendium')).read(b),
  vehicleCompendium: async (b) => (await mod('vehicles_compendium')).read(b),
  discovery: async (b) => (await mod('discovery')).read(b),
  activities: async (b) => (await mod('activities')).read(b),
  activities2: async (b) => (await mod('activities2')).read(b),
  hoops: async (b) => (await mod('hoops')).read(b),
  fencing: async (b) => (await mod('fencing')).read(b),
  robberies: async (b) => (await mod('robberies')).read(b),
  tasks: async (b) => (await mod('tasks')).read(b),
  gangs: async (b) => (await mod('gangs')).read(b),
  collectibles: async (b) => (await mod('collectibles2')).read(b),
  sidemissions: async (b) => (await mod('sidemissions')).read(b),
  missedEvents: async (b) => (await mod('socialposts')).read(b),
  storyFixes: async (b) => (await mod('storyfixes')).read(b),
  hideoutWatches: async (b) => (await mod('hideoutwatches')).read(b),
  // Apply again: the done lines whose pick would still change the save (what an older version left out)
  reapply: async (b) => (await mod('reapply')).check(b),
  fixInventory: async (b) => (await mod('invrepair')).read(b),
  // with each row's readable name added for the page (display only: a piercing's garment name, a story style's name)
  lookRepair: async (b) => {
    const [r, cat, H] = [(await mod('lookrepair')).read(b), await wardrobeCatalog(), await mod('storyhair')];
    const names = new Map(cat.items.map((e) => [e.id, e.name]));
    return { ...r, lucia: (r.lucia || []).map((x) => ({ ...x, name: (x.action === 'base' ? H.name(parseInt(x.kit, 16)) : names.get(x.kit)) || null })) };
  },
  moddedLooks: async (b) => (await mod('moddedlooks')).read(b),
  barber: async (b) => (await mod('barber')).read(b),
  tattoos: async (b) => (await mod('tattoos')).read(b),
  nails: async (b) => (await mod('nails')).read(b),
  storyHair: async (b) => (await mod('storyhair')).read(b),
  outfitEditor: async (b) => (await mod('outfiteditor')).read(b),
};
export const PARTS = Object.keys(READS);

// The Wardrobe area's garments (the item catalogue's wardrobe list, 4): {tags, cats, items: [{id, c (who: L, J), cat, s
// (slot), tg (tags), name}]}, the readable name resolved here (garmentnames). Built once: it doesn't depend on a save.
let _wardrobe = null;
export async function wardrobeCatalog() {
  if (_wardrobe) return _wardrobe;
  const [items, gn] = await Promise.all([mod('items'), mod('garmentnames')]);
  const cat = items.catalog();
  const fromName = (n) => { const p = String(n || '').split('_'); return p.length > 4 ? `${cat.types[p[2]] || p[2]}, style ${Number(p[4])}${p[5] ? `, colour ${Number(p[5])}` : ''}` : null; };
  const name = (e) => cat.labels[e.id]?.[0] || (() => { try { return gn.label(e.id); } catch { return null; } })() || fromName(e.n) || `Garment ${e.id}`;
  const list = cat.items.filter((e) => e.l === 4).map((e) => ({ id: e.id, c: e.c, cat: e.cat, s: e.s, tg: e.tg, name: name(e) }));
  // the shop cosmetics' names (hair, make-up, nail polish, grillz, tattoos), for Take things out
  const salon = Object.fromEntries(cat.items.filter((e) => e.l !== 4 && items.REMOVABLE_KINDS.has(e.k)).map((e) => [e.id, [e.t || cat.labels[e.id]?.[0] || null, e.k, e.s]]));
  // the ready-made looks (moddedlooks.read: nothing about a save), with their pieces' names
  const [M, X] = await Promise.all([mod('moddedlooks'), mod('outfiteditor')]);
  const looks = M.read().looks;
  for (const ls of Object.values(looks)) for (const lk of ls) lk.names = Object.fromEntries(lk.target.kits.map(([g]) => [g, X.piece_name(g)]));
  _wardrobe = { tags: cat.tags, cats: [...new Set(list.map((e) => e.cat))], items: list, salon, looks };
  return _wardrobe;
}

export async function read(b, parts) {
  const out = {};
  await Promise.all(parts.map(async (p) => {
    if (!READS[p]) { out[p] = { error: `unknown part ${p}` }; return; }
    try { out[p] = await READS[p](b); } catch (e) { out[p] = { error: e.code || e.message, detail: e.detail, missing: e.code === 'ERR_MODULE_NOT_FOUND' || undefined }; }
  }));
  return out;
}

// Savit's money view: what lib/money.mjs can edit
function moneyRead(b) {
  const s = new fl.Save(b), text = (id) => (s.has(id) ? s.text(id) : null);
  const info = M.scan(text);
  // Save Garage's fields as they are (money.py scan); only the ones the Money panel uses, and none that are undefined
  const EXTRA = ['spendable', 'stuck', 'boxMax', 'stacks', 'stackCap', 'maxStacks', 'extraRows', 'foreignBoxes', 'extraLimit', 'boxes', 'wallet',
    'chunkSize', 'maxEntries', 'entries', 'tested'];
  const items = info.items.filter((x) => x.kind !== 'other').map((x) => {
    const o = { kind: x.kind, character: x.character || null, value: x.value, max: x.max, empty: Boolean(x.empty),
      experimental: Boolean(x.experimental), tier: x.tier || null };
    for (const k of EXTRA) if (x[k] !== undefined && x[k] !== null) o[k] = x[k];
    return o;
  });
  return { items, pending: info.pending ?? null };
}
function moneyApply(b, changes) {
  const s = new fl.Save(b), text = (id) => (s.has(id) ? s.text(id) : null);
  const info = M.scan(text), list = [], log = [];
  for (const c of changes) {
    const it = info.items.find((x) => x.kind === c.kind && (c.kind !== 'cash' || x.character === c.character));
    if (!it) throw new EditError(`no ${c.kind === 'cash' ? `${c.character} wallet` : c.kind} in this save`);
    // stacks: the experimental "Allow more" (bank stacks, the big BuckMe queue); repair: the BuckMe limit fix. The same
    // amount still goes in when it fixes something: money the game can't spend moves, or Family Savings boxes go
    const extra = { ...(c.stacks && (it.maxStacks ?? 0) > (it.max ?? 0) ? { stacks: true } : {}), ...(c.repair && it.foreignBoxes ? { repair: true } : {}) };
    if (Number(c.to) !== it.value || extra.repair || (it.stuck && Number(c.to) <= (it.max ?? 0)))
      list.push({ inv: it.inv, kind: it.kind, value: it.value, to: Number(c.to), ...extra });
  }
  if (!list.length) return [b, log];
  const texts = { inv: text(M.SEC_INV), stat: text(M.SEC_STAT), ledger: text(M.SEC_LEDGER) };
  const plog = M.patch(texts, list);   // updates texts in place
  s.set_text(M.SEC_INV, texts.inv); s.set_text(M.SEC_STAT, texts.stat);
  if (texts.ledger !== null && s.has(M.SEC_LEDGER)) s.set_text(M.SEC_LEDGER, texts.ledger);
  // experimental per item: Lucia's wallet can be while Jason's isn't
  const exp = new Set(info.items.filter((x) => x.experimental).map((x) => `${x.inv}|${x.kind}`));
  const usd = (n) => (typeof n === 'number' ? '$' + n.toLocaleString('en-US') : n);
  return [s.build(), plog.map((x) => ({ what: 'money', label: x.name || x.what, from: usd(x.from), to: usd(x.to), experimental: exp.has(`${x.inv}|${x.kind}`) || undefined }))];
}

// ---- apply ----
const step = async (part, fn) => {
  try { return await fn(); } catch (e) {
    const err = new EditError(e.code || e.message, e.detail); err.part = part; err.cause = e;
    if (e.field !== undefined) err.field = e.field;                     // the slot or row it was about (the page opens it)
    throw err;
  }
};
export const COMPLETION_ORDER = ['compendium', 'discovery', 'challenges', 'cheats', 'awards', 'gyms', 'activities', 'robberies', 'fencing',
  'activities2', 'hoops', 'vehicles', 'gangs', 'collectibles', 'tasks', 'sidemissions', 'missedEvents', 'storyFixes', 'hideoutWatches', 'heistPrep'];
// the keys whose edits change a 100% line: only these make the 100% figure be worked out again (savedit.COMPLETION_PARTS;
// cheats, awards, missed events, story fixes, hideout watches and heist prep change no line)
export const COMPLETION_PARTS = ['compendium', 'discovery', 'challenges', 'gyms', 'activities', 'robberies', 'fencing', 'activities2', 'hoops',
  'vehicles', 'collectibles', 'tasks', 'gangs', 'sidemissions'];
const COMPLETION_FN = {
  compendium: ['compendium', 'apply'], discovery: ['discovery', 'apply'], challenges: ['challenges', 'apply'], cheats: ['challenges', 'apply_cheats'],
  awards: ['challenges', 'apply_awards'], gyms: ['gyms', 'apply'], activities: ['activities', 'apply'], robberies: ['robberies', 'apply'],
  fencing: ['fencing', 'apply'], activities2: ['activities2', 'apply'], hoops: ['hoops', 'apply'], vehicles: ['vehicles_compendium', 'apply'],
  gangs: ['gangs', 'apply'], collectibles: ['collectibles2', 'apply'], tasks: ['tasks', 'apply'], sidemissions: ['sidemissions', 'apply'],
  missedEvents: ['socialposts', 'apply'], storyFixes: ['storyfixes', 'apply'], hideoutWatches: ['hideoutwatches', 'apply'], heistPrep: ['heistprep', 'apply'],
};
// [edits key, module, function] in savedit.apply's order (after the core: ammo, money, stats; raw)
const ORDER = [
  ['garage', 'garage', 'apply'], ['guns', 'guns', 'apply'], ['items', 'items', 'apply'], ['removeItems', 'items', 'remove'],
  ['nails', 'nails', 'apply'], ['removeClothing', 'removeclothes', 'apply'], ['fixVariants', 'weaponunlocks', 'apply'],
  ['consumables', 'consumables', 'apply'], ['missingAmmo', 'ammo', 'apply'],
];
const LOOKS = [['storyHair', 'storyhair', 'apply'], ['barber', 'barber', 'apply'], ['tattoos', 'tattoos', 'apply']];
const WORLD_PARTS = [['levels', 'levels'], ['growth', 'growth'], ['fog', 'fog'], ['radio', 'radio'], ['contacts', 'phonecontacts'], ['teleport', 'teleport']];

// Edits Save Garage offers on PS5 saves only (app.py is_ps5_session: the only platform they were tried on) and refuses
// on PC ones (VIctory, Whiplash). Savit edits PC saves, so lib/store.mjs refuses them before writing:
// -> [edits path, why] or null.
// The log as the page lists it (Save Garage's app.summarize, keeping the entries' own shape): the overall 100% figure,
// which each completion part and the closing checklist refresh write under two labels, is one line from its first value
// to its last; a completion or stats line whose label is already listed (every stunt, a bulk stat) adds to that line's
// count instead of a line of its own.
const OVERALL_LABELS = new Set(['100% completion (overall figure)', '100% completion']);
export function summarize(log) {
  const out = [];
  let overall = null;
  for (const x of log) {
    const statLine = (x.what === 'completion' && x.step === 'stat') || x.what === 'stat';
    if (x.what === 'completion' && x.step === 'stat' && OVERALL_LABELS.has(x.label)) {
      if (overall === null) { overall = { ...x }; out.push(overall); } else overall.to = x.to;
      continue;
    }
    const same = statLine && x.label ? out.find((c) => c !== overall && c.label === x.label && ((c.what === 'completion' && c.step === 'stat') || c.what === 'stat')) : null;
    if (same) same.count = (same.count || 1) + 1;
    else out.push(statLine ? { ...x } : x);                            // a copy where a count may go: the log stays as it was
  }
  return out;
}
export const PS5_ONLY = { 'completion.sidemissions': 'Recording optional tasks as done is offered on PS5 saves only, the only platform it was tried on.' };
export function ps5Only(edits) {
  for (const [p, why] of Object.entries(PS5_ONLY)) {
    const v = p.split('.').reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), edits);
    if (v) return [p, why];
  }
  return null;
}

export async function apply(b, edits) {
  let log = [];
  const run = async (part, name, fn, choice, extra) => {
    if (!choice || (typeof choice === 'object' && !Array.isArray(choice) && !Object.keys(choice).length) || (Array.isArray(choice) && !choice.length)) return;
    const m = await mod(name);
    const r = await step(part, () => m[fn](b, choice, extra));
    b = r[0]; log = log.concat(r[1] || []);
  };
  // Savit's own edits (lib/model.mjs: skills, the special meter, breaking points, the relationship and its override)
  if (edits.savit?.length) {
    const { applyEdits } = await import('../model.mjs');
    const r = await step('savit', () => applyEdits(b, edits.savit));
    b = r.jsav; log = log.concat(r.log.map((x) => ({ what: 'character', label: x.what })));
  }
  if (edits.fixInventory) await run('fixInventory', 'invrepair', 'apply', edits.fixInventory);
  if (edits.gunGear) await run('gunGear', 'gungear', 'apply', edits.gunGear);
  // the core: ammo (rows by index, as read: a money edit can take rows out, the bank's repair), money, stats; the log lists
  // the money first, as savedit._apply_core does
  let alog = [];
  if (edits.ammo?.length) {
    const sa = await mod('savedit_ammo');
    const s = new fl.Save(b); const [t, l] = await step('ammo', () => sa._apply_ammo(s.text(fl.INVENTORY), edits.ammo));
    s.set_text(fl.INVENTORY, t); b = s.build(); alog = l;
  }
  if (edits.money?.length) { const r = await step('money', () => moneyApply(b, edits.money)); b = r[0]; log = log.concat(r[1]); }
  log = log.concat(alog);
  // stats, with the stunt rows edits.completion.stunts ({groups: [stunt type ids], options}) marks done, worked out on
  // this save as Save Garage's /api/stunt-edits does; a stunt row replaces a stats edit of the same row
  const stunts = edits.completion?.stunts;
  let statEdits = edits.stats || [];
  if (stunts?.groups?.length) {
    const sm = await mod('savedit_more');
    const se = await step('completion.stunts', () => sm.stunt_edits(new fl.Save(b).text(fl.STATS), stunts.groups, stunts.options || {}));
    const mine = new Set(se.map((e) => `${e.group}:${e.row}`));
    statEdits = statEdits.filter((e) => !mine.has(`${e.group}:${e.row}`)).concat(se);
  }
  if (statEdits.length) {
    const savedit = await import('./savedit.mjs');
    const s = new fl.Save(b); const [t, l] = await step('stats', () => savedit._apply_stats(s.text(fl.STATS), statEdits));
    s.set_text(fl.STATS, t); b = s.build(); log = log.concat(l);
  }
  if (edits.raw?.length) await run('raw', 'savebrowse', 'apply', edits.raw);
  for (const [k, name, fn] of ORDER) await run(k, name, fn, edits[k]);
  const looks0 = b;
  // the Outfit editor's slots go before the Saved outfits copies, which then go into the slots still empty; a slot the
  // editor sets or empties can't be cleared or placed there as well (savedit.py: outfit_slot_twice)
  if (edits.outfitEditor && edits.outfits) {
    const [, clears, places] = await step('outfits', async () => (await mod('outfits'))._choice(edits.outfits));
    const norm = await step('outfitEditor', async () => (await mod('outfiteditor'))._norm(edits.outfitEditor));
    for (const [who, [slots]] of Object.entries(norm)) {
      const taken = new Set([...(clears[who] || []), ...Object.values(places[who] || {})]);
      if ([...slots.keys()].some((s) => taken.has(s))) throw Object.assign(new EditError('outfit_slot_twice'), { part: 'outfitEditor' });
    }
  }
  if (edits.outfitEditor) await run('outfitEditor', 'outfiteditor', 'apply', edits.outfitEditor);
  if (edits.outfits) await run('outfits', 'outfits', 'apply', edits.outfits);
  if (edits.equip) await run('equip', 'equip', 'apply', edits.equip, looks0);   // equip.apply(b, edit, evidence): the save before the outfit parts
  for (const [k, name, fn] of LOOKS) await run(k, name, fn, edits[k]);
  const comp = edits.completion || {};
  let touched = Boolean(stunts?.groups?.length);
  for (const k of COMPLETION_ORDER) {
    if (!comp[k]) continue;
    const [name, fn] = COMPLETION_FN[k];
    const n0 = log.length;
    await run(`completion.${k}`, name, fn, comp[k]);
    log = log.slice(0, n0).concat(log.slice(n0).map((x) => ({ ...x, what: 'completion', step: x.what })));
    if (COMPLETION_PARTS.includes(k)) touched = true;
  }
  const stuntDisc = comp.stuntDiscovery?.length ? comp.stuntDiscovery : stunts?.groups?.length ? stunts.groups : null;
  if (stuntDisc) {
    const sm = await mod('savedit_more');
    const cats = stuntDisc.flatMap((g) => (sm.STUNT_DISCOVERY_IDS[g] || []).map((i) => sm.STUNT_DISCOVERY[i]));
    await run('completion.stuntDiscovery', 'discovery', 'apply', { categories: cats, allow_stunt: true });
    touched = true;
  }
  if (touched) {
    const n0 = log.length;
    await run('completion.overall', 'checklist', 'apply', { overall: 'recompute' });
    log = log.slice(0, n0).concat(log.slice(n0).map((x) => ({ ...x, what: 'completion', step: x.what, label: '100% completion' })));
  }
  const w = edits.world;
  if (w && Object.keys(w).length) {
    const world = await mod('world');
    { const r = await step('world', () => world.apply(b, w)); b = r[0]; log = log.concat(r[1] || []); }
    const player = await mod('player');
    const pk = (player.KEYS || []).filter((k) => w[k] !== undefined && w[k] !== null);
    if (pk.length) await run(`world.${pk.join('/')}`, 'player', 'apply', Object.fromEntries(pk.map((k) => [k, w[k]])));
    for (const [k, name] of WORLD_PARTS) await run(`world.${k}`, name, 'apply', w[k]);
  }
  // saved outfits an earlier version offered, picked then: left out, and said so (only next to real changes: on their
  // own they change nothing), as savedit.apply does
  if (edits.outfits && log.length) {
    const O = await mod('outfits');
    for (const [who, names] of Object.entries(O.retired_picks(edits.outfits))) {
      log.push({ what: 'outfits', label: `Saved outfits no longer offered, skipped (${O.NAME[who]}): ${names.join(', ')}`, from: '', to: 'skipped', character: who, skippedPicks: names });
    }
  }
  return [b, log];
}
