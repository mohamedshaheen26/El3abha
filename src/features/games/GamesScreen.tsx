import { router } from "expo-router";

import { ART } from "@/constants/art";
import { useAuth } from "@/providers/AuthProvider";
import { useLanguage } from "@/providers/LanguageProvider";
import { spacing } from "@/theme";
import { AppText } from "@/ui/AppText";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Badge } from "@/ui/Chip";
import { Icon } from "@/ui/Icon";
import { Screen, Section } from "@/ui/Screen";
import { AppHeader } from "@/ui/AppHeader";
import { Image, View } from "react-native";

export function GamesScreen() {
  const { t } = useLanguage();
  // A visitor with no session only looks: the way to a room is the sign-in card.
  const { user } = useAuth();

  return (
    <Screen scroll edges={["top"]} bleedTop={<AppHeader />}>
      <View style={{ padding: spacing.md, gap: spacing.lg }}>
        <View style={{ gap: 2 }}>
          <AppText variant='headlineMd'>{t("gamesLibrary")}</AppText>
          <AppText variant='bodyMd' tone='muted'>
            {t("chooseGame")}
          </AppText>
        </View>

        <Card padded={false} raised style={{ overflow: "hidden" }}>
          <Image source={ART.busHero} style={{ width: "100%", aspectRatio: 512 / 286 }} resizeMode='cover' />
          <View style={{ padding: spacing.md, gap: spacing.sm }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
              <Badge label={t("firstGameAvailable")} tone='success' />
              <AppText variant='labelMd' tone='muted'>
                {t("playersOnline")}
              </AppText>
            </View>
            <AppText variant='headlineMd'>{t("busComplete")}</AppText>
            <AppText variant='bodyMd' tone='muted'>
              {t("busHeroDesc")}
            </AppText>
            {user ? (
              <Button
                label={t("startRoomWithFriends")}
                icon='play-arrow'
                onPress={() => router.push("/create-room")}
              />
            ) : null}
          </View>
        </Card>

        <Card style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: "row" }}>
            <Badge label={t("firstGameAvailable")} tone='success' />
          </View>
          <AppText variant='titleMd'>{t("drawGuess")}</AppText>
          <AppText variant='bodyMd' tone='muted'>{t("drawDescLong")}</AppText>
          <Button label={t("playDraw")} icon='brush' onPress={() => user
            ? router.push({ pathname: "/create-room", params: { game: "draw_guess" } })
            : router.push("/(auth)/login")}
          />
        </Card>

        <Section title={t("moreGamesComing")}>
          <ComingRow
            art={ART.cardLetters}
            title={t("letterChallenge")}
            desc={t("letterChallengeDesc")}
            icon='text-fields'
          />
          <ComingRow art={ART.cardTrivia} title={t("trivia")} desc={t("triviaDescLong")} icon='lightbulb-outline' />
        </Section>
      </View>
    </Screen>
  );
}

function ComingRow({
  art,
  title,
  desc,
  icon,
}: {
  art: number;
  title: string;
  desc: string;
  icon: Parameters<typeof Icon>[0]["name"];
}) {
  const { t } = useLanguage();

  return (
    <Card padded={false} style={{ overflow: "hidden" }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Image
          source={art}
          style={{ width: 96, height: 96 }}
          resizeMode='cover'
          accessibilityLabel={title}
        />
        <View style={{ flex: 1, padding: spacing.md, gap: spacing.xs }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs }}>
            <Icon name={icon} size={16} tone='muted' />
            <Badge label={t("soon")} tone='muted' />
          </View>
          <AppText variant='titleMd'>{title}</AppText>
          <AppText variant='bodyMd' tone='muted' numberOfLines={2}>
            {desc}
          </AppText>
        </View>
      </View>
    </Card>
  );
}
