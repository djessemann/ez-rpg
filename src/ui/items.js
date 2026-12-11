// Items tab: the game's items (healing items, gear, key items), the gold
// the party starts with, and what each member starts out carrying.
import { h, select, num, split, alertBox, confirmBox } from "./dom.js";
import { LIMITS, isGear, canWear } from "../core/export.js";
import { newItem, removeItem } from "../core/project.js";

const KINDS = [["hp", "heals HP"], ["mp", "heals MP"], ["weapon", "weapon"], ["armor", "armor"], ["shield", "shield"], ["helmet", "helmet"], ["key", "key item"]];
const powerLabel = (it) => (it.kind === "weapon" ? "attack +" : isGear(it) ? "defense +" : "power");

export function renderItemsTab(root, app) {
  const p = app.project;
  const commit = () => { app.save(); app.render(); };
  const [stage, side] = split(root, false);

  stage.append(h("h2", { style: "margin-top:0" }, `items (${p.items.length} of ${LIMITS.items})`),
    ...p.items.map((it, i) => h("div", { class: "box", style: "margin-top:8px" },
      h("div", { class: "row" },
        h("input", { type: "text", class: "grow", value: it.name, maxlength: LIMITS.name, "aria-label": `item ${i + 1} name`,
          onChange: (e) => { it.name = e.target.value.slice(0, LIMITS.name) || it.name; commit(); } }),
        h("button", { class: "btn sm", onClick: async () => {
          if (!(await confirmBox(`Delete the item "${it.name}"?`, "delete"))) return;
          const err = removeItem(p, i);
          if (err) return alertBox(err);
          commit();
        } }, "delete")),
      h("div", { class: "row", style: "margin-top:8px" },
        select(KINDS, it.kind, (k) => { it.kind = k; commit(); }, { "aria-label": `item ${i + 1} kind` }),
        it.kind !== "key" ? h("label", { class: "row" }, powerLabel(it), num(it.power, 0, LIMITS.power, (v) => { it.power = v; commit(); })) : null,
        it.kind !== "key" ? h("label", { class: "row" }, "price", num(it.price, 0, LIMITS.price, (v) => { it.price = v; commit(); })) : null),
      isGear(it) ? h("div", { class: "row", style: "margin-top:8px" }, h("span", { class: "hint" }, "who can wear it"),
        ...p.classes.map((c, ci) => h("button", { class: "btn sm" + (canWear(it, ci) ? " on" : ""), "aria-pressed": String(canWear(it, ci)),
          onClick: () => {
            it.cant ??= [];
            it.cant = canWear(it, ci) ? [...it.cant, ci] : it.cant.filter((x) => x !== ci);
            commit();
          } }, c.name))) : null,
      h("div", { class: "hint", style: "margin-top:6px" }, itemSays(it, p)))),
    h("div", { class: "row", style: "margin-top:8px" },
      h("button", { class: "btn sm", disabled: p.items.length >= LIMITS.items, onClick: () => { const err = newItem(p); if (err) return alertBox(err); commit(); } }, "+ new item")),
    h("p", { class: "hint" }, `Use items from the pause menu (start, then ITEM). Healing items are used up. Gear is put on with EQUIP: one weapon, armor, shield and helmet each. Key items can't be used up or dropped: events check for them, like a locked door that needs a key ("when the party has" on a page, map tab). Names can be up to ${LIMITS.name} letters.`));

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
          if (m.items.length >= LIMITS.carry) { alertBox(`Each member can carry up to ${LIMITS.carry} items.`); return app.render(); }
          m.items.push(+val); commit();
        }, { "aria-label": `add item to member ${k + 1}` })))),
    h("p", { class: "hint" }, `Each member carries up to ${LIMITS.carry} items. Gear they start with is worn from the start (if their class can wear it). Give more during the game with the "give item" step (map tab), or with a chest.`));
}

// "Heals 19-25 HP. Costs 8 gold in shops." in plain words
function itemSays(it, p) {
  if (it.kind === "key") return "Can't be used up, dropped or sold.";
  if (isGear(it)) {
    const who = p.classes.filter((_, ci) => canWear(it, ci)).map((c) => c.name);
    return `Adds ${it.power} to ${it.kind === "weapon" ? "attack" : "defense"} while worn. ${who.length ? `Worn by: ${who.join(", ")}.` : "No class can wear it yet."} Costs ${it.price} gold in shops.`;
  }
  const hi = it.power, lo = hi - Math.floor(hi / 4), amt = lo === hi ? `${hi}` : `${lo}-${hi}`;
  return `Heals one member ${amt} ${it.kind === "mp" ? "MP" : "HP"}. Costs ${it.price} gold in shops.`;
}
