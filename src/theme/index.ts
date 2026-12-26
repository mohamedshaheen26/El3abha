// Design tokens taken from the Stitch project ("العبها! / El3abha").
//
// Every screen reads colours from `useTheme()`; the palettes below are the only
// place a hex value lives. The app is dark by default, which is why `colors`
// points at the dark palette: older screens that still import it keep working.

export type ColorScheme = "light" | "dark";

export type Palette = {
  background: string;
  surface: string;
  surfaceDim: string;
  containerLowest: string;
  containerLow: string;
  container: string;
  containerHigh: string;
  containerHighest: string;
  onSurface: string;
  onSurfaceVariant: string;
  outline: string;
  outlineVariant: string;
  primary: string;
  // The play button is the one pressable surface that shows a hover on the web,
  // so its two extra states are tokens here rather than a hex in a screen.
  primaryHover: string;
  primaryPressed: string;
  primaryContainer: string;
  onPrimary: string;
  // A readable accent on top of the page background. The design uses the raw
  // primary for numbers and links, which measures 2.3:1 on the dark surface;
  // this tint is the same hue at a contrast that passes.
  accentText: string;
  secondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  error: string;
  errorContainer: string;
  success: string;
  successContainer: string;
  onSuccessContainer: string;
  warning: string;
  warningContainer: string;
  onWarningContainer: string;
  // Medal colours for the podium, kept out of the surface palette because they
  // are content, not chrome.
  gold: string;
  silver: string;
  bronze: string;
  // Kept for the older screens that import `colors`.
  text: string;
  muted: string;
  border: string;
};

const dark: Palette = {
  background: "#0F1115",
  surface: "#0F1115",
  surfaceDim: "#0B0D10",
  containerLowest: "#171A21",
  containerLow: "#1E222B",
  container: "#252A34",
  containerHigh: "#2E3440",
  containerHighest: "#383F4D",
  onSurface: "#F1F3F5",
  onSurfaceVariant: "#A8B0BE",
  outline: "#6E7787",
  outlineVariant: "#2E3440",
  primary: "#961A3D",
  primaryHover: "#B01F49",
  primaryPressed: "#7C1533",
  primaryContainer: "#7A0026",
  onPrimary: "#FFFFFF",
  accentText: "#FFB2B9",
  secondary: "#14B8A6",
  secondaryContainer: "#0F766E",
  onSecondaryContainer: "#CCFBF1",
  tertiary: "#5EEAD4",
  error: "#F87171",
  errorContainer: "#7F1D1D",
  success: "#15803D",
  successContainer: "#A7F3D0",
  onSuccessContainer: "#064E3B",
  warning: "#B45309",
  warningContainer: "#FDE68A",
  onWarningContainer: "#78350F",
  gold: "#F2C14E",
  silver: "#CBD5E1",
  bronze: "#D08C4B",
  text: "#F1F3F5",
  muted: "#A8B0BE",
  border: "#2E3440",
};

const light: Palette = {
  background: "#FFF7FA",
  surface: "#FFF7FA",
  surfaceDim: "#DFD8DB",
  containerLowest: "#FFFFFF",
  containerLow: "#F9F2F5",
  container: "#F4ECEF",
  containerHigh: "#EEE6E9",
  containerHighest: "#E8E0E4",
  onSurface: "#1E1B1D",
  onSurfaceVariant: "#584143",
  outline: "#8B7172",
  outlineVariant: "#DFBFC1",
  primary: "#7A0026",
  primaryHover: "#97002F",
  primaryPressed: "#5C001D",
  primaryContainer: "#961A3D",
  onPrimary: "#FFFFFF",
  accentText: "#961A3D",
  secondary: "#006A63",
  secondaryContainer: "#00504A",
  onSecondaryContainer: "#FFFFFF",
  tertiary: "#002A27",
  error: "#BA1A1A",
  errorContainer: "#FFDAD5",
  success: "#15803D",
  successContainer: "#DCFCE7",
  onSuccessContainer: "#14532D",
  warning: "#B45309",
  warningContainer: "#FEF3C7",
  onWarningContainer: "#78350F",
  gold: "#B7791F",
  silver: "#64748B",
  bronze: "#9A5B22",
  text: "#1E1B1D",
  muted: "#584143",
  border: "#DFBFC1",
};

export const palettes: Record<ColorScheme, Palette> = { light, dark };

// The app defaults to dark, so the static palette is the dark one.
export const colors = dark;

export const radius = {
  sm: 8,
  base: 10,
  md: 12,
  lg: 20,
  xl: 28,
  full: 9999,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  section: 48,
  page: 24,
} as const;

// The height of the bar at the top of a phone screen. Every header measures
// itself against this one, so a bar with a title and a bar with the round's
// controls are the same height on every screen.
export const HEADER_HEIGHT = 72;

// The Arabic UI is set in Cairo, from the lightest label to the display step.
export const fonts = {
  display: "Cairo_800ExtraBold",
  headline: "Cairo_700Bold",
  title: "Cairo_700Bold",
  body: "Cairo_400Regular",
  bodyMedium: "Cairo_500Medium",
  label: "Cairo_600SemiBold",
} as const;

type TypeToken = {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing: number;
};

// The design ships a desktop and a mobile size for the two biggest steps; the
// app is phone first, so the mobile values are the base.
export const type = {
  display: { fontFamily: fonts.display, fontSize: 32, lineHeight: 40, letterSpacing: 0 },
  displayLg: { fontFamily: fonts.display, fontSize: 48, lineHeight: 56, letterSpacing: 0 },
  headline: { fontFamily: fonts.headline, fontSize: 28, lineHeight: 36, letterSpacing: 0 },
  headlineLg: { fontFamily: fonts.headline, fontSize: 36, lineHeight: 44, letterSpacing: 0 },
  headlineMd: { fontFamily: fonts.headline, fontSize: 24, lineHeight: 32, letterSpacing: 0 },
  titleLg: { fontFamily: fonts.title, fontSize: 20, lineHeight: 28, letterSpacing: 0 },
  titleMd: { fontFamily: fonts.title, fontSize: 16, lineHeight: 24, letterSpacing: 0 },
  bodyLg: { fontFamily: fonts.body, fontSize: 16, lineHeight: 26, letterSpacing: 0 },
  bodyMd: { fontFamily: fonts.body, fontSize: 14, lineHeight: 22, letterSpacing: 0 },
  labelLg: { fontFamily: fonts.label, fontSize: 14, lineHeight: 20, letterSpacing: 0 },
  labelMd: { fontFamily: fonts.label, fontSize: 12, lineHeight: 16, letterSpacing: 0 },
  labelSm: { fontFamily: fonts.label, fontSize: 11, lineHeight: 16, letterSpacing: 0 },
  monoLg: { fontFamily: "JetBrainsMono_700Bold", fontSize: 24, lineHeight: 32, letterSpacing: 0.5 },
  monoMd: { fontFamily: "JetBrainsMono_600SemiBold", fontSize: 14, lineHeight: 20, letterSpacing: 0.5 },
} as const satisfies Record<string, TypeToken>;

export type TypeVariant = keyof typeof type;

// Motion values from the design, used by the few animated surfaces.
export const motion = {
  stateChange: 100,
  surfaceEnter: 220,
  surfaceExit: 150,
} as const;

// One elevation for every surface that lifts off the page: cards, the player's
// menu and the confirm dialog all take it, so none of them can drift to a
// heavier drop than the others. It is the same shape as the landing's small
// shadow, a 1px drop with a 3px blur; the dark surface needs more opacity for
// the same read, which is the only thing that changes between the schemes.
export const elevation = {
  raised: (isDark: boolean) => ({
    shadowColor: "#000000",
    shadowOpacity: isDark ? 0.35 : 0.06,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  }),
  // The same shadow, one step up: a surface that lifts under the pointer, so the
  // hover reads as the surface coming towards it.
  lifted: (isDark: boolean) => ({
    shadowColor: "#000000",
    shadowOpacity: isDark ? 0.45 : 0.14,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  }),
} as const;
