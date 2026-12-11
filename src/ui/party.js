// Party tab: the 3 party members (name, class, starting level), leveling
// (the XP curve, with a graph), spells, and the classes (name, look, stats
// at level 1 and level 30, spells learned by level).
import { h, select, num, split, seg, alertBox, confirmBox } from "./dom.js";
import { artCanvas } from "../core/nes.js";
import { LIMITS, classStats, xpTable } from "../core/export.js";
import { addClass, removeClass, memberChar, newSpell, removeSpell } from "../core/project.js";

export function renderPartyTab(root, app) {
  const p = app.project;
  const commit = () => { app.save(); app.render(); };
  const [stage, side] = split(root, false);
  // big previews stand on the first map color (grass in the sample), so
  // black outlines and hair still show
  const look = (c, cls = "px", bg = 0x0f) => {
    const ch = p.chars[c];
    return ch ? artCanvas(ch.frames.down[0], p.palettes.spr[ch.pal], cls, bg) : h("span", { class: "hint" }, "?");
  };

  // members, shown in the order they walk
  stage.append(h("h2", { style: "margin-top:0" }, "party"),
    h("div", { class: "party" }, p.party.map((m, k) => h("div", { class: "member" },
      look(memberChar(p, k), "px big", p.palettes.bg[0][1]),
      h("div", { class: "grow" },
        h("div", { class: "hint" }, k === 0 ? "leader" : `walks ${k === 1 ? "2nd" : "3rd"}`),
        h("input", { type: "text", value: m.name, maxlength: LIMITS.name, "aria-label": `member ${k + 1} name`,
          onChange: (e) => { m.name = e.target.value.slice(0, LIMITS.name) || m.name; commit(); } }),
        h("div", { class: "row", style: "margin-top:6px" }, "class",
          select(p.classes.map((c, i) => [i, c.name]), m.cls, (val) => { m.cls = +val; commit(); }),
          "level", num(m.level ?? 1, 1, LIMITS.level, (val) => { m.level = val; commit(); })),
        statLine(classStats(p.classes[m.cls] ?? {}, m.level ?? 1)))))),
    h("p", { class: "hint" }, `The party is always 3. They walk in a line behind the leader. Names can be up to ${LIMITS.name} letters. Level is where they start.`));

  // leveling: the XP curve
  const t = xpTable(p);
  stage.append(h("h2", {}, "leveling"),
    h("div", { class: "row" },
      h("label", { class: "row" }, "XP for level 2", num(p.leveling.first, 1, LIMITS.xp, (val) => { p.leveling.first = val; commit(); })),
      h("label", { class: "row" }, `XP for level ${LIMITS.level}`, num(p.leveling.last, 1, LIMITS.xp, (val) => { p.leveling.last = val; commit(); }))),
    xpGraph(t),
    h("p", { class: "hint" }, `Level 5 needs ${t[4]} XP, level 10 ${t[9]}, level 20 ${t[19]}, level ${LIMITS.level} ${t[LIMITS.level - 1]}. Each level takes more than the one before. Everyone uses the same curve. Compare with the XP your enemies give.`));

  // spells
  stage.append(h("h2", {}, `spells (${p.spells.length} of ${LIMITS.spells})`),
    ...p.spells.map((sp, i) => h("div", { class: "box", style: "margin-top:8px" },
      h("div", { class: "row" },
        h("input", { type: "text", class: "grow", value: sp.name, maxlength: LIMITS.name, "aria-label": `spell ${i + 1} name`,
          onChange: (e) => { sp.name = e.target.value.slice(0, LIMITS.name) || sp.name; commit(); } }),
        h("button", { class: "btn sm", onClick: async () => {
          if (!(await confirmBox(`Delete the spell "${sp.name}"? Classes and enemies that use it lose it.`, "delete"))) return;
          removeSpell(p, i); commit();
        } }, "delete")),
      h("div", { class: "row", style: "margin-top:8px" },
        seg([["damage", "damage"], ["heal", "heal"]], sp.effect, (v) => { sp.effect = v; commit(); }),
        seg([["one", "one"], ["all", "all"]], sp.target, (v) => { sp.target = v; commit(); }),
        h("label", { class: "row" }, "power", num(sp.power, 0, LIMITS.power, (v) => { sp.power = v; commit(); })),
        h("label", { class: "row" }, "MP", num(sp.mp, 0, LIMITS.stat, (v) => { sp.mp = v; commit(); }))),
      h("div", { class: "hint", style: "margin-top:6px" }, spellSays(sp)))),
    h("div", { class: "row", style: "margin-top:8px" },
      h("button", { class: "btn sm", disabled: p.spells.length >= LIMITS.spells, onClick: () => { const err = newSpell(p); if (err) return alertBox(err); commit(); } }, "+ new spell")),
    h("p", { class: "hint" }, `Damage hits the other side, healing helps your own. Each cast does between 3/4 of its power and all of it; defense doesn't block spells. Classes learn spells by level (on the right), and enemies can cast one (in the enemies tab). Names can be up to ${LIMITS.name} letters.`));

  // classes
  side.append(h("h2", {}, `classes (${p.classes.length} of ${LIMITS.classes})`),
    ...p.classes.map((c, i) => h("div", { class: "box", style: "margin-top:8px" },
      h("div", { class: "row" },
        h("input", { type: "text", class: "grow", value: c.name, "aria-label": `class ${i + 1} name`,
          onChange: (e) => { c.name = e.target.value.slice(0, 16) || c.name; commit(); } }),
        h("button", { class: "btn sm", disabled: p.classes.length <= 1, onClick: async () => {
          if (!(await confirmBox(`Delete the class "${c.name}"?`, "delete"))) return;
          const err = removeClass(p, i);
          if (err) return alertBox(err);
          commit();
        } }, "delete")),
      h("div", { class: "row", style: "margin-top:8px" }, "look",
        h("div", { class: "picker" }, p.chars.map((ch, ci) => {
          const cv = look(ci, "px" + (ci === c.char ? " on" : ""));
          cv.title = ch.name;
          cv.addEventListener("click", () => { c.char = ci; commit(); });
          return cv;
        }))),
      h("div", { class: "growth", style: "margin-top:8px" },
        h("span", {}), h("span", { class: "hint" }, "level 1"), h("span", { class: "hint" }, `level ${LIMITS.level}`),
        [["hp", "HP", 1, LIMITS.hp], ["mp", "MP", 0, LIMITS.hp], ["str", "strength", 0, LIMITS.stat],
          ["agi", "agility", 0, LIMITS.stat], ["def", "defense", 0, LIMITS.stat]].map(([k, label, lo, hi]) => [
          h("span", {}, label),
          num(c[k] ?? 0, lo, hi, (val) => { c[k] = val; commit(); }),
          num(c.top?.[k] ?? 0, lo, hi, (val) => { c.top[k] = val; commit(); })])),
      h("div", { class: "hint", style: "margin-top:10px" }, "learns"),
      c.spells.map((ls, k) => h("div", { class: "row", style: "margin-top:6px" },
        select(p.spells.map((sp, si) => [si, sp.name]), ls.spell, (v) => { ls.spell = +v; commit(); }, { "aria-label": `class ${i + 1} spell ${k + 1}` }),
        "at level", num(ls.level, 1, LIMITS.level, (v) => { ls.level = v; commit(); }),
        h("button", { class: "btn sm", "aria-label": "remove", onClick: () => { c.spells.splice(k, 1); commit(); } }, "x"))),
      h("div", { class: "row", style: "margin-top:6px" },
        h("button", { class: "btn sm", disabled: c.spells.length >= LIMITS.classSpells, onClick: () => {
          if (!p.spells.length) return alertBox("Make a spell first (on the left).");
          c.spells.push({ spell: 0, level: 1 }); commit();
        } }, "+ learn spell"),
        h("span", { class: "hint" }, `${c.spells.length} of ${LIMITS.classSpells}`)))),
    h("div", { class: "row", style: "margin-top:8px" },
      h("button", { class: "btn sm", disabled: p.classes.length >= LIMITS.classes, onClick: () => { const err = addClass(p); if (err) return alertBox(err); commit(); } }, "+ new class")),
    h("p", { class: "hint" }, `A class is a kind of fighter, like "soldier" or "mage". Its look is the character it walks around as (draw looks in the art tab). The numbers are their stats at level 1 and at level ${LIMITS.level}; levels in between step evenly from one to the other. Strength is how hard they hit, defense how little they get hurt, agility how soon they act.`));
}

// "Heals one member 11-14 HP." in plain words
function spellSays(sp) {
  const hi = sp.power, lo = hi - Math.floor(hi / 4), amt = lo === hi ? `${hi}` : `${lo}-${hi}`;
  if (sp.effect === "heal") return sp.target === "all" ? `Heals the whole party ${amt} HP each.` : `Heals one member ${amt} HP.`;
  return sp.target === "all" ? `Hits every enemy for ${amt} damage.` : `Hits one enemy for ${amt} damage.`;
}

const statLine = (st) => h("div", { class: "hint", style: "margin-top:6px" },
  `HP ${st.hp} · MP ${st.mp} · strength ${st.str} · agility ${st.agi} · defense ${st.def}`);

// XP needed for each level, as a line on a grid (colors from the page's
// own ink and line colors)
function xpGraph(t) {
  const W = 600, H = 200, L = 52, B = 24, c = h("canvas", { class: "graph", width: W * 2, height: H * 2, "aria-label": "XP needed for each level" });
  const ctx = c.getContext("2d");
  ctx.scale(2, 2);                      // drawn at 2x so it stays sharp on retina screens
  const css = getComputedStyle(document.documentElement);
  const ink = css.getPropertyValue("--ink").trim() || "#fff", line = css.getPropertyValue("--line").trim() || "#555", muted = css.getPropertyValue("--muted").trim() || "#999";
  const top = t[t.length - 1], x = (i) => L + ((W - L - 8) * i) / (t.length - 1), y = (v) => H - B - ((H - B - 10) * v) / top;
  ctx.strokeStyle = line; ctx.lineWidth = 1;
  for (const lv of [1, 5, 10, 15, 20, 25, 30]) { ctx.beginPath(); ctx.moveTo(x(lv - 1) + 0.5, 10); ctx.lineTo(x(lv - 1) + 0.5, H - B); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(L, H - B + 0.5); ctx.lineTo(W - 8, H - B + 0.5); ctx.stroke();
  ctx.fillStyle = muted; ctx.font = "12px ui-monospace, Menlo, Consolas, monospace"; ctx.textAlign = "center";
  for (const lv of [1, 5, 10, 15, 20, 25, 30]) ctx.fillText(String(lv), x(lv - 1), H - 6);
  ctx.textAlign = "left"; ctx.fillText(String(top), 2, 14);
  ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.beginPath();
  t.forEach((v, i) => (i ? ctx.lineTo(x(i), y(v)) : ctx.moveTo(x(i), y(v))));
  ctx.stroke();
  ctx.fillStyle = ink;
  t.forEach((v, i) => ctx.fillRect(x(i) - 2, y(v) - 2, 4, 4));
  return c;
}
