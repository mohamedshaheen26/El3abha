import type { GameType } from "@/types/room";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";

import { useRoomClosed } from "@/lib/useRoomClosed";
import { useAuth } from "@/providers/AuthProvider";
import { useLanguage } from "@/providers/LanguageProvider";
import {
  getSessionResults,
  type FinalPlayer,
  type FinalRound,
} from "@/services/sessionResults";
import { spacing } from "@/theme";
import { AppText } from "@/ui/AppText";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";

import { FinalResultsView } from "./FinalResultsView";

export function FinalResultsScreen() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const { user } = useAuth();
  const { t } = useLanguage();

  const [gameType, setGameType] = useState<GameType | null>(null);
  const [rounds, setRounds] = useState<FinalRound[]>([]);
  const [players, setPlayers] = useState<FinalPlayer[]>([]);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [roundsPerMatch, setRoundsPerMatch] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const result = await getSessionResults(id);

      setGameType(result.gameType);
      setRounds(result.rounds);
      setPlayers(result.players);
      setRoomId(result.roomId);
      setRoundsPerMatch(result.roundsPerMatch);
      setError("");
    } catch (err) {
      setError(
        err && typeof err === "object" && "message" in err
          ? String((err as { message?: unknown }).message ?? "")
          : t("tryAgain"),
      );
    } finally {
      setLoading(false);
    }
  }, [id, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const fromProfile = from === "profile";
  useRoomClosed(fromProfile ? null : roomId, "final-results");

  const goRoom = () => {
    if (fromProfile) {
      if (router.canGoBack()) router.back();
      else router.replace("/play/profile");
      return;
    }
    if (roomId) {
      router.replace({ pathname: "/room/[id]", params: { id: roomId } });
      return;
    }

    router.replace("/play");
  };

  if (loading) {
    return (
      <Screen
        edges={["top"]}
        onRefresh={load}
        pinnedTop={
          <ScreenHeader title={t("finalResults")} onBack={goRoom} />
        }
      >
        <View style={{ padding: spacing.md }}>

          <Card style={{ alignItems: "center", marginTop: spacing.md }}>
            <AppText variant='titleMd'>{t("loadingResults")}</AppText>
          </Card>
        </View>
      </Screen>
    );
  }

  return (
    <FinalResultsView
      gameType={gameType}
      rounds={rounds}
      roundsPerMatch={roundsPerMatch}
      players={players}
      currentUserId={user?.id}
      error={error}
      onRetry={() => void load()}
      onRefresh={load}
      onBackToRoom={goRoom}
      backLabel={fromProfile ? t("profile") : undefined}
    />
  );
}
