// Party tab: the 3 party members (name, class) and the classes (name, look).
// Stats, growth and spells join classes in later steps of phase 3.
import { h, select, num, split } from "./dom.js";
import { artCanvas } from "../core/nes.js";
import { LIMITS } from "../core/export.js";
import { addClass, removeClass, memberChar } from "../core/project.js";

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
          select(p.classes.map((c, i) => [i, c.name]), m.cls, (val) => { m.cls = +val; commit(); })))))),
    h("p", { class: "hint" }, `The party is always 3. They walk in a line behind the leader. Names can be up to ${LIMITS.name} letters.`));

  // classes
  side.append(h("h2", {}, `classes (${p.classes.length} of ${LIMITS.classes})`),
    ...p.classes.map((c, i) => h("div", { class: "box", style: "margin-top:8px" },
      h("div", { class: "row" },
        h("input", { type: "text", class: "grow", value: c.name, "aria-label": `class ${i + 1} name`,
          onChange: (e) => { c.name = e.target.value.slice(0, 16) || c.name; commit(); } }),
        h("button", { class: "btn sm", disabled: p.classes.length <= 1, onClick: () => {
          if (!confirm(`Delete the class "${c.name}"?`)) return;
          const err = removeClass(p, i);
          if (err) return alert(err);
          commit();
        } }, "delete")),
      h("div", { class: "row", style: "margin-top:8px" }, "look",
        h("div", { class: "picker" }, p.chars.map((ch, ci) => {
          const cv = look(ci, "px" + (ci === c.char ? " on" : ""));
          cv.title = ch.name;
          cv.addEventListener("click", () => { c.char = ci; commit(); });
          return cv;
        }))),
      h("div", { class: "stats", style: "margin-top:8px" },
        [["hp", "HP", 1, LIMITS.hp], ["mp", "MP", 0, LIMITS.hp], ["str", "strength", 0, LIMITS.stat],
          ["agi", "agility", 0, LIMITS.stat], ["def", "defense", 0, LIMITS.stat]].map(([k, label, lo, hi]) =>
          h("label", { class: "row" }, h("span", { class: "grow" }, label), num(c[k] ?? 0, lo, hi, (val) => { c[k] = val; commit(); })))))),
    h("div", { class: "row", style: "margin-top:8px" },
      h("button", { class: "btn sm", onClick: () => { const err = addClass(p); if (err) return alert(err); commit(); } }, "+ new class")),
    h("p", { class: "hint" }, "A class is a kind of fighter, like \"soldier\" or \"mage\". Its look is the character it walks around as (draw looks in the art tab). The numbers are where members of this class start, at level 1. Strength is how hard they hit, defense how little they get hurt, agility how soon they act."));
}
