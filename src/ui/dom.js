// Tiny element builder: h("div", { class: "row", onClick: fn }, child, "text")
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "class") el.className = v;
    else if (k === "value" || k === "checked" || k === "selected") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
  }
  return el;
}

export function select(options, value, onChange, attrs = {}) {
  return h("select", { ...attrs, onChange: (e) => onChange(e.target.value) },
    options.map(([v, label]) => h("option", { value: String(v), selected: String(v) === String(value) }, label)));
}

export function seg(options, value, onChange) {
  return h("div", { class: "seg" },
    options.map(([v, label]) => h("button", { class: v === value ? "on" : "", onClick: () => onChange(v) }, label)));
}

export function num(value, min, max, onChange) {
  return h("input", {
    class: "num", type: "text", inputmode: "numeric", value: String(value),
    onChange: (e) => {
      const n = Math.max(min, Math.min(max, parseInt(e.target.value, 10) || 0));
      e.target.value = String(n);
      onChange(n);
    },
  });
}

// Two-column layout for wide screens (landscape iPad, laptop): the thing you
// look at or draw on goes in `stage` (left), controls go in `side` (right).
// Under 900px wide it stacks into one column (phones). `sticky` keeps the
// stage in view while the controls scroll; use it only for canvases that fit
// the screen height.
export function split(root, sticky = true) {
  const stage = h("div", { class: sticky ? "stage sticky" : "stage" }), side = h("div", { class: "side" });
  root.append(h("div", { class: "split" }, stage, side));
  return [stage, side];
}

// save data as a file in the browser
export function download(data, name, type) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = h("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// In-app boxes in place of the browser's alert/confirm/prompt pop-ups (same
// look as nesprite's). Each returns a Promise. Enter = ok, Esc = cancel,
// tapping outside the box = cancel. While a box is open, other keys are
// swallowed so drawing keys and undo don't fire underneath it.
export function modalOpen() { return !!document.querySelector(".modal-overlay"); }

function openBox(msg, okLabel, showCancel, value) {
  return new Promise((resolve) => {
    const input = value === undefined ? null
      : h("input", { class: "modal-input", type: "text", value, "aria-label": String(msg) });
    const done = (yes) => {
      window.removeEventListener("keydown", onKey, true);
      overlay.remove();
      resolve(input ? (yes ? input.value : null) : yes);
    };
    const onKey = (e) => {
      if (e.key === "Enter") { e.preventDefault(); done(true); }
      else if (e.key === "Escape") { e.preventDefault(); done(false); }
      else if (e.target === input) return;
      e.stopPropagation();
      if (e.key !== "Tab") e.preventDefault();
    };
    const ok = h("button", { class: "btn on", onClick: () => done(true) }, okLabel);
    const overlay = h("div", { class: "modal-overlay", onClick: (e) => { if (e.target === overlay) done(false); } },
      h("div", { class: msg instanceof Node ? "modal wide" : "modal", role: "dialog", "aria-modal": "true" },
        h("div", { class: "modal-msg" }, msg),
        input,
        h("div", { class: "modal-actions" },
          showCancel ? h("button", { class: "btn", onClick: () => done(false) }, "cancel") : null,
          ok)));
    document.body.append(overlay);
    window.addEventListener("keydown", onKey, true);
    if (input) { input.focus(); input.select(); } else ok.focus();
  });
}

export const confirmBox = (msg, okLabel = "ok") => openBox(msg, okLabel, true);
export const alertBox = (msg) => openBox(msg, "ok", false);
// A box with any content (a Node), cancel and ok. Resolves true or false.
export const customBox = (body, okLabel = "ok") => openBox(body, okLabel, true);
export const promptBox = (msg, value = "", okLabel = "ok") => openBox(msg, okLabel, true, value);

// A budget bar: "label: used of max" over a filled bar.
export function meter(label, used, max) {
  return h("div", { class: "budget" },
    h("div", { class: "row" }, h("span", { class: "grow" }, label), h("span", {}, `${used} of ${max}`)),
    h("div", { class: "meter", role: "meter", "aria-label": label, "aria-valuenow": String(used), "aria-valuemax": String(max) },
      h("div", { style: `width:${Math.min(100, (used / max) * 100)}%` })));
}
