// The shared popup: title, text, buttons, in the current UI style (theme.ts .ui-popup). Every later message
// (multiplayer "connection lost", "room full", "game updated", ...) uses this, so a new one costs one call.
// Unity comparison: one modal dialog prefab, filled in by code.
//
//   const close = showPopup({ title: "ROOM FULL", text: "...", buttons: [{ label: "OK", primary: true }] });
//
// A button closes the popup, then runs its onClick. Popups stack above every other screen (z-index "top").
import { h, uiButton } from "./theme";
import { t } from "./strings";

export interface PopupButton {
  label: string;
  primary?: boolean;
  onClick?: () => void;
}
export interface PopupOptions {
  title: string;
  text?: string;
  buttons?: PopupButton[]; // default: one OK button
}

let open = 0;
/** True while any popup is up (main.ts: Enter must not start a match under it) */
export function popupOpen() {
  return open > 0;
}

/** Show a popup. Returns a function that closes it (for messages that go away by themselves). */
export function showPopup(opts: PopupOptions): () => void {
  const modal = h("div", "ui-modal top ui-layer show");
  const card = h("div", "ui-card ui-popup");
  const title = h("h2", "ui-h");
  title.textContent = opts.title;
  card.appendChild(title);
  if (opts.text) {
    const p = h("div", "ui-text");
    p.textContent = opts.text;
    card.appendChild(p);
  }
  const row = h("div", "ui-popup-btns");
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    open--;
    modal.remove();
  };
  for (const b of opts.buttons ?? [{ label: t("ok"), primary: true }]) {
    row.appendChild(
      uiButton(b.label, b.primary ? "primary" : "", () => {
        close();
        b.onClick?.();
      }),
    );
  }
  card.appendChild(row);
  modal.appendChild(card);
  document.body.appendChild(modal);
  open++;
  return close;
}
