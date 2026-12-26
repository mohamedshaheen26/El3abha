import { Modal, View } from "react-native";

import type { UpdateState } from "@/lib/useAppUpdate";
import { useLanguage, type TranslationKey } from "@/providers/LanguageProvider";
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
  onAllow,
  onRetry,
  onDismiss,
  onLater,
}: {
  state: UpdateState;
  onUpdate: () => void;
  onAllow: () => void;
  onRetry: () => void;
  onDismiss: () => void;
  onLater: () => void;
}) {
  const { colors, isDark } = useTheme();
  const { t } = useLanguage();

  const phase = state.phase;

  const body: TranslationKey =
    phase === "downloading"
      ? "updateDownloading"
      : phase === "blocked"
        ? "updateBlocked"
        : phase === "failed"
          ? "updateFailed"
          : phase === "done"
            ? "updateDoneBody"
            : "updateReady";

  // What the one button does, in the order the flow can reach it.
  const action: TranslationKey =
    phase === "downloading"
      ? "updateDownloadingAction"
      : phase === "blocked"
        ? "updateAllow"
        : phase === "failed"
          ? "updateRetry"
          : phase === "done"
            ? "updateDoneAction"
            : "updateAction";

  const press =
    phase === "blocked"
      ? onAllow
      : phase === "failed"
        ? onRetry
        : phase === "done"
          ? onDismiss
          : onUpdate;

  return (
    <Modal
      transparent
      visible={phase !== "hidden"}
      animationType='fade'
      onRequestClose={phase === "done" ? onDismiss : onLater}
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
            <Icon
              name={phase === "done" ? "check" : "system-update"}
              size={22}
              tone='onPrimary'
            />
          </View>

          <AppText variant='titleLg' align='center'>
            {t(phase === "done" ? "updateDoneTitle" : "updateTitle")}
          </AppText>

          <AppText variant='bodyMd' tone='muted' align='center'>
            {t(body)}
          </AppText>

          {phase === "downloading" ? (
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
              label={t(action)}
              icon={
                phase === "downloading" ? undefined : phase === "done" ? "check" : "system-update"
              }
              loading={phase === "downloading"}
              disabled={phase === "downloading"}
              onPress={press}
            />
            {phase === "done" ? null : (
              <Button label={t("updateLater")} variant='secondary' onPress={onLater} />
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}
