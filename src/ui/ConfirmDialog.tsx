import { Modal, View } from "react-native";

import { useLanguage } from "@/providers/LanguageProvider";
import { elevation, radius, spacing } from "@/theme";
import { useTheme } from "@/theme/ThemeProvider";
import { AppText } from "@/ui/AppText";
import { Button } from "@/ui/Button";
import { Icon, type IconName } from "@/ui/Icon";

// A yes/no question over the page, used where an accidental tap would cost the
// player something he cannot take back. Both answers are real buttons, and the
// one that does the damage is never the one under the thumb by default.
export function ConfirmDialog({
  visible,
  title,
  body,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  busy = false,
  icon,
}: {
  visible: boolean;
  title: string;
  body?: string;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
  icon?: IconName;
}) {
  const { colors, isDark } = useTheme();
  const { language } = useLanguage();

  return (
    <Modal transparent visible={visible} animationType='fade' onRequestClose={onCancel}>
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          padding: spacing.lg,
          backgroundColor: "rgba(0,0,0,0.45)",
        }}
      >
        <View
          style={{
            width: "100%",
            maxWidth: 400,
            gap: spacing.sm,
            padding: spacing.lg,
            borderRadius: radius.xl,
            borderWidth: 1,
            borderColor: colors.outlineVariant,
            backgroundColor: colors.containerLowest,
            ...elevation.raised(isDark),
          }}
        >
          {icon ? (
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: radius.md,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: colors.errorContainer,
                alignSelf: "center",
              }}
            >
              <Icon
                name={icon}
                size={22}
                tone='error'
                mirror={icon === "logout" && language === "ar"}
              />
            </View>
          ) : null}

          <AppText variant='titleLg' align='center'>
            {title}
          </AppText>

          {body ? (
            <AppText variant='bodyMd' tone='muted' align='center'>
              {body}
            </AppText>
          ) : null}

          <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.xs }}>
            <Button
              label={cancelLabel}
              variant='secondary'
              fullWidth={false}
              disabled={busy}
              onPress={onCancel}
              style={{ flex: 1 }}
            />
            <Button
              label={confirmLabel}
              fullWidth={false}
              loading={busy}
              onPress={onConfirm}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}
