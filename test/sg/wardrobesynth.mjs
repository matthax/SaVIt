// The synthetic save of save-garage's tests/test_outfits.py (its inventory, record, appearance and save builders and the
// small helpers the other wardrobe tests import from it), for the lib/sg items / outfits / equip tests. Port of the
// helper part of NotHGM/save-garage tests/test_outfits.py (GPL-3.0, with the additional terms in NOTICE). Nothing here
// comes from a real save. It reads only data tables (no lib/sg feature module), so it loads before the modules it tests
// exist; load() imports those, and says which one is missing when one isn't there yet.
import * as fl from '../../lib/sg/featurelib.mjs';
import * as M from '../../lib/sg/money.mjs';
import { data } from '../../lib/sg/data.mjs';
import * as synth from './synth.mjs';

export const J = M.joaat;
export const HIGH = 0x5eed0002n;                                  // the console's high 32 bits
export const SP = (HIGH << 32n) | 1n;
export const WEAR = '$0x9dac6294';
export const OUTFIT = 0xcbe62f7c;                                  // the game's "Outfit" label, as it names a player's own
export const OWN = ['49b92d9f', 'ae5dbc02'];                       // two catalogue garments of Lucia's (her own outfit's)
export const EMPTY_REST = { '$0x6a7e136d': { $data: '0x9d26590d' }, '$0x8272bc03': { $data: '0x9d26590d' }, '$0x5e8a4ee1': [],
  '$0x65be54f8': true, '$0x80f2b967': [], '$0xcabbe057': [], '$0x86a96822': {}, '$0xfb82c1d0': 1, '$0x3d5b2169': {} };

// guns.py's keys (lib/sg/guns.mjs), as the builder needs them
export const K_INVS = '$0x789bdd41', K_INV_ID = '$0x3e226822', K_HISTORY = '$0x62edb0ef';
export const INVENTORY_ID = { lucia: 0xc0000002, jason: 0xc0000003 };
export const WEAPON_EXTRA = ['$0x4b22373a', '$0xc0251e62', '$0x73d707b5', '$0xce559722', '$0x37cd3fc1', '$0xc84eb3e9', '$0x0882cd47', '$0x590ad213'];
export const BOOL_COLUMNS = new Set([M.K_FLAG, '$0xc84eb3e9', '$0x0882cd47', '$0x590ad213']);
// compendium.py's keys (lib/sg/compendium.mjs)
export const COMPENDIUM = { SEC: 0xdbf71c51, K_LIST: fl.key('DiscoverableMemoryData'), K_TYPE: fl.key('DiscoverableType'),
  K_NAMES: fl.key('NameHashes'), K_FLAGS: fl.key('Flags'), T_WEAPONS: 5 };
export const OUTFITS_SEC = 0x9653b39d;                             // outfits.SEC (PlayerAppearance)
export const SLOTS = () => data('outfitdata').SLOTS.map((x) => parseInt(x, 16));   // outfits.SLOTS
export const OUTFIT_SLOTS = () => data('outfitdata').OUTFIT_SLOTS.map((x) => parseInt(x, 16));

let catalogue;
// the catalogue entry of an item (8 hex digits), as items.ITEMS has it
export function catalog(g) {
  catalogue ??= new Map(data('itemcatalog').ITEMS.map((e) => [parseInt(e.id, 16), e]));
  return catalogue.get(typeof g === 'string' ? parseInt(g, 16) : g);
}

export const col = synth.col;
export const signed = (g) => (BigInt(g) >= 1n << 63n ? BigInt(g) - (1n << 64n) : BigInt(g));
const H = (x) => (HIGH << 32n) | BigInt(x);

// One character's inventory: sp_player, the character's row (list 5), its weapon container, the wardrobe container and
// one wardrobe-list row under it per owned garment (8 hex digits, catalogue items).
export function inventory(who, owned = []) {
  const n = who === 'lucia' ? 0 : 1;
  const root = H(10 + n), base = 100 + 50 * n;
  const wardrobe = H(base + 2);
  const parents = [SP, root, ...(owned.length ? [wardrobe] : [])];
  const main = [[SP, 0, J('sp_player'), J('slotid_none'), 1], [H(base), 1, J('weapon_container'), J('slotid_weapon_container'), 1],
    [wardrobe, 1, J('wardrobe'), J('slotid_wardrobe'), 1]];
  const wear = owned.map((g, k) => [H(base + 10 + k), 2, parseInt(g, 16), parseInt(catalog(g).s, 16), 1]);
  const chars = [[root, 0, J('character'), J(`slotid_character_${n}`), 1]];
  const lst = (rows, extra = []) => {
    const out = { [M.K_GUID]: col('int64_array', rows.map((r) => signed(r[0]))), [M.K_PARENT]: col('int_array', rows.map((r) => r[1])),
      [M.K_ITEM]: col('int_array', rows.map((r) => r[2])), [M.K_SLOT]: col('int_array', rows.map((r) => r[3])),
      [M.K_QTY]: col('int64_array', rows.map((r) => r[4])), [M.K_FLAG]: rows.map(() => false) };
    for (const k of extra) out[k] = BOOL_COLUMNS.has(k) ? rows.map(() => false) : col('int_array', rows.map(() => 0));
    return out;
  };
  const entries = [...main.map((_, k) => (k << 4) | 1), ...wear.map((_, k) => (k << 4) | 4), 5];
  return { [K_INV_ID]: INVENTORY_ID[who] - 2 ** 32, [M.K_MAIN]: lst(main), [M.K_SUBLISTS[0]]: lst([]),
    [M.K_SUBLISTS[1]]: lst([], WEAPON_EXTRA), [M.K_SUBLISTS[2]]: lst(wear, [WEAR]), [M.K_SUBLISTS[3]]: lst(chars),
    [M.K_ITEMS]: col('int_array', entries), [M.K_PARENTS]: col('int64_array', parents.map(signed)), [K_HISTORY]: [] };
}

const hx = (x) => `0x${fl.hexid(x)}`;
export function record(slot, kits = [], label = 0, flag = 0) {
  return { $key: hx(slot), '$0xfb5bb20d': kits.map(([g, s]) => ({ '$0x65121749': { $data: hx(g) }, '$0x3eaddcd7': { $data: hx(s) } })),
    '$0x890aca98': [], '$0xce95106e': { $data: hx(label) }, '$0xd690d968': flag };
}

// PlayerAppearance: both characters' 31 records, empty but for {slot: [kits, label, flag]} (a Map or an object keyed by
// the slot number); a game slot holds a kit.
export function appearance(lucia = null, jason = null, entries = null) {
  const get = (over, slot) => (over instanceof Map ? over.get(slot) : over?.[slot]);
  const entry = (h, over) => {
    const recs = SLOTS().map((slot) => {
      const [kits, label, flag] = get(over, slot) ?? [slot === 0x1116fccb ? [[0x239be3cc, 0x44e21c90]] : [], 0, 0];
      return record(slot, kits, label, flag);
    });
    return { $key: hx(h), '$0x05d6ce7c': recs, ...EMPTY_REST };
  };
  const ents = entries ?? [entry(0x072b3ff4, jason), entry(0xd058819f, lucia)];
  return synth.code_section(OUTFITS_SEC, { '$0x32fe6867': ents });
}

// The container: the inventories, stats (an int64 row too, as copy-edits' money.scan reads that group), the compendium
// (its weapons list, empty: items.apply looks there for the guns it adds) and PlayerAppearance.
export function save({ lucia = null, jason = null, lucia_owned = [], jason_owned = [], app = null } = {}) {
  const invs = [inventory('lucia', lucia_owned), inventory('jason', jason_owned)];
  const invTxt = synth.code_section(M.SEC_INV, { [K_INVS]: invs, '$0x3521b964': 1 });
  const stats = synth.stats_section([['int32', 'numused', 'adrenaline', 'story000', 4], ['int64', 'spent', 'clothes', 'story000', 5]]);
  const C = COMPENDIUM;
  const comp = synth.code_section(C.SEC, { [C.K_LIST]: [{ [C.K_TYPE]: C.T_WEAPONS, [C.K_NAMES]: { $content: 'int_array' }, [C.K_FLAGS]: { $content: 'int_array' } }] });
  return synth.container([[M.SEC_INV, invTxt], [M.SEC_STAT, stats], [C.SEC, comp], [OUTFITS_SEC, app ?? appearance(lucia, jason)]]);
}

// Lucia's own outfit, as the game writes one she saves: in slot e251a9c6, named "Outfit".
export const own_outfit = () => new Map([[0xe251a9c6, [OWN.map((g) => [parseInt(g, 16), 0x44e21c90]), OUTFIT, 0]]]);
// Lucia's 11 outfit slots each holding an outfit of her own ("Outfit", two garments, a different second one each).
export function full_outfits() {
  const full = new Map([...OUTFIT_SLOTS()].sort((a, b) => a - b).map((s, k) => [s, [[[parseInt(OWN[0], 16), 0x44e21c90], [0x1000 + k, 0x44e21c90]], OUTFIT, 0]]));
  for (const [k, v] of own_outfit()) full.set(k, v);
  return full;
}
// The first of a character's outfits with that game name (the bundled one, where a 'leonida' one shares it).
export const by = (who, name) => data('outfitdata').OUTFITS.find((o) => o.who === who && o.name === name);

// Where an add of ids (in outfitdata's order) should go in save b (O: lib/sg/outfits.mjs) -> [[id, slot]].
export function expected_fill(O, b, who, ids) {
  const t = new fl.Save(b).text(O.SEC);
  const recs = O._slots(t, O._layout(t)[who]);
  const rec = (s) => (recs instanceof Map ? recs.get(s) : recs[s]);
  const filled = O.OUTFIT_ORDER.filter((s) => rec(s) !== O.empty_text(s)).length;
  const free = O.OUTFIT_ORDER.filter((s) => rec(s) === O.empty_text(s) && s !== 0xa1205245);
  const room = Math.max(0, 10 - filled);
  return ids.slice(0, Math.min(ids.length, free.slice(0, room).length)).map((id, i) => [id, free[i]]);
}
export const chars = (O, b) => Object.fromEntries(O.read(b).characters.map((c) => [c.key, c]));

// The refusal's code, or null when fn wasn't refused.
export function code(fn) {
  try { fn(); } catch (e) { if (e instanceof M.SaveError) return e.code; throw e; }
  return null;
}

// Import lib/sg modules by name -> {mods: {name: namespace}, todo: false | 'needs <module>'}: a module another agent
// hasn't written yet makes the tests that need it todo instead of failing.
export async function load(...names) {
  const mods = {};
  for (const n of names) {
    try {
      mods[n] = await import(`../../lib/sg/${n}.mjs`);
    } catch (e) {
      if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e;
      const m = /[\\/]lib[\\/]sg[\\/](\w+)\.mjs/.exec(e.message) || /data[\\/]sg[\\/](\w+)\.json/.exec(e.message);
      return { mods, todo: `needs ${m ? m[1] : e.message}` };
    }
  }
  return { mods, todo: false };
}
// does a call need a module that isn't there yet (a lazy import inside a function, or a data table)? -> its todo text
export function missing(e) {
  if (e && (e.code === 'ERR_MODULE_NOT_FOUND' || e.code === 'MODULE_NOT_FOUND' || e.code === 'ENOENT')) {
    const m = /[\\/]sg[\\/](\w+)\.(?:mjs|json)/.exec(e.message);
    return `needs ${m ? m[1] : e.message}`;
  }
  return null;
}

// ---- the vest test's small synthetic save (save-garage tests/test_vest_state.py's builders), for the equip tests.
// player.py's keys as literals (lib/sg/player.mjs has the same), so building a save runs no feature module.
const VP = { CHAR: 0x22a87829, LOOKS: 0x9653b39d, K_OUTFITS: '$0x32fe6867', K_PARTS: '$0x5e8a4ee1', K_ARMOUR: '$0x45b925e3',
  K_MAX: '$0x9f8e2fa0', K_PART_FLAG: '$0x8034969a', K_CACHED: '$0x65be54f8', K_ACTIVE: '$0x6a7e136d', K_SAVED: '$0x05d6ce7c',
  K_KITS: '$0xfb5bb20d', K_INVENTORIES: '$0x789bdd41', K_INVENTORY_ID: '$0x3e226822', N_PARTS: 6, VEST_PART: 1,
  OUTFIT_KEY: { lucia: J('player_lucia'), jason: J('player_jason') },
  VEST: { lucia: J('garment_s01_armortorsomilitary_fr1_000_001'), jason: J('garment_s01_armortorsomilitary_mr1_000_001') },
  VEST_SLOT: J('slotid_wardrobe_armor_torso') };
const vhx = (x) => `0x${fl.hexid(x)}`;
export const V = {
  P: VP,
  OUTFIT: 0x9d26590d, OTHER_OUTFIT: 0x1116fccb,                    // the outfit a character has on, and another saved one
  BASE: 0x44e21c90,                                                // the state a worn garment's kit has
  SHIRT: { lucia: J('garment_s01_tanktopcasual_fr1_000_028'), jason: J('garment_s01_tanktopcasual_mr1_001_044') },
  LOCKER: J('slotid_locker_armor_01'),
  WORN: { armour: 150.0, top: 150.0, cached: true },
  // One PlayerSavedOutfits entry: armour on part 1, the kits of the outfit it has on and of one other saved outfit.
  character(who, { armour = 0.0, top = 0.0, cached = false, outfit = [], other = [], active = 0x9d26590d } = {}) {
    const kits = (xs) => xs.map((k) => ({ '$0x65121749': { $data: vhx(k) }, '$0x3eaddcd7': { $data: vhx(V.BASE) } }));
    const parts = Array.from({ length: VP.N_PARTS }, (_, i) => ({ [VP.K_ARMOUR]: `@${(i === VP.VEST_PART ? armour : 0).toFixed(6)}`,
      [VP.K_MAX]: `@${(i === VP.VEST_PART ? top : 0).toFixed(6)}`, [VP.K_PART_FLAG]: false }));
    return { $key: vhx(VP.OUTFIT_KEY[who]),
      [VP.K_SAVED]: [{ $key: vhx(V.OTHER_OUTFIT), [VP.K_KITS]: kits(other), '$0x890aca98': [], '$0xce95106e': { $data: '0x00000000' }, '$0xd690d968': 0 },
        { $key: vhx(V.OUTFIT), [VP.K_KITS]: kits([V.SHIRT[who], ...outfit]), '$0x890aca98': [], '$0xce95106e': { $data: '0x00000000' }, '$0xd690d968': 0 }],
      [VP.K_ACTIVE]: { $data: vhx(active) }, '$0x8272bc03': { $data: vhx(active) },
      [VP.K_PARTS]: parts, [VP.K_CACHED]: cached, '$0xcabbe057': [], '$0xfb82c1d0': false };
  },
  // One character's inventory with its wardrobe list: rows [[item, slot, EquippedFlags]].
  inventory(who, rows) {
    const wardrobe = { [M.K_GUID]: col('int64_array', rows.map((_, i) => 1000 + i)), [M.K_PARENT]: col('int_array', rows.map(() => 0)),
      [M.K_ITEM]: col('int_array', rows.map((r) => r[0])), [M.K_SLOT]: col('int_array', rows.map((r) => r[1])),
      [M.K_QTY]: col('int64_array', rows.map(() => 1)), [M.K_FLAG]: rows.map((r) => r[2]) };
    return { [VP.K_INVENTORY_ID]: INVENTORY_ID[who] - 2 ** 32, [M.K_SUBLISTS[2]]: wardrobe };
  },
  // A save from each character's outfit entry (character()) and wardrobe rows (inventory()), Jason's entry first as in
  // every game save; floats written as the game writes them, with six decimals.
  save(lucia, jason, luciaRows, jasonRows) {
    const looks = synth.code_section(VP.LOOKS, { [VP.K_OUTFITS]: [jason, lucia] }).replace(/"@(-?[0-9]+\.[0-9]+)"/g, '$1');
    const inv = synth.code_section(M.SEC_INV, { [VP.K_INVENTORIES]: [V.inventory('lucia', luciaRows), V.inventory('jason', jasonRows)] });
    return synth.container([[VP.CHAR, synth.code_section(VP.CHAR, {})], [VP.LOOKS, looks], [M.SEC_INV, inv]]);
  },
  vest_row: (who, equipped = false) => [VP.VEST[who], VP.VEST_SLOT, equipped],
};

// ---- appended for the outfits / removeclothes tests (the helpers save-garage's test files each define for themselves)
// One record's text in save b (O: lib/sg/outfits.mjs), as test_outfits_*.py's rec(b, who, slot).
export function rec(O, b, who, slot) {
  const t = new fl.Save(b).text(O.SEC);
  const sp = O._layout(t)[who];
  const [a, z] = sp instanceof Map ? sp.get(slot) : sp[slot];
  return t.slice(a, z);
}
// Python's text.replace(old, new, 1) on a section's latin1 text (no $-patterns, unlike String.replace).
export function replace1(t, old, nw) {
  const i = t.indexOf(old);
  return i < 0 ? t : t.slice(0, i) + nw + t.slice(i + old.length);
}
// Python's `self.assertEqual(fn(), (b, []))`: an apply that wrote nothing and logged nothing.
export function same(assert, r, b, msg) {
  assert.ok(Buffer.isBuffer(r[0]) && r[0].equals(b), msg || 'the save changed');
  assert.deepEqual(r[1], [], msg);
}
// The refusal as save-garage's tests read it: [code, detail or null], or null when fn wasn't refused.
export function refusal(fn) {
  try { fn(); } catch (e) { if (e instanceof M.SaveError) return [e.code, 'detail' in e ? e.detail : null]; throw e; }
  return null;
}
// Outfits of the character's own ("Outfit", two garments each) in these slots (test_outfits_slot6.py's own()).
export const own_in = (slots, base = 0x2000) => new Map(slots.map((s, k) => [s, [[[parseInt(OWN[0], 16), 0x44e21c90], [base + k, 0x44e21c90]], OUTFIT, 0]]));
