import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef } from "react";

import { useLanguage } from "@/providers/LanguageProvider";
import type { Room, RoomPlayer } from "@/types/room";
import { showToast } from "@/ui/Toast";
import { RoomView } from "@/features/room/RoomView";

// A dev-only route that draws the room's lobby from a fixture, so the messages
// the room says can be looked at (and screenshotted) without a room, a socket or
// a second phone. Never linked from the app.
//
//   /dev/room-preview?toast=join&lang=ar
//   /dev/room-preview?toast=leave&lang=en
const ROOM: Room = {
  id: "preview-room",
  code: "PCA467",
  host_id: "host-1",
  game_type: "bus_complete",
  status: "waiting",
  max_players: 8,
  is_private: false,
  round_end_mode: "both",
  language: "ar",
  round_categories: null,
  custom_categories: null,
  round_duration_seconds: 60,
  rounds_per_match: 5,
  closed_at: null,
  created_at: "2026-12-26T12:00:00.000Z",
  started_at: null,
  finished_at: null,
};

const PLAYERS: RoomPlayer[] = [
  {
    id: "membership-1",
    room_id: "preview-room",
    user_id: "host-1",
    display_name: "guest82276",
    is_host: true,
    is_ready: true,
    joined_at: "2026-12-26T12:00:00.000Z",
  },
  {
    id: "membership-2",
    room_id: "preview-room",
    user_id: "player-2",
    display_name: "guest92957",
    is_host: false,
    is_ready: false,
    joined_at: "2026-12-26T12:01:00.000Z",
  },
];

export default function RoomPreviewScreen() {
  const params = useLocalSearchParams<{ toast?: string; lang?: string }>();
  const { t, language, toggleLanguage } = useLanguage();
  const which = typeof params.toast === "string" ? params.toast : "join";
  const wanted = params.lang === "en" ? "en" : "ar";
  const shown = useRef(false);

  useEffect(() => {
    if (language !== wanted) toggleLanguage();
  }, [language, wanted, toggleLanguage]);

  useEffect(() => {
    if (shown.current || language !== wanted) return;

    shown.current = true;

    if (which === "leave") {
      showToast(t("playerLeft", { name: "guest92957" }), {
        icon: "person-remove",
        key: "room-leave",
      });
      return;
    }

    if (which === "many") {
      showToast(t("playersJoined", { count: 3 }), {
        icon: "person-add",
        key: "room-join",
      });
      return;
    }

    showToast(t("playerJoined", { name: "guest92957" }), {
      icon: "person-add",
      key: "room-join",
    });
  }, [language, wanted, which, t]);

  return (
    <RoomView
      room={ROOM}
      players={PLAYERS}
      currentUserId='host-1'
      isHost
      currentPlayer={PLAYERS[0]}
      allReady={false}
      actionLoading={false}
      error={undefined}
      kicked={false}
      endMode='both'
      durationSeconds={60}
      roundsPerMatch={5}
      categoryIds={[]}
      customCategories={[]}
      gameLanguage='ar'
      settingsSaving={false}
      drawWinTarget={50}
      drawSeconds={60}
      drawCategoryOptions={[]}
      linkCopied={false}
      linkCopyFailed={false}
      onChangeLanguage={() => {}}
      onChangeEndMode={() => {}}
      onChangeDuration={() => {}}
      onChangeRounds={() => {}}
      onChangeDrawWinTarget={() => {}}
      onChangeDrawSeconds={() => {}}
      onToggleCategory={() => {}}
      onAddCustomCategory={() => {}}
      onRemoveCustomCategory={() => {}}
      onToggleReady={() => {}}
      onStartGame={() => {}}
      onStartNextRound={() => {}}
      onCloseRoom={() => {}}
      onLeave={() => {}}
      onRequestLeave={() => false}
      onKick={() => {}}
      onRefresh={() => {}}
      onCopyLink={() => {}}
      onBackHome={() => {}}
    />
  );
}
