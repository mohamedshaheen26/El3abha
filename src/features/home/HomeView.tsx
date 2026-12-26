import { router } from "expo-router";
import { useState } from "react";
import { Image, Platform, Pressable, TextInput, useWindowDimensions, View } from "react-native";

import { ART } from "@/constants/art";
import { formatRoomCode } from "@/lib/roomCode";
import type { CurrentRoom } from "@/lib/useCurrentRoom";
import { useLanguage } from "@/providers/LanguageProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { elevation, radius, spacing } from "@/theme";
import { useIsDesktop } from "@/theme/breakpoints";
import { AppText } from "@/ui/AppText";
import { AppHeaderView } from "@/ui/AppHeader";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Icon } from "@/ui/Icon";
import { InlineError } from "@/ui/InlineError";
import { Screen } from "@/ui/Screen";

export type HomeViewProps = {
  playerName: string;
  avatarKey?: string | null;
  code: string;
  joining: boolean;
  joinError?: string | null;
  onChangeCode: (value: string) => void;
  onJoin: () => void;
  onClearError: () => void;
  onCreateRoom: () => void;
  // A visitor with no session gets the games to look at, and the play action
  // offers the way in instead of a room.
  canPlay: boolean;
  onSignIn: () => void;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  onOpenProfile: () => void;
  onSignOut: () => void;
  notice?: string | null;
  onDismissNotice: () => void;
  // The room this player is still on the roster of, read by the screen so the
  // page and the question it opens share one answer.
  currentRoom: CurrentRoom | null;
  onRefreshRoom: () => void;
};

// The home page is the two games. Everything else on it is a single line above
// them and one quiet row below, as the design draws it: no banner, no tagline
// block and no how-to-play section.
export function HomeView({
  playerName,
  avatarKey,
  code,
  joining,
  joinError,
  onChangeCode,
  onJoin,
  onClearError,
  onCreateRoom,
  canPlay,
  onSignIn,
  onToggleLanguage,
  onToggleTheme,
  onOpenProfile,
  onSignOut,
  notice,
  onDismissNotice,
  currentRoom,
  onRefreshRoom,
}: HomeViewProps) {
  const { t, language } = useLanguage();
  const { colors } = useTheme();
  const isDesktop = useIsDesktop();
  const { height } = useWindowDimensions();
  // A player who is already on a roster cannot open or join a second room, so
  // the controls are held shut instead of failing later. The question about that
  // room is the dialog the screen opens, not a line on this page.
  const inRoom = Boolean(currentRoom);

  const openBus = () => {
    if (!canPlay) {
      onSignIn();
      return;
    }
    onCreateRoom();
  };

  const openDraw = () => {
    if (!canPlay) {
      onSignIn();
      return;
    }
    router.push({ pathname: "/create-room", params: { game: "draw_guess" } });
  };

  return (
    <Screen
      scroll
      // The room this player is still in is the one thing on the page that can
      // have changed while it sat there, so a pull reads it again.
      onRefresh={onRefreshRoom}
      contentStyle={{ paddingBottom: spacing.section }}
      bleedTop={
        <AppHeaderView
          playerName={playerName}
          avatarKey={avatarKey}
          code={code}
          joining={joining}
          onChangeCode={onChangeCode}
          onJoin={onJoin}
          onClearError={onClearError}
          onCreateRoom={onCreateRoom}
          languageLabel={language === "ar" ? "EN" : "عربي"}
          onToggleLanguage={onToggleLanguage}
          onToggleTheme={onToggleTheme}
          onOpenProfile={onOpenProfile}
          onSignOut={onSignOut}
          inRoom={inRoom}
        />
      }
    >
      <View
        style={{
          paddingTop: isDesktop ? spacing.xl : 20,
          paddingBottom: isDesktop ? spacing.lg : 0,
          paddingHorizontal: isDesktop ? spacing.lg : spacing.md,
          gap: isDesktop ? spacing.lg : spacing.md,
          // The two games fill the window: the row below grows into whatever
          // height is left under the welcome line and the coming row.
          minHeight: isDesktop ? Math.max(0, height - 77) : undefined,
        }}
      >
        {notice ? (
          <Card style={{ borderColor: colors.primary }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
              <Icon name='meeting-room' size={16} tone='accent' />
              <AppText variant='labelMd' style={{ flex: 1 }}>
                {notice}
              </AppText>
              <Pressable accessibilityRole='button' onPress={onDismissNotice}>
                <AppText variant='labelSm' tone='primary'>
                  {t("dismiss")}
                </AppText>
              </Pressable>
            </View>
          </Card>
        ) : null}

        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
          <View accessibilityElementsHidden importantForAccessibility='no-hide-descendants' aria-hidden>
            <Icon name='waving-hand' size={20} tone='accent' />
          </View>
          <AppText variant='titleLg' style={{ flexShrink: 1 }}>
            {canPlay ? t("homeWelcomeNamed", { name: playerName }) : t("homeWelcome")}
          </AppText>
        </View>

        {/* On a wide window the bar carries the way into a room, so the page does
            not repeat it. The phone's bar is compact and has neither, so both
            live here, with the code field always a real input. */}
        {isDesktop || !canPlay ? null : (
          <View style={{ gap: spacing.sm }}>
            <Button
              label={t("createRoomCta")}
              icon='add-circle'
              onPress={onCreateRoom}
              disabled={inRoom}
            />
            <JoinRow
              code={code}
              joining={joining}
              onChangeCode={onChangeCode}
              onJoin={onJoin}
              onClearError={onClearError}
              disabled={inRoom}
            />
          </View>
        )}

        <InlineError message={joinError} />

        <View
          style={{
            flexDirection: isDesktop ? "row" : "column",
            alignItems: "stretch",
            gap: isDesktop ? spacing.lg : spacing.md,
            // The two games are the page, so on a wide window they take the
            // height the page has instead of ending in a strip of empty space.
            flex: isDesktop ? 1 : undefined,
            minHeight: isDesktop ? 420 : undefined,
          }}
        >
          <HomeGameCard
            art={ART.busHero}
            aspect={512 / 286}
            title={t("busComplete")}
            line={t("busOneLine")}
            isDesktop={isDesktop}
            disabled={inRoom}
            onPlay={openBus}
          />
          <HomeGameCard
            art={ART.cardDraw}
            aspect={512 / 382}
            title={t("drawGuess")}
            line={t("drawOneLine")}
            isDesktop={isDesktop}
            disabled={inRoom}
            onPlay={openDraw}
          />
        </View>

        <ComingStrip isDesktop={isDesktop} />
      </View>
    </Screen>
  );
}

// React Native Web hands a Pressable the pointer's state on top of the pressed
// one; the app's own types only know the pressed one.
type WebPressState = { pressed: boolean; hovered?: boolean; focused?: boolean };

// One game, as the page's main content: the cover art filling the card, then its
// own row under the art with the name and the line on one side and the play
// action at the far edge.
function HomeGameCard({
  art,
  aspect,
  title,
  line,
  isDesktop,
  disabled,
  onPlay,
}: {
  art: number;
  aspect: number;
  title: string;
  line: string;
  isDesktop: boolean;
  disabled?: boolean;
  onPlay: () => void;
}) {
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();

  return (
    <View
      style={{
        // The row of cards fills the wide window's height. On the phone the
        // cards stack, and there they size to their own content: a flexed card
        // with clipped overflow would cut the play button off at the bottom.
        flex: isDesktop ? 1 : undefined,
        minWidth: 0,
        overflow: "hidden",
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        backgroundColor: colors.containerLowest,
        opacity: disabled ? 0.6 : 1,
        ...elevation.raised(isDark),
      }}
    >
      <Image
        source={art}
        style={
          isDesktop
            ? { width: "100%", flex: 1, minHeight: 320 }
            : { width: "100%", aspectRatio: aspect }
        }
        resizeMode='cover'
        accessibilityLabel={title}
      />
      <View
        style={{
          padding: spacing.md,
          flexDirection: isDesktop ? "row" : "column",
          alignItems: "stretch",
          justifyContent: "space-between",
          gap: spacing.sm,
        }}
      >
        <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
            <View
              style={{
                width: 10,
                height: 10,
                borderRadius: radius.full,
                backgroundColor: colors.success,
              }}
            />
            <AppText variant='titleLg'>{title}</AppText>
          </View>
          <AppText variant='bodyMd' tone='muted'>
            {line}
          </AppText>
        </View>
        {/* The only action on the card: the card itself is inert, so a press
            on the art or the text does nothing, and the pointer only invites a
            press here. */}
        <Pressable
          accessibilityRole='button'
          accessibilityLabel={`${t("playNow")} ${title}`}
          accessibilityState={{ disabled: Boolean(disabled) }}
          disabled={Boolean(disabled)}
          onPress={onPlay}
          style={(state) => {
            const web = state as WebPressState;
            const hovered = Platform.OS === "web" && web.hovered;
            return {
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              // The phone stacks the row, so the button takes the card's width
              // at a normal button height; the desktop keeps it beside the text.
              alignSelf: isDesktop ? "center" : "stretch",
              height: 48,
              minWidth: isDesktop ? 132 : undefined,
              paddingHorizontal: spacing.lg,
              borderRadius: radius.md,
              backgroundColor: state.pressed
                ? colors.primaryPressed
                : hovered
                  ? colors.primaryHover
                  : colors.primary,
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
    </View>
  );
}

// The games that are not playable yet: one quiet row, small art, no buttons, and
// a label and names that still read at a glance.
function ComingStrip({ isDesktop }: { isDesktop: boolean }) {
  const { t } = useLanguage();
  const { colors } = useTheme();

  const rows = [
    { art: ART.cardLetters, title: t("letterChallenge") },
    { art: ART.cardTrivia, title: t("trivia") },
  ];

  return (
    <View
      style={{
        flexDirection: isDesktop ? "row" : "column",
        alignItems: isDesktop ? "center" : "stretch",
        justifyContent: "space-between",
        gap: spacing.md,
        paddingHorizontal: spacing.md,
        paddingVertical: spacing.sm,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        backgroundColor: colors.containerLow,
      }}
    >
      <AppText variant='labelLg' tone='muted'>
        {t("comingSoonPlain")}
      </AppText>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.lg }}>
        {rows.map((row) => (
          <View key={row.title} style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
            <Image
              source={row.art}
              style={{ width: 48, height: 36, borderRadius: radius.sm }}
              resizeMode='cover'
            />
            <AppText variant='bodyMd' style={{ fontWeight: "700" }}>
              {row.title}
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

function JoinRow({
  code,
  joining,
  onChangeCode,
  onJoin,
  onClearError,
  disabled,
}: {
  code: string;
  joining: boolean;
  onChangeCode: (value: string) => void;
  onJoin: () => void;
  onClearError: () => void;
  disabled?: boolean;
}) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);

  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant='labelMd' tone='muted'>
        {t("roomCode")}
      </AppText>

      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
        <View
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.sm,
            paddingHorizontal: spacing.md,
            height: 48,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: focused ? colors.primary : colors.outlineVariant,
            backgroundColor: colors.containerLowest,
          }}
        >
          <Icon name='pin' size={18} tone='muted' />
          <TextInput
            value={code}
            onChangeText={onChangeCode}
            editable={!disabled}
            onFocus={() => setFocused(true)}
            // Leaving the field drops a failure from the last attempt, so it
            // cannot be carried onto the next screen.
            onBlur={() => {
              setFocused(false);
              onClearError();
            }}
            placeholder={formatRoomCode("JMA482")}
            placeholderTextColor={colors.onSurfaceVariant}
            autoCapitalize='characters'
            autoCorrect={false}
            maxLength={6}
            style={{
              flex: 1,
              minWidth: 0,
              height: "100%",
              color: colors.onSurface,
              // A code is Latin in either language, and left-aligned it stays
              // inside the field instead of running out over its edge.
              textAlign: "left",
              fontSize: 16,
              letterSpacing: 2,
            }}
          />
        </View>

        <Button
          label={joining ? t("joining") : t("join")}
          onPress={onJoin}
          loading={joining}
          disabled={disabled}
          fullWidth={false}
          style={{ minWidth: 104 }}
        />
      </View>
    </View>
  );
}
