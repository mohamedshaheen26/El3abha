import { Platform } from "react-native";

// A text field on the web draws the browser's own focus ring: a hard black box
// that ignores the app's palette. The app wants no box on a mouse click, and a
// quiet ring only when the keyboard is what moved the focus. The browser cannot
// tell those apart on its own for a text field (it treats a click into one as
// keyboard-ready), so the input mode is tracked here and the ring hangs off it.
const STYLE_ID = "app-focus-ring";
const MODALITY_ATTRIBUTE = "data-input-modality";

const CSS = `
input:focus, textarea:focus, select:focus { outline: none; }
html[${MODALITY_ATTRIBUTE}="keyboard"] input:focus,
html[${MODALITY_ATTRIBUTE}="keyboard"] textarea:focus,
html[${MODALITY_ATTRIBUTE}="keyboard"] select:focus {
  outline: 2px solid var(--app-focus-ring, #961a3d);
  outline-offset: 2px;
}
`;

export function installFocusRing(): void {
  if (Platform.OS !== "web" || typeof document === "undefined") return;

  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  const root = document.documentElement;
  const mark = (mode: "keyboard" | "mouse") => root.setAttribute(MODALITY_ATTRIBUTE, mode);

  // The last thing the person touched decides. Capture runs before the field
  // takes focus, so the attribute is already right when the ring is drawn.
  document.addEventListener("pointerdown", () => mark("mouse"), true);
  document.addEventListener("keydown", () => mark("keyboard"), true);
  mark("mouse");
}
