// In place of NotHGM/save-garage tests/test_rd3_money_153.py, which checks Save Garage's own page (ui/app.js and its 12
// languages): Savit's Money area (public/edit.js) keeps every control Save Garage's money panel has, marks the
// experimental ones, and wires each to its handler. Static checks on the page's source; no browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const JS = fs.readFileSync(new URL('../../public/edit.js', import.meta.url), 'utf8');
const between = (a, b) => { const i = JS.indexOf(a); assert.ok(i >= 0, a); return JS.slice(i, JS.indexOf(b, i)); };
const MONEY = between('// ---- Money ----', '// ---- areas still to be laid out');

test('Money page: every control of Save Garage\'s money panel is there', () => {
  for (const hook of ['data-money-act="unstick"', 'data-money-act="unstack"', 'data-money-act="repair"', 'data-money-act="undo"',
    'data-money-act="add"', 'data-money-act="max"', 'data-money-stacks=', 'data-money="']) assert.ok(MONEY.includes(hook), hook);
  for (const v of ['100000', '1000000']) assert.ok(MONEY.includes(v), `+$${v}`);
  for (const name of ['Checking account', 'BuckMe pending', 'Family Savings', 'Safehouse stash']) assert.ok(MONEY.includes(`'${name}'`), name);
  for (const t of ['standard', 'silver', 'gold', "black: 'Premium'"]) assert.ok(MONEY.includes(t), t);
});

test('Money page: the experimental ones are marked', () => {
  const more = between('const more = ', '</details>`');
  assert.ok(more.includes('expPill()'), '"Allow more" is marked experimental');
  const repair = between('data-money-act="repair"', '\n');
  assert.ok(repair.includes('expPill('), 'the BuckMe limit fix is marked');
  assert.ok(MONEY.includes('exp: Boolean(it.experimental || stacks || repair)'), 'the queue marks stacks and repairs experimental');
});

test('Money page: a problem says what is wrong and how to fix it, in Save Garage\'s order', () => {
  const p = between('function moneyProblem(it)', '\nfunction moneyHelp');
  const at = (s) => { const i = p.indexOf(s); assert.ok(i >= 0, s); return i; };
  assert.ok(at('it.stuck > 0') < at('it.value > it.max') && at('it.value > it.max') < at('it.foreignBoxes > 0'));
  for (const s of ["can't be spent", 'above the safe maximum', 'BuckMe shows a limit']) assert.ok(p.includes(s), s);
});

test('Money page: the handlers are wired', () => {
  assert.ok(JS.includes('if (d.moneyAct) return onMoneyAct(t);'));
  assert.ok(JS.includes('if (el.dataset.money) return onMoney(el);'));
  assert.ok(JS.includes('if (el.dataset.moneyStacks) return onMoneyStacks(el);'));
  for (const c of ["'max'", "'add'", "'unstick'", "'unstack'", "'repair'", "'undo'"]) assert.ok(between('function onMoneyAct', '\n}\n').includes(`case ${c}`), c);
});
