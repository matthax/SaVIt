// Port of NotHGM/save-garage tests/test_officer_xxx.py (GPL-3.0, with the additional terms in NOTICE): 1.51.0, Officer
// XXX is consistent everywhere. 1.48.0 took Lucia's out (outfits.RETIRED) and kept Jason's. Left out: the docs/API.md
// check (save-garage's own docs; Savit's docs are its own).
import test from 'node:test';
import assert from 'node:assert/strict';
import { data } from '../../lib/sg/data.mjs';
import * as T from './wardrobesynth.mjs';

const L = await T.load('outfits', 'items');
const run = (name, fn, todo = L.todo) => test(name, { todo: todo || false }, (t) => (todo ? undefined : fn(L.mods, t)));

run('Jason keeps it, Lucia does not', ({ outfits: O }) => {
  const officer = data('outfitdata').OUTFITS.filter((o) => o.name === 'Officer XXX');
  assert.deepEqual(officer.map((o) => [o.id, o.who]), [['j-9c0b9d3b', 'jason']]);
  assert.deepEqual(O.RETIRED, { 'l-ca6379ea': ['lucia', 'Officer XXX'] });
  assert.ok(!('l-ca6379ea' in O.BY_ID));
});
