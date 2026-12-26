import { useEffect, useRef, type ComponentRef, type ReactNode } from "react";
import { Platform, Pressable, View } from "react-native";

import { useLanguage } from "@/providers/LanguageProvider";
import { elevation, radius, spacing } from "@/theme";
import { useIsDesktop } from "@/theme/breakpoints";
import { useTheme } from "@/theme/ThemeProvider";
import { AppText } from "@/ui/AppText";
import { Card } from "@/ui/Card";
import { Icon, type IconName } from "@/ui/Icon";
import { Screen } from "@/ui/Screen";

import { ProviderMark, type ProviderMarkName } from "./ProviderMark";

// The chrome the account cards share: one centred card with the icon tile and
// the heading, the fields the screen passes in, then the divider, Google, the
// guest way in, and the line to the other card. No site header, at his word: the
// page stands on its own.
export function AuthCard({
  icon,
  title,
  subtitle,
  children,
  onGoogle,
  onFacebook,
  onGuest,
  footerText,
  footerAction,
  onFooterAction,
}: {
  icon: IconName;
  title: string;
  subtitle: string;
  children: ReactNode;
  // The provider buttons are optional: the password card has none, and then the
  // divider and the two marks are not drawn at all.
  onGoogle?: () => void;
  onFacebook?: () => void;
  onGuest?: () => void;
  footerText: string;
  footerAction: string;
  onFooterAction: () => void;
}) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const isDesktop = useIsDesktop();
  const providers = Boolean(onGoogle || onFacebook);

  return (
    <Screen scroll contentStyle={{ flexGrow: 1 }}>
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: isDesktop ? spacing.lg : spacing.md,
          paddingVertical: isDesktop ? 40 : spacing.lg,
        }}
      >
        <Card
          style={{
            width: "100%",
            maxWidth: 448,
            // The design's card is rounded-xl, which this design system sets to 28.
            borderRadius: radius.xl,
            padding: isDesktop ? spacing.xl : 20,
            gap: isDesktop ? spacing.lg : 20,
          }}
        >
          <View style={{ alignItems: "center", gap: spacing.sm }}>
            <View
              style={{
                width: isDesktop ? 48 : 44,
                height: isDesktop ? 48 : 44,
                borderRadius: radius.lg,
                backgroundColor: colors.primary,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name={icon} size={isDesktop ? 24 : 22} tone='onPrimary' />
            </View>

            <AppText variant={isDesktop ? "headlineMd" : "headline"} align='center'>
              {title}
            </AppText>
            <AppText variant='bodyMd' tone='muted' align='center'>
              {subtitle}
            </AppText>
          </View>

          <View style={{ gap: spacing.md }}>
            {children}

            {providers ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View style={{ flex: 1, height: 1, backgroundColor: colors.outlineVariant }} />
                <AppText variant='labelMd' tone='muted'>
                  {t("or")}
                </AppText>
                <View style={{ flex: 1, height: 1, backgroundColor: colors.outlineVariant }} />
              </View>
            ) : null}

            {/* The two providers as their own marks, side by side: a square each,
                the surface fill and the hairline border of the design, and no
                text to read. Each carries its name for a screen reader and for
                the pointer that rests on it. */}
            {providers ? (
              <View
                style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12 }}
              >
                {onGoogle ? (
                  <ProviderButton label={t("googleSignIn")} mark='google' onPress={onGoogle} />
                ) : null}
                {onFacebook ? (
                  <ProviderButton label={t("facebookSignIn")} mark='facebook' onPress={onFacebook} />
                ) : null}
              </View>
            ) : null}

            {onGuest ? (
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={t("playAsGuestQuick")}
              onPress={onGuest}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: spacing.sm,
                minHeight: 40,
                paddingHorizontal: spacing.md,
                borderRadius: radius.md,
              }}
            >
              <Icon name='sports-esports' size={20} color={colors.secondary} />
              <AppText variant='labelLg' style={{ color: colors.secondary }}>
                {t("playAsGuestQuick")}
              </AppText>
            </Pressable>
            ) : null}
          </View>

          <View
            style={{
              borderTopWidth: 1,
              borderTopColor: colors.outlineVariant,
              paddingTop: 12,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              flexWrap: "wrap",
              gap: 4,
            }}
          >
            <AppText variant='bodyMd' tone='muted'>
              {footerText}
            </AppText>
            <Pressable
              accessibilityRole='button'
              accessibilityLabel={footerAction}
              onPress={onFooterAction}
            >
              <AppText variant='labelLg' tone='accent'>
                {footerAction}
              </AppText>
            </Pressable>
          </View>
        </Card>
      </View>
    </Screen>
  );
}

// One provider, drawn as its own mark: a square the size the design gives it,
// the surface fill under a hairline border, and the app's pressed state.
function ProviderButton({
  label,
  mark,
  onPress,
}: {
  label: string;
  mark: ProviderMarkName;
  onPress: () => void;
}) {
  const { colors, isDark } = useTheme();
  // The browser draws a tooltip from the title attribute, which the web build of
  // a pressable does not carry over from its props, so it is set on the element
  // itself. A phone has no tooltip and needs none.
  const node = useRef<ComponentRef<typeof Pressable>>(null);

  useEffect(() => {
    if (Platform.OS !== "web") return;

    const element = node.current as unknown as HTMLElement | null;

    element?.setAttribute?.("title", label);
  }, [label]);

  return (
    <Pressable
      ref={node}
      accessibilityRole='button'
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 48,
        height: 48,
        borderRadius: radius.md,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        backgroundColor: pressed ? colors.container : colors.containerLow,
        ...elevation.raised(isDark),
      })}
    >
      <ProviderMark mark={mark} />
    </Pressable>
  );
}
