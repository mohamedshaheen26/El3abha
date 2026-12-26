import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";

import { useLeaveGuard } from "@/lib/useLeaveGuard";
import { useRoomClosed } from "@/lib/useRoomClosed";
import { avatarKeysFor } from "@/lib/playerAvatars";
import { useLanguage } from "@/providers/LanguageProvider";
import { advanceDrawRound, getDrawRoundContext } from "@/services/drawGuess";
import { leaveRoom } from "@/services/busComplete";
import { spacing } from "@/theme";
import { AppText } from "@/ui/AppText";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";

import { DrawView } from "./DrawView";
import { useDrawCanvas } from "./useDrawCanvas";
import { useDrawRound } from "./useDrawRound";

// The drawing round, for the drawer and for everyone guessing at it. One route
// for both, because they are looking at the same round: the drawer gets the word
// and the canvas, the others get the letter count, the canvas and the input.
export function DrawScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useLanguage();

  const {
    state,
    loading,
    error,
    remaining,
    pickSecondsLeft,
    feedback,
    busy,
    load,
    pick,
    swap,
    guess,
  } = useDrawRound(id);

  const [roomId, setRoomId] = useState<string | null>(null);
  const [avatarKeys, setAvatarKeys] = useState<ReadonlyMap<string, string>>(
    () => new Map(),
  );
  const [sessionId, setSessionId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    void getDrawRoundContext(id)
      .then((context) => {
        if (!active) return;

        setRoomId(context.roomId);
        setSessionId(context.sessionId);
      })
      .catch(() => {
        // The room only decides where the exit goes; the round still plays.
      });

    return () => {
      active = false;
    };
  }, [id]);

  const isDrawer = Boolean(state?.is_drawer);
  const roster = state
    ? [
        ...new Set(
          [...state.standings, ...state.guesses, state.drawer].map(
            ({ user_id }) => user_id,
          ),
        ),
      ]
        .sort()
        .join(",")
    : "";
  useEffect(() => {
    if (!roster) return;
    let active = true;
    void avatarKeysFor(roster.split(","))
      .then((keys) => {
        if (active) setAvatarKeys(keys);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [roster]);
  const canDraw = Boolean(
    state && state.phase === "drawing" && state.is_drawer,
  );

  const canvas = useDrawCanvas({ roundId: id, isDrawer, canDraw });

  useRoomClosed(roomId, "draw");

  // Nobody presses anything between drawings. The reveal sits for three seconds,
  // then the next drawer is put in front of his two words and everyone else
  // follows him; when the target was reached, the match goes to its results.
  useEffect(() => {
    if (state?.phase !== "ended") return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const follow = async () => {
      // The room dropped below two players, so the server ended the round and
      // put the room back in its lobby. He goes back to the room: the code is
      // there, and the host's start button once somebody joins.
      if (state.ended_reason === "players_left") {
        if (roomId) {
          router.replace({ pathname: "/room/[id]", params: { id: roomId } });
        } else {
          router.replace("/play");
        }
        return;
      }
      if (state.match_over) {
        if (sessionId)
          router.replace({
            pathname: "/final-results/[id]",
            params: { id: sessionId },
          });
        return;
      }
      if (!roomId) return;
      try {
        const next = await advanceDrawRound(roomId);
        if (active && next && next !== id) {
          router.replace({ pathname: "/draw/[id]", params: { id: next } });
          return;
        }
      } catch {
        // The job may be starting the next round; check again below.
      }
      if (active) timer = setTimeout(() => void follow(), 2000);
    };
    timer = setTimeout(() => void follow(), 3000);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [id, state?.phase, state?.match_over, state?.ended_reason, roomId, sessionId]);

  const {
    asking,
    busy: leaving,
    requestLeave,
    cancel,
    confirm,
  } = useLeaveGuard({
    enabled: Boolean(roomId) && state?.phase !== "ended",
    onLeave: async () => {
      if (roomId) await leaveRoom(roomId);
    },
  });

  const backToRoom = useCallback(() => {
    if (roomId) {
      router.replace({ pathname: "/room/[id]", params: { id: roomId } });
      return;
    }

    router.replace("/play");
  }, [roomId]);

  const leaveDialog = (
    <ConfirmDialog
      visible={asking}
      icon="logout"
      title={t("leaveRoomTitle")}
      body={t("leaveRoundBody")}
      confirmLabel={t("leaveRoomYes")}
      cancelLabel={t("leaveRoomNo")}
      busy={leaving}
      onConfirm={confirm}
      onCancel={cancel}
    />
  );

  if (!state) {
    return (
      <>
        <Screen
          edges={["top"]}
          onRefresh={load}
          pinnedTop={
            <ScreenHeader title={t("drawGuess")} onBack={() => { if (!requestLeave()) backToRoom(); }} />
          }
        >
          <View style={{ padding: spacing.md, gap: spacing.md }}>
            <Card style={{ gap: spacing.sm, alignItems: "center" }}>
              <AppText variant="titleMd" align="center">
                {loading ? t("loadingRound") : error || t("roundMissing")}
              </AppText>
              {loading ? null : (
                <Button
                  label={t("retry")}
                  variant="secondary"
                  onPress={() => void load()}
                />
              )}
            </Card>
          </View>
        </Screen>
        {leaveDialog}
      </>
    );
  }

  return (
    <>
      <DrawView
        state={state}
        strokes={canvas.strokes}
        bg={canvas.bg}
        canUndo={canvas.canUndo}
        canRedo={canvas.canRedo}
        remaining={remaining}
        pickSecondsLeft={pickSecondsLeft}
        feedback={feedback}
        busy={busy}
        error={error}
        tooManyPoints={canvas.tooManyPoints}
        canvasStatus={canvas.status}
        avatarKeys={avatarKeys}
        onPick={(index) => void pick(index)}
        onSwap={() => void swap()}
        onGuess={(text) => void guess(text)}
        onClear={canvas.clear}
        onFill={canvas.fill}
        onUndo={canvas.undo}
        onRedo={canvas.redo}
        onBeginStroke={canvas.beginStroke}
        onExtendStroke={canvas.extendStroke}
        onEndStroke={canvas.endStroke}
        exitDialogOpen={asking}
        onRequestLeave={() => {
          if (!requestLeave()) backToRoom();
        }}
      />
      {leaveDialog}
    </>
  );
}
