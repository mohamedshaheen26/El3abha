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

// React Native Web hands a Pressable the pointer's state on top of the pressed
// one; the app's own types only know the pressed one.
type WebPressState = { pressed: boolean; hovered?: boolean; focused?: boolean };

// The catalogue: the games that are playable, each a wide card with what it is
// and how long a round runs, and the ones still coming, quieter and without a
// button. Nothing on this page creates a room: that lives in the bar and on the
// home page, and a card here only shows its game. The play button is the single
// way into a game, so the card around it is not a second target.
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
// action at the end. Only the play button opens the game; the card itself is
// inert, so a tap on the art or the text does nothing.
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
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();

  return (
    <View
      style={{
        flexDirection: isDesktop ? "row" : "column",
        alignItems: isDesktop ? "center" : "stretch",
        gap: spacing.md,
        padding: spacing.md,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        backgroundColor: colors.containerLowest,
        ...elevation.raised(isDark),
      }}
    >
      {/* The box owns the width and clips the cover, so the picture can never
          spill out of the card. On Android a cover image is painted at the
          picture's own size, and an Image that carries its own width and
          borderRadius does not hold it in: it ran out past the card's edge and
          kept square corners. The rounded box here is the boundary. */}
      <View
        style={{
          width: isDesktop ? 256 : "100%",
          borderRadius: radius.md,
          overflow: "hidden",
        }}
      >
        <Image
          source={art}
          style={{ width: "100%", aspectRatio: aspect }}
          resizeMode='cover'
          accessibilityLabel={title}
        />
      </View>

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

      {/* The only action on the card. The hover and press feedback lives here
          rather than on the card, so the pointer only invites a press where a
          press does something. */}
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={`${t("playNow")} ${title}`}
        onPress={onPlay}
        style={(state) => {
          const web = state as WebPressState;
          const hovered = Platform.OS === "web" && web.hovered;
          return {
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            alignSelf: isDesktop ? "center" : "stretch",
            height: 48,
            minWidth: isDesktop ? 128 : undefined,
            paddingHorizontal: spacing.lg,
            borderRadius: radius.md,
            backgroundColor: state.pressed
              ? colors.primaryPressed
              : hovered
                ? colors.primaryHover
                : colors.primary,
            // Pressed sits down, hovered lifts: the same 1px the card's shadow
            // reads as, so the button never jumps.
            transform: [{ translateY: state.pressed ? 1 : hovered ? -1 : 0 }],
            ...(hovered ? elevation.lifted(isDark) : null),
            ...(Platform.OS === "web" ? { cursor: "pointer" as const } : null),
          };
        }}
      >
        <AppText variant='labelLg' tone='onPrimary'>
          {t("playNow")}
        </AppText>
        <Icon name='play-arrow' size={20} tone='onPrimary' mirror={language === "ar"} />
      </Pressable>
    </View>
  );
}

const THUMB_WIDTH = 96;
const THUMB_HEIGHT = 72;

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
      {/* The thumbnail is written out in both directions instead of by
          aspectRatio alone: on the web an Image takes the picture's own pixel
          height as its default, which beats the ratio and squashed the
          thumbnail into a tall strip. 96 by 72 is the same 4:3 the phone
          draws. */}
      <Image
        source={art}
        style={{ width: THUMB_WIDTH, height: THUMB_HEIGHT, borderRadius: radius.md }}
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
