import { Modal, View } from "react-native";

import type { UpdateState } from "@/lib/useAppUpdate";
import { useLanguage } from "@/providers/LanguageProvider";
import { elevation, radius, spacing } from "@/theme";
import { useTheme } from "@/theme/ThemeProvider";
import { AppText } from "@/ui/AppText";
import { Button } from "@/ui/Button";
import { Icon } from "@/ui/Icon";

// One thing to do, one way out. The file is already on the phone by the time the
// button is live, so the tap opens the system's install screen and nothing else.
export function UpdateDialog({
  state,
  onUpdate,
  onRetry,
  onLater,
}: {
  state: UpdateState;
  onUpdate: () => void;
  onRetry: () => void;
  onLater: () => void;
}) {
  const { colors, isDark } = useTheme();
  const { t } = useLanguage();

  const downloading = state.phase === "downloading";
  const failed = state.phase === "failed";

  const body = downloading
    ? t("updateDownloading")
    : failed
      ? t("updateFailed")
      : t("updateReady");

  const action = downloading
    ? t("updateDownloadingAction")
    : failed
      ? t("updateRetry")
      : t("updateAction");

  return (
    <Modal
      transparent
      visible={state.phase !== "hidden"}
      animationType='fade'
      onRequestClose={onLater}
    >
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
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: radius.md,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.primaryContainer,
              alignSelf: "center",
            }}
          >
            <Icon name='system-update' size={22} tone='onPrimary' />
          </View>

          <AppText variant='titleLg' align='center'>
            {t("updateTitle")}
          </AppText>

          <AppText variant='bodyMd' tone='muted' align='center'>
            {body}
          </AppText>

          {downloading ? (
            <View
              style={{
                height: 6,
                borderRadius: 3,
                overflow: "hidden",
                backgroundColor: colors.containerHigh,
                marginTop: spacing.xs,
              }}
            >
              <View
                style={{
                  height: "100%",
                  width: `${Math.round((state.phase === "downloading" ? state.progress : 0) * 100)}%`,
                  backgroundColor: colors.primary,
                }}
              />
            </View>
          ) : null}

          <View style={{ gap: spacing.sm, marginTop: spacing.xs }}>
            <Button
              label={action}
              icon={downloading ? undefined : "system-update"}
              loading={downloading}
              disabled={downloading}
              onPress={failed ? onRetry : onUpdate}
            />
            <Button label={t("updateLater")} variant='secondary' disabled={false} onPress={onLater} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
