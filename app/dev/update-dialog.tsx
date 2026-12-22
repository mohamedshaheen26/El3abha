import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";

import type { PublishedBuild } from "@/lib/appUpdate";
import type { UpdateState } from "@/lib/useAppUpdate";
import { ThemeProvider } from "@/theme/ThemeProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { UpdateDialog } from "@/ui/UpdateDialog";

// A dev-only route that shows the update dialog in each of its three states, so
// the card can be looked at (and screenshotted) at phone width without a
// published build, a download or a phone. Never linked from the app.
//
//   /dev/update-dialog?state=downloading|ready|failed&theme=dark|light
const build: PublishedBuild = {
  versionCode: 1287,
  version: "1.0.0",
  apkUrl: "https://github.com/mohamedshaheen26/El3abha/releases/download/apk-latest/el3abha.apk",
};

export default function UpdateDialogPreview() {
  const params = useLocalSearchParams<{ state?: string; theme?: string }>();
  const phase = params.state === "ready" || params.state === "failed" ? params.state : "downloading";
  const scheme = params.theme === "light" ? "light" : "dark";

  const state: UpdateState =
    phase === "ready"
      ? { phase: "ready", build, fileUri: "" }
      : phase === "failed"
        ? { phase: "failed", build }
        : { phase: "downloading", build, progress: 0.42 };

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
      <UpdateDialog state={state} onUpdate={() => {}} onRetry={() => {}} onLater={() => {}} />
    </View>
  );
}
