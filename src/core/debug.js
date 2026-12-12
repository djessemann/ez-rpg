// Playtest tools: change the running game's memory directly. Pure, no DOM.
// mem is the emulator's CPU memory; lbl maps engine labels (engine.lbl) to
// addresses.
import { LIMITS, classStats, xpTable } from "./export.js";

// engine.lbl text -> { label: address }
export function parseLabels(text) {
  const out = {};
  for (const line of text.split("\n")) {
    const m = line.match(/^al ([0-9A-F]+) \.(\w+)/i);
    if (m) out[m[2]] = parseInt(m[1], 16);
  }
  return out;
}

// "max stats": every member jumps to the top level with their class's top
// stats, full HP and MP (members who are down get back up). Spells come
// with the level, because the engine works out known spells from it.
export function maxStats(p, mem, lbl) {
  const top = LIMITS.level, xp = xpTable(p)[top - 1];
  const set = (name, k, v) => { mem[lbl[name] + k] = v & 0xff; };
  for (let k = 0; k < 3; k++) {
    const cls = p.classes[mem[lbl.pm_cls + k]] ?? p.classes[0];
    const st = classStats(cls, top);
    for (const [lo, hi, v] of [["pm_hpl", "pm_hph", st.hp], ["pm_mhpl", "pm_mhph", st.hp],
      ["pm_mpl", "pm_mph", st.mp], ["pm_mmpl", "pm_mmph", st.mp], ["pm_xpl", "pm_xph", xp]]) {
      set(lo, k, v); set(hi, k, v >> 8);
    }
    set("pm_str", k, st.str); set("pm_agi", k, st.agi); set("pm_def", k, st.def); set("pm_lv", k, top);
  }
}

// everyone's HP and MP back to full, even someone who's down
export function healAll(mem, lbl) {
  for (let k = 0; k < 3; k++)
    for (const [to, from] of [["pm_hpl", "pm_mhpl"], ["pm_hph", "pm_mhph"], ["pm_mpl", "pm_mmpl"], ["pm_mph", "pm_mmph"]])
      mem[lbl[to] + k] = mem[lbl[from] + k];
}

// add gold (stops at the most a game can hold); returns the new amount
export function addGold(mem, lbl, n) {
  const g = Math.min(LIMITS.gold, mem[lbl.gold] + mem[lbl.gold + 1] * 256 + n);
  mem[lbl.gold] = g & 255; mem[lbl.gold + 1] = g >> 8;
  return g;
}

// switch n: read, or set on/off. The engine checks the pages again as soon
// as the hero is free to walk (dbg_flags bit 7).
export const switchOn = (mem, lbl, n) => !!(mem[lbl.switches + (n >> 3)] & (1 << (n & 7)));
export function setSwitch(mem, lbl, n, on) {
  const a = lbl.switches + (n >> 3), bit = 1 << (n & 7);
  mem[a] = on ? mem[a] | bit : mem[a] & ~bit;
  mem[lbl.dbg_flags] |= 0x80;
}

// tools the engine checks (dbg_flags): walk through anything, no random battles
export const GHOST = 1, NO_BATTLES = 2;
export const flagOn = (mem, lbl, f) => !!(mem[lbl.dbg_flags] & f);
export function setFlag(mem, lbl, f, on) { mem[lbl.dbg_flags] = on ? mem[lbl.dbg_flags] | f : mem[lbl.dbg_flags] & ~f; }

// jump to map mi at x, y: the engine does it as soon as the hero is free to
// walk (not during a script, a menu or a battle)
export function goTo(mem, lbl, mi, x, y) {
  mem[lbl.dbg_x] = x; mem[lbl.dbg_y] = y; mem[lbl.dbg_map] = mi + 1;
}
