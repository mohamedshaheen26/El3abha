import {
  ActivityIndicator,
  Pressable,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { playSound } from "@/lib/audio";
import { AppText } from "@/ui/AppText";
import { Icon, type IconName } from "@/ui/Icon";
import { radius, spacing } from "@/theme";
import { useTheme } from "@/theme/ThemeProvider";

type ButtonVariant = "primary" | "secondary" | "success" | "ghost";

type ButtonProps = {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  // A glyph that means a direction (the play triangle) is flipped in Arabic, so
  // it points the way the language reads.
  iconMirror?: boolean;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({
  label,
  onPress,
  variant = "primary",
  icon,
  iconMirror,
  disabled,
  loading,
  fullWidth = true,
  style,
}: ButtonProps) {
  const { colors } = useTheme();

  const background: Record<ButtonVariant, string> = {
    primary: colors.primary,
    secondary: "transparent",
    success: colors.success,
    ghost: "transparent",
  };

  const border: Record<ButtonVariant, string> = {
    primary: colors.primary,
    secondary: colors.outlineVariant,
    success: colors.success,
    ghost: "transparent",
  };

  const labelTone = variant === "secondary" || variant === "ghost" ? "default" : "onPrimary";

  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      onPress={
        disabled || loading
          ? undefined
          : () => {
              // Every button in the app answers a press the same way.
              playSound("tap");
              onPress?.();
            }
      }
      disabled={disabled || loading}
      style={({ pressed }) => [
        {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: spacing.sm,
          minHeight: 48,
          paddingHorizontal: spacing.lg,
          borderRadius: radius.md,
          borderWidth: variant === "secondary" ? 1 : 0,
          backgroundColor: background[variant],
          borderColor: border[variant],
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
          alignSelf: fullWidth ? "stretch" : "flex-start",
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={variant === "secondary" ? colors.onSurface : colors.onPrimary} />
      ) : (
        <>
          {icon ? (
            <Icon
              name={icon}
              size={20}
              mirror={iconMirror}
              color={
                variant === "secondary" || variant === "ghost"
                  ? colors.onSurface
                  : colors.onPrimary
              }
            />
          ) : null}
          <AppText variant='labelLg' tone={labelTone} align='center'>
            {label}
          </AppText>
        </>
      )}
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  label,
  tone = "default",
  size = 20,
  mirror = false,
}: {
  icon: IconName;
  onPress?: () => void;
  label: string;
  tone?: "default" | "muted";
  size?: number;
  mirror?: boolean;
}) {
  const { colors } = useTheme();

  return (
    <Pressable
      accessibilityRole='button'
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 40,
        height: 40,
        borderRadius: radius.md,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: pressed ? colors.container : "transparent",
      })}
    >
      <Icon name={icon} size={size} tone={tone} mirror={mirror} />
    </Pressable>
  );
}

// The app mark: a gamepad in a rounded tile, as the design draws it.
export function LogoBadge({ size = 40 }: { size?: number }) {
  const { colors } = useTheme();

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius.md,
        backgroundColor: colors.primary,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name='sports-esports' size={size * 0.55} color={colors.onPrimary} />
    </View>
  );
}
