// node test/money.mjs: money edits on small synthetic saves (no game files needed). Checking, Family Savings, the
// stats and ledgers that mirror them, two characters with the same cash, and the refusals. Modelled on NotHGM/save-garage
// tests/test_money_*.py; nothing here comes from a real save.
import { hashName } from '../lib/codec.mjs';
import * as J from '../lib/jsav.mjs';
import { applyEdits } from '../lib/model.mjs';
import * as M from '../lib/money.mjs';

let fails = 0; const ok = (c, w) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${w}`); if (!c) fails++; };
const throws = (f, w) => { let t = false; try { f(); } catch { t = true; } ok(t, w); };
const H = (s) => hashName(s) >>> 0;
const col = (kind, vals) => ({ $content: kind, $data: vals });
const BOX_SLOT = H('slotid_currency_cash_container'), BANKS = H('slotid_banks'), CASH = H('currency_cash');
const CHECK15 = [0x26457c8e, 0x006854cf], CHECK85 = [0x33894998, 0x81cc2559], SAV5 = [0xcfefdcf1, H('slotid_currency_cash_5000')];

// One inventory from rows [guid, parentIndex, item, slot, qty] and its ParentGuids.
function inventory(id, rows, parents) {
  return { '$0x3e226822': { $data: `0x${id.toString(16)}` }, '$0xfc8f2620': {
    '$0xb4bfeab1': col('int64_array', rows.map((r) => r[0])), '$0xc5730137': col('int_array', rows.map((r) => r[1])),
    '$0xbe8e255c': col('int_array', rows.map((r) => r[2])), '$0x12ae4287': col('int_array', rows.map((r) => r[3])),
    '$0xe3fead7a': col('int64_array', rows.map((r) => r[4])), '$0x63b44f39': rows.map(() => false) },
  '$0xabb1e011': col('int_array', rows.map((_, k) => (k << 4) | 1)), '$0xd558e4da': col('int64_array', parents) };
}
// Lucia: wallet cash, checking boxes [[box, slot, qty|null]], savings boxes; Jason: wallet cash only.
function save({ lucia = 5000, jason = 5000, checking = null, savings = null, stats = [], ledger = {} }) {
  const rows = [[100, 0, H('sp_player'), H('slotid_none'), 1]], parents = [100];
  let g = 300;
  const account = (root, boxes) => {   // the account under the player root, its boxes under it, money under each box
    const rg = g++; rows.push([rg, 0, H(root), BANKS, 1]); parents.push(rg); const rootIdx = parents.length - 1;
    for (const [box, slot, qty] of boxes) {
      const bg = g++; rows.push([bg, rootIdx, box, BOX_SLOT, 1]);
      if (qty !== null) { parents.push(bg); rows.push([g++, parents.length - 1, CASH, slot, qty]); }
    }
  };
  if (checking) account('bank_checking', checking);
  if (savings) account('bank_savings', savings);
  rows.push([g++, 0, CASH, M.CASH_SLOT, lucia]);
  const invs = [inventory(0xc0000002, rows, parents), inventory(0xc0000003, [[100, 0, H('sp_player'), H('slotid_none'), 1], [900, 0, CASH, M.CASH_SLOT, jason]], [100])];
  const inv = JSON.stringify({ '$0x7a47cb05': { '$0xd3f59a5e': { '$0x789bdd41': invs } } });
  const st = JSON.stringify({ '$0x7a47cb05': { '$0x0635cbd9': { '$0x97232209': { '$0x92f37a48': col('int_array', stats.map((s) => s[0])),
    '$0x4d20ff5b': col('int_array', stats.map(() => 0)), '$0x46be9d78': col('int_array', stats.map((s) => s[1])), '$0x450ce2f0': col('int64_array', stats.map((s) => s[2])) } } } });
  const entry = (e) => ({ '$0x9d8e7980': e[0], '$0x6d0bd92f': e[1], '$0xf0e40798': { $data: '0x00000000' }, '$0xa662d8be': e[2], '$0x818f6f6d': e[3] });
  const led = JSON.stringify({ '$0x24d043f2': { '$0x6296c122': { '$0x45a134ec': { '$0x92a8e532': [], '$0x1e1e8a08': (ledger.checking || []).map(entry), '$0xf4a14422': (ledger.savings || []).map(entry) } } } });
  return container([[M.SEC_INV, inv], [M.SEC_STAT, st], [M.SEC_LEDGER, led]]);
}
function container(secs) {   // JSAV: header, a 20-byte entry per section, the texts, zero padding to 16 bytes
  const head = Buffer.alloc(16 + 20 * secs.length); head.write('JSAV', 0, 'latin1'); head.writeUInt32LE(3, 4); head.writeUInt32LE(secs.length, 8);
  const parts = [head]; let off = head.length;
  secs.forEach(([id, text], i) => { const b = Buffer.from(text, 'latin1'); head.writeUInt32LE(id >>> 0, 16 + 20 * i); head.writeUInt32LE(1, 20 + 20 * i); head.writeUInt32LE(off, 28 + 20 * i); head.writeUInt32LE(b.length, 32 + 20 * i); parts.push(b); off += b.length; });
  parts.push(Buffer.alloc(4 + ((16 - ((off + 4) % 16)) % 16)));
  return Buffer.concat(parts);
}
const text = (j) => (id) => { try { return J.section(j, J.indexOf(j, id)).toString('latin1'); } catch { return null; } };
const scan = (j) => M.scan(text(j));
const item = (j, kind, who) => scan(j).items.find((x) => x.kind === kind && (!who || x.character === who));
const stat = (j, base, owner) => { const s = scan(j).stats; const i = s.ids.findIndex((b, k) => b === base && s.owners[k] === owner); return i < 0 ? undefined : s.vals[i]; };
const ledgerLast = (j, key) => J.sectionJson(j, M.SEC_LEDGER)['$0x45a134ec'][key].at(-1);
const B = { cash: 265, bank: 262, both: 274, sav: 275 };

// ---- checking: own boxes only, stats 262 / 274 and the newest ledger entry move with it ----
{
  const j = save({ checking: [[...CHECK15, 15000], [...CHECK85, 30000]], stats: [[B.bank, 1, 45000], [B.cash, 1, 5000], [B.both, 1, 50000]],
    ledger: { checking: [[1, 0xc0000002, 45000, 45000]] } });
  const it = item(j, 'bank');
  ok(it && it.value === 45000 && it.max === 100000 && it.tier === 'silver', `checking reads 45,000 of 100,000, tier ${it?.tier}`);
  const r = applyEdits(j, [{ type: 'bank', amount: 100000 }]);
  ok(item(r.jsav, 'bank').value === 100000, 'checking 45,000 -> 100,000');
  ok(stat(r.jsav, B.bank, 1) === 100000 && stat(r.jsav, B.both, 1) === 105000 && stat(r.jsav, B.cash, 1) === 5000, 'stats: 262 = 100,000, 274 = 105,000, cash kept');
  const l = ledgerLast(r.jsav, '$0x1e1e8a08');
  ok(l['$0x818f6f6d'] === 100000 && l['$0xa662d8be'] === 100000, 'ledger: newest entry ends at 100,000');
  throws(() => applyEdits(j, [{ type: 'bank', amount: 100001 }]), 'refuses checking past its own boxes');
  const low = applyEdits(j, [{ type: 'bank', amount: 10000 }]);
  ok(item(low.jsav, 'bank').value === 10000 && stat(low.jsav, B.bank, 1) === 10000 && stat(low.jsav, B.both, 1) === 15000, 'lowered to 10,000: boxes and stats follow');
  const both = applyEdits(j, [{ type: 'cash', character: 'lucia', amount: 6000 }, { type: 'bank', amount: 12000 }]);
  ok(stat(both.jsav, B.bank, 1) === 12000 && stat(both.jsav, B.cash, 1) === 6000 && stat(both.jsav, B.both, 1) === 18000, 'cash and checking in one edit: 274 = 262 + cash');
}
// ---- checking with its own boxes but no money yet (experimental): rows are added, in the game's order ----
{
  const j = save({ checking: [[...CHECK15, null], [...CHECK85, null]], stats: [[B.bank, 1, 0], [B.both, 1, 5000], [B.cash, 1, 5000]] });
  const it = item(j, 'bank');
  ok(it && it.empty && it.experimental && it.max === 100000, 'empty checking is offered (experimental)');
  const r = applyEdits(j, [{ type: 'bank', amount: 20000 }]), rows = r.jsav.length;
  ok(item(r.jsav, 'bank').value === 20000 && stat(r.jsav, B.bank, 1) === 20000 && stat(r.jsav, B.both, 1) === 25000, 'filled with 20,000: 15,000 + 5,000, stats follow');
  ok(rows > j.length, 'money rows added');
}
// ---- Family Savings: boxes it lacks are added; stat 275 and the newest savings entry follow ----
{
  const j = save({ savings: [[...SAV5, 1000]], stats: [[B.sav, 1, 1000]], ledger: { savings: [[2, 0xc0000002, 1000, 1000]] } });
  const it = item(j, 'savings');
  ok(it && it.value === 1000 && it.max === 2000000, 'savings reads 1,000 of 2,000,000');
  const r = applyEdits(j, [{ type: 'savings', amount: 150000 }]);
  ok(item(r.jsav, 'savings').value === 150000 && stat(r.jsav, B.sav, 1) === 150000, 'savings 1,000 -> 150,000, stat 275 follows');
  const l = ledgerLast(r.jsav, '$0xf4a14422');
  ok(l['$0x818f6f6d'] === 150000 && l['$0xa662d8be'] === 150000, 'savings ledger ends at 150,000');
  const inv = J.sectionJson(r.jsav, M.SEC_INV)['$0x789bdd41'][0], m = inv['$0xfc8f2620'];
  const n = m['$0xb4bfeab1'].$data.length;
  ok(['$0xc5730137', '$0xbe8e255c', '$0x12ae4287', '$0xe3fead7a'].every((k) => m[k].$data.length === n) && m['$0x63b44f39'].length === n && inv['$0xabb1e011'].$data.length === n,
    `parallel lists and Items stay in step (${n} rows)`);
  ok(new Set(m['$0xb4bfeab1'].$data.map(String)).size === n, 'every row id is unique');
}
// ---- two characters with the same cash: only the edited one's stats move ----
{
  const j = save({ lucia: 5000, jason: 5000, stats: [[B.bank, 1, 10000], [B.cash, 1, 5000], [B.both, 1, 15000], [B.bank, 2, 20000], [B.cash, 2, 5000], [B.both, 2, 25000]] });
  const r = applyEdits(j, [{ type: 'cash', character: 'lucia', amount: 12345 }]);
  ok(stat(r.jsav, B.cash, 1) === 12345 && stat(r.jsav, B.both, 1) === 22345 && stat(r.jsav, B.cash, 2) === 5000 && stat(r.jsav, B.both, 2) === 25000, 'Lucia 12,345; Jason as he was');
  ok(item(r.jsav, 'cash', 'jason').value === 5000, "Jason's wallet untouched");
}
// ---- a cash stat behind the wallet: the wallet changes, the stats stay as the game left them ----
{
  const j = save({ lucia: 17250, stats: [[B.bank, 1, 49135], [B.cash, 1, 7250], [B.both, 1, 56385]] });
  const r = applyEdits(j, [{ type: 'cash', character: 'lucia', amount: 20000 }]);
  ok(item(r.jsav, 'cash', 'lucia').value === 20000 && stat(r.jsav, B.cash, 1) === 7250 && stat(r.jsav, B.both, 1) === 56385, 'wallet 20,000, stats untouched');
}
throws(() => applyEdits(save({}), [{ type: 'cash', character: 'lucia', amount: 20001 }]), 'refuses a wallet past 20,000');
throws(() => applyEdits(save({}), [{ type: 'savings', amount: 10 }]), 'refuses savings in a save without the account');

console.log(fails ? `\n${fails} FAILED` : '\nall passed'); process.exit(fails ? 1 : 0);
