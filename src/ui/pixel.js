import { h, seg } from "./dom.js";
import { nesCss } from "../core/nes.js";

// The drawing area for square art: map tiles and characters (16x16) and
// enemy pictures (48x48, 80x80). nesprite's tools, rebuilt: pencil, eraser,
// fill, lasso (outline pixels, then drag them), flip, clear, grid. Keys:
// B pencil, E eraser, G fill, L lasso, 0-3 colors (nesprite's).
//
// It paints on the canvas during a stroke and calls onChange(px) once on
// pointerup, never re-rendering mid-gesture. Every change goes through
// onChange, so the caller records it for undo.
//
// The lasso's floating pixels live in `float` below, keyed by the art being
// edited (`key`), so they survive the re-render that follows each change:
// moved pixels are stamped into the art at once (one undo step per drag),
// and stay picked up until another tool, another drawing, or a change made
// some other way (undo) drops them.
let float = null;    // { key, base, cells: [{x, y, v}], dx, dy } - base: the art without them
let keyApp = null;   // the app, for the tool keys

const TOOLS = [["pencil", "pencil"], ["eraser", "eraser"], ["fill", "fill"], ["lasso", "lasso"]];
const KEYS = { b: "pencil", e: "eraser", g: "fill", l: "lasso" };

window.addEventListener("keydown", (e) => {
  if (!keyApp || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.target.closest?.("input, textarea, select")) return;
  if (!document.querySelector("canvas.pixcv")) return;
  const v = keyApp.view, k = e.key.toLowerCase();
  if (KEYS[k]) { v.pixTool = KEYS[k]; if (k !== "l") float = null; keyApp.render(); }
  else if ("0123".includes(k) && k.length === 1 && !(v.pixTransparent && k === "0")) { v.color = +k; keyApp.render(); }
});

// the art with the floating pixels stamped at their offset (off the edges: cut)
function stamp(f, N) {
  const out = f.base.slice();
  for (const c of f.cells) {
    const x = c.x + f.dx, y = c.y + f.dy;
    if (x >= 0 && y >= 0 && x < N && y < N) out[y * N + x] = c.v;
  }
  return out;
}
function pointInPoly(px, py, v) {
  let inside = false;
  for (let i = 0, j = v.length - 1; i < v.length; j = i++) {
    const xi = v[i].x, yi = v[i].y, xj = v[j].x, yj = v[j].y;
    if (((yi > py) !== (yj > py)) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
// cells on a straight line from a to b (no gaps on fast strokes)
function line(a, b) {
  const out = [];
  let x0 = a.x, y0 = a.y;
  const dx = Math.abs(b.x - x0), dy = -Math.abs(b.y - y0), sx = x0 < b.x ? 1 : -1, sy = y0 < b.y ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    out.push({ x: x0, y: y0 });
    if (x0 === b.x && y0 === b.y) return out;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}
export const flipX = (px, N) => Array.from({ length: N * N }, (_, i) => px[(i - (i % N)) + (N - 1 - (i % N))]).join("");
export const flipY = (px, N) => Array.from({ length: N * N }, (_, i) => px[(N - 1 - ((i / N) | 0)) * N + (i % N)]).join("");

// app: for the tool, color and grid (app.view); key: names the art (for the
// lasso); px: the art (digits 0-3); pal: its 4 NES colors; transparent:
// color 0 shows as see-through. Returns the canvas with its tools under it.
export function pixelEditor({ app, key, px, pal, transparent, onChange, size = 16 }) {
  const v = app.view;
  keyApp = app;
  v.pixTool ??= "pencil";
  v.pixGrid ??= true;
  v.pixTransparent = transparent;
  const N = size, S = Math.max(4, Math.round(256 / N) * (N > 16 ? 2 : 1));
  const cv = h("canvas", { class: "px pixcv", width: N * S, height: N * S });
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  let cur = px.split("");
  if (float && (float.key !== key || v.pixTool !== "lasso" || stamp(float, N).join("") !== px)) float = null;
  let lassoPath = null, drag = null;

  const draw = () => {
    const shown = float ? stamp(float, N) : cur;
    for (let i = 0; i < N * N; i++) {
      const x = i % N, y = (i / N) | 0, val = +shown[i];
      if (transparent && val === 0) ctx.fillStyle = (x + y) % 2 ? "#222" : "#333";
      else ctx.fillStyle = nesCss(pal[val]);
      ctx.fillRect(x * S, y * S, S, S);
    }
    if (v.pixGrid) {
      // a faint line between pixels (when they're big enough), a stronger one every 8
      if (S >= 8) {
        ctx.strokeStyle = "rgba(255,255,255,0.12)";
        ctx.beginPath();
        for (let k = 1; k < N; k++) { ctx.moveTo(k * S + 0.5, 0); ctx.lineTo(k * S + 0.5, N * S); ctx.moveTo(0, k * S + 0.5); ctx.lineTo(N * S, k * S + 0.5); }
        ctx.stroke();
      }
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.beginPath();
      for (let k = 8; k < N; k += 8) { ctx.moveTo(k * S + 0.5, 0); ctx.lineTo(k * S + 0.5, N * S); ctx.moveTo(0, k * S + 0.5); ctx.lineTo(N * S, k * S + 0.5); }
      ctx.stroke();
    }
    // the lasso: the outline being traced, or a dashed box round what's picked up
    ctx.lineWidth = 2;
    if (lassoPath?.length > 1) {
      ctx.strokeStyle = "#fff";
      ctx.setLineDash([]);
      ctx.beginPath();
      lassoPath.forEach((p, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, (p.x + 0.5) * S, (p.y + 0.5) * S));
      ctx.stroke();
    }
    if (float) {
      const b = box();
      ctx.setLineDash([S / 2, S / 2]);
      ctx.strokeStyle = "#fff";
      ctx.strokeRect(b.x0 * S + 1, b.y0 * S + 1, (b.x1 - b.x0 + 1) * S - 2, (b.y1 - b.y0 + 1) * S - 2);
      ctx.strokeStyle = "#000";
      ctx.lineDashOffset = S / 2;
      ctx.strokeRect(b.x0 * S + 1, b.y0 * S + 1, (b.x1 - b.x0 + 1) * S - 2, (b.y1 - b.y0 + 1) * S - 2);
      ctx.lineDashOffset = 0;
      ctx.setLineDash([]);
    }
    ctx.lineWidth = 1;
  };
  const box = () => {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const c of float.cells) { const x = c.x + float.dx, y = c.y + float.dy; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return { x0, y0, x1, y1 };
  };
  const at = (e, clamp = false) => {
    const r = cv.getBoundingClientRect();
    let x = Math.floor(((e.clientX - r.left) / r.width) * N), y = Math.floor(((e.clientY - r.top) / r.height) * N);
    if (clamp) { x = Math.max(0, Math.min(N - 1, x)); y = Math.max(0, Math.min(N - 1, y)); }
    return x >= 0 && x < N && y >= 0 && y < N ? { x, y } : null;
  };
  const paint = (c, val) => { if (cur[c.y * N + c.x] !== val) { cur[c.y * N + c.x] = val; return true; } return false; };
  const fill = (start, val) => {
    const from = cur[start];
    if (from === val) return false;
    const stack = [start];
    while (stack.length) {
      const i = stack.pop();
      if (cur[i] !== from) continue;
      cur[i] = val;
      const x = i % N, y = (i / N) | 0;
      if (x > 0) stack.push(i - 1);
      if (x < N - 1) stack.push(i + 1);
      if (y > 0) stack.push(i - N);
      if (y < N - 1) stack.push(i + N);
    }
    return true;
  };
  // the traced outline -> pick up the colored pixels inside it
  const lift = (path) => {
    const verts = path.map((p) => ({ x: p.x + 0.5, y: p.y + 0.5 })), onPath = new Set(path.map((p) => p.y * N + p.x));
    const base = cur.slice(), cells = [];
    for (let i = 0; i < N * N; i++) {
      const x = i % N, y = (i / N) | 0;
      if (base[i] !== "0" && (onPath.has(i) || (path.length > 2 && pointInPoly(x + 0.5, y + 0.5, verts)))) { cells.push({ x, y, v: base[i] }); base[i] = "0"; }
    }
    float = cells.length ? { key, base, cells, dx: 0, dy: 0 } : null;
  };

  let down = false, last = null, changed = false;
  cv.addEventListener("pointerdown", (e) => {
    const c = at(e);
    if (!c) return;
    down = true;
    cv.setPointerCapture(e.pointerId);
    const tool = v.pixTool, val = tool === "eraser" ? "0" : String(v.color);
    if (tool === "lasso") {
      if (float) {
        const b = box();
        if (c.x >= b.x0 && c.x <= b.x1 && c.y >= b.y0 && c.y <= b.y1) { drag = { start: c, dx: float.dx, dy: float.dy }; return; }
        cur = stamp(float, N);
        float = null;
      }
      lassoPath = [c];
      draw();
      return;
    }
    float = null;
    if (tool === "fill") { changed = fill(c.y * N + c.x, val); draw(); return; }
    last = c;
    changed = paint(c, val);
    draw();
  });
  cv.addEventListener("pointermove", (e) => {
    if (!down) return;
    const tool = v.pixTool;
    if (tool === "lasso") {
      const c = at(e, true);
      if (drag) {
        const dx = drag.dx + c.x - drag.start.x, dy = drag.dy + c.y - drag.start.y;
        if (dx !== float.dx || dy !== float.dy) { float.dx = dx; float.dy = dy; draw(); }
      } else if (lassoPath) {
        const p = lassoPath.at(-1);
        if (p.x !== c.x || p.y !== c.y) { lassoPath.push(c); draw(); }
      }
      return;
    }
    if (tool === "fill") return;
    const c = at(e, true), val = tool === "eraser" ? "0" : String(v.color);
    let any = false;
    for (const q of line(last, c)) any = paint(q, val) || any;
    last = c;
    if (any) { changed = true; draw(); }
  });
  const end = () => {
    if (!down) return;
    down = false;
    if (v.pixTool === "lasso") {
      if (drag) {
        drag = null;
        const out = stamp(float, N).join("");
        if (out !== px) onChange(out);
        return;
      }
      if (lassoPath) { lift(lassoPath); lassoPath = null; draw(); }
      return;
    }
    if (changed) onChange(cur.join(""));
    changed = false;
  };
  cv.addEventListener("pointerup", end);
  cv.addEventListener("pointercancel", end);
  draw();

  // whole-picture changes drop anything the lasso holds
  const whole = (fn) => { const base = (float ? stamp(float, N) : cur).join(""); float = null; const out = fn(base); if (out !== px) onChange(out); else app.render(); };
  const tools = h("div", { class: "row", style: "margin-top:8px" },
    seg(TOOLS, v.pixTool, (t) => { v.pixTool = t; if (t !== "lasso") float = null; app.render(); }),
    h("button", { class: "btn sm", title: "flip left-right", onClick: () => whole((a) => flipX(a, N)) }, "flip ↔"),
    h("button", { class: "btn sm", title: "flip upside down", onClick: () => whole((a) => flipY(a, N)) }, "flip ↕"),
    h("button", { class: "btn sm", onClick: () => whole(() => "0".repeat(N * N)) }, "clear"),
    h("button", { class: "btn sm" + (v.pixGrid ? " on" : ""), "aria-pressed": String(v.pixGrid), onClick: () => { v.pixGrid = !v.pixGrid; app.render(); } }, "grid"));
  return h("div", {}, cv, tools);
}

// the 4 colors of the art's palette (color 0 shows as see-through when transparent)
export function colorBar(app, pal, transparent) {
  const v = app.view;
  return h("div", { class: "row", style: "margin-top:10px" },
    h("div", { class: "swatches" }, [0, 1, 2, 3].map((c) => h("div", {
      class: "swatch" + (v.color === c ? " on" : ""),
      style: transparent && c === 0 ? "background:repeating-conic-gradient(#222 0 25%,#333 0 50%) 0 0/10px 10px" : `background:${nesCss(pal[c])}`,
      title: transparent && c === 0 ? "transparent" : `color ${c}`,
      onClick: () => { v.color = c; if (v.pixTool === "eraser" || v.pixTool === "lasso") v.pixTool = "pencil"; app.render(); },
    }))));
}


// The NES color picker, laid out like nesprite's: 4 rows (dark to pale), each
// a gray then the 12 hues, so no black or gray appears twice.
const GRAY_COL = [0x0f, 0x00, 0x10, 0x30];
export const NES_ORDER = [0, 1, 2, 3].flatMap((r) => [GRAY_COL[r], ...Array.from({ length: 12 }, (_, i) => r * 16 + i + 1)]);
export function nesGrid(selected, onPick) {
  return h("div", { class: "nespal" }, NES_ORDER.map((idx) => h("div", {
    style: `background:${nesCss(idx)}` + (selected === idx ? ";outline:2px solid #fff" : ""),
    title: "$" + idx.toString(16).padStart(2, "0"),
    "aria-label": "color " + idx.toString(16).padStart(2, "0"),
    onClick: () => onPick(idx),
  })));
}
