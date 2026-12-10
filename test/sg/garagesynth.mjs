// Shared fixtures of the Garage tests (agent E): ports of the helpers save-garage's garage tests import from each
// other (tests/test_garage_plates.py record/section, test_garage_upgrades.py _make_garage_save, test_garage_rebuild.py
// _add_rows and its catalogue picks, test_garage_remove.py _make_phone_save/_retrack, test_garage_tracker.py make,
// test_vehicles_all_discovered.py veh_save). Synthetic saves only: nothing here comes from a real save.
import zlib from 'node:zlib';
import * as synth from './synth.mjs';
import * as fl from '../../lib/sg/featurelib.mjs';
import * as money from '../../lib/sg/money.mjs';
import * as garage from '../../lib/sg/garage.mjs';
import * as gd from '../../lib/sg/garagedata.mjs';
import * as gs from '../../lib/sg/garagestock.mjs';
import * as gt from '../../lib/sg/garagetracker.mjs';
import * as CP from '../../lib/sg/compendium.mjs';
import * as V from '../../lib/sg/vehicles_compendium.mjs';
import { dumps, loads, u32 } from '../../lib/sg/py.mjs';

export const M32 = 0xffffffff;
export const J = money.joaat;
export const crc32 = (b) => zlib.crc32(b) >>> 0;
export const hex8 = (x) => fl.hexid(u32(x));

// ---------------------------------------------------------------- test_garage_plates.py
// A vehicle record in the game's layout: header, the parts words, the plate TLV alone (the garage form) or tags 2-9
// (the street form, tags 3, 4 and 5 flagged as the game writes them), and the end marker. plate: 8 latin1 chars.
export function record({ plate = 'EN4  76T', street = false, words = [0x11111111, 0x22222222], end = 0x00a10000, spec = 'chavosxs' } = {}) {
  const head = Buffer.alloc(42 + 4 * words.length);
  head.writeUInt32LE(0, 4); head.writeUInt32LE(10, 8); head.writeUInt32LE(1, 12); head.writeUInt32LE(J(spec + '_base_spec'), 16);
  head.writeUInt32LE(J(spec), 20);
  head.writeUInt16LE(0x1234, 24); head.writeUInt16LE(1, 26); head.writeUInt16LE(0, 28); head.writeUInt16LE(4 * words.length + 4, 30);
  head.writeUInt16LE(words.length, 38);
  words.forEach((w, i) => head.writeUInt32LE(w >>> 0, 42 + 4 * i));
  const p = Buffer.isBuffer(plate) ? plate : Buffer.from(plate, 'latin1');
  const tags = !street ? [[7, p]] : [2, 3, 4, 5, 6, 7, 8, 9].map((t) => [t, t === 7 ? p : Buffer.alloc(4 * t)]);
  const parts = [head];
  for (const [t, d] of tags) {
    const h = Buffer.alloc(12);
    h.writeUInt32LE(t, 0); h.writeUInt32LE(d.length, 4); h.writeUInt32LE([3, 4, 5].includes(t) ? 1 : 0, 8);
    parts.push(h, d);
  }
  const tail = Buffer.alloc(12);
  tail.writeUInt32LE(M32, 0); tail.writeUInt32LE(end >>> 0, 4); tail.writeUInt32LE(0, 8);
  parts.push(tail);
  const body = Buffer.concat(parts);
  body.writeUInt32LE(body.length, 0);
  return body;
}

// A Vehicles section (7e56d644) holding these records [[id, crc, raw Buffer]], compact as the game writes it.
export function section(recs) {
  const rows = recs.map(([rid, crc, raw]) => ({ [garage.K_REC_ID]: rid, [garage.K_REC_VER]: 1, [garage.K_REC_CRC]: crc,
    [garage.K_REC_BYTES]: { $content: 'char_array', $data: [...raw] } }));
  return synth.code_section(garage.SEC_VEH, { [garage.K_RECORDS]: rows });
}

// ---------------------------------------------------------------- test_garage_upgrades.py
export const PREFIX = 0x1122334400000000n;
export const _col = (content, vals) => ({ $content: content, $data: [...vals] });
const byName = (name) => [...garage.MODELS().values()].find((x) => x.name === name);

// A minimal synthetic JSAV save with one 3-spot garage (a 2-spot and a 1-spot property) holding cars_spec. Each car:
//   model: name (e.g. 'chavosxs'), spot: 0..2, key: SaveKey/record id (0: no record), plate: 8 latin1 chars
//   (default 'EN4  76T'), street: bool, words: [u32] (default [0x11111111, 0x22222222]), kids: [[slot, item]] rows
//   directly under the vehicle, signed_crc: bool (CRC written as signed int32).
export function _make_garage_save(cars_spec) {
  const props = [...garage.PROPERTIES().values()];
  const prop2 = props.find((p) => p.kind === 'garage' && p.containers.length === 1 && p.containers[0][3] === J('garage_02'));
  const prop1 = props.find((p) => p.kind === 'garage' && p.containers.length === 1 && p.containers[0][3] === J('garage_01'));
  const main_rows = [], veh_rows = [], parents = [], items = [];
  const p_idx = (pg) => { let i = parents.indexOf(pg); if (i < 0) { parents.push(pg); i = parents.length - 1; } return i; };
  const add_main = (guid, pg, item, slot, qty = 1, eq = false) => {
    const idx = main_rows.length;
    main_rows.push([guid, p_idx(pg), u32(item), u32(slot), qty, eq]);
    items.push((idx << 4) | 1);
  };
  const add_veh = (guid, pg, item, slot, park, serial, key, bits, pid) => {
    const idx = veh_rows.length;
    veh_rows.push([guid, p_idx(pg), u32(item), u32(slot), 1, false, 0, garage._s32(park), garage._s32(serial), 0, 0,
      garage._s32(key), bits, 0, garage._s32(pid), 0, 0, true, 0]);
    items.push((idx << 4) | 2);
  };
  const G = (n) => PREFIX | BigInt(n);
  const g_root = G(1), g_prop_store = G(2), g_impound = G(3), g_excl = G(4);
  add_main(g_root, g_root, J('character'), J('slotid_root'));
  add_main(g_prop_store, g_root, garage.PROPERTY_STORAGE, J('slotid_storage'));
  add_main(g_impound, g_root, garage.IMPOUND_STORAGE, J('slotid_storage'));
  add_main(g_excl, g_root, garage.EXCLUSIVE, J('slotid_storage'));
  const mount_prop = (p, base) => {
    const [ci, cs, co, gi, go] = p.containers[0];
    const gp_id = G(base), gc_id = G(base + co), gg_id = G(base + go);
    add_main(gp_id, g_prop_store, p.id, garage.S_PROPERTY);
    add_main(gc_id, gp_id, ci, cs);
    add_main(gg_id, gc_id, gi, garage.S_GARAGE);
    return [gg_id, p.id];
  };
  const [g_gar2, pid2] = mount_prop(prop2, 10);
  const [g_gar1, pid1] = mount_prop(prop1, 20);
  const spot_map = { 0: [g_gar2, pid2, 0], 1: [g_gar2, pid2, 1], 2: [g_gar1, pid1, 0] };
  const recs = [];
  let next_g = 100;
  cars_spec.forEach((c, i) => {
    const m = byName(c.model);
    const vg = G(next_g++);
    const [gar_guid, pid, k_spot] = spot_map[c.spot];
    const spot_h = garage.SPOT[k_spot];
    const key = c.key;
    add_veh(vg, gar_guid, m.item, spot_h, spot_h, 0x5000 + i, key, key ? garage.PARKED_BITS : 0, pid);
    for (const [sl, it] of c.kids || []) add_main(G(next_g++), vg, it, sl, 1, false);
    if (key) {
      const raw = record({ plate: c.plate ?? 'EN4  76T', street: c.street ?? false, words: c.words ?? [0x11111111, 0x22222222], spec: c.model });
      let crc = crc32(raw);
      if (c.signed_crc) crc = garage._s32(crc);
      recs.push([key, crc, raw]);
    }
  });
  const main_obj = {
    [garage.G]: _col('int64_array', main_rows.map((r) => r[0])), [garage.P]: _col('int_array', main_rows.map((r) => r[1])),
    [garage.I]: _col('uint_array', main_rows.map((r) => r[2])), [garage.S]: _col('uint_array', main_rows.map((r) => r[3])),
    [garage.Q]: _col('int_array', main_rows.map((r) => r[4])), [garage.F]: main_rows.map((r) => r[5]),
  };
  const veh_types = ['int64_array', 'int_array', 'uint_array', 'uint_array', 'int_array', null, 'int_array', 'int_array',
    'int_array', 'int_array', 'int_array', 'int_array', 'uint_array', 'int_array', 'int_array', 'int_array', 'int_array', null, 'int_array'];
  const veh_obj = {};
  garage.VEH_COLUMNS.forEach((k, ci) => {
    const vals = veh_rows.map((r) => r[ci]);
    veh_obj[k] = veh_types[ci] === null ? vals : _col(veh_types[ci], vals);
  });
  const empty_sub = () => Object.fromEntries(garage.MAIN_COLUMNS.map((k) => [k, k === garage.F ? [] : _col('int_array', [])]));
  const inv0 = {
    [garage.K_INV_ID]: garage.LUCIA, [money.K_MAIN]: main_obj, [garage.K_VEH]: veh_obj,
    [money.K_SUBLISTS[1]]: empty_sub(), [money.K_SUBLISTS[2]]: empty_sub(), [money.K_SUBLISTS[3]]: empty_sub(),
    [money.K_ITEMS]: _col('int_array', items), [money.K_PARENTS]: _col('int64_array', parents),
  };
  const sec_inv = synth.code_section(money.SEC_INV, { [garage.K_INVS]: [inv0] });
  const sec_veh = section(recs);
  const sec_stats = synth.stats_section([['int32', 'propertiesowned', 0, fl.STORY, 1]]);
  return synth.container([[money.SEC_INV, sec_inv], [garage.SEC_VEH, sec_veh], [fl.STATS, sec_stats]]);
}

// ---------------------------------------------------------------- test_garage_rebuild.py / test_garage_remove.py
// record ids of the Vehicles section, in order ('%08x')
export function records(b) {
  const recs = fl.payload(new fl.Save(b).text(garage.SEC_VEH), garage.SEC_VEH)[garage.K_RECORDS];
  return recs.map((r) => hex8(r[garage.K_REC_ID]));
}
export const records_sorted = (b) => records(b).sort();
// {section hash: text}
export const sections = (b) => synth.sections(b);
// the SaveKeys of the save's vehicles, sorted ('%08x')
export function keys(b) {
  const v = garage._view(new fl.Save(b).text(money.SEC_INV));
  return v.vehicles.map((r) => hex8(r.cols[garage.V_KEY])).sort();
}
// {name: model hash}
export const H = () => Object.fromEntries([...garage.MODELS()].map(([mh, m]) => [m.name, mh]));
export const TRUNK = [J('slotid_trunk'), J('vehicle_trunk_storage_2')];

// Catalogue picks by tag (test_garage_rebuild.py; verified against garagedata.MODELS).
export const GS_DONOR = 0x08852855;      // Baller: garage_seen WITH both a native stock build and a clean donor
export const GS_NATIVE = 0xce0b9f22;     // Landstalker XL: garage_seen with PS5-verified native stock build (trunk=None)
export const GS_SHARED = 0x36f2d2cf;     // '19 Buffalo (buffalo6): garage_seen covered by Neon Tide shared stock build
export const GS_NODONOR = 0xf38c4245;    // Jugular: garage_seen with NO stock build or donor; 1.54.0: the game's configuration
export const GS_MOTO = 0x00abb0c0;       // Carbon RS: garage_seen motorcycle (registration only, no 4-wheel wear rows)
export const GS_BIKE = 0x43779c54;       // BMX: garage_seen bicycle (VC_CYCLE: no registration or wear rows)
export const GU_SPECIAL = 0x2ea68690;    // Rhino Tank: garage_unseen, a curated SPECIAL vehicle (the PS5-confirmed donor route)
// a garage_unseen model that is neither SPECIAL nor has a build
export const GU_PLAIN = () => (gd.MODELS().find((m) => m[6] === 'garage_unseen' && !garage.SPECIAL_VEHICLES.includes(m[1])
  && !gd.DONORS().has(m[1]) && !gs.STOCK().has(m[1])) || [null, null])[1];

// Plan + build + write one add into base's inventory and Vehicles section by the low-level path (so no vehicles
// compendium section is needed), then re-parse. -> [resolved record mode, new save, number of records built, the new
// vehicle view row, its child rows].
export function _add_rows(base, model_hex, { record: rec = null, experimental = false, plate = null } = {}) {
  const s = new fl.Save(base);
  const t = s.text(money.SEC_INV);
  const v = garage._view(t);
  const ctx = garage._context(s, v);
  const before = new Set(v.vehicles.map((r) => r.guid));
  const add = { model: model_hex };
  if (rec) add.record = rec;
  if (plate) add.plate = plate;
  const choice = { add: [add] };
  if (experimental) choice.experimental = true;
  const req = garage._choice(choice);
  const [gives, adds] = garage._plan(req, v, ctx);
  const [rows, recs] = garage._build(v, ctx, gives, adds);
  const [t2] = garage._write_inventory(t, v, rows);
  s.set_text(money.SEC_INV, t2);
  if (recs.length) {
    const vt = s.text(garage.SEC_VEH);
    const old = fl.payload(vt, garage.SEC_VEH)[garage.K_RECORDS];
    s.set_text(garage.SEC_VEH, garage._write_records(vt, recs, garage._record_footer(old)));
  }
  const out = s.build();
  const v2 = garage._view(new fl.Save(out).text(money.SEC_INV));
  const nv = v2.vehicles.find((r) => !before.has(r.guid));
  const kids = v2.rows.filter((r) => r.parent_guid === nv.guid);
  return [adds[0].mode, out, recs.length, nv, kids];
}

// A synthetic save holding a parked garage car (chavosxs, key 0x1001, a trunk row) plus vehicles outside garages
// (phone pool, vehicle_storage_personal) and, with tracked_serials, a ScriptVehicleTracking (0x39f9d084) section.
// extra_cars: [{model, storage: 'personal'|'pool', key, serial, owner, kids, missing_record, rec_model, plate, street}]
export function _make_phone_save(extra_cars, tracked_serials = [], high_bit_guid = false) {
  const b = _make_garage_save([{ model: 'chavosxs', spot: 0, key: 0x1001, kids: [TRUNK] }]);
  const s = new fl.Save(b);
  const inv_pl = fl.payload(s.text(money.SEC_INV), money.SEC_INV);
  const inv0 = inv_pl[garage.K_INVS][0];
  const main = inv0[money.K_MAIN], veh = inv0[garage.K_VEH];
  const parents = inv0[money.K_PARENTS].$data, items = inv0[money.K_ITEMS].$data;
  const recs = fl.payload(s.text(garage.SEC_VEH), garage.SEC_VEH)[garage.K_RECORDS];
  const root_guid = main[garage.G].$data[0];
  const prefix = high_bit_guid ? 0x8122334400000000n : PREFIX;
  const same = (a, b2) => BigInt(a) === BigInt(b2);
  const p_idx = (pg) => { let i = parents.findIndex((x) => same(x, pg)); if (i < 0) { parents.push(pg); i = parents.length - 1; } return i; };
  const add_main = (guid, pg, item, slot, qty = 1, eq = false) => {
    const idx = main[garage.G].$data.length;
    main[garage.G].$data.push(garage._s64(guid));
    main[garage.P].$data.push(p_idx(pg));
    main[garage.I].$data.push(u32(item));
    main[garage.S].$data.push(u32(slot));
    main[garage.Q].$data.push(qty);
    main[garage.F].push(eq);
    items.push((idx << 4) | 1);
  };
  const add_veh = (guid, pg, item, slot, serial, key, owner = 0) => {
    const idx = veh[garage.G].$data.length;
    const vals = [garage._s64(guid), p_idx(pg), u32(item), u32(slot), 1, false, 0, 0, garage._s32(serial), 0, 0, garage._s32(key),
      key ? garage.PARKED_BITS : 0, garage._s32(owner), 0, 0, 0, true, 0];
    garage.VEH_COLUMNS.forEach((k, i) => { const c = veh[k]; if (Array.isArray(c)) c.push(vals[i]); else c.$data.push(vals[i]); });
    items.push((idx << 4) | 2);
  };
  const g_vstore = garage._s64(PREFIX | 50n), g_personal = garage._s64(PREFIX | 51n), g_pool = garage._s64(PREFIX | 52n);
  add_main(g_vstore, root_guid, J('vehicle_storage'), J('slotid_vehicle_storage'));
  add_main(g_personal, g_vstore, garage.VEHICLE_STORAGE_PERSONAL, J('slotid_storage'));
  add_main(g_pool, g_vstore, garage.VEHICLE_STORAGE_POOL, J('slotid_storage'));
  const parent_by_kind = { personal: g_personal, pool: g_pool };
  let next_g = 200n;
  extra_cars.forEach((c, i) => {
    const m = byName(c.model);
    const vg = garage._s64(prefix | next_g++);
    const key = c.key ?? 0;
    const serial = c.serial ?? 0x7000 + i;
    add_veh(vg, parent_by_kind[c.storage], m.item, J('slotid_vehicle_0'), serial, key, c.owner ?? 0);
    for (const [sl, it] of c.kids || []) add_main(garage._s64(prefix | next_g++), vg, it, sl);
    if (key && !c.missing_record) {
      const raw = record({ plate: c.plate ?? 'MOD  CAR', street: c.street ?? false, spec: c.rec_model ?? c.model });
      recs.push({ [garage.K_REC_ID]: key, [garage.K_REC_VER]: 1, [garage.K_REC_CRC]: crc32(raw),
        [garage.K_REC_BYTES]: { $content: 'char_array', $data: [...raw] } });
    }
  });
  const secs = [[money.SEC_INV, synth.code_section(money.SEC_INV, inv_pl)],
    [garage.SEC_VEH, synth.code_section(garage.SEC_VEH, { [garage.K_RECORDS]: recs })], [fl.STATS, s.text(fl.STATS)]];
  if (tracked_serials.length) {
    const slist = [...tracked_serials];
    while (slist.length < 2) slist.push(0);
    const body = { [garage.SCRIPT]: { [fl.key(garage.SEC_TRACK)]: { [garage.K_TRACK_WRAP]: {
      $0x0e889caa: slist.slice(0, 2).map((sv) => ({ $0x220584c0: { $content: 'int_array' }, [garage.K_TRACK_SERIAL]: garage._s32(sv), $0x19c179a3: 0x7001 })),
      $0x464def97: [{ [garage.K_TRACK_SERIAL]: 0 }],
      [garage.K_TRACK_WORLD]: tracked_serials.filter((sv) => sv).map((sv) => ({ $0x0c928991: { $x: 1.0, $y: 2.0, $z: 3.0 }, [garage.K_TRACK_SERIAL]: garage._s32(sv) })),
      $0xdc7073fc: [{ [garage.K_TRACK_SERIAL]: 0, $0x285cceca: 0 }],
      $0x7babc747: [{ [garage.K_TRACK_SERIAL]: garage._s32(slist[0]), $0x24757f18: garage._s32(garage.OWNER_JASON) },
        { [garage.K_TRACK_SERIAL]: garage._s32(slist[1]), $0x24757f18: garage._s32(garage.OWNER_LUCIA) }],
    } } } };
    secs.push([garage.SEC_TRACK, dumps(body).replaceAll('{"$x":1,"$y":2,"$z":3}', '{"$x":1.0,"$y":2.0,"$z":3.0}')]);   // Python writes 1.0
  }
  return synth.container(secs);
}

// The save b with its ScriptVehicleTracking lists set as a test needs them: the personal-vehicle serials, one impound
// entry and the dc7073fc entry naming a serial, in the shapes the game writes.
export function _retrack(b, { personal = null, impound = null, one = null } = {}) {
  const s = new fl.Save(b);
  const doc = loads(s.text(garage.SEC_TRACK));
  const w = doc[garage.SCRIPT][fl.key(garage.SEC_TRACK)][garage.K_TRACK_WRAP];
  if (personal !== null) w.$0x0e889caa = personal.map((x) => ({ ...w.$0x0e889caa[0], [garage.K_TRACK_SERIAL]: garage._s32(x) }));
  if (impound !== null) {
    w.$0x464def97 = [{ $0x044dcf59: 5, $0x8d510c64: 7, $0xe84872f9: true, $0xfb5833a9: { $data: '0x00000000deadbeef' },
      [garage.K_TRACK_SERIAL]: garage._s32(impound), $0xfd11e25e: 1 }];
  }
  if (one !== null) w.$0xdc7073fc = [{ $0x285cceca: 3, [garage.K_TRACK_SERIAL]: garage._s32(one) }];
  return synth.container(s.ents.map((e, i) => [e[0], e[0] === garage.SEC_TRACK ? dumps(doc) : s.secs[i]]));
}

// ---------------------------------------------------------------- test_garage_tracker.py
export const SCRIPT = '$0x24d043f2', DATA = '$0x45a134ec';
export const script_section = (sec, inner) => dumps({ [SCRIPT]: { [fl.key(sec)]: { [DATA]: inner } } });

// A small save with the four sections the tracker edit reads, and one more it must leave alone. ao=null: no
// showroomcontact entry yet. bools: the ScriptContentPersistent list as [[hash text, value]].
export function make({ task_done = false, unlock = [0, 0], ao = 61, bools = null, other = '{"x":1}' } = {}) {
  const recs = [{ $0xea0ddfb4: { $data: '0x80c53aad' }, $0x56a4ee91: 1 }];
  if (task_done) recs.push({ $0xea0ddfb4: { $data: '0xe3d0f7e5' }, $0x56a4ee91: 2 });
  const ids = [0x11111111, 0x74113c00, 0x22222222, 0x143011d4];
  const states = [15, unlock[0], 3, unlock[1]];
  const unl = synth.code_section(gt.SEC_UNLOCK, { [fl.key('UnlockItemHashArray')]: { $content: 'int_array', $data: ids },
    [fl.key('UnlockItemPackedDataArray')]: { $content: 'char_array', $data: states } });
  const entries = [{ $0xe30a73b2: { $data: '0x829a9fec' }, $0x4b621302: 15, $0xaf496451: 0, $0xb9f874c4: 0 }];
  if (ao !== null) entries.push({ $0xe30a73b2: { $data: '0x7915dfdf' }, $0x4b621302: ao, $0xaf496451: 0, $0xb9f874c4: 7 });
  const bl = bools === null ? [['0x68ff6a35', true], ['0xc5abdb83', false]] : bools;
  return synth.container([
    [0x5299e475, script_section(0x5299e475, { $0x7ed0c5af: recs })],
    [gt.SEC_UNLOCK, unl],
    [gt.SEC_AO, script_section(gt.SEC_AO, { $0xf0bdb803: entries })],
    [gt.SEC_SCP, script_section(gt.SEC_SCP, { $0x7e28a2a9: bl.map(([h, v]) => ({ $0x6098a50e: { $data: h }, $0xf4e53011: v })) })],
    [0x12345678, other]]);
}

// ---------------------------------------------------------------- test_vehicles_all_discovered.py
const ST = 'story000';
export function veh_save(base = 0, pages = {}, counters = null) {
  const arr = (v) => (v.length ? { $content: 'int_array', $data: [...v] } : { $content: 'int_array' });
  const lists = [0, 1, 2, 3, 4, 5, 6].map((t) => ({ [CP.K_TYPE]: t, [CP.K_NAMES]: arr([]), [CP.K_FLAGS]: arr([]) }));
  const rows = [['int32', 'studied', 'animals', ST, 0], ['int32', 'studied', CP.C_ANIMALS2, ST, 0],
    ['int32', 'studied', 'weapons', ST, 0], ['int32', 'studied', CP.C_STANDARD, ST, 0],
    ['int32', 'studied', 'vehicles', ST, base], ['int32', 'studied', CP.C_BASE, ST, base],
    ['float', 'totalprogressmade', 'animalsdiscovered', ST, 0.0],
    ['float', 'totalprogressmade', 'vehiclesdiscovered', ST, fl.pct32(base, 200)],
    ['float', 'totalprogressmade', 'weaponsdiscovered', ST, 0.0], ['float', 'totalprogressmade', 0, ST, 0.0]];
  for (const q of counters === null ? V.CAPS.keys() : counters) rows.push(['int32', 'studied', q, ST, pages[q] ?? 0]);
  return synth.container([[CP.SEC, synth.code_section(CP.SEC, { [CP.K_LIST]: lists })],
    [fl.STATS, synth.stats_section(rows)], [0x3000010d, synth.empty_challenges()]]);
}

// ---------------------------------------------------------------- small helpers the ports share
// assert.throws matcher for a FeatureError/SaveError code (and detail when given)
export const code = (c, detail) => (e) => {
  if (e?.code !== c && e?.message !== c) throw new Error(`expected ${c}, got ${e?.code ?? e?.message}: ${e?.stack}`);
  if (detail !== undefined && e.detail !== detail) throw new Error(`expected detail ${detail}, got ${e.detail}`);
  return true;
};
// the error a function throws (or null)
export function raises(fn) {
  try { fn(); } catch (e) { return e; }
  return null;
}
// the view of a save's inventory
export const view = (b) => garage._view(new fl.Save(b).text(money.SEC_INV));
// the Vehicles section's records
export const recs = (b) => fl.payload(new fl.Save(b).text(garage.SEC_VEH), garage.SEC_VEH)[garage.K_RECORDS];
// a record's raw bytes
export const rawOf = (rec) => Buffer.from(rec[garage.K_REC_BYTES].$data);
