import { router } from "expo-router";
import { useEffect } from "react";

import { openChannel } from "@/lib/realtime";
import { useLanguage } from "@/providers/LanguageProvider";
import { showToast } from "@/ui/Toast";

// Every screen that lives inside a room watches it: when the host closes the
// room, closed_at lands on the row and the player is sent home with a note.
export function useRoomClosed(roomId: string | null | undefined, channelKey: string) {
  const { t } = useLanguage();

  useEffect(() => {
    if (!roomId) return;

    return openChannel(`room-closed-${channelKey}-${roomId}`, (channel) =>
      channel.on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "rooms", filter: `id=eq.${roomId}` },
        (payload) => {
          const closed = (payload.new as { closed_at?: string | null }).closed_at;

          if (!closed) return;

          showToast(t("roomClosedByHost"), { icon: "meeting-room" });
          router.replace("/play");
        },
      ),
    );
  }, [roomId, channelKey, t]);
}
