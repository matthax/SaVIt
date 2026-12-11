/* The Fix area of the Edit tab: repairs for a save another tool damaged, or a story the game got stuck on. Each is offered
   only when the save shows the sign it repairs, and each is checked again after writing.
   - Inventory repair (invrepair.mjs, edits.fixInventory {characters}): rows written twice, item list entries listed
     twice, rows whose container is gone. Anything else is only named: repairing it would mean guessing.
   - Lucia's look after a story hairstyle (lookrepair.mjs, edits.storyHair.lucia.repair): stray piercings left in her
     looks and outfits, and a story style left in another state.
   - Story fixes (storyfixes.mjs, edits.completion.storyFixes {key: true}): Raul won't call Lucia (Chapter 4). */
'use strict';
(() => {
  const WHO = ['lucia', 'jason'];
  const FI_PROBLEMS = [['duplicate_rows', 'Rows written twice, exactly alike'], ['items_listed_twice', 'Item list entries listed twice'],
    ['guid_twice', 'Rows that differ but share one ID'], ['parents_twice', 'IDs listed twice in the parent list'],
    ['items_missing', 'Rows the item list doesn’t list'], ['items_unknown', 'Item list entries with no row'],
    ['parent_dangling', 'Rows whose container is missing'], ['parent_unused', 'Parent list entries with nothing under them']];
  const LR_WHY = { items_layout: 'Her wardrobe can’t be read, so what she wears isn’t known.', look_layout: 'One of her looks isn’t written the way the game writes it.',
    hair_layout: 'Her looks can’t be read.' };
  const SF_HELP = { raulCall: 'Chapter 4, Raul’s Plan: after Heavy Lifting the story list says “Raul will call Lucia”, and the call never comes. Calling Raul goes to voicemail and the Meet Raul marker for Making Gainz never appears.' };
  const SF_STATE = { stuck: 'This save is stuck here: the story step that makes Raul call is marked finished, but Making Gainz hasn’t started.',
    armed: 'Not stuck: the step that makes Raul call is waiting to fire. Play as Lucia for a few minutes.',
    done: 'Not stuck: Raul has already called in this save.',
    not_reached: 'This save hasn’t reached this point of the story yet.',
    no_sign: 'This save doesn’t show the known sign of this bug, so the fix isn’t offered. The call may still come: play as Lucia for a few minutes.',
    unknown: 'This save can’t tell yet.' };
  const SF_WHAT = { raulCall: 'What it changes: one story-flow step (0x377F9929) moves from the finished list back to the active list, with an activation count of 1 and no results triggered. Nothing else in the save changes: no mission, money, fee, contact or timer.' };
  const SF_AFTER = { raulCall: 'After loading the save, switch to Lucia and walk around for 2 to 3 minutes. Raul should call, then Lucia calls Jason and the Meet Raul marker appears.' };
  const n = (x) => Number(x).toLocaleString();

  // ---- inventory repair
  function fiHow(c) {
    return [c?.rows || c?.items ? 'The first of each is kept and only the exact copies another tool wrote are taken out.' : '',
      c?.orphans ? 'Rows left behind by a container that is gone, such as the parts of a car another tool took out, are taken out.' : '',
      c?.reparented ? 'Rows whose container is still in the save are put back under it, where the game keeps them.' : ''].filter(Boolean).join(' ');
  }
  function inventory(F) {
    const rows = WHO.map((w) => {
      const c = F.characters.find((x) => x.key === w);
      if (!c) return '';
      const list = FI_PROBLEMS.filter(([k]) => c.problems?.[k]).map(([k, t]) => `<li>${esc(t)}: ${n(c.problems[k])}</li>`).join('');
      let body;
      if (c.state === 'ok') body = '<p class="muted">Nothing to repair: the inventory keeps every rule the game keeps.</p>';
      else if (c.state === 'layout') body = K.note('This inventory can’t be read, so it is left as it is.');
      else if (c.state === 'damaged') body = `<ul class="fx-list">${list}</ul>${K.note('These can’t be repaired safely: each needs a guess about what the tool that wrote them meant. Restore a backup from before that edit if you have one; Savit keeps every version in the Timeline.', 'warn')}`;
      else body = `<ul class="fx-list">${list}</ul>${K.check({ key: `fx:inv:${w}`, area: 'fix', exp: true, label: `Repair ${chars[w]}’s inventory`,
        hint: `${fiHow(c.changes)} The result is checked against every rule before it is written.`,
        put: () => ({ push: ['fixInventory', 'characters'], value: w }), text: `Repair ${chars[w]}’s inventory` })}`;
      return `<div class="fx-who"><h4 class="wp-h">${esc(chars[w])}</h4>${body}</div>`;
    }).join('');
    const any = F.characters.some((c) => c.state === 'repairable' || c.state === 'damaged');
    return K.panel('Inventory repair', any ? 'A problem was found' : 'No problem found', `<p class="faint">Another tool can leave an inventory the game refuses to show, which closes the wardrobe, weapons or gear for that character. Duplicate rows and rows left behind by a removed container are repaired; anything else is only named.</p>${rows}`, { exp: true });
  }

  // ---- Lucia's look after a story hairstyle
  function look(X) {
    const tested = '<span class="pill ok" title="Tested in the game">Tested</span>';
    if (X.problem) return K.panel('Lucia’s look after a story hairstyle', 'Not offered', `${K.note(esc(`Not offered for this save. ${LR_WHY[X.problem] || ''}`.trim()))}${X.detail ? `<p class="faint">${esc(`${X.problem}: ${X.detail}`)}</p>` : ''}`);
    const list = X.lucia || [];
    const intro = '<p class="faint">Takes out the piercings left in her looks and outfits that she isn’t wearing, which the game’s wardrobe can’t always take off (a hair change, or an outfit she wears, can bring one back), and puts a story hairstyle left in another state back to how it’s normally worn.</p>';
    if (!list.length) return K.panel('Lucia’s look after a story hairstyle', 'Nothing to fix', `${intro}<p class="muted">No piercing she isn’t wearing is left in her looks or outfits. ${tested}</p>`);
    const where = (x) => (x.action === 'base' ? 'back to how it’s normally worn' : x.where !== 'outfit' ? 'taken out of a look' : x.worn ? 'taken out of the outfit she has on' : 'taken out of an outfit');
    const rows = list.map((x) => `<li><b>${esc(x.name || (x.action === 'base' ? `Hairstyle ${x.kit}` : `Piercing ${x.kit}`))}</b>: ${where(x)} <small class="faint">record ${esc(x.record)}, kit ${esc(x.kit)}</small></li>`).join('');
    const inOutfit = list.some((x) => x.where === 'outfit');
    return K.panel('Lucia’s look after a story hairstyle', `${n(list.length)} ${list.length === 1 ? 'piece' : 'pieces'} to fix`, `${intro}
      ${inOutfit ? K.note('Some are in her outfits, which put them back on her each time the game loads a save with that outfit on. Taking them out of an outfit isn’t tested in the game yet.', 'warn') : ''}
      <ul class="fx-list">${rows}</ul>
      ${K.check({ key: 'fx:look', area: 'fix', exp: inOutfit, label: `Fix ${list.length === 1 ? 'this piece' : `these ${n(list.length)} pieces`}`, hint: inOutfit ? '' : `Tested in the game on a save from Credit Check. ${tested}`,
        put: () => ({ merge: ['storyHair', 'lucia'], value: { repair: true } }), text: `Fix Lucia’s look after a story hairstyle (${n(list.length)})` })}`);
  }

  // ---- story fixes
  function story(C) {
    if (C.problem) return K.panel('Story fixes', '', K.note('The story flow in this save isn’t laid out the way the game writes it, so no fix is offered.'));
    const cards = (C.fixes || []).map((f) => {
      const can = !!f.canFix;
      let body = `<p class="${can ? '' : 'muted'}">${esc(SF_STATE[f.state] || SF_STATE.unknown)}</p>`;
      if (can) {
        body += (f.photoShoot === false ? K.note('Photo/Shoot isn’t done in this save yet. Guides say Raul calls after it and after Abe’s fee is paid, so finish those first if you can.') : '')
          + K.check({ key: `fx:sf:${f.key}`, area: 'fix', exp: true, label: 'Fix this', hint: esc(SF_AFTER[f.key] || ''),
            put: () => ({ set: ['completion', 'storyFixes', f.key], value: true }), text: `Story fix: ${f.name}` })
          + (SF_WHAT[f.key] ? `<details class="fx-more"><summary>What it changes</summary><p class="faint">${esc(SF_WHAT[f.key])}</p></details>` : '');
      }
      return `<div class="fx-fix" data-state="${esc(f.state)}"><h4 class="wp-h">${esc(f.name)}${SF_HELP[f.key] ? tip(esc(SF_HELP[f.key]), `About ${f.name}`) : ''}</h4>${body}</div>`;
    }).join('');
    const any = (C.fixes || []).some((f) => f.canFix);
    return K.panel('Story fixes', any ? 'A fix is offered for this save' : 'No fix needed for this save', `<p class="faint">Repairs a known story softlock. A fix is only offered when this save shows the sign of that bug. Reported working in the game by players; the fix was shared on r/RockstarSupport.</p>${cards}`, { exp: true });
  }

  function render(r) {
    return `<p class="faint fx-intro">Repairs for a save another tool damaged, or a story the game got stuck on.${tip('Each is offered only when the save shows the sign it repairs, and each result is checked before it is written. Undo restores the version from before.')}</p>
      ${K.part(r, 'fixInventory', 'Inventory repair', inventory)}${K.part(r, 'lookRepair', 'Lucia’s look after a story hairstyle', look)}${K.part(r, 'storyFixes', 'Story fixes', story)}`;
  }

  edArea({ id: 'fix', name: 'Fix', parts: ['fixInventory', 'lookRepair', 'storyFixes'], render });
})();
