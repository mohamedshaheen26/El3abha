import { useState } from "react";
import { Modal, Pressable, View } from "react-native";

import { useLanguage } from "@/providers/LanguageProvider";
import { elevation, radius, spacing } from "@/theme";
import { useTheme } from "@/theme/ThemeProvider";
import { AppText } from "@/ui/AppText";
import { Avatar } from "@/ui/Avatar";
import { Icon } from "@/ui/Icon";

// The player in the top bar. Tapping it opens the small menu the design puts
// there: the account page and signing out, which is why the nav itself carries
// only the two places a player goes back to.
export function PlayerMenu({
  playerName,
  avatarKey,
  showName,
  onOpenProfile,
  onSignOut,
}: {
  playerName: string;
  avatarKey?: string | null;
  showName?: boolean;
  onOpenProfile: () => void;
  onSignOut: () => void;
}) {
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const [open, setOpen] = useState(false);

  const close = () => setOpen(false);
  // The menu hangs under the avatar, which sits at the end of the bar: the left
  // in Arabic, the right in English. The modal renders outside the app's
  // direction, so the side is chosen rather than taken from `end`.
  const anchor = language === "ar" ? { left: spacing.xl } : { right: spacing.xl };

  return (
    <>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={playerName}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((current) => !current)}
        style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs }}
      >
        <Avatar avatarKey={avatarKey} size={36} />
        {showName ? (
          <AppText variant='labelMd' numberOfLines={1} style={{ maxWidth: 90 }}>
            {playerName}
          </AppText>
        ) : null}
        <Icon name={open ? "arrow-drop-up" : "arrow-drop-down"} size={18} tone='muted' />
      </Pressable>

      {open ? (
        <Modal transparent visible animationType='none' onRequestClose={close}>
          <Pressable style={{ flex: 1 }} accessibilityLabel={t("dismiss")} onPress={close}>
            <View
              style={{
                position: "absolute",
                top: 78,
                ...anchor,
                direction: language === "ar" ? "rtl" : "ltr",
                minWidth: 200,
                paddingVertical: spacing.xs,
                borderRadius: radius.md,
                borderWidth: 1,
                borderColor: colors.outlineVariant,
                backgroundColor: colors.containerLowest,
                ...elevation.raised(isDark),
              }}
            >
              <Pressable
                accessibilityRole='button'
                onPress={() => {
                  close();
                  onOpenProfile();
                }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: spacing.sm,
                  paddingHorizontal: spacing.md,
                  paddingVertical: 10,
                }}
              >
                <Icon name='person-outline' size={18} tone='muted' />
                <AppText variant='labelMd'>{t("profile")}</AppText>
              </Pressable>

              <View style={{ height: 1, backgroundColor: colors.outlineVariant }} />

              <Pressable
                accessibilityRole='button'
                onPress={() => {
                  close();
                  onSignOut();
                }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: spacing.sm,
                  paddingHorizontal: spacing.md,
                  paddingVertical: 10,
                }}
              >
                <Icon name='logout' size={18} tone='error' />
                <AppText variant='labelMd' tone='error'>
                  {t("signOut")}
                </AppText>
              </Pressable>
            </View>
          </Pressable>
        </Modal>
      ) : null}
    </>
  );
}
