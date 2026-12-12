// Enemies tab: each enemy's picture (small 48x48 or big 80x80, 3 colors on
// black), its stats, and what it gives when beaten. Below: enemy groups,
// the sets of enemies a battle is against, and battle zones (which groups
// attack while walking, and how often; painted on maps in the map tab).
import { h, seg, num, split, select, alertBox, confirmBox, meter } from "./dom.js";
import { drawArt, nesCss } from "../core/nes.js";
import { LIMITS, enemySize, enemyWidth, groupProblem, enemyBudget } from "../core/export.js";
import { newEnemy, removeEnemy, resizeEnemy, clone, newGroup, removeGroup, groupLabel, newZone, removeZone, addLibraryEnemy } from "../core/project.js";
import { LIBRARY } from "../core/library.js";
import { libraryBox } from "./library.js";
import { zoneRateSays } from "./map.js";
import { undoButtons } from "./undo.js";
import { pixelEditor, colorBar, nesGrid } from "./pixel.js";
import { importEnemy, enemyOver } from "./importpic.js";
import { winRate, fightsToLevel } from "../core/battlesim.js";

const pal4 = (e) => [0x0f, ...e.pal];

function thumb(e, cls) {
  const n = enemySize(e), c = h("canvas", { class: cls, width: n, height: n });
  const ctx = c.getContext("2d", { willReadFrequently: true });
  for (let ty = 0; ty < n; ty += 16)
    for (let tx = 0; tx < n; tx += 16) {
      let px = "";
      for (let y = 0; y < 16; y++) px += e.px.slice((ty + y) * n + tx, (ty + y) * n + tx + 16);
      drawArt(ctx, px, pal4(e), tx, ty);
    }
  return c;
}

export function renderEnemiesTab(root, app) {
  const p = app.project, v = app.view;
  const commit = () => { app.save(); app.render(); };
  const [stage, side] = split(root);
  const add = (size) => { const err = newEnemy(p, size); if (err) return alertBox(err); v.enemyEdit = p.enemies.length - 1; commit(); };

  side.append(h("h2", { style: "margin-top:0" }, `enemies (${p.enemies.length} of ${LIMITS.enemies})`),
    p.enemies.length ? h("div", { class: "picker enemies" }, p.enemies.map((e, i) => {
      const c = thumb(e, "px" + (i === v.enemyEdit ? " on" : ""));
      c.title = e.name;
      c.addEventListener("click", () => { v.enemyEdit = i; app.render(); });
      return c;
    })) : h("p", { class: "hint" }, "No enemies yet."),
    h("div", { class: "row", style: "margin-top:8px" },
      h("button", { class: "btn sm", disabled: p.enemies.length >= LIMITS.enemies, onClick: () => add("small") }, "+ small"),
      h("button", { class: "btn sm", disabled: p.enemies.length >= LIMITS.enemies, onClick: () => add("big") }, "+ big")),
    h("div", { style: "margin-top:8px" }, libraryBox(app, "enemies", "enemies",
      LIBRARY.enemies.map((le) => ({ name: le.name, look: () => thumb(le, "px") })),
      (i) => {
        const err = addLibraryEnemy(p, LIBRARY.enemies[i]);
        if (err) return err;
        v.enemyEdit = p.enemies.length - 1; commit(); return null;
      }, "Tap one to add a copy, with its colors and starting stats. Change anything you like, then put it in a group below.")));

  if (!p.enemies.length) {
    stage.append(h("p", { class: "hint" }, "Enemies are what your party fights. Add one, draw it, and give it stats. Then start a battle from a person or event with the \"start battle\" step."));
    return;
  }
  v.enemyEdit = Math.max(0, Math.min(v.enemyEdit ?? 0, p.enemies.length - 1));
  const e = p.enemies[v.enemyEdit], n = enemySize(e);
  v.enemyColor ??= 0;

  side.append(h("div", { class: "box" },
    h("div", { class: "row" },
      h("input", { type: "text", class: "grow", value: e.name, maxlength: LIMITS.name, "aria-label": "enemy name",
        onChange: (ev) => { e.name = ev.target.value.slice(0, LIMITS.name) || e.name; commit(); } }),
      h("button", { class: "btn sm", disabled: p.enemies.length >= LIMITS.enemies, onClick: () => {
        if (p.enemies.length >= LIMITS.enemies) return alertBox(`The limit is ${LIMITS.enemies} enemies.`);
        p.enemies.push({ ...clone(e), name: e.name.slice(0, LIMITS.name - 1) + "2" });
        v.enemyEdit = p.enemies.length - 1; commit();
      } }, "copy"),
      h("button", { class: "btn sm", onClick: async () => {
        if (!(await confirmBox(`Delete "${e.name}"?`, "delete"))) return;
        const err = removeEnemy(p, v.enemyEdit);
        if (err) return alertBox(err);
        app.clearHistory();
        v.enemyEdit = Math.max(0, v.enemyEdit - 1); commit();
      } }, "delete")),
    h("div", { class: "row", style: "margin-top:8px" },
      h("button", { class: "btn sm", onClick: () => importEnemy(app, e, commit) }, "import picture")),
    h("div", { class: "row", style: "margin-top:8px" }, "size",
      seg([["small", `small ${LIMITS.smallEnemy}`], ["big", `big ${LIMITS.bigEnemy}`]], e.size, async (sz) => {
        if (sz === e.size) return;
        if (sz === "small" && !(await confirmBox("Making it small cuts off the right and bottom of the picture. Go ahead?", "make small"))) return;
        resizeEnemy(e, sz); app.clearHistory(); commit();
      })),
    ...budgetMeters(p, v.enemyEdit),
    h("h2", {}, "colors"),
    h("div", { class: "row" },
      h("div", { class: "swatches" }, [0, 1, 2].map((k) => h("div", {
        class: "swatch" + (v.enemyColor === k ? " on" : ""), style: `background:${nesCss(e.pal[k])}`, title: `color ${k + 2}`,
        onClick: () => { v.enemyColor = k; app.render(); },
      }))),
      h("span", { class: "hint" }, "tap a box, then a color")),
    nesGrid(e.pal[v.enemyColor], (idx) => { e.pal[v.enemyColor] = idx; commit(); }),
    h("h2", {}, "stats"),
    h("div", { class: "stats" },
      [["hp", "HP", 1, LIMITS.hp], ["atk", "attack", 0, LIMITS.stat], ["def", "defense", 0, LIMITS.stat], ["agi", "agility", 0, LIMITS.stat],
        ["xp", "XP given", 0, LIMITS.reward], ["gold", "gold given", 0, LIMITS.reward]].map(([k, label, lo, hi]) =>
        h("label", { class: "row" }, h("span", { class: "grow" }, label), num(e[k] ?? 0, lo, hi, (val) => { e[k] = val; commit(); })))),
    h("p", { class: "hint" }, "More attack against less defense means more damage. Agility decides who acts first."),
    h("h2", {}, "spell"),
    h("div", { class: "row" }, "casts",
      select([[-1, "nothing"], ...p.spells.map((sp, k) => [k, sp.name])], e.spell ?? -1, (val) => { e.spell = +val; commit(); }, { "aria-label": "enemy spell" }),
      e.spell >= 0 ? seg([[1, "sometimes"], [2, "often"], [3, "mostly"]], e.often ?? 1, (val) => { e.often = val; commit(); }) : null),
    h("p", { class: "hint" }, e.spell >= 0 ? "Sometimes is 1 turn in 4, often 2 in 4, mostly 3 in 4. Enemies never run out of MP. Damage spells hit the party; healing spells heal the enemies." : "Make spells in the party tab.")));

  side.append(groupsSection(app, commit), zonesSection(app, commit));

  stage.append(
    pixelEditor({ app, key: `enemy:${v.enemyEdit}`, px: e.px, pal: pal4(e), transparent: false, size: n,
      onChange: (px) => {
        const over = enemyOver(p, e, px);
        if (over) { app.render(); return alertBox(over); }   // the stroke is dropped
        if (app.record({ list: "enemies", owner: e, obj: e, key: "px", before: e.px, after: px, where: { tab: "enemies" } })) { e.px = px; commit(); }
      } }),
    colorBar(app, pal4(e), false),
    undoButtons(app),
    h("p", { class: "hint" }, "Black is the background and the lines. On the battle screen enemies stand side by side on black."));
}

// Picture pieces: this enemy's own, and the most any group it's in uses
// together (a battle loads all of a group's enemies at once).
function budgetMeters(p, ei) {
  const b = enemyBudget(p, ei);
  return [
    meter("this picture's pieces (8x8)", b.own, b.max),
    b.worstGroup >= 0 && meter(`with the others in group ${b.worstGroup + 1}`, b.worst, b.max),
    h("p", { class: "hint" }, "Empty and repeated 8x8 squares are free." + (b.worstGroup >= 0 ? " Its fullest group is shown: all the enemies in a group have to fit together." : " It's not in a group yet.")),
  ].filter(Boolean);
}

// Groups: who you fight together. Each shows as a lineup on black, the way
// the battle screen will (small and big at their real sizes).
function groupsSection(app, commit) {
  const p = app.project, v = app.view;
  const addGroup = () => {
    const err = newGroup(p, [v.enemyEdit ?? 0]);
    if (err) return alertBox(err);
    commit();
  };
  return h("div", {},
    h("h2", {}, `enemy groups (${p.groups.length} of ${LIMITS.groups})`),
    h("p", { class: "hint" }, "A battle is against a group: up to 4 small or 2 big enemies, of up to 3 different kinds. Tap an enemy in a group to take it out."),
    p.groups.map((g, gi) => {
      const room = g.enemies.reduce((a, id) => a + enemyWidth(p.enemies[id] ?? {}), 0);
      const bad = groupProblem(p, g);
      return h("div", { class: "box" },
        h("div", { class: "row" }, h("b", { class: "grow" }, `group ${gi + 1}`),
          h("button", { class: "btn sm", onClick: () => {
            const err = removeGroup(p, gi);
            if (err) return alertBox(err);
            commit();
          } }, "delete")),
        h("div", { class: "lineup" }, g.enemies.map((id, k) => {
          const e = p.enemies[id];
          if (!e) return null;
          const c = thumb(e, "");
          c.title = `${e.name}: tap to take out`;
          c.style.width = c.style.height = enemySize(e) + "px";
          c.addEventListener("click", () => {
            if (g.enemies.length <= 1) return alertBox("A group needs at least one enemy. Delete the group instead.");
            g.enemies.splice(k, 1); commit();
          });
          return c;
        })),
        h("div", { class: "row", style: "margin-top:8px" },
          select([["", "+ add enemy"], ...p.enemies.map((e, k) => [k, e.name])], "", (val) => {
            if (val === "") return;
            const next = { enemies: [...g.enemies, +val] };
            const err = groupProblem(p, next);
            if (err) { alertBox(err); return app.render(); }
            g.enemies = next.enemies; commit();
          }, { "aria-label": `add enemy to group ${gi + 1}` }),
          h("span", { class: "hint" }, `room ${room} of ${LIMITS.groupWidth}`)),
        bad ? h("p", { class: "hint" }, bad) : null);
    }),
    h("div", { class: "row", style: "margin-top:8px" },
      h("button", { class: "btn sm", disabled: p.groups.length >= LIMITS.groups, onClick: addGroup }, "+ group")));
}

// "try it": the battle simulator (core/battlesim.js) for one zone. Results
// stay in the view so they survive a re-render.
function simBox(p, zi, v) {
  v.sim ??= {};
  const s = (v.sim[zi] ??= { lv: 1, to: 5, win: null, lvl: null });
  const pct = (x) => Math.round(x * 100);
  const winOut = h("p", { class: "hint", "aria-live": "polite" }, s.win ?? "");
  const lvlOut = h("p", { class: "hint", "aria-live": "polite" }, s.lvl ?? "");
  const leader = p.party[0].name;
  return h("div", { style: "margin-top:10px;border-top:1px solid var(--line);padding-top:8px" },
    h("div", { class: "lbl" }, "try it"),
    h("div", { class: "row", style: "margin-top:6px" }, "party at level", num(s.lv, 1, LIMITS.level, (n) => { s.lv = n; }),
      h("button", { class: "btn sm", onClick: () => {
        const w = winRate(p, zi, s.lv);
        s.win = !w ? "Its groups have no enemies." :
          `At level ${s.lv}, fresh from the inn, the party wins ${pct(w.win)}% of battles here.` +
          (w.win ? ` A win takes about ${Math.max(1, Math.round(w.turns))} ${Math.round(w.turns) > 1 ? "rounds" : "round"} and costs about ${pct(w.hpLost)}% of the party's HP.` : "");
        winOut.textContent = s.win;
      } }, "fight 300 times")),
    winOut,
    h("div", { class: "row" }, "level up here to", num(s.to, 2, LIMITS.level, (n) => { s.to = n; }),
      h("button", { class: "btn sm", onClick: () => {
        const r = fightsToLevel(p, zi, s.to);
        const start = Math.max(1, p.party[0].level ?? 1);
        s.lvl = !r ? "Its groups have no enemies." :
          start >= s.to ? `${leader} starts at level ${start} already.` :
          r.stuck ? `${leader} doesn't reach level ${s.to} here, even after 3000 battles: too little XP, or the party keeps losing.` :
          `From the start (${leader} at level ${start}), it takes about ${r.fights} battles here for ${leader} to reach level ${s.to}` +
          `${r.rests ? `, with ${r.rests} ${r.rests === 1 ? "rest" : "rests"} at an inn` : ""}${r.losses ? ` and ${r.losses} lost ${r.losses === 1 ? "battle" : "battles"}` : ""}. They'd pick up about ${r.gold} gold.`;
        lvlOut.textContent = s.lvl;
      } }, "count battles")),
    lvlOut,
    h("p", { class: "hint" }, "The party plays simply: it heals when someone is low, uses spells that hit everyone against crowds, and otherwise fights. It never runs or uses items, and wears the gear it starts with."));
}

// Battle zones: a zone sends one of its groups at random while you walk.
function zonesSection(app, commit) {
  const p = app.project;
  const label = (gi) => `group ${gi + 1}: ${groupLabel(p, p.groups[gi])}`;
  return h("div", {},
    h("h2", {}, `battle zones (${p.zones.length} of ${LIMITS.zones})`),
    h("p", { class: "hint" }, `Enemies attack at random while you walk in a zone. Each battle is one of the zone's groups, picked at random. Put zones on maps with the battles tool in the map tab.`),
    p.zones.map((z, zi) => h("div", { class: "box" },
      h("div", { class: "row" },
        h("span", {}, `${zi + 1}`),
        h("input", { type: "text", class: "grow", value: z.name, maxlength: 16, "aria-label": `zone ${zi + 1} name`,
          onChange: (ev) => { z.name = ev.target.value.slice(0, 16) || z.name; commit(); } }),
        h("button", { class: "btn sm", onClick: async () => {
          if (!(await confirmBox(`Delete the battle zone "${z.name}"? Maps that use it lose those battles.`, "delete"))) return;
          removeZone(p, zi); app.clearHistory(); commit();
        } }, "delete")),
      h("div", { class: "row", style: "margin-top:8px" }, "how often",
        seg([[1, "rarely"], [2, "sometimes"], [3, "often"]], z.rate, (val) => { z.rate = val; commit(); })),
      h("div", { class: "hint", style: "margin-top:4px" }, zoneRateSays(z.rate) + "."),
      z.groups.map((gi, k) => h("div", { class: "row", style: "margin-top:6px" },
        h("span", { class: "grow" }, p.groups[gi] ? label(gi) : "?"),
        h("button", { class: "btn sm", "aria-label": "remove", onClick: () => { z.groups.splice(k, 1); commit(); } }, "x"))),
      z.groups.length ? null : h("p", { class: "hint" }, "No groups yet, so no battles happen here."),
      h("div", { class: "row", style: "margin-top:6px" },
        select([["", "+ add group"], ...p.groups.map((_, gi) => [gi, label(gi)])], "", (val) => {
          if (val === "") return;
          if (z.groups.length >= LIMITS.zoneGroups) { alertBox(`A zone can send up to ${LIMITS.zoneGroups} groups.`); return app.render(); }
          z.groups.push(+val); commit();
        }, { "aria-label": `add group to zone ${zi + 1}` }),
        h("span", { class: "hint" }, `${z.groups.length} of ${LIMITS.zoneGroups}`)),
      z.groups.length ? simBox(p, zi, app.view) : null)),
    h("div", { class: "row", style: "margin-top:8px" },
      h("button", { class: "btn sm", disabled: p.zones.length >= LIMITS.zones, onClick: () => { const err = newZone(p); if (err) return alertBox(err); commit(); } }, "+ zone")));
}
