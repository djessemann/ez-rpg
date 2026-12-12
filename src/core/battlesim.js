// Battle simulator: plays many battles with the engine's rules (see
// "Battles" in docs/DATA_FORMAT.md and engine/battle.asm) to answer "how
// often does the party win in this zone?" and "how many fights to reach
// level N?". Pure, no DOM. The party plays sensibly but simply: heal when
// someone is low, use a spell that hits all when there are several enemies,
// otherwise fight the weakest enemy. It never runs and doesn't use items.
import { LIMITS, classStats, xpTable, isGear, canWear } from "./export.js";

// a small seeded random number generator, so results repeat
export function rng(seed = 1) {
  let s = seed >>> 0 || 1;
  return (n) => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return n > 0 ? s % n : 0; };
}

// a member at a level: stats with their starting gear worn (as the exporter
// sets it up: the first piece of each kind their class can wear)
function member(p, k, level) {
  const m = p.party[k], cls = p.classes[m.cls] ?? p.classes[0];
  const st = classStats(cls, level);
  const worn = new Set();
  let wpn = 0, arm = 0;
  for (const id of m.items ?? []) {
    const it = p.items[id];
    if (!isGear(it) || !canWear(it, m.cls) || worn.has(it.kind)) continue;
    worn.add(it.kind);
    if (it.kind === "weapon") wpn += it.power; else arm += it.power;
  }
  const spells = (cls.spells ?? []).filter((s) => p.spells[s.spell]).map((s) => ({ ...p.spells[s.spell], at: s.level }));
  return { k, cls, level, xp: xpTable(p)[level - 1], hp: st.hp, mhp: st.hp, mp: st.mp, mmp: st.mp,
    str: st.str, def: st.def, agi: st.agi, wpn, arm, spells,
    get atk() { return Math.min(255, this.str + this.wpn); }, get dfn() { return Math.min(255, this.def + this.arm); } };
}

// the party at their starting levels, or everyone at `level`
export function makeParty(p, level = null) {
  return [0, 1, 2].map((k) => member(p, k, level ?? Math.max(1, p.party[k].level ?? 1)));
}

const calcDmg = (r, atk, def) => {
  const base = (atk & 255) - ((def & 255) >> 1);
  if (base <= 0) return r(2);
  const lo = base >> 2;
  return lo + r((base >> 1) - lo + 1);
};
const spellAmount = (r, power) => power - r((power >> 2) + 1);

// one battle against group g. Changes the party's HP and MP. Returns
// { won, turns, xp, gold }.
export function fight(p, party, g, r) {
  const foes = (p.groups[g]?.enemies ?? []).map((ei) => ({ ...p.enemies[ei], foe: true, mhp: p.enemies[ei].hp }));
  const up = (side) => side.filter((x) => x.hp > 0);
  let turns = 0;
  while (up(party).length && up(foes).length && turns < 200) {
    turns++;
    const order = [...up(party), ...up(foes)]
      .map((x) => ({ x, spd: (x.agi >> 1) + r((x.agi >> 1) + 1) }))
      .sort((a, b) => b.spd - a.spd).map((o) => o.x);
    for (const x of order) {
      if (x.hp <= 0 || !up(party).length || !up(foes).length) continue;
      if (x.foe) foeTurn(p, x, party, foes, r);
      else memberTurn(x, party, foes, r);
    }
  }
  const won = !up(foes).length && up(party).length > 0;
  return { won, turns, xp: won ? foes.reduce((n, f) => n + (f.xp | 0), 0) : 0, gold: won ? foes.reduce((n, f) => n + (f.gold | 0), 0) : 0 };
}

// healing stops at max HP and does nothing to someone who is down
function heal(r, sp, who) { for (const w of who) if (w.hp > 0) w.hp = Math.min(w.mhp, w.hp + spellAmount(r, sp.power)); }

function memberTurn(m, party, foes, r) {
  const live = foes.filter((f) => f.hp > 0);
  const known = m.spells.filter((s) => s.at <= m.level && s.mp <= m.mp);
  const low = party.filter((x) => x.hp > 0 && x.hp * 3 < x.mhp);
  const healer = known.find((s) => s.effect === "heal" && (s.target === "all" ? low.length > 1 : low.length));
  if (healer) {
    m.mp -= healer.mp;
    return heal(r, healer, healer.target === "all" ? party : [low.sort((a, b) => a.hp / a.mhp - b.hp / b.mhp)[0]]);
  }
  const blast = known.find((s) => s.effect === "damage" && s.target === "all" && live.length > 1);
  if (blast) {
    m.mp -= blast.mp;
    for (const f of live) f.hp -= spellAmount(r, blast.power);
    return;
  }
  const weakest = live.sort((a, b) => a.hp - b.hp)[0];
  const bolt = known.find((s) => s.effect === "damage" && s.target !== "all" && s.power > calcDmgMax(m.atk, weakest.def));
  if (bolt) { m.mp -= bolt.mp; weakest.hp -= spellAmount(r, bolt.power); return; }
  weakest.hp -= calcDmg(r, m.atk, weakest.def);
}
const calcDmgMax = (atk, def) => Math.max(1, (atk - (def >> 1)) >> 1);

function foeTurn(p, f, party, foes, r) {
  const live = party.filter((x) => x.hp > 0);
  const sp = f.spell >= 0 ? p.spells[f.spell] : null;
  if (sp && r(4) < (f.often ?? 1)) {
    if (sp.effect === "heal") {
      heal(r, sp, sp.target === "all" ? foes : [f]);
    } else for (const w of sp.target === "all" ? live : [live[r(live.length)]]) w.hp = Math.max(0, w.hp - spellAmount(r, sp.power));
    return;
  }
  const t = live[r(live.length)];
  t.hp = Math.max(0, t.hp - calcDmg(r, f.atk, t.dfn));
}

// level-ups after a win, the way the engine does them
function gainXp(p, party, xp) {
  const table = xpTable(p);
  for (const m of party) {
    if (m.hp <= 0) continue;
    m.xp = Math.min(LIMITS.xp, m.xp + xp);
    while (m.level < LIMITS.level && m.xp >= table[m.level]) {
      m.level++;
      const st = classStats(m.cls, m.level);
      m.hp += st.hp - m.mhp; m.mp += st.mp - m.mmp;
      m.mhp = st.hp; m.mmp = st.mp;
      m.str = st.str; m.def = st.def; m.agi = st.agi;
    }
  }
}
const rest = (party) => { for (const m of party) { m.hp = m.mhp; m.mp = m.mmp; } };
const groupsOf = (p, zi) => (p.zones[zi]?.groups ?? []).filter((g) => p.groups[g]?.enemies?.length);

// Fresh from the inn, everyone at `level`: how often the party wins one
// battle in zone zi, how long it takes, and how much HP it costs.
export function winRate(p, zi, level, runs = 300, seed = 7) {
  const r = rng(seed), groups = groupsOf(p, zi);
  if (!groups.length) return null;
  let wins = 0, turns = 0, hpLost = 0;
  for (let i = 0; i < runs; i++) {
    const party = makeParty(p, level);
    const full = party.reduce((n, m) => n + m.mhp, 0);
    const res = fight(p, party, groups[r(groups.length)], r);
    if (res.won) { wins++; turns += res.turns; hpLost += 1 - party.reduce((n, m) => n + m.hp, 0) / full; }
  }
  return { win: wins / runs, turns: wins ? turns / wins : 0, hpLost: wins ? hpLost / wins : 1 };
}

// From the party's starting levels, fighting in zone zi and resting at an
// inn whenever someone is down or the party is under half its HP: how many
// fights until the leader reaches `level`. Middle result of a few tries.
// null if the zone sends nobody; { stuck: true } if they never get there.
export function fightsToLevel(p, zi, level, tries = 9, seed = 11) {
  const r = rng(seed), groups = groupsOf(p, zi);
  if (!groups.length) return null;
  const results = [];
  for (let t = 0; t < tries; t++) {
    const party = makeParty(p);
    let fights = 0, rests = 0, losses = 0, gold = 0;
    while (party[0].level < level && fights < 3000) {
      fights++;
      const res = fight(p, party, groups[r(groups.length)], r);
      if (res.won) { gainXp(p, party, res.xp); gold += res.gold; } else losses++;
      if (party.some((m) => m.hp <= 0) || party.reduce((n, m) => n + m.hp, 0) * 2 < party.reduce((n, m) => n + m.mhp, 0)) { rest(party); rests++; }
    }
    results.push({ fights, rests, losses, gold, stuck: party[0].level < level });
  }
  results.sort((a, b) => a.fights - b.fights);
  return results[tries >> 1];
}
