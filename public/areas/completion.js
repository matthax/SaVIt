/* The Completion area of the Edit tab: the game's 100% checklist (lib/sg/checklist.mjs) line by line, each line ticked
   to queue the edit that completes it (Save Garage's LINE_PICK), then the parts with finer picks: map discoveries,
   gyms, challenges, cheats, awards, heist prep and the trophies. Edits go under edits.completion.<part>; the 100%
   figure is worked out again after them. A dry run with preview shows what the checklist would read. */
'use strict';
(() => {
  // the checklist's lines in plain groups (Save Garage's CP3_CATS)
  const CATS = [
    ['story', 'Story and side tasks', ['story', 'optionaltasks', 'gangs']],
    ['crime', 'Robberies and fencing', ['bankjobs', 'paydayloans', 'smashngrabs', 'stickups', 'vaults', 'narcotics', 'jewelry', 'markedbills', 'vehiclesfenced']],
    ['collect', 'Collectibles', ['cardsets', 'magazines', 'styles', 'kenton', 'waink', 'underwater', 'flamingos_or_playlists_1', 'flamingos_or_playlists_2']],
    ['acts', 'Activities', ['meditation', 'races', 'racechallenges', 'shootingranges', 'videogames', 'pool', 'minigolf', 'hoops', 'drones', 'stunts', 'challenges', 'bret']],
    ['disc', 'Discovery', ['vehicles', 'weapons', 'animals']]];
  // how each line is completed: [kind, part, line key] (Save Garage's LINE_PICK)
  const LINE_PICK = {
    bankjobs: ['rob', 'robberies', 'bankjobs'], paydayloans: ['rob', 'robberies', 'paydayloans'], smashngrabs: ['rob', 'robberies', 'smashngrabs'],
    stickups: ['rob', 'robberies', 'stickups'], vaults: ['rob', 'robberies', 'vaults'], narcotics: ['rob', 'fencing', 'narcotics'],
    jewelry: ['rob', 'fencing', 'jewelry'], markedbills: ['rob', 'fencing', 'markedbills'], vehiclesfenced: ['rob', 'fencing', 'vehicles'],
    cardsets: ['coll', 'cards'], magazines: ['coll', 'magazines'], styles: ['coll', 'watches'],
    meditation: ['feat', 'activities'], hoops: ['feat', 'hoops'], vehicles: ['feat', 'vehicles'], challenges: ['feat', 'challenges'],
    animals: ['comp', 'animals'], weapons: ['comp', 'weapons'], stunts: ['stunts'],
    races: ['act', 'races'], racechallenges: ['act', 'racechallenges'], shootingranges: ['act', 'shootingranges'], videogames: ['act', 'videogames'],
    pool: ['act', 'pool'], minigolf: ['act', 'minigolf'], drones: ['act', 'drones'], bret: ['act', 'bret'],
    waink: ['coll', 'scantargets'], underwater: ['coll', 'scantargets'], kenton: ['coll', 'kenton'],
    flamingos_or_playlists_1: ['coll', 'flamingoplaylists'], flamingos_or_playlists_2: ['coll', 'flamingoplaylists'],
    optionaltasks: ['cnt', 'tasks'], gangs: ['cnt', 'gangs']};
  const LINE_WHY = { story: 'Play the missions: a save has no way to pass them.' };
  const EXP_LINES = new Set(['bret', 'waink', 'underwater', 'kenton', 'flamingos_or_playlists_1', 'flamingos_or_playlists_2', 'optionaltasks', 'gangs']);
  const TESTED_LINES = new Set(['bankjobs', 'paydayloans', 'smashngrabs', 'stickups', 'vaults', 'narcotics', 'jewelry', 'markedbills', 'vehiclesfenced',
    'cardsets', 'magazines', 'meditation', 'styles', 'races', 'racechallenges', 'shootingranges', 'videogames', 'pool', 'minigolf', 'hoops', 'drones',
    'stunts', 'challenges', 'bret', 'vehicles', 'weapons', 'animals']);
  const WORDS = { waink: 'WAiNK', kenton: 'Kenton', "bret's": "Bret's", vc: 'VC', "'n'": "'n'" };
  const pretty = (s) => String(s || '').toLowerCase().split(' ').map((w, i) => WORDS[w] || (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(' ');
  const full = (l) => !!(l && (l.done || (l.percent ?? 0) >= 100));
  const num = (v) => Number(v || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const C = { r: null, preview: null, busy: false };

  // ---- what completes one line: {key, val, ops, exp, label} or {why}
  function plan(l) {
    const R = C.r, p = LINE_PICK[l.key];
    if (!p) return { why: LINE_WHY[l.key] || "Play it in the game: the save holds nothing to set." };
    const exp = EXP_LINES.has(l.key) || !TESTED_LINES.has(l.key), label = `100% checklist: ${pretty(l.label)}`;
    const ok = (part) => R[part] && !bad(R[part]);
    const [kind, a, b] = p;
    if (kind === 'rob') return ok(a) ? { key: `cp:line:${l.key}`, exp, label, ops: [{ push: ['completion', a, 'lines'], value: b }, { merge: ['completion', a], value: a === 'robberies' ? { vaults: 'large' } : { character: 'lucia' } }] } : { why: partWhy(a) };
    if (kind === 'act') {
      const L = ok('activities2') && R.activities2.lines.find((x) => x.key === a); if (!L) return { why: partWhy('activities2') };
      const raise = (L.belowGold || 0) > 0 && L.counter >= L.of && L.confidence === 'verified';
      const lvl = ['verified', 'tested', 'experimental'].includes(L.confidence) || raise ? 'full' : 'counter';
      const uok = a === 'bret' || (lvl === 'full' && !['verified', 'tested'].includes(L.confidence));
      return { key: `cp:line:${l.key}`, exp: exp || uok, label: `${label}${lvl === 'counter' ? ' (the counter only)' : ''}`,
        ops: [{ push: ['completion', 'activities2', 'lines'], value: a }, { merge: ['completion', 'activities2', 'level'], value: { [a]: lvl } }, ...(uok ? [{ merge: ['completion', 'activities2'], value: { unverified_ok: true } }] : [])] };
    }
    if (kind === 'comp') return ok('compendium') ? { key: `cp:line:${l.key}`, exp, label, ops: { push: ['completion', 'compendium', 'groups'], value: a } } : { why: partWhy('compendium') };
    if (kind === 'stunts') {
      if (!ok('stunts')) return { why: partWhy('stunts') };
      const open = R.stunts.groups.filter((g) => g.done < g.count).map((g) => g.id);
      return { key: 'cp:stunts', exp, label: `${label} (${open.length} stunt types)`, val: true, ops: { set: ['completion', 'stunts'], value: { groups: open } } };
    }
    if (kind === 'feat') {
      if (a === 'activities' && ok('activities')) return { key: 'cp:activities', exp, label, val: R.activities.meditation.spots.filter((s) => !s.done).map((s) => s.id), ops: actOps(null) };
      if (a === 'hoops' && ok('hoops')) return { key: 'cp:hoops', exp, label, val: R.hoops.hoops.filter((h) => !h.scored).map((h) => String(h.n)), ops: hoopOps(null) };
      if (a === 'vehicles' && ok('vehicleCompendium')) return { key: 'cp:vehicles', exp, label, val: true, ops: { set: ['completion', 'vehicles'], value: { count: 'min' } } };
      if (a === 'challenges' && ok('challenges')) return { key: 'cp:challenges', exp, label, val: R.challenges.categories.filter((c) => c.done < c.of).map((c) => c.key), ops: chOps(null) };
      return { why: partWhy(a === 'vehicles' ? 'vehicleCompendium' : a) };
    }
    if (kind === 'cnt' && a === 'tasks') return ok('tasks') ? { key: 'cp:tasks', exp: true, label: `${label}: the counter and percentage only`, val: true, ops: { set: ['completion', 'tasks'], value: { counter_only: true } } } : { why: partWhy('tasks') };
    return { why: kind === 'coll' || a === 'gangs' ? 'Savit hasn’t ported this part of Save Garage yet.' : 'Not offered.' };
  }
  const partWhy = (p) => { const x = C.r?.[p]; return x?.missing ? 'Savit hasn’t ported this part of Save Garage yet.' : x?.error ? `This save’s ${p} couldn’t be read (${x.error}).` : 'Not offered for this save.'; };
  const actOps = (ids) => ({ set: ['completion', 'activities'], value: { spots: ids || 'all', character: 'lucia' } });
  const hoopOps = (ids) => ({ set: ['completion', 'hoops'], value: { hoops: ids ? ids.map(Number) : 'all', scored: true, county_counters: 'update' } });
  const chOps = (ids) => ({ set: ['completion', 'challenges'], value: { categories: ids || 'all' } });

  function tick(l, on) {
    const p = plan(l); if (!p.key) return;
    if (!on) return dequeue(p.key);
    enqueue(p.key, { area: 'completion', exp: p.exp, val: p.val ?? true, label: p.label, edit: p.ops });
  }
  // a line a group's button completes: open, not an experiment, and offered
  const safe = (l) => !full(l) && !EXP_LINES.has(l.key) && !!plan(l).key;
  function pickGroup(keys, on) { for (const l of C.r.completion.lines.filter((x) => keys.includes(x.key))) if (!on || safe(l)) tick(l, on); }
  CTL.set('cp', (el, ev) => {
    const d = el.dataset, lines = C.r?.completion?.lines || [];
    if (ev.type === 'change' && d.line) { tick(lines.find((l) => l.key === d.line), el.checked); return paintArea(); }
    if (ev.type !== 'click') return;
    if (d.group) { const g = CATS.find((c) => c[0] === d.group); pickGroup(g[2], d.on === '1'); return paintArea(); }
    if (d.everything) { pickGroup(lines.map((l) => l.key), true); everythingExtras(); return paintArea(); }
    if (d.preview) return preview();
  });
  // what Complete everything adds beyond the lines (Save Garage's pickEverything): the map's places, every gym, the
  // convenience-store robberies
  function everythingExtras() {
    const R = C.r;
    if (R.discovery && !bad(R.discovery)) { const ids = places(R.discovery).map((c) => c.id); if (ids.length) enqueue('cp:discovery', { area: 'completion', exp: true, val: ids, label: `Map discoveries: ${ids.length} kinds of place`, edit: discOps(ids, R.discovery) }); }
    if (R.gyms && !bad(R.gyms)) { const ids = R.gyms.gyms.filter((g) => !g.owned).map((g) => g.id); if (ids.length) enqueue('completion:gyms', { area: 'completion', val: ids, label: `Gym memberships: ${ids.length} gyms`, edit: { set: ['completion', 'gyms'], value: { gyms: ids } } }); }
    const conv = R.robberies && !bad(R.robberies) && R.robberies.lines.find((l) => l.key === 'convenience');
    if (conv && !full(conv)) enqueue('cp:rob:convenience', { area: 'completion', label: 'Convenience stores robbed', val: true, edit: [{ push: ['completion', 'robberies', 'lines'], value: 'convenience' }, { merge: ['completion', 'robberies'], value: { vaults: 'large' } }] });
  }

  // ---- the preview: the checklist after every queued edit, from a dry run
  async function preview() {
    const slot = S.sel.slot, edits = buildEdits(slot);
    C.busy = true; paintHero();
    try {
      const r = await api('POST', '/api/sg/apply', { slot, edits, sha: slotOf(slot)?.sha, dryRun: true, preview: true });
      C.preview = { sig: JSON.stringify(edits), checklist: r.checklist || null, unchanged: !!r.unchanged };
    } catch (e) { C.preview = { sig: JSON.stringify(edits), err: e.message || String(e) }; }
    C.busy = false; paintHero();
  }

  // ---- the hero: the 100% figure as one bar of the checklist's weighted lines
  function hero() {
    const ck = C.r.completion, lines = ck.lines;
    const pv = C.preview && C.preview.sig === JSON.stringify(buildEdits(S.sel.slot)) ? C.preview : null;
    const after = pv?.checklist ? new Map(pv.checklist.lines.map((l) => [l.key, l])) : null;
    const segs = CATS.flatMap(([, , keys]) => keys).map((k) => lines.find((l) => l.key === k)).filter(Boolean).concat(lines.filter((l) => !CATS.some((c) => c[2].includes(l.key))));
    const bar = segs.map((l) => {
      const pct = Math.min(100, l.percent ?? (l.of ? (l.value / l.of) * 100 : 0)), q = plan(l).key && queued(plan(l).key);
      const to = after ? Math.min(100, after.get(l.key)?.percent ?? pct) : q ? 100 : pct;
      return `<span class="cp-seg${q ? ' q' : ''}${full(l) ? ' full' : ''}" style="flex:${l.weight || 1}" title="${esc(pretty(l.label))}: ${num(pct)}%, worth ${l.weight}% of the total"><i style="width:${pct}%"></i>${to > pct ? `<b style="left:${pct}%;width:${to - pct}%"></b>` : ''}</span>`;
    }).join('');
    const now = ck.overall?.stored ?? 0, then = pv?.checklist?.overall?.stored;
    const queuedN = [...pend().values()].filter((x) => x.area === 'completion').length;
    const pvLine = C.busy ? '<span class="faint">Working it out…</span>'
      : pv?.err ? `<span class="bad-text">${esc(pv.err)}</span>`
      : pv?.checklist ? `<span>After the queued changes: <b class="cp-then">${num(then)}%</b>, ${pv.checklist.complete} of ${pv.checklist.of} lines complete</span>`
      : queuedN ? `<button type="button" class="small" data-ctl="cp" data-preview="1">Work out the new figure</button>` : '';
    return `<section class="panel cp-hero" id="cp-hero">
      <div class="cp-fig"><span class="cp-now">${num(now)}<small>%</small></span><span class="muted">100% completion, ${ck.complete} of ${ck.of} checklist lines done${ck.overall && !ck.overall.consistent ? ', <span class="bad-text">out of step with its lines</span>' : ''}</span></div>
      <div class="cp-spine" role="img" aria-label="The 100% figure as the checklist's lines, each as wide as it counts">${bar}</div>
      <div class="cp-hero-act">${pvLine}<button type="button" data-ctl="cp" data-everything="1">Complete everything Savit can</button></div>
      <p class="faint">Each block is one checklist line, as wide as it counts toward 100% (the story is half). Complete everything leaves out the experiments, which you can tick one by one below.</p></section>`;
  }
  function paintHero() { const el = document.getElementById('cp-hero'); if (el) el.outerHTML = hero(); }

  // ---- the lines
  function lineRow(l) {
    const p = plan(l), q = p.key ? queued(p.key) : null, done = full(l);
    const pct = Math.min(100, l.percent ?? (l.of ? (l.value / l.of) * 100 : 0));
    const val = l.unit === 'percent' ? `${num(l.value)}%` : l.unit === 'dollars' ? `$${num(l.value)} of $${num(l.of)}` : l.of ? `${num(l.shown ?? l.value)} of ${num(l.of)}` : num(l.value);
    const box = done ? '<span class="cp-done" aria-label="Done">✓</span>'
      : p.key ? `<input type="checkbox" data-ctl="cp" data-line="${esc(l.key)}" ${q ? 'checked' : ''} aria-label="Complete ${esc(pretty(l.label))}">` : '<span class="cp-no" aria-hidden="true"></span>';
    return `<li class="cp-line${done ? ' done' : ''}${q ? ' q' : ''}"><label class="cp-l">${box}<span class="cp-name">${esc(pretty(l.label))}${p.key && p.exp && !done ? ` ${expPill(EXP_LINES.has(l.key) ? 'An experiment: written from what 100% saves hold, not checked in the game' : 'Not tried on a console yet')}` : ''}
        ${!done && p.why ? `<small class="faint">${esc(p.why)}</small>` : ''}</span></label>
      <span class="cp-val">${val}</span><span class="cp-bar" aria-hidden="true"><i style="width:${pct}%"></i></span><span class="cp-w faint">${l.weight}%</span></li>`;
  }
  function groups() {
    const lines = C.r.completion.lines;
    return CATS.map(([id, name, keys]) => {
      const ls = keys.map((k) => lines.find((l) => l.key === k)).filter(Boolean);
      const open = ls.filter(safe), picked = ls.some((l) => plan(l).key && queued(plan(l).key));
      const doneN = ls.filter(full).length;
      return `<section class="panel cp-group"><h3><span>${esc(name)}</span><small>${doneN} of ${ls.length} done</small></h3>
        <ul class="cp-lines">${ls.map(lineRow).join('')}</ul>
        <div class="cp-gacts">${open.length ? `<button type="button" class="small" data-ctl="cp" data-group="${id}" data-on="1">Complete these (${open.length})</button>` : ''}${picked ? `<button type="button" class="small quiet" data-ctl="cp" data-group="${id}" data-on="0">Untick all</button>` : ''}</div></section>`;
    }).join('');
  }

  // ---- the parts with finer picks
  const places = (D) => D.categories.filter((c) => c.kind === 'place' && c.editable && c.state !== 'complete');
  const discOps = (ids, D) => ({ set: ['completion', 'discovery'], value: { categories: ids.length === places(D).length ? 'all' : ids } });
  function discovery(D) {
    const items = places(D).map((c) => ({ id: c.id, label: c.name ? pretty(c.label) : c.label, sub: `${c.found} of ${c.locations} found` }));
    return K.panel('Map discoveries', `${D.counts.complete} kinds of place complete, ${D.counts.partial} started`, `<p class="faint">Marks every location of a kind of place found, the way the game does when you visit them all.</p>
      ${K.pick({ key: 'cp:discovery', area: 'completion', exp: true, items, all: 'Pick every kind', put: (ids) => discOps(ids, D), text: (c) => `Map discoveries: ${c.length > 3 ? `${c.length} kinds of place` : c.map((x) => x.label).join(', ')}` })}`, { exp: D.risk !== 'tested' && D.risk !== 'low' });
  }
  function gyms(g) {
    const items = g.gyms.map((x) => ({ id: x.id, label: x.label, sub: `${x.area}${x.owned ? ', a member' : ''}`, done: x.owned, exp: x.grade !== 'confirmed' }));
    return K.panel('Gym memberships', `${g.owned} of ${g.possible.length} owned`, K.pick({ key: 'completion:gyms', area: 'completion', items, all: 'Pick every gym',
      put: (ids) => ({ set: ['completion', 'gyms'], value: { gyms: ids } }), text: (c) => `Gym memberships: ${c.length > 3 ? `${c.length} gyms` : c.map((x) => x.label).join(', ')}` })
      + (g.notes || []).slice(0, 1).map((n) => `<p class="faint">${esc(n)}</p>`).join(''));
  }
  function meditation(A) {
    const m = A.meditation;
    return K.panel('Meditation spots', `${m.done} of ${m.total} done, ${m.for100} count toward 100%`, K.pick({ key: 'cp:activities', area: 'completion', all: 'Pick every spot',
      items: m.spots.map((s) => ({ id: s.id, label: s.label, done: s.done })), put: (ids) => actOps(ids.length === m.spots.filter((s) => !s.done).length ? null : ids),
      text: (c) => `Meditation spots: ${c.length} done, as Lucia` }));
  }
  function hoops(H) {
    return K.panel('Basketball hoops', `${H.scored} of ${H.total} scored, ${H.checklist.of} count toward 100%`, K.pick({ key: 'cp:hoops', area: 'completion', all: 'Pick every hoop', cols: 170,
      items: H.hoops.map((h) => ({ id: String(h.n), label: `Hoop ${h.n + 1}`, sub: h.county, done: h.scored, group: h.county })).sort((a, b) => a.group.localeCompare(b.group) || Number(a.id) - Number(b.id)),
      put: (ids) => hoopOps(ids.length === H.hoops.filter((h) => !h.scored).length ? null : ids), text: (c) => `Basketball hoops scored: ${c.length}` }));
  }
  function challenges(Ch) {
    return K.panel('Challenges', `${Ch.done} of ${Ch.of} done`, K.pick({ key: 'cp:challenges', area: 'completion', all: 'Pick every group', cols: 260,
      items: Ch.categories.map((c) => ({ id: c.key, label: c.label, sub: `${c.done} of ${c.of} done${c.rewards?.length ? `; unlocks ${c.rewards.join(', ')}` : ''}`, done: c.done >= c.of })),
      put: (ids) => chOps(ids.length === Ch.categories.filter((c) => c.done < c.of).length ? null : ids), text: (c) => `Challenges: ${c.map((x) => x.label).join(', ')}` })
      + `<p class="faint">Completes every challenge in the groups picked, the way the game records them, and the rewards come with them.</p>`, { exp: true });
  }
  function cheats(Ch) {
    if (Ch.problem) return K.panel('Cheats', '', K.note(`Can't be changed here: ${esc(Ch.problem)}.`));
    return K.panel('Cheats', `${Ch.unlocked} of ${Ch.cheats.length} unlocked`, K.pick({ key: 'cp:cheats', area: 'completion', all: 'Pick every cheat', cols: 300,
      items: Ch.cheats.map((c) => ({ id: c.id, label: c.name || c.effect, sub: c.name ? c.effect : c.condition, done: c.unlocked })),
      put: (ids) => ({ set: ['completion', 'cheats'], value: { cheats: ids.length === Ch.cheats.filter((c) => !c.unlocked).length ? 'all' : ids } }),
      text: (c) => `Cheats unlocked: ${c.length > 3 ? c.length : c.map((x) => x.label).join(', ')}` }));
  }
  function awards(Aw) {
    if (Aw.problem) return '';
    const left = Aw.of - Aw.done;
    return K.panel('Profile awards', `${Aw.done} of ${Aw.of} complete`, left ? K.check({ key: 'cp:awards', area: 'completion', exp: true, label: `Complete the other ${left} awards`,
      text: `Profile awards: the other ${left} completed`, put: () => ({ set: ['completion', 'awards'], value: { awards: 'all' } }) }) : '<p class="muted">Every award is complete.</p>');
  }
  function heist(Hp) {
    const t = Hp.towers, i = Hp.intel, why = { not_active: 'only while the heist is being planned' };
    const bits = [
      t.canRaise ? K.check({ key: 'cp:heist:towers', area: 'completion', exp: true, label: `Cell towers done: ${t.count} to ${t.of}`, text: `Heist prep: cell towers to ${t.of}`, put: () => ({ merge: ['completion', 'heistPrep'], value: { towers: t.of } }) }) : `<p class="faint">Cell towers ${t.count} of ${t.of}: ${esc(why[t.why] || t.why || 'nothing to change')}.</p>`,
      i.canAdd ? K.check({ key: 'cp:heist:intel', area: 'completion', exp: true, label: 'Add the heist intel', text: 'Heist prep: intel added', put: () => ({ merge: ['completion', 'heistPrep'], value: { intel: true } }) }) : `<p class="faint">Intel ${i.have ? 'already in hand' : `can be added ${esc(why[i.why] || i.why || '')}`}.</p>`];
    return K.panel('Heist prep', Hp.heists.map((h) => `${h.name}: ${h.state.replace(/_/g, ' ')}`).join('; '), bits.join(''), { exp: true });
  }
  // ---- missed events (socialposts.mjs): a time-limited side activity that can no longer be started. The 1010 collab
  // comes back by marking its post read (tested in game); No Paws Clause by putting back what the save held before Chase
  // was met (experimental); Bad Driver! is detected only. edits.completion.missedEvents {key: 'read' | 'delivered' | true}
  const ME_HELP = { collab1010: 'A Chapter 3 side task: photograph five murals, enter the code 1010 at the garage behind Slator Towing, and win a one-off ’95 Grotti Cheetah and its garage.',
    noPawsClause: 'A night-time encounter from Chapter 3 on: give Chase, a man in a fox costume, a ride away from the police on Miramar Drive in Crosstown. The reward is the Furry DW-9 or cash, and the Furverts’ hideout.',
    badDriver: 'A Chapter 4 task: find Felipe at the bar in Millport before Power Play.' };
  const ME_STATE = { not_reached: 'Not reached in this save yet.', opened: 'The post is already read in this save.', done: 'Done in this save.',
    done_likely: 'Probably done in this save.', missed: 'Missed in this save.', open: 'Not missed: it can still turn up.', unknown: 'This save can’t tell yet.',
    unopened: 'The post is in the save but hasn’t been opened yet.' };
  const ME_DONE = { noPawsClause: 'Done in this save: Chase survived the encounter.' };
  const ME_EXP = { noPawsClause: 'Re-offering puts back what the save held before you met Chase: the five flags the game wrote when the police killed him and the three records that mark the encounter as over are removed, and the one that waits for it is restored. The news article and the furry account’s post stay. The encounter may come back at night on Miramar Drive; whether it does, and whether the reward is given again, isn’t known yet.' };
  function missed(M) {
    if (M.problem) return K.panel('Missed events', '', K.note('The social media posts in this save aren’t laid out the way the game writes them, so nothing is offered.'));
    const rows = M.events.map((ev) => {
      const post = ev.kind === 'post', can = !!ev.canReoffer, exp = ev.status === 'experimental';
      let body;
      if (can && post) {
        body = `<p>${esc(ev.state === 'missed' ? 'Missed: the post was never opened, and its chapter is over.' : ME_STATE[ev.state] || '')}</p>`
          + K.select({ key: `cp:me:${ev.key}`, area: 'completion', label: 'Re-offer it', value: '', options: [['', 'Leave it'], ['read', 'Mark the post read (recommended)'], ['delivered', 'Deliver it to both characters, read']],
            put: (v) => ({ set: ['completion', 'missedEvents', ev.key], value: v }), text: (_, v) => `Re-offer: ${ev.name} (${v === 'read' ? 'post marked read' : 'post delivered and read'})` });
      } else if (can) {
        body = `<p>${esc(ME_STATE.missed)}</p>` + K.check({ key: `cp:me:${ev.key}`, area: 'completion', exp, label: 'Re-offer this event', text: `Re-offer: ${ev.name}`,
          put: () => ({ set: ['completion', 'missedEvents', ev.key], value: true }) }) + (ME_EXP[ev.key] ? `<p class="faint">${esc(ME_EXP[ev.key])}</p>` : '');
      } else if (ev.state === 'missed') {
        body = `<p>${esc(ME_STATE.missed)} ${ev.alreadyOn ? 'Re-offered already: the records that mark it as over are cleared.' : post || !exp ? 'There’s no way back from the save yet: what would re-arm it isn’t known.' : 'This part of the save isn’t laid out the way the game writes it, so it’s left alone.'}</p>`;
      } else body = `<p class="muted">${esc((ev.state === 'done' && ME_DONE[ev.key]) || ME_STATE[ev.state] || ME_STATE.unknown)}</p>`;
      const tag = can ? (ev.status === 'tested' ? ' <span class="pill ok" title="Tested in the game to the end">Tested</span>' : exp ? ` ${expPill()}` : '') : '';
      return `<li class="cp-me" data-state="${esc(ev.state)}"><div class="cp-me-h"><b>${esc(ev.name)}</b>${tag}</div><small class="faint">${esc(ME_HELP[ev.key] || '')}</small>${body}</li>`;
    }).join('');
    const n = M.events.filter((e) => e.canReoffer).length;
    return K.panel('Missed events', n ? `${n} can be re-offered` : 'Nothing to re-offer', `<p class="faint">Brings back a time-limited side activity that can no longer be started. Only the event’s own records change, not the murals, car or garage: you play it in the game. The 1010 method was found by eversi1ver on a GTA forum, and Kumima wrote up the steps.</p>
      <ul class="cp-mes">${rows}</ul>`);
  }
  function trophies(T) {
    const by = { platinum: 0, gold: 1, silver: 2, bronze: 3 };
    const rows = [...T.trophies].sort((a, b) => (b.settable - a.settable) || by[a.grade] - by[b.grade]).map((t) => {
      const d = t.detail;
      return `<li class="cp-tro ${t.grade}"><span class="cp-medal" aria-label="${t.grade}"></span><div><b>${esc(t.name)}</b><small class="faint">${esc(t.req)}</small></div>
        <span class="faint">${t.settable ? (d ? `${num(d.value)} of ${num(d.of)}` : 'the edits here can earn it') : 'earned in play'}</span></li>`;
    }).join('');
    return K.panel('Trophies', `${T.summary.settable} of ${T.summary.total} can come from the edits here`, `<p class="faint">Savit doesn't touch PSN or Xbox trophies. These are the ones whose counters the edits above fill; the game awards a trophy when it next sees the counter reach its goal.</p><ul class="cp-tros">${rows}</ul>`);
  }

  function render(r) {
    C.r = r;
    if (bad(r.completion)) return partNote('The 100% checklist', r.completion);
    const part = (k, t, f) => (r[k] ? K.part(r, k, t, f) : '');
    return `${hero()}<div class="cp-groups">${groups()}</div>
      <h3 class="cp-more-h">Finer picks</h3>
      <div class="cols cp-cols">${part('discovery', 'Map discoveries', discovery)}${part('gyms', 'Gym memberships', gyms)}</div>
      <div class="cols cp-cols">${part('activities', 'Meditation spots', meditation)}${part('challenges', 'Challenges', challenges)}</div>
      ${part('hoops', 'Basketball hoops', hoops)}
      <div class="cols cp-cols">${part('cheats', 'Cheats', cheats)}<div>${part('awards', 'Profile awards', awards)}${part('heistPrep', 'Heist prep', heist)}</div></div>
      ${part('missedEvents', 'Missed events', missed)}
      ${part('trophies', 'Trophies', trophies)}`;
  }

  edArea({ id: 'completion', name: 'Completion', render,
    parts: ['completion', 'stunts', 'robberies', 'fencing', 'activities', 'activities2', 'hoops', 'compendium', 'vehicleCompendium', 'challenges', 'cheats', 'awards', 'discovery', 'gyms', 'tasks', 'heistPrep', 'missedEvents', 'trophies'] });
})();
