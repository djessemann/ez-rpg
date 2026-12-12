// The library: ready-made map tiles, characters, enemies and songs to copy
// into a game (art tab, enemies tab, music tab). A closed "library" button
// opens a box; tapping a thing adds a copy the person can then change.
import { h, alertBox } from "./dom.js";

// title: the box's heading; items: [{ name, look() -> element }];
// add(i): copies item i in and returns an error message or null.
export function libraryBox(app, kind, title, items, add, hint) {
  const v = app.view;
  v.libOpen ??= {};
  const open = !!v.libOpen[kind];
  const toggle = h("button", { class: "btn sm" + (open ? " on" : ""), "aria-pressed": String(open), "aria-label": `library: ${title}`,
    onClick: () => { v.libOpen[kind] = !open; app.render(); } }, "library");
  if (!open) return toggle;
  return h("div", {},
    toggle,
    h("div", { class: "box" },
      h("h2", { style: "margin-top:0" }, `library: ${title}`),
      h("div", { class: "lib" + (kind === "enemies" ? " enemies" : "") }, items.map((it, i) =>
        h("button", { "aria-label": `add ${it.name}`, title: `add ${it.name}`, onClick: () => {
          const err = add(i);
          if (err) alertBox(err);
        } }, it.look(), h("span", {}, it.name)))),
      h("p", { class: "hint" }, hint)));
}
