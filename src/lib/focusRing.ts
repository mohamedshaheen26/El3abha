import { Platform } from "react-native";

// A text field on the web draws the browser's own focus ring: a hard black box
// that ignores the app's palette, and a ring of its own when the keyboard is
// what moved the focus. The app wants neither: a field that takes focus looks
// exactly as it does without it, on a click and on the keyboard alike.
const STYLE_ID = "app-focus-ring";

const CSS = `
input:focus, textarea:focus, select:focus { outline: none; }
`;

export function installFocusRing(): void {
  if (Platform.OS !== "web" || typeof document === "undefined") return;

  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }
}
