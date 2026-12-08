// app.js — shell: state, saving, header and tabs. Each tab lives in src/ui/.
import { h } from "./ui/dom.js";
import { newProject, normalize } from "./core/project.js";
import { createHistory, clearHistory, record, undo, redo } from "./core/history.js";
import { renderMapTab } from "./ui/map.js";
import { renderArtTab } from "./ui/art.js";
import { renderPlayTab, stopPlay } from "./ui/play.js";
import { renderGameTab } from "./ui/game.js";
import { renderPartyTab } from "./ui/party.js";
import { renderEnemiesTab } from "./ui/enemies.js";
import { renderItemsTab } from "./ui/items.js";
import { renderMusicTab } from "./ui/music.js";
import { stopPreview } from "./ui/preview.js";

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
  // Drawing undo (map painting, pixel art). See src/core/history.js.
  history: createHistory(),
  record(step) { return record(this.history, step); },
  undo() { this._step(undo(this.history, this.project)); },
  redo() { this._step(redo(this.history, this.project)); },
  _step(s) {
    if (!s) return;
    // Jump to where the change happened, so you can see what undo did.
    const p = this.project, v = this.view;
    this.tab = s.where.tab;
    if (s.list === "maps") { v.map = p.maps.indexOf(s.owner); v.tool = "paint"; v.event = null; }
    else if (s.list === "tiles") { v.artKind = "tiles"; v.tileEdit = p.tiles.indexOf(s.owner); }
    else if (s.list === "enemies") { v.enemyEdit = p.enemies.indexOf(s.owner); }
    else { v.artKind = "chars"; v.charEdit = p.chars.indexOf(s.owner); v.dir = s.key; if (s.where.frame != null) v.frame = s.where.frame; }
    this.save();
    render();
  },
  clearHistory() { clearHistory(this.history); },
  replace(project) {
    this.project = normalize(project);
    clearHistory(this.history);
    this.view.map = 0; this.view.event = null; this.view.page = 0;
    this.view.tileEdit = Math.min(1, this.project.tiles.length - 1); this.view.charEdit = 0;
    this.save();
    render();
  },
  render: () => render(),
};

const TABS = [["map", "map"], ["art", "art"], ["party", "party"], ["enemies", "enemies"], ["items", "items"], ["music", "music"], ["play", "play"], ["game", "game"]];
const root = document.getElementById("app");

function render() {
  if (app.tab !== "play") stopPlay();
  if (app.tab !== "music") stopPreview();
  const body = h("main");
  root.replaceChildren(
    h("header", {},
      h("h1", {}, "ez-rpg"),
      h("span", { class: "hint" }, app.project.title),
      h("div", { class: "tabs" }, TABS.map(([k, label]) =>
        h("button", { class: app.tab === k ? "on" : "", onClick: () => { app.tab = k; render(); } }, label)))),
    body);
  ({ map: renderMapTab, art: renderArtTab, party: renderPartyTab, enemies: renderEnemiesTab, items: renderItemsTab, music: renderMusicTab, play: renderPlayTab, game: renderGameTab })[app.tab](body, app);
}

// Ctrl/Cmd+Z = undo, Shift+Ctrl/Cmd+Z or Ctrl+Y = redo. Text boxes keep their own undo.
window.addEventListener("keydown", (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  if (e.target.closest?.("input, textarea, select")) return;
  const k = e.key.toLowerCase();
  if (k === "z" && !e.shiftKey) { e.preventDefault(); app.undo(); }
  else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); app.redo(); }
});

render();
