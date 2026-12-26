import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef } from "react";

import { HomeView } from "@/features/home/HomeView";
import { useLanguage } from "@/providers/LanguageProvider";
import { showToast } from "@/ui/Toast";

// A dev-only route that draws the home page with the app's messages on it, so
// the toast can be looked at (and screenshotted) in both languages and at both
// widths without a room, a socket or a second phone. Never linked from the app.
//
//   /dev/toast-preview?toast=closed&lang=ar
//   /dev/toast-preview?toast=join&lang=en
//   /dev/toast-preview?toast=both&lang=ar
//   /dev/toast-preview?toast=kicked&lang=ar
export default function ToastPreviewScreen() {
  const params = useLocalSearchParams<{ toast?: string; lang?: string }>();
  const { t, language, toggleLanguage } = useLanguage();
  const which = typeof params.toast === "string" ? params.toast : "closed";
  const wanted = params.lang === "en" ? "en" : "ar";
  const shown = useRef(false);

  // The app keeps the language the player last chose, so the page is switched
  // here rather than rebuilt: one tap on the header's own toggle, done.
  useEffect(() => {
    if (language !== wanted) toggleLanguage();
  }, [language, wanted, toggleLanguage]);

  // Only once the page is in the language that was asked for, so the message is
  // never the previous language's.
  useEffect(() => {
    if (shown.current || language !== wanted) return;

    shown.current = true;

    if (which === "join") {
      showToast(t("roomNotAccepting"), { tone: "error" });
      return;
    }

    // What a player who was removed from a room now lands on: the page, with
    // the reason said once and nothing left behind claiming he is in a room.
    if (which === "kicked") {
      showToast(t("kickedFromRoom"), { tone: "error" });
      return;
    }

    showToast(t("roomClosed"), { icon: "meeting-room" });

    if (which === "both") showToast(t("roomNotAccepting"), { tone: "error" });
  }, [language, wanted, which, t]);

  return (
    <HomeView
      playerName='guest82276'
      code=''
      joining={false}
      joinError={null}
      onChangeCode={() => {}}
      onJoin={() => {}}
      onClearError={() => {}}
      onCreateRoom={() => {}}
      canPlay
      onSignIn={() => {}}
      onToggleLanguage={toggleLanguage}
      onToggleTheme={() => {}}
      onOpenProfile={() => {}}
      onSignOut={() => {}}
      currentRoom={null}
      onRefreshRoom={() => {}}
    />
  );
}
