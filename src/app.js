// app.js — shell: state, saving, header and tabs. Each tab lives in src/ui/.
import { h } from "./ui/dom.js";
import { newProject, normalize } from "./core/project.js";
import { renderMapTab } from "./ui/map.js";
import { renderArtTab } from "./ui/art.js";
import { renderPlayTab, stopPlay } from "./ui/play.js";
import { renderGameTab } from "./ui/game.js";

const LS_KEY = "ez-rpg-v1";

function load() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) return normalize(JSON.parse(raw));
  } catch { /* fall through to a fresh project */ }
  return newProject();
}

export const app = {
  project: load(),
  tab: "map",
  // per-tab view state lives here so it survives tab switches
  view: { map: 0, tool: "paint", tile: 1, event: null, page: 0, artKind: "tiles", tileEdit: 1, charEdit: 0, dir: "down", frame: 0, color: 1 },
  save() {
    clearTimeout(this._t);
    this._t = setTimeout(() => {
      try { localStorage.setItem(LS_KEY, JSON.stringify(this.project)); } catch { /* storage full or blocked */ }
    }, 250);
  },
  replace(project) {
    this.project = normalize(project);
    this.view.map = 0; this.view.event = null; this.view.page = 0;
    this.view.tileEdit = Math.min(1, this.project.tiles.length - 1); this.view.charEdit = 0;
    this.save();
    render();
  },
  render: () => render(),
};

const TABS = [["map", "map"], ["art", "art"], ["play", "play"], ["game", "game"]];
const root = document.getElementById("app");

function render() {
  if (app.tab !== "play") stopPlay();
  const body = h("main");
  root.replaceChildren(
    h("header", {},
      h("h1", {}, "ez-rpg"),
      h("span", { class: "hint" }, app.project.title),
      h("div", { class: "tabs" }, TABS.map(([k, label]) =>
        h("button", { class: app.tab === k ? "on" : "", onClick: () => { app.tab = k; render(); } }, label)))),
    body);
  ({ map: renderMapTab, art: renderArtTab, play: renderPlayTab, game: renderGameTab })[app.tab](body, app);
}

render();
