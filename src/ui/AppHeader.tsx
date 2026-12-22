import { router } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";

import { useJoinRoom } from "@/features/joinRoom/useJoinRoom";
import { useAvatar } from "@/lib/avatar";
import { useCurrentRoom } from "@/lib/useCurrentRoom";
import { formatRoomCode } from "@/lib/roomCode";
import { useAuth } from "@/providers/AuthProvider";
import { useLanguage } from "@/providers/LanguageProvider";
import { HEADER_HEIGHT, radius, spacing } from "@/theme";
import { useIsDesktop } from "@/theme/breakpoints";
import { useTheme } from "@/theme/ThemeProvider";
import { AppText } from "@/ui/AppText";
import { Avatar } from "@/ui/Avatar";
import { LogoBadge } from "@/ui/Button";
import { DesktopNav } from "@/ui/DesktopNav";
import { Icon, type IconName } from "@/ui/Icon";
import { PlayerMenu } from "@/ui/PlayerMenu";

// The app bar. It is the same bar on every tab: the brand with its tagline, the
// nav track, the join field, the way into a new room, and the player. On the
// phone it keeps only the brand and the player, because the bottom bar carries
// the nav and the join field sits in the page.
export function AppHeaderView({
  playerName,
  avatarKey,
  code,
  joining,
  onChangeCode,
  onJoin,
  onClearError,
  onCreateRoom,
  languageLabel,
  onToggleLanguage,
  onToggleTheme,
  onOpenProfile,
  onSignOut,
  inRoom,
  onNavigate,
}: {
  playerName: string;
  avatarKey?: string | null;
  code: string;
  joining: boolean;
  onChangeCode: (value: string) => void;
  onJoin: () => void;
  onClearError: () => void;
  onCreateRoom: () => void;
  languageLabel: string;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  onOpenProfile: () => void;
  onSignOut: () => void;
  // True while the player already sits in a room: the header stops offering a
  // second one and the page says why.
  inRoom?: boolean;
  // The screen's leave guard, when there is one to respect.
  onNavigate?: (path: string) => void;
}) {
  const { t } = useLanguage();
  const { colors, isDark } = useTheme();
  const isDesktop = useIsDesktop();
  const { width } = useWindowDimensions();
  // The tagline under the app name and the player's name need real room; below
  // those widths they drop out so the bar still holds on a single line.
  const showTagline = width >= 1240;
  const showPlayerName = width >= 1120;
  const compact = width < 1120;

  const { user } = useAuth();
  // Signed in means there is a session, a guest's included: a guest came in
  // through the sign-in card and can play. With no session the page only shows
  // the games, so the room controls are not drawn at all and the bar's last slot
  // is the way into the sign-in card.
  const signedIn = Boolean(user);

  return (
    <View
      style={{
        borderBottomWidth: 1,
        borderBottomColor: colors.outlineVariant,
        backgroundColor: colors.containerLowest,
      }}
    >
      <View
        style={{
          // The bar's surface runs the full window, and its row sits inside the
          // same 1280 column as the rest of the app's bars, so the brand and the
          // controls do not drift out to the window's edges on a wide screen.
          width: "100%",
          maxWidth: 1280,
          alignSelf: "center",
          flexDirection: "row",
          alignItems: "center",
          gap: compact ? spacing.sm : 12,
          // The phone bar is the same height as every other phone header, so the
          // brand bar and the round's bar do not jump when the page changes.
          minHeight: isDesktop ? undefined : HEADER_HEIGHT,
          paddingHorizontal: isDesktop ? spacing.lg : spacing.md,
          paddingVertical: isDesktop ? spacing.md : spacing.sm,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <LogoBadge size={40} />
          <View>
            <AppText variant='titleLg' numberOfLines={1}>
              {t("appName")}
            </AppText>
            {showTagline ? (
              <AppText variant='labelSm' tone='muted' numberOfLines={1}>
                {`${t("tagline")} • ${t("appNameLatin")}`}
              </AppText>
            ) : null}
          </View>
        </View>

        <View style={{ flex: 1, minWidth: spacing.sm }} />

        {isDesktop ? <DesktopNav onNavigate={onNavigate} /> : null}

        {isDesktop ? <View style={{ flex: 1, minWidth: spacing.sm }} /> : null}

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: compact ? spacing.sm : 12,
          }}
        >
          {isDesktop && signedIn ? (
            <JoinInline
              code={code}
              joining={joining}
              onChangeCode={onChangeCode}
              onJoin={onJoin}
              onClearError={onClearError}
              disabled={inRoom}
            />
          ) : null}
          {isDesktop && signedIn ? <CreateRoomPill onPress={onCreateRoom} disabled={inRoom} /> : null}

          {/* The phone bar carries the player and nothing else while there is a
              player: their switches live on the account page. A visitor has no
              account page, so the two switches ride in the bar instead. */}
          {isDesktop || !signedIn ? (
            <HeaderCircle
              icon={isDark ? "light-mode" : "dark-mode"}
              label='theme'
              onPress={onToggleTheme}
            />
          ) : null}

          {isDesktop || !signedIn ? (
            <LangCircle label={languageLabel} onPress={onToggleLanguage} />
          ) : null}

          {isDesktop ? (
            signedIn ? (
              <PlayerMenu
                playerName={playerName}
                avatarKey={avatarKey}
                showName={showPlayerName}
                onOpenProfile={onOpenProfile}
                onSignOut={onSignOut}
              />
            ) : (
              <SignInPill onPress={() => router.push("/(auth)/login")} />
            )
          ) : signedIn ? (
            // The phone has no menu: the player is a straight way into the account
            // page, so no chevron that would promise one.
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={playerName}
              onPress={onOpenProfile}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.xs,
                paddingHorizontal: spacing.sm,
                paddingVertical: 4,
                borderRadius: radius.full,
                backgroundColor: colors.container,
              }}
            >
              <Avatar avatarKey={avatarKey} size={28} />
              <AppText variant='labelMd' numberOfLines={1} style={{ maxWidth: 90 }}>
                {playerName}
              </AppText>
            </Pressable>
          ) : (
            <SignInPill compact onPress={() => router.push("/(auth)/login")} />
          )}
        </View>
      </View>
    </View>
  );
}

// The bar wired to the app's own state, for the screens that do not carry it
// themselves.
export function AppHeader({
  onRequestLeave,
}: {
  // Handed in by a screen that is holding a live round, so every way out of the
  // header asks first, exactly like the phone's tab bar.
  onRequestLeave?: (destination?: string, after?: () => void | Promise<void>) => boolean;
} = {}) {
  const { displayName, signOut } = useAuth();
  const { avatarKey } = useAvatar();
  const { t, language, toggleLanguage } = useLanguage();
  const { toggleScheme } = useTheme();
  const { code, loading, error, changeCode, clearError, handleJoinRoom } = useJoinRoom();
  const { room } = useCurrentRoom();

  // One way out for every control in the bar, so none of them can skip the
  // question the tab bar asks.
  const go = (destination: string, after?: () => void | Promise<void>) => {
    if (onRequestLeave?.(destination, after)) return;

    if (after) void after();
    router.push(destination as never);
  };

  return (
    <AppHeaderView
      playerName={displayName ?? t("player")}
      avatarKey={avatarKey}
      code={code}
      joining={loading}
      onChangeCode={changeCode}
      onJoin={() => void handleJoinRoom()}
      onClearError={clearError}
      onCreateRoom={() => go("/create-room")}
      languageLabel={language === "ar" ? "EN" : "عربي"}
      onToggleLanguage={toggleLanguage}
      onToggleTheme={toggleScheme}
      onOpenProfile={() => go("/play/profile")}
      onSignOut={() => go("/play", () => signOut())}
      inRoom={Boolean(room)}
      onNavigate={go}
    />
  );
}

// The bar's controls answer the pointer on the web by lifting their surface one
// step up the app's own container scale, which is the same move the quiet button
// makes while it is pressed. A phone has no pointer, so its touch behaviour is
// left exactly as it was.
type PressState = { pressed: boolean; hovered?: boolean };

function surfaceOnHover(
  state: PressState,
  resting: string,
  raised: string,
): string {
  return Platform.OS === "web" && state.hovered ? raised : resting;
}

// A round icon button in the bar, on the bar's own surface.
function HeaderCircle({
  icon,
  label,
  onPress,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();

  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      onPress={onPress}
      style={(state) => ({
        width: 40,
        height: 40,
        borderRadius: radius.full,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: surfaceOnHover(
          state as PressState,
          colors.container,
          colors.containerHigh,
        ),
      })}
    >
      <Icon name={icon} size={20} />
    </Pressable>
  );
}

// The language switch: the language you would switch to, inside a ring.
function LangCircle({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();

  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      onPress={onPress}
      style={(state) => ({
        width: 40,
        height: 40,
        borderRadius: radius.full,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        backgroundColor: surfaceOnHover(
          state as PressState,
          colors.containerLowest,
          colors.containerLow,
        ),
        alignItems: "center",
        justifyContent: "center",
      })}
    >
      <AppText variant='labelMd'>{label}</AppText>
    </Pressable>
  );
}

// The header version of the join controls: the code field and its button on one
// line, the way the reference draws them in the top bar.
function JoinInline({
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
  const { width } = useWindowDimensions();
  const [focused, setFocused] = useState(false);

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, opacity: disabled ? 0.5 : 1 }}>
      <View
        style={{
          alignItems: "center",
          justifyContent: "center",
          width: width < 1120 ? 124 : 140,
          height: 40,
          borderRadius: radius.full,
          borderWidth: 1,
          borderColor: focused ? colors.primary : colors.outlineVariant,
          backgroundColor: colors.containerLow,
        }}
      >
        <TextInput
          value={code}
          onChangeText={onChangeCode}
          editable={!disabled}
          onFocus={() => setFocused(true)}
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
            width: "100%",
            color: colors.onSurface,
            textAlign: "center",
            fontFamily: "JetBrainsMono_600SemiBold",
            fontSize: 13,
            letterSpacing: 1,
            paddingVertical: 0,
          }}
        />
      </View>

      <Pressable
        accessibilityRole='button'
        accessibilityLabel={t("join")}
        onPress={joining || disabled ? undefined : onJoin}
        disabled={joining || disabled}
        style={{
          height: 40,
          paddingHorizontal: spacing.md,
          borderRadius: radius.full,
          borderWidth: 1,
          borderColor: colors.outlineVariant,
          backgroundColor: colors.containerLowest,
          alignItems: "center",
          justifyContent: "center",
          opacity: joining ? 0.6 : 1,
        }}
      >
        {joining ? (
          <ActivityIndicator size='small' color={colors.accentText} />
        ) : (
          <AppText variant='labelLg' tone='accent' numberOfLines={1}>
            {t("join")}
          </AppText>
        )}
      </Pressable>
    </View>
  );
}

// The header's own way into a new room, next to the join field.
function CreateRoomPill({ onPress, disabled }: { onPress: () => void; disabled?: boolean }) {
  const { t } = useLanguage();
  const { colors } = useTheme();

  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={t("createRoomCta")}
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height: 40,
        paddingHorizontal: spacing.md,
        borderRadius: radius.full,
        backgroundColor: colors.primary,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <AppText variant='labelLg' tone='onPrimary' numberOfLines={1}>
        {t("createRoomCta")}
      </AppText>
      <Icon name='add-circle' size={18} tone='onPrimary' />
    </Pressable>
  );
}

// The way into an account, in the slot the player's own button takes once they
// have one.
function SignInPill({ onPress, compact }: { onPress: () => void; compact?: boolean }) {
  const { t } = useLanguage();
  const { colors } = useTheme();

  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={t("signIn")}
      onPress={onPress}
      style={(state) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height: compact ? 36 : 40,
        paddingHorizontal: compact ? spacing.sm : spacing.md,
        borderRadius: radius.full,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        backgroundColor: surfaceOnHover(
          state as PressState,
          colors.containerLow,
          colors.container,
        ),
      })}
    >
      <Icon name='person' size={18} tone='primary' />
      <AppText variant='labelLg' numberOfLines={1}>
        {t("signIn")}
      </AppText>
    </Pressable>
  );
}
