import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { readString, writeString } from "@/lib/storage";
import { palettes, type ColorScheme, type Palette } from "@/theme";

const THEME_STORAGE_KEY = "theme";

type ThemeContextValue = {
  scheme: ColorScheme;
  colors: Palette;
  isDark: boolean;
  toggleScheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readStoredScheme(): ColorScheme {
  const stored = readString(THEME_STORAGE_KEY);

  return stored === "light" || stored === "dark" ? stored : "dark";
}

export function ThemeProvider({
  children,
  // A preview or a test can pin the scheme. Nothing in the app passes it, so the
  // saved choice still wins everywhere else.
  initialScheme,
}: {
  children: ReactNode;
  initialScheme?: ColorScheme;
}) {
  // Dark is the app's default; a saved choice wins on the next visit.
  const [scheme, setScheme] = useState<ColorScheme>(() => initialScheme ?? readStoredScheme());

  useEffect(() => {
    // A pinned scheme is a preview, not a choice: it must not overwrite the one
    // the person actually made.
    if (!initialScheme) writeString(THEME_STORAGE_KEY, scheme);

    if (typeof document === "undefined") return;

    // The page behind the app has to change too, otherwise the browser shows a
    // white band under a dark screen on a short page.
    document.documentElement.style.backgroundColor = palettes[scheme].background;
    document.body.style.backgroundColor = palettes[scheme].background;
    // The keyboard focus ring on text fields, in the current palette's primary.
    document.documentElement.style.setProperty("--app-focus-ring", palettes[scheme].primary);
  }, [scheme, initialScheme]);

  const toggleScheme = useCallback(() => {
    setScheme((current) => (current === "dark" ? "light" : "dark"));
  }, []);

  const value = useMemo(
    () => ({
      scheme,
      colors: palettes[scheme],
      isDark: scheme === "dark",
      toggleScheme,
    }),
    [scheme, toggleScheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);

  if (!value) throw new Error("useTheme must be used inside ThemeProvider");

  return value;
}
