import { router } from "expo-router";
import { Image, Platform, Pressable, View } from "react-native";

import { ART } from "@/constants/art";
import { useAuth } from "@/providers/AuthProvider";
import { useLanguage } from "@/providers/LanguageProvider";
import { elevation, radius, spacing } from "@/theme";
import { useIsDesktop } from "@/theme/breakpoints";
import { useTheme } from "@/theme/ThemeProvider";
import { AppHeader } from "@/ui/AppHeader";
import { AppText } from "@/ui/AppText";
import { Icon } from "@/ui/Icon";
import { Screen } from "@/ui/Screen";

type WebPressState = { pressed: boolean; hovered?: boolean; focused?: boolean };

// The catalogue: the games that are playable, each a wide card with what it is
// and how long a round runs, and the ones still coming, quieter and without a
// button. Nothing on this page creates a room: that lives in the bar and on the
// home page, and a card here only opens its game.
export function GamesScreen() {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const isDesktop = useIsDesktop();
  // A visitor with no session only looks: the way to a room is the sign-in card.
  const { user } = useAuth();

  const openBus = () => {
    if (!user) {
      router.push("/(auth)/login");
      return;
    }
    router.push("/create-room");
  };

  const openDraw = () => {
    if (!user) {
      router.push("/(auth)/login");
      return;
    }
    router.push({ pathname: "/create-room", params: { game: "draw_guess" } });
  };

  return (
    <Screen scroll edges={["top"]} bleedTop={<AppHeader />}>
      <View
        style={{
          paddingHorizontal: isDesktop ? spacing.lg : spacing.md,
          paddingVertical: isDesktop ? spacing.xl : spacing.md,
          gap: isDesktop ? spacing.xl : spacing.lg,
        }}
      >
        <View style={{ gap: 6 }}>
          <AppText variant={isDesktop ? "headlineLg" : "headline"}>
            {t("allGamesHeading")}
          </AppText>
          <AppText variant='bodyLg' tone='muted' style={{ maxWidth: 620 }}>
            {t("allGamesLede")}
          </AppText>
        </View>

        <View style={{ gap: spacing.md }}>
          <AppText variant='titleLg'>{t("availableNowHeading")}</AppText>

          <LibraryCard
            art={ART.busHero}
            aspect={512 / 286}
            title={t("busComplete")}
            desc={t("busLibraryDesc")}
            players={t("playersTwoToEight")}
            length={t("busRoundLength")}
            isDesktop={isDesktop}
            onPlay={openBus}
          />

          <LibraryCard
            art={ART.cardDraw}
            aspect={512 / 382}
            title={t("drawGuess")}
            desc={t("drawLibraryDesc")}
            players={t("playersTwoToEight")}
            length={t("drawRoundLength")}
            isDesktop={isDesktop}
            onPlay={openDraw}
          />
        </View>

        <View style={{ gap: spacing.md }}>
          <AppText variant='titleLg' tone='muted'>
            {t("comingSoonPlain")}
          </AppText>
          <View
            style={{
              flexDirection: isDesktop ? "row" : "column",
              gap: isDesktop ? spacing.lg : spacing.md,
            }}
          >
            <ComingCard
              art={ART.cardLetters}
              title={t("letterChallenge")}
              line={t("letterChallengeLine")}
            />
            <ComingCard art={ART.cardTrivia} title={t("trivia")} line={t("triviaLine")} />
          </View>
        </View>
      </View>
    </Screen>
  );
}

// One playable game: art on one side, what it is on the other, and the play
// action at the end. The whole card is the action, so the pill is its look and
// not a second target.
function LibraryCard({
  art,
  aspect,
  title,
  desc,
  players,
  length,
  isDesktop,
  onPlay,
}: {
  art: number;
  aspect: number;
  title: string;
  desc: string;
  players: string;
  length: string;
  isDesktop: boolean;
  onPlay: () => void;
}) {
  const { t } = useLanguage();
  const { colors, isDark } = useTheme();

  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={`${t("playNow")} ${title}`}
      onPress={onPlay}
      style={(state) => {
        const web = state as WebPressState;
        const hovered = Platform.OS === "web" && web.hovered;
        const focused = Platform.OS === "web" && web.focused;
        return {
          flexDirection: isDesktop ? "row" : "column",
          alignItems: isDesktop ? "center" : "stretch",
          gap: spacing.md,
          padding: spacing.md,
          borderRadius: radius.lg,
          borderWidth: 1,
          borderColor: focused || hovered ? colors.primary : colors.outlineVariant,
          backgroundColor: colors.containerLowest,
          ...elevation.raised(isDark),
        };
      }}
    >
      <Image
        source={art}
        style={
          isDesktop
            ? { width: 256, aspectRatio: aspect, borderRadius: radius.md }
            : { width: "100%", aspectRatio: aspect, borderRadius: radius.md }
        }
        resizeMode='cover'
        accessibilityLabel={title}
      />

      <View style={{ flex: 1, minWidth: 0, gap: spacing.xs }}>
        <AppText variant='titleLg'>{title}</AppText>
        <AppText variant='bodyMd' tone='muted' numberOfLines={2}>
          {desc}
        </AppText>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            gap: spacing.sm,
            marginTop: 2,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name='group' size={16} tone='muted' />
            <AppText variant='labelMd' tone='muted'>
              {players}
            </AppText>
          </View>
          <AppText variant='labelMd' tone='muted'>
            •
          </AppText>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <Icon name='timer' size={16} tone='muted' />
            <AppText variant='labelMd' tone='muted'>
              {length}
            </AppText>
          </View>
        </View>
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          alignSelf: isDesktop ? "center" : "stretch",
          height: 48,
          minWidth: isDesktop ? 128 : undefined,
          paddingHorizontal: spacing.lg,
          borderRadius: radius.md,
          backgroundColor: colors.primary,
        }}
      >
        <AppText variant='labelLg' tone='onPrimary'>
          {t("playNow")}
        </AppText>
        <Icon name='play-arrow' size={20} tone='onPrimary' />
      </View>
    </Pressable>
  );
}

function ComingCard({ art, title, line }: { art: number; title: string; line: string }) {
  const { colors } = useTheme();

  return (
    <View
      style={{
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.md,
        padding: spacing.md,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        backgroundColor: colors.containerLow,
      }}
    >
      <Image
        source={art}
        style={{ width: 96, aspectRatio: 4 / 3, borderRadius: radius.md }}
        resizeMode='cover'
      />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <AppText variant='titleMd'>{title}</AppText>
        <AppText variant='bodyMd' tone='muted'>
          {line}
        </AppText>
      </View>
    </View>
  );
}
