import { router, usePathname } from "expo-router";
import { Pressable, useWindowDimensions, View } from "react-native";

import { useLanguage } from "@/providers/LanguageProvider";
import { radius } from "@/theme";
import { useIsDesktop } from "@/theme/breakpoints";
import { useTheme } from "@/theme/ThemeProvider";
import { AppText } from "@/ui/AppText";
import { Icon, type IconName } from "@/ui/Icon";

// The desktop nav: the same three destinations as the phone's bottom bar, as one
// segmented track. It sits inside the screen's own header row, between the brand
// and the actions, rather than on a strip of its own. Below the breakpoint it
// renders nothing and the bottom bar takes over.
export function DesktopNav({
  onNavigate,
}: {
  // A screen inside a room hands in its leave guard, so the nav asks before it
  // takes the player out of a live round.
  onNavigate?: (path: string) => void;
}) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const isDesktop = useIsDesktop();
  const pathname = usePathname();
  const { width } = useWindowDimensions();

  if (!isDesktop) return null;

  // Narrower desktop windows tighten the track so the bar keeps one line.
  const compact = width < 1120;

  // Only the two places a player goes back to. The account page and signing out
  // live in the player menu at the end of the bar.
  const tabs: { key: string; label: string; path: string; icon: IconName }[] = [
    { key: "index", label: t("home"), path: "/play", icon: "home" },
    { key: "games", label: t("games"), path: "/play/games", icon: "grid-view" },
  ];

  const activeKey = pathname.startsWith("/play/games") ? "games" : "index";

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 2,
        padding: 3,
        borderRadius: radius.full,
        backgroundColor: colors.containerLow,
      }}
    >
      {tabs.map((tab) => {
        const active = tab.key === activeKey;
        const tint = active ? colors.onPrimary : colors.onSurfaceVariant;

        return (
          <Pressable
            key={tab.key}
            accessibilityRole='button'
            accessibilityState={{ selected: active }}
            onPress={() => (onNavigate ? onNavigate(tab.path) : router.push(tab.path as never))}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              height: 34,
              paddingHorizontal: compact ? 8 : 12,
              borderRadius: radius.full,
              backgroundColor: active ? colors.primary : "transparent",
            }}
          >
            <Icon name={tab.icon} size={16} color={tint} />
            <AppText variant='labelMd' numberOfLines={1} style={{ color: tint }}>
              {tab.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}
