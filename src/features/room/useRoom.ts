import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { playSound } from "@/lib/audio";
import { useAuth } from "@/providers/AuthProvider";
import { useLanguage } from "@/providers/LanguageProvider";
import {
  getRoomLiveTarget,
  leaveRoom,
  startBusRound,
  startNextBusRound,
} from "@/services/busComplete";
import type { RoomLiveTarget } from "@/services/busComplete";
import { getDrawLiveRound, startDrawRound } from "@/services/drawGuess";
import {
  closeRoom,
  getRoom,
  isRoomMember,
  kickRoomPlayer,
  setRoomReady,
  startRoom,
  subscribeToRoom,
  transferRoomHost,
} from "@/services/rooms";
import type { Room, RoomPlayer } from "@/types/room";
import { showToast } from "@/ui/Toast";

function errorText(error: unknown) {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;

    if (typeof message === "string" && message) return message;
  }

  return "";
}

// Room state, the realtime subscription behind it, and the host actions. Every
// failure lands in `error`, which the screen shows as a toast tied to its own
// lifetime, so nothing from a room he has left is still on screen.
export function useRoom() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { t } = useLanguage();
  const [room, setRoom] = useState<Room | null>(null);
  const [players, setPlayers] = useState<RoomPlayer[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState("");
  const [kicked, setKicked] = useState(false);
  const kickedRef = useRef(false);
  // The roster as it was the last time this room was read, so a player arriving
  // or leaving can be told apart from the list simply being read again.
  const rosterRef = useRef<RoomPlayer[] | null>(null);
  // A place in the room is opened once. The room's realtime feed fires several
  // events while a round starts, and each one reloads the room; without this,
  // the screen replaced itself with the same game screen over and over, and the
  // app closed.
  const openedTargetRef = useRef<string | null>(null);

  // Sends the player where the room is: into the round being played, or into the
  // vote of a round that ended while he was not looking. A round that ended with
  // its vote closed leaves him in the lobby, where the host starts the next one.
  const openTarget = useCallback(
    (target: RoomLiveTarget | null, route: "/game/[id]" | "/draw/[id]" = "/game/[id]") => {
      if (!target) return;
      if (target.ended && !target.voteOpen) return;

      const key = `${target.voteOpen ? "vote" : route}-${target.roundId}`;

      if (openedTargetRef.current === key) return;

      openedTargetRef.current = key;

      router.replace(
        target.voteOpen
          ? { pathname: "/results/[id]", params: { id: target.roundId } }
          : { pathname: route, params: { id: target.roundId } },
      );
    },
    [],
  );

  const openRound = useCallback(
    (roundId: string, route: "/game/[id]" | "/draw/[id]" = "/game/[id]") => {
      openTarget({ roundId, ended: false, voteOpen: false }, route);
    },
    [openTarget],
  );

  const loadRoom = useCallback(async () => {
    if (!user?.id || kickedRef.current) return;

    try {
      const isMember = await isRoomMember(id, user.id);

      // Being taken out of the room is a way out, not a message to sit and
      // read: he is sent home, where the reason is said over the page. Standing
      // in a room he is no longer a member of, with a list that still shows him
      // in it, is what it looked like before.
      if (!isMember) {
        if (!kickedRef.current) {
          kickedRef.current = true;
          setKicked(true);
          showToast(t("kickedFromRoom"), { tone: "error" });
          router.replace("/play");
        }

        return;
      }

      const result = await getRoom(id);

      if (kickedRef.current) return;

      // A room that is already closed - the host shut it, or it timed out while
      // this player was away - is not a room he can stand in. An old invite link
      // or a page restored from last night would otherwise park him in a lobby
      // that nothing will ever start.
      if (result.room.closed_at) {
        showToast(t("roomClosed"), { icon: "meeting-room" });
        router.replace("/play");

        return;
      }

      setRoom(result.room);
      setPlayers(result.players);

      // Who came and who went since the last read. The people already in the
      // room hear it; the player it is about does not, and neither does the
      // first read, which is the room as he finds it rather than news.
      const before = rosterRef.current;
      rosterRef.current = result.players;

      if (before) {
        const was = new Set(before.map((player) => player.user_id));
        const now = new Set(result.players.map((player) => player.user_id));
        const joined = result.players.filter(
          (player) => !was.has(player.user_id) && player.user_id !== user.id,
        );
        const left = before.filter(
          (player) => !now.has(player.user_id) && player.user_id !== user.id,
        );

        if (joined.length) playSound("join");

        if (joined.length === 1) {
          showToast(t("playerJoined", { name: joined[0].display_name }), {
            icon: "person-add",
            key: "room-join",
          });
        } else if (joined.length > 1) {
          showToast(t("playersJoined", { count: joined.length }), {
            icon: "person-add",
            key: "room-join",
          });
        }

        if (left.length) playSound("leave");

        if (left.length === 1) {
          showToast(t("playerLeft", { name: left[0].display_name }), {
            icon: "person-remove",
            key: "room-leave",
          });
        } else if (left.length > 1) {
          showToast(t("playersLeft", { count: left.length }), {
            icon: "person-remove",
            key: "room-leave",
          });
        }
      }

      if (
        result.room.status === "playing" &&
        result.room.game_type === "bus_complete" &&
        !kickedRef.current
      ) {
        // The room row only says the match is on, not which round of it. A
        // player who comes back mid-round, or between a round and its vote, is
        // sent to the part he is missing instead of to the lobby.
        const target = await getRoomLiveTarget(id).catch(() => null);

        if (!kickedRef.current) openTarget(target);
      }

      // ارسم وخمن has no vote and no results screen of its own: a round that is
      // still open is where the player belongs, and a finished one leaves him in
      // the lobby for the next drawing.
      if (
        result.room.status === "playing" &&
        result.room.game_type === "draw_guess" &&
        !kickedRef.current
      ) {
        const live = await getDrawLiveRound(id).catch(() => null);

        if (!kickedRef.current && live && !live.ended) {
          openRound(live.roundId, "/draw/[id]");
        }
      }

      setError("");
    } catch (err) {
      if (!kickedRef.current) {
        setError(errorText(err) || "حدث خطأ أثناء تحميل الغرفة");
      }
    } finally {
      setLoading(false);
    }
  }, [id, user?.id, openRound, t]);

  useEffect(() => {
    if (!user?.id) return;

    kickedRef.current = false;
    openedTargetRef.current = null;
    rosterRef.current = null;

    void loadRoom();

    const unsubscribe = subscribeToRoom(id, () => {
      if (!kickedRef.current) void loadRoom();
    });

    return () => {
      unsubscribe();
    };
  }, [id, user?.id, loadRoom]);

  // The room row does not change between the rounds of a match, so a phone that
  // missed the realtime events - it was asleep, or its socket dropped - would sit
  // in the lobby while the others play. Reading the room's live round back every
  // few seconds is what keeps this screen moving.
  const playing = room?.status === "playing";

  useEffect(() => {
    if (!user?.id || kicked) return;

    let cancelled = false;

    const timer = setInterval(
      () => {
        const game = room?.game_type;

        if (game === "draw_guess") {
          void getDrawLiveRound(id)
            .then((live) => {
              if (cancelled || kickedRef.current || !live || live.ended) return;

              openRound(live.roundId, "/draw/[id]");
            })
            .catch(() => {});
          return;
        }

        void getRoomLiveTarget(id)
          .then((target) => {
            if (!cancelled && !kickedRef.current) openTarget(target);
          })
          .catch(() => {});
      },
      // A room still filling up has no round to look for, so it is checked
      // slowly; a match in play is checked often enough to catch a round the
      // realtime feed missed.
      playing ? 6000 : 15000,
    );

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [id, user?.id, kicked, playing, room?.game_type, openTarget, openRound]);

  const currentPlayer = players.find((player) => player.user_id === user?.id);

  const isHost = room?.host_id === user?.id;

  const allReady =
    players.length >= 2 && players.every((player) => player.is_ready);

  const handleToggleReady = async () => {
    if (!room || !currentPlayer || actionLoading) return;

    try {
      setActionLoading(true);
      setError("");

      await setRoomReady(room.id, !currentPlayer.is_ready);

      await loadRoom();
    } catch (err) {
      setError(errorText(err) || "تعذر تحديث حالة الاستعداد");
    } finally {
      setActionLoading(false);
    }
  };

  const handleStartGame = async () => {
    if (!room || !isHost || !allReady || actionLoading) return;

    try {
      setActionLoading(true);
      setError("");

      const sessionId = await startRoom(room.id);

      if (room.game_type === "bus_complete") {
        const roundId = await startBusRound(sessionId);

        openRound(roundId);
      }

      if (room.game_type === "draw_guess") {
        const roundId = await startDrawRound(room.id);

        openRound(roundId, "/draw/[id]");
      }

      await loadRoom();
    } catch (err) {
      setError(errorText(err) || "تعذر بدء اللعبة");
    } finally {
      setActionLoading(false);
    }
  };

  const handleStartNextRound = async () => {
    if (!room || !isHost || !allReady || actionLoading) return;

    try {
      setActionLoading(true);
      setError("");

      if (room.game_type === "draw_guess") {
        const roundId = await startDrawRound(room.id);

        openRound(roundId, "/draw/[id]");
        return;
      }

      const roundId = await startNextBusRound(room.id);

      openRound(roundId);
    } catch (err) {
      setError(errorText(err) || "تعذر بدء الجولة التالية");
    } finally {
      setActionLoading(false);
    }
  };

  // The host ends the room for everyone: close_room sets closed_at, and every
  // screen in the room - his own included - reads it and goes home. The room is
  // read back here too, so his screen does not wait on the realtime event.
  const handleCloseRoom = async () => {
    if (!room?.id || !isHost || actionLoading) return;

    try {
      setActionLoading(true);
      setError("");

      await closeRoom(room.id);

      // He is going home himself, so his screen does not wait for the realtime
      // event to tell it the room is closed.
      showToast(t("roomClosedByYou"), { icon: "meeting-room" });
      router.replace("/play");
    } catch (err) {
      setError(errorText(err) || "تعذر إغلاق الغرفة");
    } finally {
      setActionLoading(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (!room?.id) return;

    try {
      setActionLoading(true);
      setError("");

      await leaveRoom(room.id);

      router.replace("/play");
    } catch (err) {
      setError(errorText(err) || "حدث خطأ أثناء مغادرة الغرفة");
    } finally {
      setActionLoading(false);
    }
  };

  // The same leave without the navigation: the leave guard decides where the
  // player lands once he has really been taken out of the room.
  const leaveRoomSilently = useCallback(async () => {
    if (!room?.id) return;

    try {
      setError("");
      await leaveRoom(room.id);
    } catch (err) {
      setError(errorText(err) || "حدث خطأ أثناء مغادرة الغرفة");
      throw err;
    }
  }, [room?.id]);

  const handleKickPlayer = async (targetUserId: string) => {
    if (!room?.id || !isHost || targetUserId === user?.id) return;

    const name =
      players.find((player) => player.user_id === targetUserId)?.display_name ??
      "";

    try {
      setActionLoading(true);
      setError("");

      await kickRoomPlayer(room.id, targetUserId);

      await loadRoom();

      // The roster says he left, which is true but not why. The host is the one
      // who took him out, so he is told that in the same line the leave message
      // would have used instead of on top of it.
      playSound("leave");
      showToast(t("playerRemoved", { name }), {
        icon: "person-remove",
        key: "room-leave",
      });
    } catch (err) {
      setError(errorText(err) || "حدث خطأ أثناء طرد اللاعب");
    } finally {
      setActionLoading(false);
    }
  };

  // The host hands the room over to another player. The room row carries the
  // host, so reading it back is what takes the badge, the settings and the start
  // button off his screen and puts them on the new host's.
  const handleTransferHost = async (targetUserId: string) => {
    if (!room?.id || !isHost || targetUserId === user?.id) return;

    const name =
      players.find((player) => player.user_id === targetUserId)?.display_name ??
      "";

    try {
      setActionLoading(true);
      setError("");

      await transferRoomHost(room.id, targetUserId);

      await loadRoom();

      showToast(t("hostTransferred", { name }), { icon: "workspace-premium" });
    } catch (err) {
      const message = errorText(err);

      // Before supabase/transfer_room_host.sql is run the function is not in the
      // database at all, and PostgREST says it cannot find it. That is a setup
      // step rather than a room failure, so it is said as one.
      setError(
        /could not find the function/i.test(message)
          ? t("hostTransferUnavailable")
          : message || "حدث خطأ أثناء نقل المضيف",
      );
    } finally {
      setActionLoading(false);
    }
  };

  return {
    user,
    room,
    players,
    loading,
    actionLoading,
    error,
    kicked,
    currentPlayer,
    isHost,
    allReady,
    loadRoom,
    handleToggleReady,
    handleStartGame,
    handleStartNextRound,
    handleCloseRoom,
    handleLeaveRoom,
    leaveRoomSilently,
    handleKickPlayer,
    handleTransferHost,
  };
}
