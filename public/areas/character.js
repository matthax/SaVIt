/* The Character area of the Edit tab: Lucia and Jason side by side (lib/sg/player.mjs, levels.mjs, growth.mjs) and the
   relationship between them. Every edit goes under edits.world: the character's own changes at world.<who>, the levels
   at world.levels.<who>, the capacities at world.growth.<who>, the relationship at world.relationship(Force). */
'use strict';
(() => {
  const ORDER = ['jason', 'lucia'];
  const merge = (path, value) => ({ merge: path, value });
  const sign = (v) => (v > 0 ? `+${v}` : String(v));
  const LEVEL_NAMES = { muscle: 'Strength', cardio: 'Cardio', focus: 'Focus' };
  const LEVEL_HINT = { muscle: 'Workouts at the gym', cardio: 'Running and swimming', focus: 'Meditation' };

  // The criminal profile on its scale, the game's presets marked along it, the queued value shown where it lands.
  function profScale(now, to, P) {
    const span = P.profileMax - P.profileMin, at = (x) => ((Math.max(P.profileMin, Math.min(P.profileMax, x)) - P.profileMin) / span) * 100;
    const marks = P.profiles.filter((p) => p.level === 0).map((p) => `<div class="mark" style="left:${at(p.value)}%"><i>${esc(p.name)} ${sign(p.value)}</i></div>`).join('');
    const label = now === null ? 'Criminal profile not set yet' : `Criminal profile ${now}${to !== null && to !== now ? `, going to ${to}` : ''}, on a scale from ${P.profileMin} to ${sign(P.profileMax)}`;
    return `<div class="scale ch-scale" role="img" aria-label="${esc(label)}"><div class="bar"></div>${marks}
      ${now === null ? '' : `<div class="you${to !== null && to !== now ? ' was' : ''}" style="left:${at(now)}%"></div>`}
      ${to !== null && to !== now ? `<div class="you to" style="left:${at(to)}%"></div>` : ''}</div>`;
  }

  function profileControls(c, P) {
    const who = c.key, risk = P.risk || {};
    const key = `char:${who}:profile`, q = queued(key);
    const cur = P.profiles.find((p) => p.key === c.profileTier);
    const opts = [['', cur ? `Keep: ${cur.name}` : c.profile === null ? 'Keep (not set yet)' : `Keep (${c.profile})`],
      ...P.profiles.filter((p) => p.key !== c.profileTier).map((p) => [p.key, `${p.name}, ${sign(p.value)}${p.level ? `, breaking point ${p.level}` : ''}${p.tested ? '' : ' (untested)'}`])];
    const sel = K.select({ key, area: 'character', label: 'Criminal profile', value: '', options: opts,
      help: P.profiles.some((p) => !p.tested) ? 'Profiles marked untested are presets Save Garage offers from the game’s own values but hasn’t seen hold in a save yet.' : '',
      exp: risk.profile?.[who] !== 'tested' || (q && !P.profiles.find((p) => p.key === q.val)?.tested),
      text: (_, v) => { const p = P.profiles.find((x) => x.key === v); return `${c.name}'s criminal profile: ${cur ? cur.name : c.profile} to ${p.name} (${sign(p.value)})`; },
      put: (v) => { const p = P.profiles.find((x) => x.key === v), x = { profile: p.value }; if (p.level !== c.profileLevel) x.profileLevel = p.level; return merge(['world', who], x); } });
    const lvl = K.select({ key: `char:${who}:profileLevel`, area: 'character', label: 'Breaking point level', value: c.profileLevel ?? '',
      options: [...(c.profileLevel === null ? [['', 'Not set']] : []), ...Array.from({ length: P.profileLevelMax - P.profileLevelMin + 1 }, (_, i) => [P.profileLevelMin + i, String(P.profileLevelMin + i)])],
      exp: risk.profileLevel !== 'tested', put: (v) => merge(['world', who], { profileLevel: Number(v) }),
      text: (a, b) => `${c.name}'s breaking point level: ${a} to ${b}` });
    const force = K.check({ key: `char:${who}:profileForce`, area: 'character', exp: risk.profileForce !== 'tested',
      label: `Hold the profile: clear the breaking point level back to ${P.profileForceLevel}`,
      text: `${c.name}'s criminal profile held at level ${P.profileForceLevel}`, put: () => merge(['world', who], { profileForce: true }),
      disabled: !c.profileLevel,
      hint: c.profileLevel ? 'Use this when the story keeps pushing the level back up.' : 'Only needed while the level is above 0.' });
    const to = q ? P.profiles.find((p) => p.key === q.val)?.value ?? null : null;
    return `${profScale(c.profile, to, P)}<div class="ch-row">${sel}${lvl}</div>${force}`;
  }

  function skillControls(c, P) {
    const who = c.key, risk = P.risk || {}, key = `char:${who}:skills`, q = queued(key);
    const lo = Math.min(...c.skills), hi = Math.max(...c.skills), to = q?.val;
    const bars = c.skills.map((v, i) => {
      const nv = to && to > v ? to : v;
      return `<div class="ch-skill" title="Attribute slot ${P.skillSlots[i]}: ${v}${nv !== v ? `, going to ${nv}` : ''}"><span style="height:${(v / P.skillMax) * 100}%"></span>${nv !== v ? `<span class="up" style="height:${((nv - v) / P.skillMax) * 100}%;bottom:${(v / P.skillMax) * 100}%"></span>` : ''}</div>`;
    }).join('');
    const opts = [['', `Keep (${lo === hi ? lo : `${lo} to ${hi}`})`], ...P.skillChoices.filter((v) => v > lo).map((v) => [v, `Raise every skill to ${v}`])];
    const sel = K.select({ key, area: 'character', label: 'Skills', value: '', options: opts, exp: risk.skills !== 'tested',
      help: `Seven attribute slots that other editors call skills; the game's own names for them aren't known. Each only goes up. The game's own saves never go past ${P.skillChoices[0]}.`,
      put: (v) => merge(['world', who], { skills: Number(v) }), text: (_, v) => `${c.name}'s skills raised to ${v}` });
    const meter = K.check({ key: `char:${who}:meter`, area: 'character', exp: risk.meter === 'experimental',
      label: c.meter >= P.meterFull ? `Special meter full (${c.meter})` : `Fill the special meter: ${c.meter} to ${P.meterFull}`,
      text: `${c.name}'s special meter filled to ${P.meterFull}`, done: c.meter >= P.meterFull, put: () => merge(['world', who], { meter: 'full' }) });
    return `<div class="ch-skills" aria-hidden="true">${bars}</div>${sel}${meter}`;
  }

  function vestControls(c, P) {
    const v = c.vest, who = c.key, risk = P.risk || {};
    if (!v) return '';
    const state = { worn: 'Wearing the vest', stored: 'Owns a vest, not wearing it', can_add: 'Owns a vest with no armour in it', no_vest: 'No vest yet', unknown: "Can't tell from this save" }[v.state] || v.state;
    const opts = [['', 'Keep']];
    if (v.state === 'can_add' || (v.owned && v.armour < P.vestArmour)) opts.push(['vest', `Fill its armour to ${P.vestArmour}`]);
    if (v.canWear) opts.push(['wearVest', 'Put it on']);
    if (v.canRemove) opts.push(['removeVest', `Remove every vest (${v.vests})`]);
    const name = Object.fromEntries(opts);
    const sel = opts.length > 1 ? K.select({ key: `char:${who}:vest`, area: 'character', label: 'Body armour', value: '', options: opts,
      exp: false, put: (x) => merge(['world', who], { [x]: true }),
      text: (_, x) => `${c.name}'s body armour: ${name[x].toLowerCase()}` }) : '';
    return `<div class="ch-vest"><span class="k-l">Body armour</span><b>${esc(state)}</b>${v.max ? `<span class="faint">${v.armour} of ${v.max}</span>` : ''}
      ${v.vests ? `<span class="faint">${plural(v.vests, 'vest', 'vests')}${v.locker ? `, ${v.locker} in the locker` : ''}</span>` : ''}</div>${sel}
      ${v.removeProblem ? `<p class="faint">Can't remove the vests here: ${esc(v.removeProblem)}.</p>` : ''}
      ${opts.some((o) => o[0] === 'removeVest') ? '<p class="faint">Removing the vests lets you buy a new one in the game and pick its colour.</p>' : ''}
      ${opts.some((o) => o[0] === 'wearVest') && risk.wearVest !== 'tested' ? `<p class="faint">${expPill()} Putting it on from here.</p>` : ''}`;
  }

  function levelControls(L, who) {
    if (!L || L.error) return K.part({ levels: L }, 'levels', 'Strength, cardio and focus', () => '');
    if (L.problem) return K.note(`The levels can't be read here: ${esc(L.problem)}.`);
    const c = L.characters.find((x) => x.key === who); if (!c) return '';
    const cm = L.charMax[who];
    const rows = Object.keys(LEVEL_NAMES).map((a) => {
      const lv = c.levels[a]; if (!lv) return '';
      return K.select({ key: `lv:${who}:${a}`, area: 'character', label: LEVEL_NAMES[a], value: lv.value, exp: L.risk !== 'tested',
        options: Array.from({ length: cm[a] + 1 }, (_, i) => [i, `Level ${i + 1}`]),
        hint: `${LEVEL_HINT[a]}${lv.stuck ? '. Stuck: the two copies disagree' : ''}`,
        put: (v) => merge(['world', 'levels', who], { [a]: Number(v) }), text: (x, y) => `${c.name}'s ${LEVEL_NAMES[a].toLowerCase()} level: ${Number(x) + 1} to ${Number(y) + 1}` });
    }).join('');
    const weight = L.weightOffered && c.weight ? K.select({ key: `lv:${who}:weight`, area: 'character', label: 'Weight', value: c.weight.value, exp: true,
      options: Array.from({ length: L.weightMax + 1 }, (_, i) => [i, `Level ${i + 1}`]), hint: 'The game still moves it as they eat and train',
      put: (v) => merge(['world', 'levels', who], { weight: Number(v) }), text: (x, y) => `${c.name}'s weight level: ${Number(x) + 1} to ${Number(y) + 1}` }) : '';
    return `<div class="ch-levels">${rows}${weight}</div>${c.body?.needsRepair ? K.note(`${esc(c.name)}'s body doesn't match the strength level (${esc((c.body.problems || []).join(', ') || 'out of step')}). Repair it below.`, 'warn') : ''}`;
  }

  function growthControls(G, who) {
    if (!G || G.error) return K.part({ growth: G }, 'growth', 'Capacities', () => '');
    const c = G.characters.find((x) => x.key === who); if (!c) return '';
    return `<div class="ch-caps">${Object.entries(c.capacities).map(([k, x]) => (x.value === null || x.value === undefined ? `<div class="k-num"><span class="k-l">${esc(x.label)}</span><span class="faint">not readable</span></div>`
      : `<div class="ch-cap"><div class="ch-cap-bar" aria-hidden="true"><span style="width:${(x.value / G.max) * 100}%"></span></div>${K.num({ key: `cap:${who}:${k}`, area: 'character', label: x.label.replace(' capacity', ''), value: x.value, min: 0, max: G.max,
          put: (v) => merge(['world', 'growth', who], { [k]: v }), text: (a, b) => `${c.name}'s ${x.label.toLowerCase()}: ${a} to ${b}`,
          hint: x.consistent ? '' : 'Its copies disagree: all four are set together' })}</div>`)).join('')}</div>`;
  }

  function card(c, r) {
    const P = r.player;
    const tier = P.profiles.find((p) => p.key === c.profileTier);
    const sub = c.profile === null ? 'no criminal profile yet' : `${tier ? tier.name : 'criminal profile'} ${sign(c.profile)}${c.profileLevel ? `, breaking point ${c.profileLevel}` : ''}`;
    return `<section class="panel ch-card" aria-label="${esc(c.name)}">
      <header class="ch-head"><h3>${esc(c.name)}</h3><span class="muted">${esc(sub)}</span></header>
      ${c.attributesProblem ? K.note(`${esc(c.name)}'s attributes can't be edited in this save (${esc(c.attributesProblem)}).`, 'bad') : `
      <div class="ch-sec"><h4>Criminal profile</h4>${profileControls(c, P)}</div>
      <div class="ch-sec"><h4>Skills</h4>${skillControls(c, P)}</div>`}
      <div class="ch-sec"><h4>Training</h4>${levelControls(r.levels, c.key)}</div>
      <div class="ch-sec"><h4>Capacities</h4>${growthControls(r.growth, c.key)}</div>
      <div class="ch-sec"><h4>Armour</h4>${vestControls(c, P)}</div></section>`;
  }

  function relationship(P) {
    const rel = P.relationship;
    if (!rel) return '';
    if (rel.problem) return K.panel('Relationship', 'Jason and Lucia', K.note(`Can't be read here: ${esc(rel.problem)}.`));
    const relKey = 'char:relationship', forceKey = 'char:relationshipForce';
    const blocked = rel.locked || rel.disabled;
    const value = blocked ? `<p class="muted">${rel.locked ? 'The story has locked the relationship at this point' : 'The relationship is switched off at this point in the story'}, at ${rel.value}.</p>`
      : K.num({ key: relKey, area: 'character', label: 'Relationship', value: rel.value, min: rel.lowerCap, max: rel.cap, maxLabel: `Max (${rel.cap})`,
        hint: `${rel.lowerCap} to ${rel.cap} at this point in the story, level ${rel.level}`, put: (v) => ({ set: ['world', 'relationship'], value: v }),
        text: (a, b) => `Relationship: ${a} to ${b}` });
    const force = K.check({ key: forceKey, area: 'character', exp: true, label: `Override: ${rel.locked || rel.disabled ? 'unlock it, ' : ''}set it to the cap and level ${P.relationshipForceLevel}`,
      text: `Relationship override: ${rel.value} to the cap, level ${rel.level} to ${P.relationshipForceLevel}`, put: () => ({ set: ['world', 'relationshipForce'], value: true }),
      hint: 'The game may set it back when the save loads.' });
    // the value and the override can't go together: picking one takes the other out of the queue
    for (const [mine, other] of [[relKey, forceKey], [forceKey, relKey]]) {
      const h = CTL.get(mine); if (h) CTL.set(mine, (el, ev) => { h(el, ev); if (queued(mine) && queued(other)) { dequeue(other); paintArea(); } });
    }
    const pct = ((rel.value - 0) / 100) * 100;
    return K.panel('Relationship', 'Jason and Lucia', `<div class="ch-rel"><div class="ch-rel-bar" aria-hidden="true"><span class="cap" style="left:${rel.lowerCap}%;width:${rel.cap - rel.lowerCap}%"></span><span class="you" style="left:${pct}%"></span></div>
      <div class="ch-rel-ctl">${value}${force}</div></div>`);
  }

  function repair(L) {
    if (!L || L.error || !L.repair) return '';
    return K.panel('Repair the body', 'strength and weight out of step', `<p class="muted">Save Garage found the body values out of step with the strength level and can set them back to what the game writes for that level.</p>
      ${K.check({ key: 'lv:repair', area: 'character', exp: true, label: 'Repair the body values', text: 'Body values repaired to match the strength level', put: () => ({ set: ['world', 'levels'], value: L.repair }) })}`);
  }

  function render(r) {
    if (bad(r.player)) return partNote('Lucia and Jason', r.player);
    const P = r.player;
    const cards = ORDER.map((k) => P.characters.find((c) => c.key === k)).filter(Boolean).map((c) => card(c, r)).join('');
    return `<div class="ch-cols">${cards}</div>${relationship(P)}${repair(r.levels)}`;
  }

  edArea({ id: 'character', name: 'Character', parts: ['player', 'levels', 'growth'], render });
})();
