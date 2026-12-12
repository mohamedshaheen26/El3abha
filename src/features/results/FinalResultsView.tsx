import { gameNameKey } from "@/lib/gameName";
import { View } from "react-native";

import type { FinalPlayer, FinalRound } from "@/services/sessionResults";
import { roundsWord } from "@/lib/plural";
import { computeRanks, roundHasWinner } from "@/lib/results";
import { withYouTag } from "@/lib/youTag";
import { useLanguage } from "@/providers/LanguageProvider";
import { radius, spacing } from "@/theme";
import { useIsDesktop } from "@/theme/breakpoints";
import { useTheme } from "@/theme/ThemeProvider";
import { AppText } from "@/ui/AppText";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Badge } from "@/ui/Chip";
import { Icon } from "@/ui/Icon";
import { InlineError } from "@/ui/InlineError";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";

import { ResultPodium } from "./components/ResultPodium";

import type { GameType } from "@/types/room";

export type FinalResultsViewProps = {
  gameType?: GameType | null;
  rounds: FinalRound[];
  // How many rounds the match was set to play. The badge counts the rounds that
  // were actually played out of it, so a match that stopped early does not read
  // as if it had played them all.
  roundsPerMatch?: number;
  players: FinalPlayer[];
  currentUserId?: string;
  error?: string;
  onRetry: () => void;
  onBackToRoom: () => void;
  backLabel?: string;
  // The standings, read again on a pull.
  onRefresh?: () => void | Promise<void>;
};

export function FinalResultsView({
  gameType,
  rounds,
  roundsPerMatch,
  players,
  currentUserId,
  error,
  onRetry,
  onBackToRoom,
  backLabel,
  onRefresh,
}: FinalResultsViewProps) {
  const { t, language } = useLanguage();
  const { colors } = useTheme();
  const isDesktop = useIsDesktop();
  const scoreRounds = gameType === "draw_guess" ? [] : rounds;
  const roundBadge =
    roundsPerMatch && roundsPerMatch > 0
      ? `${rounds.length}/${roundsPerMatch}`
      : String(rounds.length);

  // A match where every player finished on zero has no champion, the same rule
  // the round results use: a player who wrote nothing must never win. The podium
  // is what crowns the winner, so it is the podium that goes.
  const hasWinner = roundHasWinner(players[0]?.total ?? 0);

  // The label follows the rank the player finished in, so two players tied on
  // the top total are both champions.
  const ranks = computeRanks(
    players.map((player) => player.total),
    players.map((player) => player.elapsedMs ?? null),
  );
  const placeFor = (rank: number) =>
    rank === 1
      ? t("championShort")
      : rank === 2
        ? t("placeSecond")
        : rank === 3
          ? t("placeThird")
          : t("championShort");

  const podium = (hasWinner ? players.slice(0, 3) : []).map((player, index) => ({
    rank: ranks[index] ?? index + 1,
    label: placeFor(ranks[index] ?? index + 1),
    userId: player.userId,
    name: withYouTag(player.name, player.userId === currentUserId, t("you")),
    avatarKey: player.avatarKey,
    score: player.total,
    correct: gameType === "draw_guess" ? undefined : player.correct,
  }));

  return (
    <View style={{ flex: 1 }}>
      <Screen
        scroll
        onRefresh={onRefresh}
        edges={["top"]}
        pinnedTop={
          <ScreenHeader
              title={t("finalResults")}
              subtitle={gameType ? t(gameNameKey(gameType)) : undefined}
              onBack={onBackToRoom}
              actions={gameType === "draw_guess" ? undefined : <Badge label={roundBadge} tone='muted' />}
            />
        }
      >

      <View style={{ padding: spacing.md, gap: spacing.md }}>
        {podium.length > 0 ? (
          <ResultPodium entries={podium} />
        ) : players.length > 0 ? (
          <Card style={{ gap: spacing.xs, alignItems: "center" }}>
            <Icon name='sentiment-neutral' size={28} tone='muted' />
            <AppText variant='titleMd' align='center'>
              {t("noScoresThisMatch")}
            </AppText>
            <AppText variant='bodyMd' tone='muted' align='center'>
              {t("noScoresThisMatchHint")}
            </AppText>
          </Card>
        ) : null}

        <InlineError message={error} />

        <View
          style={
            isDesktop
              ? { flexDirection: "row", alignItems: "flex-start", gap: spacing.md }
              : { gap: spacing.md }
          }
        >
        <Card style={{ gap: spacing.md, flex: isDesktop ? 1.4 : undefined }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <AppText variant='titleMd'>
              {gameType === "draw_guess" ? t("drawFinalStandings") : t("totalOfRounds", {
                count: rounds.length,
                word: roundsWord(rounds.length, language),
              })}
            </AppText>
            <Badge label={t("total")} tone='muted' />
          </View>

          {isDesktop ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.xs,
                paddingHorizontal: spacing.sm,
              }}
            >
              <AppText variant='labelSm' tone='muted' style={{ flex: 1 }}>
                {t("player")}
              </AppText>

              {scoreRounds.map((round, index) => (
                <View key={round.id} style={{ minWidth: 26, paddingHorizontal: 4 }}>
                  <AppText variant='labelSm' tone='muted' align='center'>
                    {/* The round's place in the match, not its stored number:
                        the first round of a session is stored as round 2, so
                        the stored number would label a five-round match 2 to 6. */}
                    {`${language === "ar" ? "ج" : "R"}${index + 1}`}
                  </AppText>
                </View>
              ))}

              <View style={{ minWidth: 40, paddingHorizontal: spacing.xs }}>
                <AppText variant='labelSm' tone='muted' align='center'>
                  {t("total")}
                </AppText>
              </View>
            </View>
          ) : null}

          <View style={{ gap: spacing.sm }}>
            {players.map((player, index) => {
              // The row styling is the other place a winner is drawn, so it
              // follows the same rule as the podium.
              const rank = ranks[index] ?? index + 1;
              const isWinner = hasWinner && rank === 1;

              return (
                <View
                  key={player.userId}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing.xs,
                    paddingHorizontal: spacing.sm,
                    paddingVertical: spacing.sm,
                    borderRadius: radius.md,
                    borderWidth: 1,
                    borderColor: isWinner ? colors.primary : colors.outlineVariant,
                    backgroundColor: isWinner ? colors.containerLow : "transparent",
                  }}
                >
                  <View
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: radius.full,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: isWinner ? colors.primary : colors.containerLow,
                    }}
                  >
                    <AppText
                      variant='labelSm'
                      align='center'
                      style={{ color: isWinner ? colors.onPrimary : colors.onSurfaceVariant }}
                    >
                      {rank}
                    </AppText>
                  </View>

                  <AppText variant='labelMd' numberOfLines={1} style={{ flex: 1 }}>
                    {withYouTag(player.name, player.userId === currentUserId, t("you"))}
                  </AppText>

                  {scoreRounds.map((round) => (
                    <View
                      key={round.id}
                      style={{
                        minWidth: 26,
                        paddingHorizontal: 4,
                        paddingVertical: 2,
                        borderRadius: radius.sm,
                        backgroundColor: colors.containerLow,
                      }}
                    >
                      <AppText variant='monoMd' align='center' tone='muted'>
                        {player.perRound[round.id] ?? 0}
                      </AppText>
                    </View>
                  ))}

                  <View
                    style={{
                      minWidth: 40,
                      paddingHorizontal: spacing.xs,
                      paddingVertical: 2,
                      borderRadius: radius.sm,
                      backgroundColor: isWinner ? colors.primary : colors.successContainer,
                    }}
                  >
                    <AppText
                      variant='monoMd'
                      align='center'
                      style={{ color: isWinner ? colors.onPrimary : colors.onSuccessContainer }}
                    >
                      {player.total}
                    </AppText>
                  </View>
                </View>
              );
            })}
          </View>
        </Card>

        <View
          style={
            isDesktop
              ? {
                  gap: spacing.sm,
                  flex: 0.7,
                  padding: spacing.md,
                  borderRadius: radius.lg,
                  borderWidth: 1,
                  borderColor: colors.outlineVariant,
                  backgroundColor: colors.container,
                }
              : { gap: spacing.sm }
          }
        >
          {isDesktop ? (
            <View style={{ gap: 2, marginBottom: spacing.xs, alignItems: "center" }}>
              <AppText variant='titleMd'>{t("matchOver")}</AppText>
              {!backLabel ? (
                <AppText variant='bodyMd' tone='muted'>{t("matchOverHint")}</AppText>
              ) : null}
            </View>
          ) : null}

          {/* The match is over, the room is not: the way on is back to the room,
              where the players ready up for another one. */}
          <Button label={backLabel ?? t("backToRoom")} icon={backLabel ? "person" : "meeting-room"} onPress={onBackToRoom} />
          {error ? <Button label={t("retry")} variant='ghost' onPress={onRetry} /> : null}
        </View>
        </View>
      </View>
      </Screen>
    </View>
  );
}
