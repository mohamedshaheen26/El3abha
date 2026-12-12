import { categoryDisplayLabel } from "@/lib/categories";
import { useState } from "react";
import { Pressable, View } from "react-native";

import { computeRanks, roundHasWinner } from "@/lib/results";
import { useLanguage } from "@/providers/LanguageProvider";
import { radius, spacing } from "@/theme";
import { useIsDesktop } from "@/theme/breakpoints";
import { withYouTag } from "@/lib/youTag";
import { useTheme } from "@/theme/ThemeProvider";
import { AppText } from "@/ui/AppText";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Badge } from "@/ui/Chip";
import { Icon } from "@/ui/Icon";
import { InlineError } from "@/ui/InlineError";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";
import type { BusPlayerResult, RoomCategory } from "@/types/bus";

import { ResultPodium } from "./components/ResultPodium";

export type ResultsViewProps = {
  letter: string;
  roundNumber: number;
  results: BusPlayerResult[];
  categories: RoomCategory[];
  currentUserId?: string;
  error?: string;
  isLastRound?: boolean;
  onRetry: () => void;
  onBackToRoom: () => void;
  onFinalResults: () => void;
  // What a pull on the page does: read the round and the vote again.
  onRefresh?: () => void | Promise<void>;
};

export function ResultsView({
  letter,
  roundNumber,
  results,
  categories,
  currentUserId,
  error,
  isLastRound,
  onBackToRoom,
  onFinalResults,
  onRefresh,
}: ResultsViewProps) {
  const { t, language } = useLanguage();
  const { colors } = useTheme();
  const isDesktop = useIsDesktop();

  const ranks = computeRanks(
    results.map((player) => player.score),
    results.map((player) => player.elapsedMs ?? null),
  );
  const hasWinner = roundHasWinner(results[0]?.score ?? 0);

  // The card label follows the rank, not the card's position, so a tie reads
  // as two first places instead of a first and a second.
  const placeFor = (rank: number) =>
    rank === 2 ? t("placeSecond") : rank === 3 ? t("placeThird") : t("placeFirst");

  const podium = hasWinner
    ? results.slice(0, 3).map((player, index) => ({
        rank: ranks[index] ?? index + 1,
        label: placeFor(ranks[index] ?? index + 1),
        userId: player.userId,
        name: withYouTag(player.displayName, player.userId === currentUserId, t("you")),
        avatarKey: player.avatarKey,
        score: player.score,
        correct: Object.values(player.categoryScores ?? {}).filter((points) => points > 0).length,
      }))
    : [];

  // The answers card shows one player at a time, picked from the tabs.
  const [selectedId, setSelectedId] = useState<string | undefined>(currentUserId);
  const selected =
    results.find((player) => player.userId === selectedId) ?? results[0] ?? undefined;

  return (
    <View style={{ flex: 1 }}>
      <Screen
        scroll
        onRefresh={onRefresh}
        edges={["top"]}
        pinnedTop={
          <ScreenHeader
              title={t("roundResults")}
              onBack={onBackToRoom}
              actions={<Badge label={t("roundNumber", { number: roundNumber })} tone='success' />}
            />
        }
      >

      <View style={{ padding: spacing.md, gap: spacing.md }}>
        {podium.length > 0 ? (
          <ResultPodium entries={podium} />
        ) : (
          <Card style={{ gap: spacing.xs, alignItems: "center" }}>
            <Icon name='sentiment-neutral' size={28} tone='muted' />
            <AppText variant='titleMd' align='center'>
              {results.length > 0 ? t("noScoresThisRound") : t("noResults")}
            </AppText>
            <AppText variant='bodyMd' tone='muted' align='center'>
              {results.length > 0
                ? t("noScoresThisRoundHint")
                : t("noResultsHint")}
            </AppText>
          </Card>
        )}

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
            <AppText variant='titleMd'>{t("roundAnswers", { letter })}</AppText>
            <Badge label={String(selected?.score ?? 0)} tone='muted' />
          </View>

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
            {results.map((player) => {
              const active = player.userId === selected?.userId;

              return (
                <Pressable
                  key={player.userId}
                  accessibilityRole='button'
                  onPress={() => setSelectedId(player.userId)}
                  style={{
                    paddingHorizontal: spacing.md,
                    paddingVertical: 6,
                    borderRadius: radius.full,
                    backgroundColor: active ? colors.primary : colors.containerLow,
                  }}
                >
                  <AppText
                    variant='labelMd'
                    style={{ color: active ? colors.onPrimary : colors.onSurfaceVariant }}
                  >
                    {withYouTag(player.displayName, player.userId === currentUserId, t("you"))}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          <View
            style={
              isDesktop
                ? { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }
                : { gap: spacing.xs }
            }
          >
            {categories.map((category) => {
              const value = (selected?.answers[category.id] ?? "").trim();
              const points = selected?.categoryScores?.[category.id] ?? 0;

              return (
                <View
                  key={category.id}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: spacing.sm,
                    paddingHorizontal: spacing.md,
                    paddingVertical: spacing.sm,
                    borderRadius: radius.md,
                    borderWidth: 1,
                    borderColor: colors.outlineVariant,
                    ...(isDesktop ? { width: "49%" } : null),
                  }}
                >
                  <AppText variant='labelMd' numberOfLines={1} style={{ flex: 1 }}>
                    {categoryDisplayLabel(category.id, language, category.label) ?? t("answerCategory")}: {value || t("notWritten")}
                  </AppText>

                  <PointsChip points={points} />
                </View>
              );
            })}
          </View>
        </Card>

        {/* A round ends here and nowhere else: the way on is back to the room,
            where everyone readies up and the host starts the next round. Only
            the last round of the match offers the way to the final results. */}
        <View style={{ gap: spacing.sm, flex: isDesktop ? 0.7 : undefined }}>
          {isLastRound ? (
            <Button
              label={t("showFinalResults")}
              icon='leaderboard'
              onPress={onFinalResults}
            />
          ) : null}

          <Button
            label={t("backToRoom")}
            variant={isLastRound ? "secondary" : "primary"}
            icon='meeting-room'
            onPress={onBackToRoom}
          />
        </View>
        </View>

        <InlineError message={error} />
      </View>
      </Screen>
    </View>
  );
}

// The points a single answer earned: +10 on its own, +5 when someone else wrote
// the same thing, 0 when it is wrong or empty.
function PointsChip({ points }: { points: number }) {
  const { colors } = useTheme();

  const background = points >= 10 ? colors.successContainer : points > 0 ? colors.warningContainer : colors.containerLow;
  const color = points >= 10 ? colors.onSuccessContainer : points > 0 ? colors.onWarningContainer : colors.onSurfaceVariant;

  return (
    <View
      style={{
        paddingHorizontal: spacing.sm,
        paddingVertical: 2,
        borderRadius: radius.full,
        backgroundColor: background,
      }}
    >
      <AppText variant='monoMd' align='center' style={{ color }}>
        {points}+
      </AppText>
    </View>
  );
}
