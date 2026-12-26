import {
  Cairo_400Regular,
  Cairo_500Medium,
  Cairo_600SemiBold,
  Cairo_700Bold,
  Cairo_800ExtraBold,
  useFonts as useCairo,
} from "@expo-google-fonts/cairo";
import {
  JetBrainsMono_600SemiBold,
  JetBrainsMono_700Bold,
  useFonts as useJetBrains,
} from "@expo-google-fonts/jetbrains-mono";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { View } from "react-native";

import {
  clearFatalError,
  installCrashGuard,
  reloadIntoCurrentBuild,
  subscribeFatalError,
} from "@/lib/crashGuard";
import { installFocusRing } from "@/lib/focusRing";
import { useAppUpdate } from "@/lib/useAppUpdate";
import { AuthGate } from "@/features/auth/AuthGate";
import { AudioProvider } from "@/providers/AudioProvider";
import { AuthProvider } from "@/providers/AuthProvider";
import { LanguageProvider, useLanguage } from "@/providers/LanguageProvider";
import { colors } from "@/theme";
import { ThemeProvider, useTheme } from "@/theme/ThemeProvider";
import { CrashScreen } from "@/ui/CrashScreen";
import { ErrorBoundary } from "@/ui/ErrorBoundary";
import { ToastHost } from "@/ui/Toast";
import { UpdateDialog } from "@/ui/UpdateDialog";

// Before anything renders: keep an uncaught error on screen instead of letting
// React Native's fatal handler close a release build.
installCrashGuard();
// The web's own focus ring is a hard black box on text fields; this replaces it
// with a quiet ring for the keyboard only.
installFocusRing();

export default function RootLayout() {
  const [cairoLoaded] = useCairo({
    Cairo_400Regular,
    Cairo_500Medium,
    Cairo_600SemiBold,
    Cairo_700Bold,
    Cairo_800ExtraBold,
  });
  const [monoLoaded] = useJetBrains({ JetBrainsMono_600SemiBold, JetBrainsMono_700Bold });

  const fontsLoaded = cairoLoaded && monoLoaded;

  return (
    <ErrorBoundary bare>
      <ThemeProvider>
        <LanguageProvider>
          <AuthProvider>
            <AudioProvider>
              <AppShell fontsLoaded={fontsLoaded} />
            </AudioProvider>
          </AuthProvider>
        </LanguageProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

// Kept inside the theme provider so the status bar and the loading background
// follow the chosen scheme instead of flashing the wrong colour on launch.
function AppShell({ fontsLoaded }: { fontsLoaded: boolean }) {
  const { isDark, colors: palette } = useTheme();
  const { language } = useLanguage();
  const direction = language === "ar" ? "rtl" : "ltr";
  // An error that escaped React entirely still lands here, and the screen it
  // draws keeps the app open with the details on it.
  const [fatal, setFatal] = useState<Error | null>(null);
  // A newer build on the release page is offered here, over any screen, so an
  // installed app never waits for someone to send it a file.
  const update = useAppUpdate();

  useEffect(() => subscribeFatalError(setFatal), []);

  if (!fontsLoaded) {
    return <View style={{ flex: 1, backgroundColor: palette.background }} />;
  }

  if (fatal) {
    return (
      <CrashScreen
        error={fatal}
        onRetry={() => {
          // A page whose own bundle is out of date cannot be repaired from
          // inside it; the current build is a reload away.
          if (reloadIntoCurrentBuild()) return;

          clearFatalError();
          setFatal(null);
        }}
      />
    );
  }

  return (
    <View style={{ flex: 1, direction, backgroundColor: palette.background }}>
      <StatusBar style={isDark ? "light" : "dark"} />
      <ErrorBoundary>
        {/* Nothing inside the app draws until there is a session to draw it for:
            the sign-in card is the way in, and it is the only way in. */}
        <AuthGate>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.background } }}>
            {/* No swipe back off a room or a round: both ask before they let a
                player go, and the gesture cannot ask. */}
            <Stack.Screen name="room/[id]" options={{ gestureEnabled: false }} />
            <Stack.Screen name="game/[id]" options={{ gestureEnabled: false }} />
          </Stack>
        </AuthGate>
      </ErrorBoundary>
      {/* Last in the window, over every screen: one place draws the app's
          messages, so they cannot drift from screen to screen. */}
      <ToastHost />
      <UpdateDialog state={update.state} onDownload={update.download} onLater={update.later} />
    </View>
  );
}

export { colors };
