import { View } from "react-native";

import { categoryDisplayLabel } from "@/lib/categories";
import { useLanguage } from "@/providers/LanguageProvider";
import { spacing } from "@/theme";
import { useTheme } from "@/theme/ThemeProvider";
import { AppText } from "@/ui/AppText";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Badge, Chip } from "@/ui/Chip";
import { InlineError } from "@/ui/InlineError";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";
import type { DoubtfulAnswer, RoomCategory, RoundVoteStatus } from "@/types/bus";

export type VoteViewProps = {
  letter: string;
  roundNumber: number;
  items: DoubtfulAnswer[];
  status: RoundVoteStatus;
  categories: RoomCategory[];
  busyKey: string | null;
  error?: string;
  onVote: (item: DoubtfulAnswer, value: boolean) => void;
  onClose: () => void;
  onBackToRoom: () => void;
  // The words the room is still voting on, read again on a pull.
  onRefresh?: () => void | Promise<void>;
};

// The words the dictionary does not know, one card each. Everyone in the room
// says whether the word is real; the writer of a word does not vote on it. The
// results open once the vote closes, and they open by themselves when the last
// player has voted.
export function VoteView({
  letter,
  roundNumber,
  items,
  status,
  categories,
  busyKey,
  error,
  onVote,
  onClose,
  onBackToRoom,
  onRefresh,
}: VoteViewProps) {
  const { t, language } = useLanguage();
  const { colors } = useTheme();

  const labelFor = (categoryId: string) =>
    categoryDisplayLabel(categoryId, language, categories.find((category) => category.id === categoryId)?.label) ?? t("answerCategory");

  const waiting = status.pendingPlayers;

  return (
    <Screen
      scroll
      onRefresh={onRefresh}
      edges={["top"]}
      pinnedTop={
        <ScreenHeader
            title={t("voteTitle")}
            onBack={onBackToRoom}
            actions={<Badge label={t("roundNumber", { number: roundNumber })} tone='success' />}
          />
      }
    >
      <View style={{ padding: spacing.md, gap: spacing.md }}>

        <Card style={{ gap: spacing.xs }}>
          <View style={{ flexDirection: "row" }}>
            <Badge label={t("voteLetter", { letter })} tone='muted' />
          </View>
          <AppText variant='bodyMd' tone='muted'>
            {t("voteIntro")}
          </AppText>
          <AppText variant='bodyMd' tone='muted'>
            {waiting > 0
              ? t("voteWaiting", { count: waiting })
              : t("voteAllIn")}
          </AppText>
        </Card>

        {error ? <InlineError message={error} /> : null}

        {/* A player whose doubtful words are all his own has nothing to vote on.
            He still needs to see that the vote is running and that the results
            come when it closes, instead of a screen with nothing to do on it. */}
        {!status.closed && status.myPending === 0 ? (
          <Card>
            <AppText variant='bodyMd' tone='muted'>
              {t("voteNothingMine")}
            </AppText>
          </Card>
        ) : null}

        {items.map((item) => {
          const key = `${item.answerId}:${item.category}`;
          const busy = busyKey === key;

          return (
            <Card key={key} style={{ gap: spacing.sm }}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: spacing.sm,
                }}
              >
                <AppText variant='labelMd' tone='muted'>
                  {labelFor(item.category)}
                </AppText>
                <AppText variant='labelMd' tone='muted'>
                  {t("voteWordBy", { name: item.displayName })}
                </AppText>
              </View>

              <AppText variant='headlineMd'>{item.answer}</AppText>

              {item.isMine ? (
                <AppText variant='bodyMd' tone='muted'>
                  {t("voteMine")}
                </AppText>
              ) : (
                <View style={{ flexDirection: "row", gap: spacing.sm }}>
                  <Chip
                    label={t("voteYes")}
                    tone='success'
                    selected={item.myVote === true}
                    disabled={busy || status.closed}
                    onPress={() => onVote(item, true)}
                  />
                  <Chip
                    label={t("voteNo")}
                    selected={item.myVote === false}
                    disabled={busy || status.closed}
                    onPress={() => onVote(item, false)}
                  />
                </View>
              )}

              {item.yesVotes + item.noVotes > 0 ? (
                <AppText variant='labelMd' style={{ color: colors.onSurfaceVariant }}>
                  {t("voteTally", { yes: item.yesVotes, no: item.noVotes })}
                </AppText>
              ) : null}
            </Card>
          );
        })}

        {status.canClose ? (
          <Card style={{ gap: spacing.xs }}>
            <AppText variant='bodyMd' tone='muted'>
              {t("voteCloseHint")}
            </AppText>
            <Button
              label={t("voteClose")}
              variant='secondary'
              loading={busyKey === "close"}
              onPress={onClose}
            />
          </Card>
        ) : null}
      </View>
    </Screen>
  );
}
