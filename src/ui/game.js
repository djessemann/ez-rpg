// Game tab: title, saving and loading, space used, switches, and export.
import { h, split, seg } from "./dom.js";
import { buildRom, LIMITS } from "../core/export.js";
import { newProject, switchName, counterName } from "../core/project.js";
import { loadEngine } from "./play.js";

const slug = (s) => (s || "game").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "game";

function download(data, name, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = h("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function renderGameTab(root, app) {
  const p = app.project;
  const commit = () => { app.save(); app.render(); };
  const [stage, side] = split(root, false);

  stage.append(h("h2", { style: "margin-top:0" }, "title"),
    h("input", { type: "text", value: p.title, onChange: (e) => { p.title = e.target.value.slice(0, 40) || p.title; commit(); } }));

  // after losing
  stage.append(h("h2", {}, "after losing"),
    seg([["gold", "wake up, lose half the gold"], ["save", "game over, back to the last save"]], p.afterLosing ?? "gold",
      (v) => { p.afterLosing = v; commit(); }),
    h("p", { class: "hint" }, p.afterLosing === "save"
      ? "When everyone falls: GAME OVER, then the game goes back to the last save. Everything since then is lost. If they never saved, it goes to the title screen."
      : "When everyone falls, the party wakes up where they last saved (or at the start) with full HP and MP and half their gold. They keep their levels, items and everything else, like Dragon Quest."));

  // export + budget
  const status = h("div");
  stage.append(h("h2", {}, "export"), status,
    h("div", { class: "row" },
      h("button", { class: "btn", onClick: async () => {
        try {
          const { rom } = buildRom(p, await loadEngine());
          download(rom, slug(p.title) + ".nes", "application/octet-stream");
        } catch (e) { alert("Can't build the game yet: " + e.message); }
      } }, "download .nes rom")),
    h("p", { class: "hint" }, "The ROM runs in NES emulators (like Mesen, FCEUX or Delta) and on flash carts."));

  loadEngine().then((engine) => {
    try {
      const { report: r } = buildRom(p, engine);
      const meter = (label, used, max) => [
        h("div", { class: "row" }, h("span", { class: "grow hint" }, label), h("span", { class: "hint" }, `${used} / ${max}`)),
        h("div", { class: "meter" }, h("div", { style: `width:${Math.min(100, (used / max) * 100)}%` }))];
      status.replaceChildren(
        ...meter("rom space (bytes)", r.bytesUsed, r.bytesUsed + r.bytesFree),
        ...meter("tile pieces (8x8)", r.pieces, r.piecesMax),
        ...meter("maps", p.maps.length, LIMITS.maps),
        ...meter("characters", p.chars.length, LIMITS.chars));
    } catch (e) {
      status.replaceChildren(h("div", { class: "err" }, "Problem: ", e.message));
    }
  }).catch((e) => status.replaceChildren(h("div", { class: "err" }, e.message)));

  // switches
  side.append(h("h2", {}, "switches"),
    h("div", {}, p.switches.length ? p.switches.map((_, i) => h("div", { class: "row", style: "margin-top:6px" },
      h("span", { class: "hint", style: "width:28px" }, String(i + 1)),
      h("input", { type: "text", class: "grow", value: switchName(p, i), onChange: (e) => { p.switches[i] = e.target.value.slice(0, 32); commit(); } })))
      : h("p", { class: "hint" }, "No switches yet.")),
    h("p", { class: "hint" }, "Switches remember things that happened, like \"got the key\". Events can turn them on or off, and pages can depend on them. Add them from an event's commands."));

  // counters
  side.append(h("h2", {}, `counters (${p.variables.length} of ${LIMITS.variables})`),
    h("div", {}, p.variables.length ? p.variables.map((_, i) => h("div", { class: "row", style: "margin-top:6px" },
      h("span", { class: "hint", style: "width:28px" }, String(i + 1)),
      h("input", { type: "text", class: "grow", value: counterName(p, i), onChange: (e) => { p.variables[i] = e.target.value.slice(0, 32); commit(); } })))
      : h("p", { class: "hint" }, "No counters yet.")),
    h("p", { class: "hint" }, "Counters are numbers from 0 to 255 that start at 0, like \"times talked to the guard\". Events can set them or add and subtract, and pages can wait until one is high enough."));

  // file
  const file = h("input", { type: "file", accept: ".json,application/json", style: "display:none", onChange: (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try { app.replace(JSON.parse(r.result)); }
      catch (err) { alert("Couldn't open that file: " + err.message); }
    };
    r.readAsText(f);
  } });
  side.append(h("h2", {}, "project file"),
    h("div", { class: "row" },
      h("button", { class: "btn sm", onClick: () => download(JSON.stringify(p), slug(p.title) + ".ezrpg.json", "application/json") }, "save to file"),
      h("button", { class: "btn sm", onClick: () => file.click() }, "open file"),
      h("button", { class: "btn sm", onClick: () => {
        if (confirm("Start over with the sample project? Save your current one to a file first if you want to keep it.")) app.replace(newProject());
      } }, "new project"),
      file),
    h("p", { class: "hint" }, "Your project is saved in this browser automatically. Save it to a file to back it up or move it to another device."));
}
