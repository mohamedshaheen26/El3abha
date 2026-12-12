import { View } from "react-native";

import { defaultAvatarKey } from "@/lib/avatar";
import { useLanguage } from "@/providers/LanguageProvider";
import { radius, spacing } from "@/theme";
import { useTheme } from "@/theme/ThemeProvider";
import { AppText } from "@/ui/AppText";
import { Avatar } from "@/ui/Avatar";
import { Icon } from "@/ui/Icon";

export type PodiumEntry = {
  userId: string;
  name: string;
  avatarKey?: string | null;
  score: number;
  // The place this player actually finished in, so two players on the same
  // score carry the same label instead of one being drawn second.
  label?: string;
  rank?: number;
  // How many answers counted for this player, for the line under the name.
  correct?: number;
};

// The top three of a round, laid out the way the design draws it: three cards in
// a row, second on the right, the winner in the middle with a primary border and
// a bigger avatar, third on the left.
export function ResultPodium({
  entries,
  firstLabel,
}: {
  entries: PodiumEntry[];
  firstLabel?: string;
}) {
  const [first, second, third] = entries;

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "flex-end",
        justifyContent: "center",
        gap: spacing.sm,
      }}
    >
      {second ? <PodiumCard entry={second} place={2} /> : <View style={{ flex: 1 }} />}
      {first ? <PodiumCard entry={first} place={1} label={firstLabel} /> : null}
      {third ? <PodiumCard entry={third} place={3} /> : <View style={{ flex: 1 }} />}
    </View>
  );
}

function PodiumCard({
  entry,
  place,
  label: labelOverride,
}: {
  entry: PodiumEntry;
  place: 1 | 2 | 3;
  label?: string;
}) {
  const { colors } = useTheme();
  const { t, language } = useLanguage();

  const featured = place === 1;

  // The three cards step down in height: the winner's is the tallest, then the
  // second, then the third, so the places read before the numbers do.
  const height = place === 1 ? 288 : place === 2 ? 258 : 232;
  const label =
    entry.label ??
    labelOverride ??
    (place === 1 ? t("placeFirst") : place === 2 ? t("placeSecond") : t("placeThird"));

  // The number sits on the bottom-right of the avatar in Arabic and on its
  // bottom-left in English, the way the design draws it in each direction.
  const badgeSide = language === "ar" ? { right: -3 } : { left: -3 };

  return (
    <View
      style={{
        flex: 1,
        minHeight: height,
        justifyContent: "center",
        alignItems: "center",
        paddingVertical: spacing.md,
        paddingHorizontal: spacing.sm,
        borderRadius: radius.lg,
        borderWidth: featured ? 2 : 1,
        borderColor: featured ? colors.primary : colors.outlineVariant,
        backgroundColor: colors.container,
      }}
    >
      {/* The place, above the avatar: filled for the winner, quiet for the rest. */}
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          paddingHorizontal: spacing.sm,
          paddingVertical: 3,
          borderRadius: radius.full,
          backgroundColor: featured ? colors.primary : colors.containerLow,
        }}
      >
        {featured ? <Icon name='emoji-events' size={14} color={colors.onPrimary} /> : null}
        <AppText
          variant='labelSm'
          style={{ color: featured ? colors.onPrimary : colors.onSurfaceVariant }}
        >
          {label}
        </AppText>
      </View>

      <View
        style={{
          marginTop: spacing.sm,
          padding: 3,
          borderRadius: radius.full,
          borderWidth: featured ? 2 : 1,
          borderColor: featured ? colors.primary : colors.outlineVariant,
        }}
      >
        <Avatar
          avatarKey={entry.avatarKey ?? defaultAvatarKey(entry.userId)}
          size={featured ? 56 : 44}
        />

        <View
          style={{
            position: "absolute",
            bottom: -2,
            ...badgeSide,
            minWidth: featured ? 24 : 20,
            height: featured ? 24 : 20,
            paddingHorizontal: 4,
            borderRadius: radius.full,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: featured ? colors.primary : colors.containerLowest,
            borderWidth: 2,
            borderColor: colors.container,
          }}
        >
          <AppText
            variant='labelSm'
            align='center'
            style={{ color: featured ? colors.onPrimary : colors.onSurface }}
          >
            {entry.rank ?? place}
          </AppText>
        </View>
      </View>

      <AppText variant='titleMd' align='center' numberOfLines={1} style={{ marginTop: spacing.sm }}>
        {entry.name}
      </AppText>

      {typeof entry.correct === "number" ? (
        <AppText variant='labelSm' tone='muted' align='center' numberOfLines={1}>
          {t("correctAnswers", { count: entry.correct })}
        </AppText>
      ) : null}

      <View
        style={{
          height: 1,
          alignSelf: "stretch",
          backgroundColor: colors.outlineVariant,
          marginVertical: spacing.sm,
        }}
      />

      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs }}>
        <AppText
          variant={featured ? "headlineLg" : "titleLg"}
          style={{ color: featured ? colors.primary : colors.onSurface }}
        >
          {entry.score}
        </AppText>
        <AppText variant='labelSm' tone='muted'>
          {t("points")}
        </AppText>
      </View>
    </View>
  );
}
