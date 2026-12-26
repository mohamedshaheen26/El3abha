import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";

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
//   /dev/room-preview?lang=ar&as=guest          (the room as a guest sees it)
//   /dev/room-preview?lang=ar&transfer=1&as=guest
//     (the room after the host handed it over: the guest is the host now, and
//      the row the room belonged to has no host controls left)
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
  const params = useLocalSearchParams<{
    toast?: string;
    lang?: string;
    as?: string;
    transfer?: string;
  }>();
  const { t, language, toggleLanguage } = useLanguage();
  const which = typeof params.toast === "string" ? params.toast : "join";
  const wanted = params.lang === "en" ? "en" : "ar";
  const shown = useRef(false);
  // Who the page is standing as, and who owns the room. A transfer can be shown
  // without a database by starting from the state it leaves behind.
  const me = params.as === "guest" ? "player-2" : "host-1";
  const handedOver = params.transfer === "1";
  const [hostId, setHostId] = useState(handedOver ? "player-2" : "host-1");
  const [players, setPlayers] = useState<RoomPlayer[]>(() =>
    PLAYERS.map((player) => ({
      ...player,
      is_host: player.user_id === (handedOver ? "player-2" : "host-1"),
    })),
  );

  useEffect(() => {
    if (language !== wanted) toggleLanguage();
  }, [language, wanted, toggleLanguage]);

  useEffect(() => {
    if (shown.current || language !== wanted) return;

    shown.current = true;

    // A shot of the room itself wants no message over it.
    if (which === "none") return;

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
      room={{ ...ROOM, host_id: hostId }}
      players={players}
      currentUserId={me}
      isHost={hostId === me}
      currentPlayer={players.find((player) => player.user_id === me)}
      allReady={false}
      actionLoading={false}
      error={undefined}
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
      onKick={(userId: string) =>
        setPlayers((current) =>
          current.filter((player) => player.user_id !== userId),
        )
      }
      onTransferHost={(userId: string) => {
        setHostId(userId);
        setPlayers((current) =>
          current.map((player) => ({
            ...player,
            is_host: player.user_id === userId,
          })),
        );
      }}
      onRefresh={() => {}}
      onCopyLink={() => {}}
      onBackHome={() => {}}
    />
  );
}
