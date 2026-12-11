// Undo and redo for drawing only: map painting and pixel art (map tiles,
// characters and enemy pictures). Settings, adds and deletes are not undoable on purpose; deletes
// already ask first. See docs/BUILD_PLAN.md, phase 0.
//
// A step remembers the object it changed (obj[key]), not its index, so adding
// or deleting other things doesn't confuse it. A step whose owner was deleted
// is skipped. Pure, no DOM.
//
// step: { list: "maps"|"tiles"|"chars"|"enemies", owner, obj, key, before, after, where,
//         also? } -- `also` lists more { obj, key, before, after } changed in
// the same step (a picture import that also changes the colors).

const MAX = 100;
const copy = (x) => (Array.isArray(x) ? x.slice() : x);
const same = (a, b) => (Array.isArray(a) ? a.length === b.length && a.every((v, i) => v === b[i]) : a === b);
const alive = (p, s) => p[s.list].includes(s.owner);

export function createHistory() { return { undo: [], redo: [] }; }

export function clearHistory(h) { h.undo.length = 0; h.redo.length = 0; }

// Returns true if the step changed something and was kept.
export function record(h, step) {
  const parts = [step, ...(step.also ?? [])];
  if (parts.every((s) => same(s.before, s.after))) return false;
  for (const s of parts) { s.before = copy(s.before); s.after = copy(s.after); }
  h.undo.push(step);
  if (h.undo.length > MAX) h.undo.shift();
  h.redo.length = 0;
  return true;
}

function move(p, from, to, field) {
  while (from.length) {
    const s = from.pop();
    if (!alive(p, s)) continue;
    for (const x of [s, ...(s.also ?? [])]) x.obj[x.key] = copy(x[field]);
    to.push(s);
    return s;
  }
  return null;
}

export const undo = (h, p) => move(p, h.undo, h.redo, "before");
export const redo = (h, p) => move(p, h.redo, h.undo, "after");
export const canUndo = (h, p) => h.undo.some((s) => alive(p, s));
export const canRedo = (h, p) => h.redo.some((s) => alive(p, s));
