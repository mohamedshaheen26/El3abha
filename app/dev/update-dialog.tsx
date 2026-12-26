import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";

import type { PublishedBuild } from "@/lib/appUpdate";
import type { UpdateState } from "@/lib/useAppUpdate";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { UpdateDialog } from "@/ui/UpdateDialog";

// A dev-only route that shows the update dialog in both of its states, so the
// card can be looked at (and screenshotted) at phone width without a published
// build, a browser or a phone. Never linked from the app.
//
//   /dev/update-dialog?state=available|blocked&theme=dark|light
const build: PublishedBuild = { versionCode: 1287, version: "1.0.0" };

export default function UpdateDialogPreview() {
  const params = useLocalSearchParams<{ state?: string; theme?: string }>();
  const phase = params.state === "blocked" ? "blocked" : "available";
  const scheme = params.theme === "light" ? "light" : "dark";

  const state: UpdateState =
    phase === "blocked" ? { phase: "blocked", build } : { phase: "available", build };

  return (
    <ThemeProvider initialScheme={scheme}>
      <Backdrop state={state} />
    </ThemeProvider>
  );
}

function Backdrop({ state }: { state: UpdateState }) {
  const { colors } = useTheme();

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <UpdateDialog state={state} onDownload={() => {}} onLater={() => {}} />
    </View>
  );
}
