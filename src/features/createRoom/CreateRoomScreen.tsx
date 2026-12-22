import { gameNameKey } from "@/lib/gameName";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Image, Pressable, TextInput, View } from "react-native";

import { ART } from "@/constants/art";
import { useAuth } from "@/providers/AuthProvider";
import { useLanguage } from "@/providers/LanguageProvider";
import { fonts, radius, spacing } from "@/theme";
import { useIsDesktop } from "@/theme/breakpoints";
import { useTheme } from "@/theme/ThemeProvider";
import { AppHeader } from "@/ui/AppHeader";
import { AppText } from "@/ui/AppText";
import { BottomBarView, useBottomTabs } from "@/ui/BottomBar";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Badge } from "@/ui/Chip";
import { Icon, type IconName } from "@/ui/Icon";
import { InlineError } from "@/ui/InlineError";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";

import type { GameType } from "@/types/room";

import { useCreateRoom } from "./useCreateRoom";

// The create-room screen from the design: pick the game, name the room, keep or
// regenerate its code, then open it. The round rules live in the room itself.
export function CreateRoomScreen() {
  const { game } = useLocalSearchParams<{ game?: string }>();
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const isDesktop = useIsDesktop();
  const tabs = useBottomTabs();
  const { user, loading: authLoading } = useAuth();
  const {
    roomName,
    setRoomName,
    code,
    changeCode,
    regenerateCode,
    loading,
    error,
    selected,
    setSelected,
    handleCreateRoom,
  } = useCreateRoom(game === "draw_guess" ? "draw_guess" : "bus_complete");

  const [note, setNote] = useState(false);

  // The page is for a player who is already in: a link that lands here without a
  // session goes to the sign-in card.
  useEffect(() => {
    if (!authLoading && !user) router.replace("/(auth)/login");
  }, [authLoading, user]);

  const games: {
    id: GameType;
    art: number;
    title: string;
    desc: string;
    available: boolean;
  }[] = [
    {
      id: "bus_complete",
      art: ART.busHero,
      title: t("busComplete"),
      desc: t("busPlayersLine"),
      available: true,
    },
    {
      id: "draw_guess",
      art: ART.cardDraw,
      title: t("drawGuess"),
      desc: t("drawShort"),
      available: true,
    },
    {
      id: "trivia",
      art: ART.cardTrivia,
      title: t("trivia"),
      desc: t("triviaShort"),
      available: false,
    },
  ];

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace("/play/games");
  };

  // The phone's bar is drawn here too, on a screen that sits outside the tab
  // navigator: the design keeps it under the form, with the games tab lit.
  const goTab = (key: string) => {
    if (key === "index") router.navigate("/play");
    else if (key === "games") router.navigate("/play/games");
    else router.navigate("/play/profile");
  };

  return (
    <View style={{ flex: 1 }}>
      <Screen
        scroll
        edges={["top"]}
        bleedTop={isDesktop ? <AppHeader /> : undefined}
        pinnedTop={
          isDesktop ? undefined : <ScreenHeader title={t("createRoomTitle")} onBack={goBack} />
        }
      >
        {isDesktop ? (
          // On the web the page wears the shared app bar, so the screen's own
          // heading moves into the page, the way games and profile do it.
          <View
            style={{
              paddingHorizontal: spacing.lg,
              paddingTop: spacing.lg,
              gap: 2,
            }}
          >
            <AppText variant='headlineMd'>{t("createRoomTitle")}</AppText>
            <AppText variant='bodyMd' tone='muted'>
              {t("createRoomHeaderHint")}
            </AppText>
          </View>
        ) : null}

        <View
          style={{
            paddingHorizontal: isDesktop ? spacing.lg : spacing.md,
            paddingTop: isDesktop ? spacing.xl : 20,
            paddingBottom: spacing.lg,
            gap: isDesktop ? spacing.xl : 20,
          }}
        >
          <View
            style={{
              flexDirection: isDesktop ? "row" : "column",
              alignItems: "flex-start",
              gap: isDesktop ? spacing.xl : 20,
            }}
          >
            <View style={{ flex: isDesktop ? 7 : undefined, gap: spacing.md, alignSelf: "stretch" }}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: spacing.sm,
                }}
              >
                <AppText variant={isDesktop ? "headlineMd" : "titleMd"}>
                  {t("pickGameStep")}
                </AppText>
                <Badge label={t(gameNameKey(selected))} tone='success' />
              </View>

              <View
                style={
                  isDesktop
                    ? { flexDirection: "row", flexWrap: "wrap", gap: spacing.md }
                    : { gap: 10 }
                }
              >
                {games.map((game) => (
                  <GameCard
                    key={game.id}
                    art={game.art}
                    title={game.title}
                    desc={game.desc}
                    available={game.available}
                    selected={selected === game.id}
                    isDesktop={isDesktop}
                    onPress={() => {
                      if (!game.available) {
                        setNote(true);
                        return;
                      }

                      setNote(false);
                      setSelected(game.id);
                    }}
                  />
                ))}
              </View>

              {note ? (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing.sm,
                    paddingHorizontal: spacing.md,
                    paddingVertical: 12,
                    borderRadius: radius.base,
                    backgroundColor: colors.warningContainer,
                    borderWidth: 1,
                    borderColor: colors.warning,
                  }}
                >
                  <Icon name='info-outline' size={18} color={colors.onWarningContainer} />
                  <AppText variant='labelMd' style={{ flex: 1, color: colors.onWarningContainer }}>
                    {t("comingSoonNote")}
                  </AppText>
                </View>
              ) : null}
            </View>

            <View style={{ flex: isDesktop ? 5 : undefined, alignSelf: "stretch" }}>
              <Card style={{ padding: spacing.lg, gap: 20, borderRadius: radius.xl }}>
                <AppText variant='titleLg'>{t("roomDetailsStep")}</AppText>

                <View style={{ gap: spacing.sm }}>
                  <AppText variant='labelMd' tone='muted'>
                    {t("roomNameLabel")}
                  </AppText>
                  <TextInput
                    value={roomName}
                    onChangeText={setRoomName}
                    placeholder={t("roomNameLabel")}
                    placeholderTextColor={colors.onSurfaceVariant}
                    style={{
                      paddingHorizontal: 14,
                      paddingVertical: 10,
                      borderRadius: radius.md,
                      borderWidth: 1,
                      borderColor: colors.outlineVariant,
                      backgroundColor: colors.containerLow,
                      color: colors.onSurface,
                      textAlign: "auto",
                      fontSize: 14,
                      fontFamily: fonts.body,
                    }}
                  />
                </View>

                <View style={{ gap: spacing.sm }}>
                  <AppText variant='labelMd' tone='muted'>
                    {t("roomCodeLabel")}
                  </AppText>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
                    <TextInput
                      value={code}
                      onChangeText={changeCode}
                      autoCapitalize='characters'
                      style={{
                        flex: 1,
                        minWidth: 0,
                        paddingVertical: 8,
                        paddingHorizontal: 14,
                        borderRadius: radius.md,
                        borderWidth: 1,
                        borderColor: colors.outlineVariant,
                        backgroundColor: colors.containerLow,
                        color: isDark ? colors.onSurface : colors.primary,
                        textAlign: "center",
                        writingDirection: "ltr",
                        fontSize: 24,
                        letterSpacing: 0.5,
                        fontFamily: "JetBrainsMono_700Bold",
                      }}
                    />
                    <Pressable
                      accessibilityRole='button'
                      accessibilityLabel={t("generateCode")}
                      onPress={regenerateCode}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        paddingHorizontal: 14,
                        paddingVertical: 12,
                        borderRadius: radius.md,
                        borderWidth: 1,
                        borderColor: colors.outlineVariant,
                        backgroundColor: colors.containerLowest,
                      }}
                    >
                      <Icon name='refresh' size={18} />
                      <AppText variant='labelMd'>{t("generateCode")}</AppText>
                    </Pressable>
                  </View>
                </View>

                <InlineError message={error} />

                <Button
                  label={t("saveAndEnterRoom")}
                  icon='check-circle'
                  loading={loading}
                  onPress={handleCreateRoom}
                />
              </Card>
            </View>
          </View>
        </View>
      </Screen>

      {isDesktop ? null : (
        <BottomBarView tabs={tabs} activeKey='games' onPress={goTab} />
      )}
    </View>
  );
}

function GameCard({
  art,
  title,
  desc,
  available,
  selected,
  isDesktop,
  onPress,
}: {
  art: number;
  title: string;
  desc: string;
  available: boolean;
  selected?: boolean;
  isDesktop: boolean;
  onPress: () => void;
}) {
  const { t } = useLanguage();
  const { colors, isDark } = useTheme();

  return (
    <Pressable
      accessibilityRole='button'
      accessibilityState={{ selected, disabled: !available }}
      onPress={onPress}
      style={{
        flexGrow: 1,
        flexBasis: isDesktop ? "45%" : undefined,
        flexDirection: isDesktop ? "column" : "row",
        alignItems: isDesktop ? "stretch" : "center",
        gap: isDesktop ? 12 : 12,
        padding: isDesktop ? spacing.md : 12,
        borderRadius: radius.lg,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? colors.primary : colors.outlineVariant,
        backgroundColor: colors.containerLowest,
        opacity: available || selected ? 1 : 0.8,
        shadowColor: "#000",
        shadowOpacity: isDark ? 0.4 : 0.08,
        shadowRadius: 6,
        shadowOffset: { width: 0, height: 2 },
      }}
    >
      <View
        style={
          isDesktop
            ? {
                width: "100%",
                aspectRatio: 16 / 9,
                borderRadius: radius.md,
                borderWidth: 1,
                borderColor: colors.outlineVariant,
                overflow: "hidden",
              }
            : {
                width: 64,
                height: 56,
                borderRadius: radius.md,
                borderWidth: 1,
                borderColor: colors.outlineVariant,
                overflow: "hidden",
              }
        }
      >
        <Image
          source={art}
          resizeMode='cover'
          style={{ width: "100%", height: "100%" }}
        />
      </View>

      <View style={{ flex: isDesktop ? undefined : 1, gap: 2 }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: spacing.sm,
          }}
        >
          <AppText variant='titleMd' numberOfLines={1} style={{ flexShrink: 1 }}>
            {title}
          </AppText>
          <Badge
            label={available ? t("gameAvailable") : t("soon")}
            tone={available ? "success" : "muted"}
          />
        </View>
        <AppText variant={isDesktop ? "bodyMd" : "labelMd"} tone='muted'>
          {desc}
        </AppText>
      </View>
    </Pressable>
  );
}
