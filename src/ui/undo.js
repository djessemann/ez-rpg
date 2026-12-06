// Undo / redo buttons, shown under every drawing canvas (map paint, tiles,
// characters). Undo covers drawing only; see src/core/history.js.
import { h } from "./dom.js";
import { canUndo, canRedo } from "../core/history.js";

export function undoButtons(app) {
  return h("div", { class: "row", style: "margin-top:8px" },
    h("button", { class: "btn sm", disabled: !canUndo(app.history, app.project), onClick: () => app.undo() }, "undo"),
    h("button", { class: "btn sm", disabled: !canRedo(app.history, app.project), onClick: () => app.redo() }, "redo"));
}
