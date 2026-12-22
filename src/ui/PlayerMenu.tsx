import { useRef, useState, type ComponentRef } from "react";
import { Modal, Pressable, useWindowDimensions, View } from "react-native";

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
  onOpenProfile,
  onSignOut,
}: {
  playerName: string;
  avatarKey?: string | null;
  onOpenProfile: () => void;
  onSignOut: () => void;
}) {
  const { t, language } = useLanguage();
  const { colors, isDark } = useTheme();
  const [open, setOpen] = useState(false);
  const trigger = useRef<ComponentRef<typeof View>>(null);
  // Where the avatar actually is, read when the menu opens, so the menu hangs
  // off its own button instead of a corner of the window.
  const [triggerBox, setTriggerBox] = useState<{ x: number; y: number; width: number; height: number } | null>(null);
  const { width: windowWidth } = useWindowDimensions();

  const close = () => setOpen(false);

  const toggle = () => {
    if (!open) {
      trigger.current?.measureInWindow((x: number, y: number, width: number, height: number) =>
        setTriggerBox({ x, y, width, height }),
      );
    }
    setOpen((current) => !current);
  };

  // The menu is as wide as it can be without touching the window's edge, and it
  // hangs off the trigger's own edge on the side the language reads from: its
  // right edge in Arabic, its left edge in English. The player sits at the far
  // left in Arabic, so that first side can run off the window; then the menu
  // lines up its other edge with the trigger instead, which keeps it under the
  // avatar. Only when neither side fits is it pushed to the window's edge.
  const MENU_WIDTH = 220;
  const EDGE = spacing.sm;
  const menuWidth = Math.min(MENU_WIDTH, windowWidth - EDGE * 2);
  const menuLeft = (() => {
    if (!triggerBox) return EDGE;
    const limit = windowWidth - menuWidth - EDGE;
    const fits = (left: number) => left >= EDGE && left <= limit;
    const anchored = (alignRight: boolean) =>
      alignRight ? triggerBox.x + triggerBox.width - menuWidth : triggerBox.x;
    const preferred = anchored(language === "ar");
    if (fits(preferred)) return preferred;
    const flipped = anchored(language !== "ar");
    if (fits(flipped)) return flipped;
    return Math.max(EDGE, Math.min(preferred, limit));
  })();
  const menuTop = triggerBox ? triggerBox.y + triggerBox.height + 6 : 78;

  return (
    <>
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={playerName}
        accessibilityState={{ expanded: open }}
        ref={trigger}
        onPress={toggle}
        style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs }}
      >
        <Avatar avatarKey={avatarKey} size={36} />
        <Icon name={open ? "arrow-drop-up" : "arrow-drop-down"} size={18} tone='muted' />
      </Pressable>

      {open ? (
        <Modal transparent visible animationType='none' onRequestClose={close}>
          <Pressable style={{ flex: 1 }} accessibilityLabel={t("dismiss")} onPress={close}>
            <View
              style={{
                position: "absolute",
                top: menuTop,
                left: menuLeft,
                width: menuWidth,
                direction: language === "ar" ? "rtl" : "ltr",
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
