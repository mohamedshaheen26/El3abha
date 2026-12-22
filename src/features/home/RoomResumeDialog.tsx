import { Modal, View } from "react-native";

import { gameNameKey } from "@/lib/gameName";
import type { CurrentRoom } from "@/lib/useCurrentRoom";
import { useLanguage } from "@/providers/LanguageProvider";
import { radius, spacing } from "@/theme";
import { useTheme } from "@/theme/ThemeProvider";
import { AppText } from "@/ui/AppText";
import { Button } from "@/ui/Button";
import { Icon } from "@/ui/Icon";
import { InlineError } from "@/ui/InlineError";

// The room he was still on the roster of when he closed the app or the tab. Two
// answers, and both of them do something: go back to the room, or leave it for
// good. There is deliberately no way to wave this away - a player who dismissed
// it would sit on a home page whose create and join controls are held shut by a
// room he cannot reach, which is the state this question replaces.
export function RoomResumeDialog({
  room,
  leaving,
  error,
  onReturn,
  onLeave,
}: {
  room: CurrentRoom | null;
  leaving: boolean;
  error?: string;
  onReturn: () => void;
  onLeave: () => void;
}) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const game = room?.gameType ? t(gameNameKey(room.gameType)) : null;

  return (
    <Modal
      transparent
      visible={Boolean(room)}
      animationType='fade'
      // The phone's back button and the browser's escape key land here. They do
      // nothing on purpose: the only ways off this question are its two buttons.
      onRequestClose={() => {}}
    >
      <View
        style={{
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          padding: spacing.lg,
          backgroundColor: "rgba(0,0,0,0.45)",
          // The page's own bar sits in a stacking context of its own, so the
          // scrim has to say it is on top or the header stays bright and
          // clickable under it.
          zIndex: 1000,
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
            shadowColor: "#000000",
            shadowOpacity: 0.24,
            shadowRadius: 24,
            shadowOffset: { width: 0, height: 12 },
            elevation: 12,
          }}
        >
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: radius.md,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: colors.primary,
              alignSelf: "center",
            }}
          >
            <Icon name='meeting-room' size={22} color={colors.onPrimary} />
          </View>

          <AppText variant='titleLg' align='center'>
            {game
              ? t("roomResumeTitle", { game })
              : t("roomResumeTitlePlain")}
          </AppText>

          <AppText variant='bodyMd' tone='muted' align='center'>
            {t("roomResumeBody")}
          </AppText>

          <InlineError message={error ?? ""} />

          <View style={{ gap: spacing.sm, marginTop: spacing.xs }}>
            <Button
              label={t("backToRoom")}
              icon='meeting-room'
              onPress={onReturn}
              disabled={leaving}
            />
            <Button
              label={t("roomResumeLeave")}
              icon='logout'
              variant='secondary'
              loading={leaving}
              onPress={onLeave}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}
