import { gameNameKey } from "@/lib/gameName";
import { useState } from "react";
import { Pressable, Switch, TextInput, View } from "react-native";

import { matchesWord, roundsWord } from "@/lib/plural";
import { useLanguage } from "@/providers/LanguageProvider";
import type { ProfileStats, RecentMatch } from "@/services/profile";
import { radius, spacing } from "@/theme";
import { useIsDesktop } from "@/theme/breakpoints";
import { useTheme } from "@/theme/ThemeProvider";
import { AppHeader } from "@/ui/AppHeader";
import { AppText } from "@/ui/AppText";
import { Avatar, AVATARS } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { playSound } from "@/lib/audio";
import { useAudioSettings } from "@/providers/AudioProvider";
import { Card } from "@/ui/Card";
import { Badge } from "@/ui/Chip";
import { Icon, type IconName } from "@/ui/Icon";
import { InlineError } from "@/ui/InlineError";
import { Screen } from "@/ui/Screen";

export type ProfileViewProps = {
  playerName: string;
  avatarKey: string | null;
  // The avatar picked in the list, which only becomes the player's avatar when
  // they save.
  draftAvatarKey: string | null;
  draftName: string;
  saving: boolean;
  error?: string | null;
  savedNotice?: string | null;
  stats: ProfileStats | null;
  matches: RecentMatch[];
  matchesLoading: boolean;
  isDark: boolean;
  languageLabel: string;
  soundEnabled: boolean;
  onChangeName: (value: string) => void;
  onSaveName: () => void;
  onClearError: () => void;
  onPickAvatar: (key: (typeof AVATARS)[number]["key"]) => void;
  onToggleTheme: () => void;
  onToggleLanguage: () => void;
  onToggleSound: () => void;
  // Absent for a visitor with no session: there is nothing to sign out of, and
  // no account to save a name to.
  onSignOut?: () => void;
  canEdit: boolean;
  onOpenMatch: (match: RecentMatch) => void;
  // The account page reads the stats and the past matches again on a pull.
  onRefresh?: () => void | Promise<void>;
};

const AR_ORDINALS = ["الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن"];
const EN_ORDINALS = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"];

export function ProfileView({
  playerName,
  avatarKey,
  draftAvatarKey,
  draftName,
  saving,
  error,
  savedNotice,
  stats,
  matches,
  matchesLoading,
  isDark,
  languageLabel,
  soundEnabled,
  onChangeName,
  onSaveName,
  onClearError,
  onPickAvatar,
  onToggleTheme,
  onToggleLanguage,
  onToggleSound,
  onSignOut,
  canEdit,
  onOpenMatch,
  onRefresh,
}: ProfileViewProps) {
  const { effectsOn, musicOn, setEffectsOn, setMusicOn } = useAudioSettings();
  const { t, language } = useLanguage();
  const { colors } = useTheme();
  const isDesktop = useIsDesktop();
  const [focused, setFocused] = useState(false);

  // The level is derived from points, never stored: every 400 points is one
  // level, starting at 1. Change the 400 here and the whole app follows.
  const level = 1 + Math.floor((stats?.points ?? 0) / 400);

  const ordinals = language === "ar" ? AR_ORDINALS : EN_ORDINALS;

  // The design's second line on a match: the player's place in it and how many
  // rounds it lasted. A match with no totals stored yet falls back to its date
  // and code rather than inventing a place.
  const matchLine = (match: RecentMatch) => {
    const parts: string[] = [];

    if (typeof match.rank === "number") {
      parts.push(t("placeLabel", { place: ordinals[match.rank - 1] ?? String(match.rank) }));
    }

    if (match.gameType !== "draw_guess" && typeof match.rounds === "number" && match.rounds > 0) {
      parts.push(`${match.rounds} ${roundsWord(match.rounds, language)}`);
    }

    return parts.length > 0 ? parts.join(" • ") : `${formatDate(match.createdAt)} • ${match.code}`;
  };

  return (
    <Screen scroll onRefresh={onRefresh} edges={["top"]} bleedTop={<AppHeader />}>
      <View style={{ padding: isDesktop ? spacing.lg : spacing.md, gap: spacing.lg }}>
        <AppText variant='headlineMd'>{t("profileSubtitle")}</AppText>

        <View
          style={{
            flexDirection: isDesktop ? "row" : "column",
            alignItems: "flex-start",
            gap: isDesktop ? spacing.xl : spacing.lg,
          }}
        >
          {/* The identity card and the three totals, side by side in the design's
              first column. */}
          <View
            style={{
              flex: isDesktop ? 7 : undefined,
              flexBasis: isDesktop ? 0 : undefined,
              alignSelf: "stretch",
              gap: spacing.lg,
            }}
          >
            <Card style={{ gap: spacing.lg, padding: isDesktop ? spacing.lg : spacing.md }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
                <Avatar avatarKey={draftAvatarKey ?? avatarKey} size={isDesktop ? 80 : 72} emphasis />

                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant='headlineMd' numberOfLines={1}>
                    {playerName}
                  </AppText>
                  <AppText variant='bodyMd' tone='muted'>
                    {t("levelLabel", { level: level })}
                  </AppText>
                </View>
              </View>

              <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
                <TextInput
                  value={draftName}
                  editable={canEdit}
                  onChangeText={onChangeName}
                  onFocus={() => setFocused(true)}
                  onBlur={() => {
                    setFocused(false);
                    onClearError();
                  }}
                  placeholder={t("yourName")}
                  placeholderTextColor={colors.onSurfaceVariant}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: 48,
                    paddingHorizontal: spacing.md,
                    borderRadius: radius.md,
                    borderWidth: 1,
                    borderColor: focused ? colors.primary : colors.outlineVariant,
                    backgroundColor: colors.containerLow,
                    color: colors.onSurface,
                    textAlign: "auto",
                    fontSize: 16,
                  }}
                />
                {canEdit ? (
                  <Button
                    label={t("save")}
                    onPress={onSaveName}
                    loading={saving}
                    fullWidth={false}
                    style={{ minWidth: 96 }}
                  />
                ) : null}
              </View>

              <InlineError message={error} />
              {savedNotice ? (
                <AppText variant='labelMd' tone='success'>
                  {savedNotice}
                </AppText>
              ) : null}

              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: spacing.md,
                }}
              >
                <AppText variant='labelLg' tone='muted'>
                  {t("chooseAvatar")}
                </AppText>

                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  {AVATARS.map((avatar) => {
                    const selected = avatar.key === draftAvatarKey;

                    return (
                      <Pressable
                        key={avatar.key}
                        accessibilityRole='button'
                        accessibilityLabel={avatar.label}
                        accessibilityState={{ selected }}
                        onPress={() => onPickAvatar(avatar.key)}
                        style={{
                          borderRadius: radius.full,
                          borderWidth: selected ? 2 : 1,
                          borderColor: selected ? colors.primary : colors.outlineVariant,
                        }}
                      >
                        <Avatar avatarKey={avatar.key} size={44} />
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </Card>

            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <StatCard
                value={stats ? formatNumber(stats.points) : "—"}
                label={t("pointsLabel")}
              />
              <StatCard
                value={stats?.wins === null || stats === null ? "—" : formatNumber(stats.wins)}
                label={t("wins")}
              />
              <StatCard
                value={stats ? formatNumber(stats.matches) : "—"}
                label={stats ? matchesWord(stats.matches, language) : t("matches")}
              />
            </View>
          </View>

          {/* Settings and the last matches, in the design's second column. */}
          <View
            style={{
              flex: isDesktop ? 5 : undefined,
              flexBasis: isDesktop ? 0 : undefined,
              alignSelf: "stretch",
              gap: spacing.lg,
            }}
          >
            <Card style={{ gap: spacing.xs }}>
              <AppText variant='titleLg' style={{ marginBottom: spacing.xs }}>
                {t("appSettings")}
              </AppText>

              <SettingRow
                icon='dark-mode'
                label={t("appearance")}
                value={isDark ? t("dark") : t("light")}
                onPress={onToggleTheme}
              />
              <SettingRow
                icon='translate'
                label={t("appLanguage")}
                value={languageLabel}
                onPress={onToggleLanguage}
              />
              <SettingRow
                icon='volume-up'
                label={t("soundEffects")}
                value={soundEnabled ? t("on") : t("off")}
                tone={soundEnabled ? "success" : "muted"}
                onPress={onToggleSound}
              />
            </Card>

            <Card style={{ gap: spacing.md }}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: spacing.sm,
                }}
              >
                <AppText variant='titleLg'>{t("recentMatches")}</AppText>
                <AppText variant='labelMd' tone='muted'>
                  {t("finalResults")}
                </AppText>
              </View>

              {matchesLoading ? (
                <AppText variant='bodyMd' tone='muted'>
                  {t("loadingResults")}
                </AppText>
              ) : matches.length === 0 ? (
                <View style={{ alignItems: "center", gap: spacing.xs, paddingVertical: spacing.md }}>
                  <Icon name='history' size={28} tone='muted' />
                  <AppText variant='titleMd' align='center'>
                    {t("noMatches")}
                  </AppText>
                  <AppText variant='labelMd' align='center' tone='muted'>
                    {t("noMatchesHint")}
                  </AppText>
                </View>
              ) : (
                matches.map((match) => {
                  const won = match.rank === 1;

                  return (
                    <Pressable
                      key={match.id}
                      accessibilityRole='button'
                      onPress={() => onOpenMatch(match)}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: spacing.md,
                        padding: 14,
                        borderRadius: radius.md,
                        borderWidth: 1,
                        borderColor: colors.outlineVariant,
                        backgroundColor: colors.containerLow,
                      }}
                    >
                      <View style={{ flex: 1, gap: 2 }}>
                        <AppText variant='labelLg'>{t(gameNameKey(match.gameType))}</AppText>
                        <AppText variant='labelMd' tone='muted'>
                          {matchLine(match)}
                        </AppText>
                      </View>

                      {typeof match.score === "number" ? (
                        <View
                          style={{
                            paddingHorizontal: spacing.sm + 4,
                            paddingVertical: 4,
                            borderRadius: radius.full,
                            backgroundColor: won ? colors.successContainer : colors.container,
                          }}
                        >
                          <AppText
                            variant='monoMd'
                            style={{ color: won ? colors.onSuccessContainer : colors.onSurface }}
                          >
                            {match.score}
                          </AppText>
                        </View>
                      ) : (
                        <Badge
                          label={match.status === "finished" ? t("matchEnded") : t("ready")}
                          tone={match.status === "finished" ? "muted" : "success"}
                        />
                      )}
                    </Pressable>
                  );
                })
              )}
            </Card>
          </View>
        </View>

        {/* Sound is the player's own: two switches, kept on this phone, and
            each one takes hold the moment it is tapped. */}
        <Card style={{ gap: spacing.md }}>
          <AppText variant='titleMd'>{t("soundTitle")}</AppText>
          <SoundSwitch
            label={t("soundEffects")}
            hint={t("soundEffectsHint")}
            value={effectsOn}
            onChange={(on) => {
              setEffectsOn(on);
              // He hears the switch work: the tap is the first sound on and the
              // last one off.
              if (on) playSound("tap");
            }}
          />
          <SoundSwitch
            label={t("soundMusic")}
            hint={t("soundMusicHint")}
            value={musicOn}
            onChange={setMusicOn}
          />
        </Card>

        {/* The phone has no player menu, so the way out of the account stays
            here; on the web it is in the menu under the avatar. */}
        {isDesktop || !onSignOut ? null : (
          <Button label={t("signOut")} variant='secondary' icon='logout' onPress={onSignOut} />
        )}
      </View>
    </Screen>
  );
}

function StatCard({ value, label }: { value: string; label: string }) {
  const { colors } = useTheme();

  return (
    <Card style={{ flex: 1, alignItems: "center", gap: 6, padding: spacing.md }}>
      <AppText variant='monoLg' style={{ color: colors.primary }}>
        {value}
      </AppText>
      <AppText variant='labelLg' tone='muted' align='center'>
        {label}
      </AppText>
    </Card>
  );
}

function SettingRow({
  icon,
  label,
  value,
  tone = "muted",
  onPress,
}: {
  icon: IconName;
  label: string;
  value: string;
  tone?: "muted" | "success";
  onPress: () => void;
}) {
  const { colors } = useTheme();

  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={`${label}: ${value}`}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.sm,
        paddingVertical: spacing.sm,
        borderTopWidth: 1,
        borderTopColor: colors.outlineVariant,
      }}
    >
      <Icon name={icon} size={20} tone='primary' />
      <AppText variant='bodyMd' style={{ flex: 1 }}>
        {label}
      </AppText>
      <View
        style={{
          paddingHorizontal: spacing.sm + 4,
          paddingVertical: 3,
          borderRadius: radius.full,
          backgroundColor: tone === "success" ? colors.successContainer : colors.container,
        }}
      >
        <AppText
          variant='labelMd'
          style={{ color: tone === "success" ? colors.onSuccessContainer : colors.onSurfaceVariant }}
        >
          {value}
        </AppText>
      </View>
    </Pressable>
  );
}

// The totals read as 1,420 in the design, with Latin digits in both languages.
function formatNumber(value: number) {
  return value.toLocaleString("en-US");
}

function formatDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "";

  return date.toLocaleDateString("ar-EG-u-nu-latn", { day: "numeric", month: "short" });
}

// One row of the sound card: the words on one side, the switch on the other.
function SoundSwitch({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: boolean;
  onChange: (on: boolean) => void;
}) {
  const { colors } = useTheme();

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant='labelLg'>{label}</AppText>
        <AppText variant='labelMd' tone='muted'>
          {hint}
        </AppText>
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.outlineVariant, true: colors.primary }}
        thumbColor={colors.onPrimary}
      />
    </View>
  );
}
