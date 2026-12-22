import { View, type ViewProps } from "react-native";

import { elevation, radius, spacing } from "@/theme";
import { useTheme } from "@/theme/ThemeProvider";

type CardProps = ViewProps & {
  // The winner card in the design gets a 2px primary border and a deeper shadow.
  emphasis?: boolean;
  padded?: boolean;
  raised?: boolean;
};

export function Card({ emphasis, padded = true, raised, style, ...rest }: CardProps) {
  const { colors, isDark } = useTheme();

  return (
    <View
      {...rest}
      style={[
        {
          backgroundColor: colors.containerLowest,
          borderRadius: radius.lg,
          borderWidth: emphasis ? 2 : 1,
          borderColor: emphasis ? colors.primary : colors.outlineVariant,
          padding: padded ? spacing.md : 0,
          // One elevation for every card; the variants change the border, not the drop.
          ...elevation.raised(isDark),
        },
        style,
      ]}
    />
  );
}
