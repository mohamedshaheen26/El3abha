import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";

import type { PublishedBuild } from "@/lib/appUpdate";
import type { UpdateState } from "@/lib/useAppUpdate";
import { ThemeProvider, useTheme } from "@/theme/ThemeProvider";
import { UpdateDialog } from "@/ui/UpdateDialog";

// A dev-only route that shows the update dialog in each of its states, so the
// card can be looked at (and screenshotted) at phone width without a published
// build, a download or a phone. Never linked from the app.
//
//   /dev/update-dialog?state=downloading|ready|blocked|failed|done&theme=dark|light
const build: PublishedBuild = {
  versionCode: 1287,
  version: "1.0.0",
  universal: {
    url: "https://github.com/mohamedshaheen26/El3abha/releases/download/apk-latest/el3abha.apk",
    size: 98251929,
  },
  arm64: {
    url: "https://github.com/mohamedshaheen26/El3abha/releases/download/apk-latest/el3abha-arm64.apk",
    size: 37214001,
  },
};

const STATES = ["downloading", "ready", "blocked", "failed", "done"] as const;

type PreviewState = (typeof STATES)[number];

export default function UpdateDialogPreview() {
  const params = useLocalSearchParams<{ state?: string; theme?: string }>();
  const phase = (STATES as readonly string[]).includes(params.state ?? "")
    ? (params.state as PreviewState)
    : "ready";
  const scheme = params.theme === "light" ? "light" : "dark";

  const state: UpdateState =
    phase === "ready"
      ? { phase: "ready", build, fileUri: "" }
      : phase === "blocked"
        ? { phase: "blocked", build }
        : phase === "failed"
          ? { phase: "failed", build }
          : phase === "done"
            ? { phase: "done", build }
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
      <UpdateDialog
        state={state}
        onUpdate={() => {}}
        onAllow={() => {}}
        onRetry={() => {}}
        onDismiss={() => {}}
        onLater={() => {}}
      />
    </View>
  );
}
