// Music tab: songs imported from nes-tracker save files, and which song
// plays where (the title screen, each map). No music editing here: songs
// are made and changed in nes-tracker (see docs/DECISIONS.md, "Music").
import { h, select, split, download, alertBox, confirmBox } from "./dom.js";
import { LIMITS } from "../core/export.js";
import { readSong, songLength, songFile, SONG_NAME } from "../core/music.js";
import { addSong, removeSong, clone } from "../core/project.js";
import { LIBRARY } from "../core/library.js";
import { SFX } from "../core/sfx.js";
import { startPreview, stopPreview, previewing, previewPart, playEffect } from "./preview.js";

export const sfxOptions = () => SFX.map((s, i) => [i, s.name]);
export const songOptions = (p) => [["", "none"], ...(p.songs ?? []).map((s, i) => [i, s.name])];
const pick = (val) => (val === "" ? null : +val);
const SLOT_NAMES = { title: "title screen", battle: "battles", victory: "winning", levelup: "level up", inn: "the inn", gameover: "game over", theend: "the end" };

// ask for nes-tracker files, then call got(song, fileName) for each
// the library's songs: listen, then add a copy
function songLibrary(app, commit) {
  const p = app.project;
  return h("div", { class: "box" },
    h("h2", { style: "margin-top:0" }, "library: songs"),
    ...LIBRARY.songs.map((s) => {
      const playing = previewing() === s;
      const { seconds } = songLength(s);
      return h("div", { class: "row", style: "margin-top:6px" },
        h("button", { class: "btn sm" + (playing ? " on" : ""), "aria-label": playing ? `stop ${s.name}` : `play ${s.name}`, onClick: () => {
          if (previewing() === s) stopPreview(); else startPreview(s, () => {});
          app.render();
        } }, playing ? "stop" : "play"),
        h("span", { class: "lbl grow" }, s.name, h("span", { class: "hint" }, ` ${seconds} seconds`)),
        h("button", { class: "btn sm", "aria-label": `add ${s.name}`, disabled: p.songs.length >= LIMITS.songs, onClick: () => {
          const err = addSong(p, clone(s));
          if (err) return alertBox(err);
          commit();
        } }, "+ add"));
    }),
    h("p", { class: "hint" }, "Ready-made songs. Add one to your songs, then pick where it plays. Save file opens it in nes-tracker if you want to change it."));
}

function chooseFiles(multiple, got) {
  const input = h("input", { type: "file", accept: ".json,application/json", multiple, style: "display:none" });
  input.addEventListener("change", async () => {
    for (const f of input.files) {
      try { got(readSong(await f.text(), f.name), f.name); }
      catch (e) { alertBox(`${f.name}: ${e.message}`); }
    }
    input.remove();
  });
  document.body.append(input);
  input.click();
}

export function renderMusicTab(root, app) {
  const p = app.project;
  p.songs ??= []; p.music ??= {};
  const commit = () => { app.save(); app.render(); };
  const [stage, side] = split(root, false);
  const usedBy = (i) => [
    ...Object.entries(SLOT_NAMES).filter(([k]) => p.music[k] === i).map(([, n]) => n),
    ...p.maps.filter((m) => m.song === i).map((m) => m.name),
  ];

  stage.append(h("h2", { style: "margin-top:0" }, `songs (${p.songs.length} of ${LIMITS.songs})`),
    ...p.songs.map((s, i) => {
      const { parts, seconds } = songLength(s);
      const used = usedBy(i);
      const playing = previewing() === s;
      const now = h("span", { class: "hint", id: "song-now" }, playing ? `playing part ${previewPart()} of ${parts}` : "");
      const playBtn = h("button", { class: "btn sm" + (playing ? " on" : ""), "aria-label": playing ? `stop ${s.name}` : `play ${s.name}`, onClick: () => {
        if (previewing() === s) stopPreview();
        else startPreview(s, (part) => {
          const el = document.getElementById("song-now");   // (the tab may have been redrawn since)
          if (el) el.textContent = `playing part ${part} of ${parts}`;
        });
        app.render();
      } }, playing ? "stop" : "play");
      return h("div", { class: "box", style: "margin-top:8px" },
        h("div", { class: "row" },
          playBtn,
          h("input", { type: "text", class: "grow", value: s.name, maxlength: SONG_NAME, "aria-label": `song ${i + 1} name`,
            onChange: (e) => { s.name = e.target.value.trim().slice(0, SONG_NAME) || s.name; commit(); } }),
          h("button", { class: "btn sm", onClick: () => chooseFiles(false, (n) => {
            if (previewing() === s) stopPreview();
            p.songs[i] = { ...n, name: s.name };
            commit();
          }) }, "update"),
          h("button", { class: "btn sm", "aria-label": `save ${s.name} as a nes-tracker file`, onClick: () =>
            download(songFile(s), (s.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "song") + ".json", "application/json") }, "save file"),
          h("button", { class: "btn sm", onClick: async () => {
            if (!(await confirmBox(`Delete the song "${s.name}"?` + (used.length ? ` It plays on: ${used.join(", ")}.` : ""), "delete"))) return;
            if (previewing() === s) stopPreview();
            removeSong(p, i);
            commit();
          } }, "delete")),
        h("div", { class: "hint", style: "margin-top:6px" },
          `${parts} ${parts === 1 ? "part" : "parts"}, ${seconds} seconds, then it starts over. `,
          used.length ? `Plays on: ${used.join(", ")}.` : "Not used yet."),
        playing ? h("div", { style: "margin-top:6px" }, now) : null);
    }),
    h("div", { class: "row", style: "margin-top:8px" },
      h("button", { class: "btn sm", disabled: p.songs.length >= LIMITS.songs, onClick: () => chooseFiles(true, (s) => {
        const err = addSong(p, s);
        if (err) return alertBox(err);
        commit();
      }) }, "+ import song"),
      h("button", { class: "btn sm" + (app.view.libOpen?.songs ? " on" : ""), "aria-pressed": String(!!app.view.libOpen?.songs), "aria-label": "library: songs",
        onClick: () => { app.view.libOpen ??= {}; app.view.libOpen.songs = !app.view.libOpen.songs; app.render(); } }, "library")),
    app.view.libOpen?.songs ? songLibrary(app, commit) : null,
    h("p", { class: "hint" }, "Make songs in nes-tracker and save them there (save, then the .json file). Import that file here. To change a song, change it in nes-tracker, save again, and tap update. Save file gives you a song's file to open in nes-tracker (for songs that came with the game). Play sounds the same as nes-tracker, and so does the game."),
    h("h2", {}, "sound effects"),
    h("p", { class: "hint" }, "Built-in sounds. The game plays some of them by itself. Use any of them with a play sound effect step in a person's or event's steps (a door, stairs, a chest). A sound borrows one part of the song for a moment."),
    ...SFX.map((e, i) => h("div", { class: "row", style: "margin-top:6px" },
      h("button", { class: "btn sm", "aria-label": `play sound ${e.name}`, onClick: () => { playEffect(i); app.render(); } }, "play"),
      h("span", { class: "lbl", style: "min-width:9em" }, e.name),
      h("span", { class: "hint grow" }, e.auto ? `plays when: ${e.auto}` : "only in steps"))));

  const slot = (key, label, hint) => [
    h("div", { class: "row", style: "margin-top:6px" }, h("span", { class: "lbl grow" }, label),
      select(songOptions(p), p.music[key] ?? "", (val) => { p.music[key] = pick(val); commit(); }, { "aria-label": `${label} song` })),
    ...(hint ? [h("div", { class: "hint" }, hint)] : [])];
  side.append(h("h2", { style: "margin-top:0" }, "where songs play"),
    ...slot("title", "title screen"),
    ...slot("battle", "battle", "None: the map's song keeps playing."),
    ...slot("victory", "winning a battle", "Plays once."),
    ...slot("levelup", "level up", "Plays once; the message waits for it."),
    ...slot("inn", "inn", "Plays once while the party sleeps."),
    ...slot("gameover", "game over"),
    ...slot("theend", "the end", "With the ending text."),
    h("h2", {}, "maps"),
    ...p.maps.map((m, i) => h("div", { class: "row", style: "margin-top:6px" }, h("span", { class: "lbl grow" }, m.name),
      select(songOptions(p), m.song ?? "", (val) => { m.song = pick(val); commit(); }, { "aria-label": `song for map ${i + 1}` }))),
    h("p", { class: "hint" }, "Each map plays its song over and over. Going to another map with the same song keeps it playing; a different song starts from the top. A map with none is quiet. You can also pick a map's song in the map tab."));
}
