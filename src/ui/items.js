// Items tab: the game's items (healing and key items), the gold the party
// starts with, and what each member starts out carrying.
import { h, select, num, split, seg } from "./dom.js";
import { LIMITS } from "../core/export.js";
import { newItem, removeItem } from "../core/project.js";

const KINDS = [["hp", "heals HP"], ["mp", "heals MP"], ["key", "key item"]];

export function renderItemsTab(root, app) {
  const p = app.project;
  const commit = () => { app.save(); app.render(); };
  const [stage, side] = split(root, false);

  stage.append(h("h2", { style: "margin-top:0" }, `items (${p.items.length} of ${LIMITS.items})`),
    ...p.items.map((it, i) => h("div", { class: "box", style: "margin-top:8px" },
      h("div", { class: "row" },
        h("input", { type: "text", class: "grow", value: it.name, maxlength: LIMITS.name, "aria-label": `item ${i + 1} name`,
          onChange: (e) => { it.name = e.target.value.slice(0, LIMITS.name) || it.name; commit(); } }),
        h("button", { class: "btn sm", onClick: () => {
          if (!confirm(`Delete the item "${it.name}"?`)) return;
          const err = removeItem(p, i);
          if (err) return alert(err);
          commit();
        } }, "delete")),
      h("div", { class: "row", style: "margin-top:8px" },
        seg(KINDS, it.kind, (k) => { it.kind = k; commit(); }),
        it.kind !== "key" ? h("label", { class: "row" }, "power", num(it.power, 0, LIMITS.power, (v) => { it.power = v; commit(); })) : null,
        it.kind !== "key" ? h("label", { class: "row" }, "price", num(it.price, 0, LIMITS.price, (v) => { it.price = v; commit(); })) : null),
      h("div", { class: "hint", style: "margin-top:6px" }, itemSays(it)))),
    h("div", { class: "row", style: "margin-top:8px" },
      h("button", { class: "btn sm", onClick: () => { const err = newItem(p); if (err) return alert(err); commit(); } }, "+ new item")),
    h("p", { class: "hint" }, `Use items from the pause menu (start, then ITEM). Healing items are used up. Key items can't be used up or dropped: events check for them, like a locked door that needs a key ("when the party has" on a page, map tab). Names can be up to ${LIMITS.name} letters.`));

  side.append(h("h2", { style: "margin-top:0" }, "starting gold"),
    h("div", { class: "row" }, num(p.gold ?? 0, 0, LIMITS.gold, (v) => { p.gold = v; commit(); }), h("span", { class: "hint" }, `up to ${LIMITS.gold}`)),
    h("h2", {}, "starting items"),
    ...p.party.map((m, k) => h("div", { class: "box", style: "margin-top:8px" },
      h("div", { class: "row" }, h("b", { class: "grow" }, m.name), h("span", { class: "hint" }, `${m.items.length} of ${LIMITS.carry}`)),
      m.items.map((id, s) => h("div", { class: "row", style: "margin-top:6px" },
        h("span", { class: "grow" }, p.items[id]?.name ?? "?"),
        h("button", { class: "btn sm", "aria-label": "remove", onClick: () => { m.items.splice(s, 1); commit(); } }, "x"))),
      h("div", { class: "row", style: "margin-top:6px" },
        select([["", "+ add item"], ...p.items.map((it, i) => [i, it.name])], "", (val) => {
          if (val === "") return;
          if (m.items.length >= LIMITS.carry) { alert(`Each member can carry up to ${LIMITS.carry} items.`); return app.render(); }
          m.items.push(+val); commit();
        }, { "aria-label": `add item to member ${k + 1}` })))),
    h("p", { class: "hint" }, `Each member carries up to ${LIMITS.carry} items. Give more during the game with the "give item" step (map tab), or with a chest.`));
}

// "Heals 19-25 HP. Sells for 4 gold." in plain words
function itemSays(it) {
  if (it.kind === "key") return "Can't be used up, dropped or sold.";
  const hi = it.power, lo = hi - Math.floor(hi / 4), amt = lo === hi ? `${hi}` : `${lo}-${hi}`;
  return `Heals one member ${amt} ${it.kind === "mp" ? "MP" : "HP"}. Costs ${it.price} gold in shops.`;
}
