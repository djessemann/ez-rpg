import { h, seg } from "./dom.js";
import { nesCss } from "../core/nes.js";

// Pixel editor for square art: map tiles and characters (16x16) and enemy
// pictures (48x48, 80x80). Paints on the canvas during a stroke and calls
// onChange once on pointerup (never re-renders mid-gesture).
export function pixelEditor({ px, pal, transparent, color, onChange, size = 16 }) {
  const N = size, S = Math.max(4, Math.round(256 / N) * (N > 16 ? 2 : 1));
  const cv = h("canvas", { class: "px pixcv", width: N * S, height: N * S });
  const ctx = cv.getContext("2d", { willReadFrequently: true });
  let cur = px.split("");
  const draw = () => {
    for (let i = 0; i < N * N; i++) {
      const x = i % N, y = (i / N) | 0, val = +cur[i];
      if (transparent && val === 0) ctx.fillStyle = (x + y) % 2 ? "#222" : "#333";
      else ctx.fillStyle = nesCss(pal[val]);
      ctx.fillRect(x * S, y * S, S, S);
    }
    // a faint line between pixels (small art only), a stronger one every 8
    if (N <= 16) {
      ctx.strokeStyle = "rgba(255,255,255,0.12)";
      ctx.beginPath();
      for (let k = 1; k < N; k++) { ctx.moveTo(k * S + 0.5, 0); ctx.lineTo(k * S + 0.5, N * S); ctx.moveTo(0, k * S + 0.5); ctx.lineTo(N * S, k * S + 0.5); }
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(255,255,255,0.35)";
    ctx.beginPath();
    for (let k = 8; k < N; k += 8) { ctx.moveTo(k * S + 0.5, 0); ctx.lineTo(k * S + 0.5, N * S); ctx.moveTo(0, k * S + 0.5); ctx.lineTo(N * S, k * S + 0.5); }
    ctx.stroke();
  };
  const at = (e) => {
    const r = cv.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * N), y = Math.floor(((e.clientY - r.top) / r.height) * N);
    return x >= 0 && x < N && y >= 0 && y < N ? y * N + x : -1;
  };
  let down = false;
  const set = (e) => {
    const i = at(e);
    if (i < 0) return;
    const c = color();
    if (c.tool === "fill") return fill(i, String(c.color));
    if (cur[i] !== String(c.color)) { cur[i] = String(c.color); draw(); }
  };
  const fill = (start, val) => {
    const from = cur[start];
    if (from === val) return;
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
    draw();
  };
  cv.addEventListener("pointerdown", (e) => { down = true; cv.setPointerCapture(e.pointerId); set(e); });
  cv.addEventListener("pointermove", (e) => { if (down && color().tool !== "fill") set(e); });
  const end = () => { if (down) { down = false; onChange(cur.join("")); } };
  cv.addEventListener("pointerup", end);
  cv.addEventListener("pointercancel", end);
  draw();
  return cv;
}

export function colorBar(app, pal, transparent) {
  const v = app.view;
  v.pixTool ??= "pencil";
  return h("div", { class: "row", style: "margin-top:10px" },
    h("div", { class: "swatches" }, [0, 1, 2, 3].map((c) => h("div", {
      class: "swatch" + (v.color === c ? " on" : ""),
      style: transparent && c === 0 ? "background:repeating-conic-gradient(#222 0 25%,#333 0 50%) 0 0/10px 10px" : `background:${nesCss(pal[c])}`,
      title: transparent && c === 0 ? "transparent" : `color ${c}`,
      onClick: () => { v.color = c; app.render(); },
    }))),
    seg([["pencil", "pencil"], ["fill", "fill"]], v.pixTool, (t) => { v.pixTool = t; app.render(); }));
}


// The NES color grid. Unusable entries (duplicate blacks) are hidden.
export function nesGrid(selected, onPick) {
  return h("div", { class: "nespal" }, Array.from({ length: 64 }, (_, idx) => {
    if ([0x0d, 0x0e, 0x1e, 0x1f, 0x2e, 0x2f, 0x3e, 0x3f].includes(idx)) return h("div", { style: "visibility:hidden" });
    return h("div", {
      style: `background:${nesCss(idx)}` + (selected === idx ? ";outline:2px solid #fff" : ""),
      title: "$" + idx.toString(16).padStart(2, "0"),
      onClick: () => onPick(idx),
    });
  }));
}
