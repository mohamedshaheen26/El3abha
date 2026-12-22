import { useCallback, useEffect, useState } from "react";

import { router, useLocalSearchParams } from "expo-router";

import { openChannel } from "@/lib/realtime";
import {
  getBusRound,
  getBusRoundCategories,
  getBusRoundContext,
  getBusRoundResults,
  getRoomLiveTarget,
} from "@/services/busComplete";
import { getRoundsPerMatch } from "@/services/rooms";
import type { BusPlayerResult, BusRound, BusRoundContext, RoomCategory } from "@/types/bus";

// Loads the round's results and keeps them fresh while players' answers land.
export function useRoundResults() {
  const { id } = useLocalSearchParams<{ id: string }>();

  const [results, setResults] = useState<BusPlayerResult[]>([]);
  const [roundContext, setRoundContext] = useState<BusRoundContext | null>(null);
  const [categories, setCategories] = useState<RoomCategory[]>([]);
  const [round, setRound] = useState<BusRound | null>(null);
  const [loading, setLoading] = useState(true);
  // True when the room's rounds-per-match has been reached, so the match ends
  // here instead of offering another round.
  const [isLastRound, setIsLastRound] = useState(false);
  const [error, setError] = useState("");

  const loadResults = useCallback(async () => {
    try {
      const [resultsData, contextData, categoriesData, roundData] = await Promise.all([
        getBusRoundResults(id),
        getBusRoundContext(id),
        getBusRoundCategories(id),
        getBusRound(id),
      ]);

      setResults(resultsData);
      setRoundContext(contextData);

      try {
        const cap = await getRoundsPerMatch(contextData.roomId);

        // round_position is how many rounds this session has played, which is
        // the number rounds_per_match is compared with. The stored round_number
        // runs one ahead, so using it ended every match a round early.
        setIsLastRound(cap > 0 && (roundData.round_position ?? 1) >= cap);
      } catch {
        // Without the cap the match simply keeps going, as it did before.
        setIsLastRound(false);
      }
      setCategories(categoriesData);
      setRound(roundData);
      setError("");
    } catch (err) {
      setError(
        err && typeof err === "object" && "message" in err
          ? String((err as { message?: unknown }).message ?? "")
          : "حدث خطأ أثناء تحميل النتائج",
      );
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadResults();

    return openChannel(`results-${id}`, (channel) =>
      channel
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "player_answers",
            filter: `round_id=eq.${id}`,
          },
          () => {
            void loadResults();
          },
        )
        // The round itself, so the screen fills in the moment the round ends
        // instead of waiting for someone to write an answer after it.
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "game_rounds",
            filter: `id=eq.${id}`,
          },
          () => {
            void loadResults();
          },
        ),
    );
  }, [id, loadResults]);

  // A round is not the whole match. The host starts the next one while this
  // screen is still open, and nothing in the room row changes when he does, so a
  // player left here sits on a finished round while the others play. The room's
  // live round is read back and followed.
  const roomId = roundContext?.roomId ?? null;

  useEffect(() => {
    if (!roomId) return;

    let cancelled = false;

    const timer = setInterval(() => {
      void getRoomLiveTarget(roomId)
        .then((target) => {
          if (cancelled || !target || target.roundId === id) return;
          if (target.ended && !target.voteOpen) return;

          router.replace(
            target.voteOpen
              ? { pathname: "/results/[id]", params: { id: target.roundId } }
              : { pathname: "/game/[id]", params: { id: target.roundId } },
          );
        })
        .catch(() => {});
    }, 6000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [roomId, id]);

  const handleBackToRoom = useCallback(() => {
    if (!roundContext) {
      router.replace("/play");
      return;
    }

    router.replace({
      pathname: "/room/[id]",
      params: { id: roundContext.roomId },
    });
  }, [roundContext]);

  const handleFinalResults = useCallback(() => {
    if (!roundContext) return;

    router.push({
      pathname: "/final-results/[id]",
      params: { id: roundContext.sessionId },
    });
  }, [roundContext]);

  return {
    results,
    round,
    roundContext,
    categories,
    loading,
    error,
    loadResults,
    handleBackToRoom,
    handleFinalResults,
    isLastRound,
  };
}
