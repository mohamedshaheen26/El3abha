import { useWindowDimensions } from "react-native";

// One breakpoint for the whole app: below it the phone layout from the mobile
// exports, from it up the wider layout from the desktop exports.
export const DESKTOP_MIN_WIDTH = 1024;

// 80rem at the browser's default 16px root: the same 1280 column the landing
// pages and the app's own bars sit in, so the two surfaces share one width.
export const CONTENT_MAX_WIDTH = 1280;

export function useIsDesktop() {
  const { width } = useWindowDimensions();

  return width >= DESKTOP_MIN_WIDTH;
}
