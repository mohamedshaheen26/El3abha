import { gameNameKey } from "@/lib/gameName";
import { router } from "expo-router";
import { useState, type ReactNode } from "react";
import { Image, Pressable, TextInput, View } from "react-native";

import { ART } from "@/constants/art";
import { formatRoomCode } from "@/lib/roomCode";
import { useCurrentRoom } from "@/lib/useCurrentRoom";
import { useLanguage } from "@/providers/LanguageProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { radius, spacing } from "@/theme";
import { useIsDesktop } from "@/theme/breakpoints";
import { AppText } from "@/ui/AppText";
import { Avatar } from "@/ui/Avatar";
import { AppHeaderView } from "@/ui/AppHeader";
import { Button } from "@/ui/Button";
import { Badge } from "@/ui/Chip";
import { Card } from "@/ui/Card";
import { Icon, type IconName } from "@/ui/Icon";
import { InlineError } from "@/ui/InlineError";
import { Screen, Section } from "@/ui/Screen";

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
  // A visitor with no session gets the games to look at, and the hero offers the
  // way in instead of a room.
  canPlay: boolean;
  onSignIn: () => void;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  onOpenProfile: () => void;
  onSignOut: () => void;
  notice?: string | null;
  onDismissNotice: () => void;
};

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
}: HomeViewProps) {
  const { t, language } = useLanguage();
  const { colors } = useTheme();
  const isDesktop = useIsDesktop();
  // A player who is already on a roster cannot open or join a second room, so
  // the controls are held shut and the page says why instead of failing later.
  const { room: currentRoom, reload: reloadRoom } = useCurrentRoom();
  const inRoom = Boolean(currentRoom);

  return (
    <Screen
      scroll
      // The room this player is still in is the one thing on the page that can
      // have changed while it sat there, so a pull reads it again.
      onRefresh={reloadRoom}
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
          // The design leaves real room under the bar: pt-5 on the phone frame
          // and py-8 on the desktop one. The page used to start flush against the
          // header, so the hero read as glued to it.
          paddingTop: isDesktop ? spacing.xl : 20,
          paddingHorizontal: spacing.md,
          gap: spacing.md,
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

        {inRoom && currentRoom ? (
          <Card style={{ borderColor: colors.primary }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
              <Icon name='meeting-room' size={16} tone='accent' />
              <AppText variant='labelMd' style={{ flex: 1 }}>
                {t("inRoomNotice")}{currentRoom.gameType ? ` · ${t(gameNameKey(currentRoom.gameType))}` : ""}
              </AppText>
              <Pressable
                accessibilityRole='button'
                onPress={() =>
                  router.push({ pathname: "/room/[id]", params: { id: currentRoom.id } })
                }
              >
                <AppText variant='labelSm' tone='primary'>
                  {t("backToRoom")}
                </AppText>
              </Pressable>
            </View>
          </Card>
        ) : null}

        {isDesktop || !canPlay ? null : (
          <>
            <JoinRow
              code={code}
              joining={joining}
              onChangeCode={onChangeCode}
              onJoin={onJoin}
              onClearError={onClearError}
              disabled={inRoom}
            />
            <Button
              label={t("createRoomCta")}
              icon='add-circle'
              onPress={onCreateRoom}
              disabled={inRoom}
            />
          </>
        )}

        <InlineError message={joinError} />

        <HeroCard
          onCreateRoom={canPlay ? onCreateRoom : undefined}
          onSignIn={canPlay ? undefined : onSignIn}
          createDisabled={inRoom}
        />

        <Card style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: "row" }}>
            <Badge label={t("firstGameAvailable")} tone='success' />
          </View>
          <AppText variant='titleMd'>{t("drawGuess")}</AppText>
          <AppText variant='bodyMd' tone='muted'>{t("drawDescLong")}</AppText>
          <Button label={t("playDraw")} icon='brush' disabled={inRoom} onPress={() => canPlay
            ? router.push({ pathname: "/create-room", params: { game: "draw_guess" } })
            : onSignIn()}
          />
        </Card>

        <Section title={t("moreGamesComing")} hint={t("comingSoonInApp")}>
          <View
            style={
              isDesktop
                ? { flexDirection: "row", flexWrap: "wrap", gap: spacing.md }
                : { gap: spacing.md }
            }
          >
            <ComingSoonCard
              art={ART.cardLetters}
              title={t("letterChallenge")}
              desc={t("letterChallengeDesc")}
              icon='text-fields'
            />
            <ComingSoonCard
              art={ART.cardTrivia}
              title={t("trivia")}
              desc={t("triviaDescLong")}
              icon='lightbulb-outline'
            />
          </View>
        </Section>
      </View>
    </Screen>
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

function HeroCard({
  onCreateRoom,
  onSignIn,
  createDisabled,
}: {
  onCreateRoom?: () => void;
  onSignIn?: () => void;
  createDisabled?: boolean;
}) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const isDesktop = useIsDesktop();

  if (isDesktop) {
    return (
      <Card
        padded={false}
        raised
        style={{ overflow: "hidden", flexDirection: "row", alignItems: "stretch" }}
      >
        <Image
          source={ART.busHero}
          style={{ flex: 1, minHeight: 320 }}
          resizeMode='cover'
          accessibilityLabel={t("busComplete")}
        />

        <View style={{ flex: 1, padding: spacing.xl, gap: spacing.md, justifyContent: "center" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
            <Badge label={t("firstGameAvailable")} tone='success' />
            <AppText variant='labelMd' tone='muted'>
              {t("playersOnline")}
            </AppText>
          </View>

          <AppText variant='headline'>{t("busComplete")}</AppText>

          <AppText variant='bodyMd' tone='muted'>
            {t("busHeroDesc")}
          </AppText>

          {onCreateRoom ? (
            <Button
              label={t("startRoomWithFriends")}
              icon='play-arrow'
              onPress={onCreateRoom}
              disabled={createDisabled}
              fullWidth={false}
              style={{ marginTop: spacing.xs, minWidth: 220 }}
            />
          ) : onSignIn ? (
            <Button
              label={t("heroSignUpCta")}
              icon='person-add'
              onPress={onSignIn}
              fullWidth={false}
              style={{ marginTop: spacing.xs, minWidth: 220 }}
            />
          ) : null}
        </View>
      </Card>
    );
  }

  return (
    <Card padded={false} raised style={{ overflow: "hidden" }}>
      <Image
        source={ART.busHero}
        style={{ width: "100%", aspectRatio: 512 / 286 }}
        resizeMode='cover'
        accessibilityLabel={t("busComplete")}
      />

      <View style={{ padding: spacing.md, gap: spacing.sm }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
          <Badge label={t("firstGameAvailable")} tone='success' />
          <AppText variant='labelMd' tone='muted'>
            {t("playersOnline")}
          </AppText>
        </View>

        <AppText variant='headline'>{t("busComplete")}</AppText>

        <AppText variant='bodyMd' tone='muted'>
          {t("busHeroDesc")}
        </AppText>

        {onCreateRoom ? (
          <Button
            label={t("startRoomWithFriends")}
            icon='play-arrow'
            onPress={onCreateRoom}
            disabled={createDisabled}
            style={{ marginTop: spacing.xs }}
          />
        ) : onSignIn ? (
          <Button
            label={t("heroSignUpCta")}
            icon='person-add'
            onPress={onSignIn}
            style={{ marginTop: spacing.xs }}
          />
        ) : null}
      </View>
    </Card>
  );
}

function ComingSoonCard({
  art,
  title,
  desc,
  icon,
}: {
  art: number;
  title: string;
  desc: string;
  icon: IconName;
}) {
  const { t } = useLanguage();

  return (
    <Card padded={false} style={{ overflow: "hidden", flex: 1, minWidth: 280 }}>
      <Image source={art} style={{ width: "100%", aspectRatio: 512 / 382 }} resizeMode='cover' />
      <View style={{ padding: spacing.md, gap: spacing.xs }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
          <Badge label={t("soon")} tone='muted' />
          <Icon name={icon} size={18} tone='muted' />
        </View>
        <AppText variant='titleMd'>{title}</AppText>
        <AppText variant='bodyMd' tone='muted'>
          {desc}
        </AppText>
      </View>
    </Card>
  );
}
