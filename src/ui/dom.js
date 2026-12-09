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
