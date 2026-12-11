// SaVIt's money edits through the editor (lib/sg/apply.mjs moneyApply over lib/money.mjs): what the review shows.
// On real saves, read only and in memory: nothing is written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../../lib/sg/apply.mjs';
import { realSaves, hasRealSaves } from './real.mjs';

const realSkip = !hasRealSaves() && 'no real saves on this computer';

test('SavitMoney_ExperimentalPerItem', { skip: realSkip }, async (t) => {
  // a wallet the game emptied is experimental, the other character's isn't: each review line says which it is
  const save = await (async () => {
    for (const r of realSaves()) {
      const items = (await A.read(r.jsav, ['money'])).money.items.filter((x) => x.kind === 'cash');
      if (items.some((x) => x.experimental) && items.some((x) => !x.experimental)) return { r, items };
    }
    return null;
  })();
  if (!save) return t.skip('needs a real save with one wallet the game emptied and one it kept');
  const exp = save.items.find((x) => x.experimental), plain = save.items.find((x) => !x.experimental);
  const to = (x) => (x.value === 1234 ? 4321 : 1234);
  const [, log] = await A.apply(save.r.jsav, { money: [{ kind: 'cash', character: plain.character, to: to(plain) }, { kind: 'cash', character: exp.character, to: to(exp) }] });
  const line = (who) => log.find((x) => x.what === 'money' && x.label.toLowerCase().startsWith(who));
  assert.ok(line(plain.character), `a line for ${plain.character}'s wallet`);
  assert.ok(line(exp.character), `a line for ${exp.character}'s wallet`);
  assert.equal(line(plain.character).experimental, undefined, `${plain.character}'s wallet is not experimental`);
  assert.equal(line(exp.character).experimental, true, `${exp.character}'s emptied wallet is`);
  assert.equal(line(plain.character).to, '$' + to(plain).toLocaleString('en-US'));
});
