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
