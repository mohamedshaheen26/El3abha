import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef } from "react";
import { View } from "react-native";

import { categoriesFromPayload } from "@/lib/categories";
import { roundLanguage } from "@/lib/letters";
import { useLeaveGuard } from "@/lib/useLeaveGuard";
import { leaveRoom } from "@/services/busComplete";
import { useRoomClosed } from "@/lib/useRoomClosed";
import { useAuth } from "@/providers/AuthProvider";
import { useLanguage } from "@/providers/LanguageProvider";
import { spacing } from "@/theme";
import { AppText } from "@/ui/AppText";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Screen } from "@/ui/Screen";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { ScreenHeader } from "@/ui/ScreenHeader";

import { GameView } from "./GameView";
import { useAnswerAutosave } from "./useAnswerAutosave";
import { useBusRound } from "./useBusRound";
import { useFinishMe } from "./useFinishMe";
import { useFinishRound } from "./useFinishRound";
import { useFriendsProgress } from "./useFriendsProgress";
import { useRoundTimer } from "./useRoundTimer";

export function GameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { t } = useLanguage();

  const {
    round,
    answers,
    setAnswers,
    answersRef,
    loading,
    error: roundError,
    endMode,
    loadRound,
  } = useBusRound(id);

  // A save refused because the round is over is the round ending, not a lost
  // answer: the screen reads the round again, which is what opens the results.
  const { saveStatus, saveQueue, saveAnswers, handleChange, clearAutoSave } =
    useAnswerAutosave(id, answersRef, setAnswers, loadRound);

  const isFinished = Boolean(round?.ended_at);

  const { finishing, error: finishError, handleFinish } = useFinishRound({
    id,
    isFinished,
    answersRef,
    saveQueue,
    saveAnswers,
    clearAutoSave,
    loadRound,
  });

  const {
    finishedAt: myFinishedAt,
    finishing: finishingMe,
    error: myError,
    handleFinishMe,
  } = useFinishMe({
    id,
    isFinished,
    answersRef,
    saveQueue,
    saveAnswers,
    clearAutoSave,
    loadRound,
  });

  const remaining = useRoundTimer({
    round,
    isFinished,
    endMode,
    onExpire: handleFinish,
  });

  const { friends, roomId } = useFriendsProgress(id, user?.id);

  // A round is part of a room, so leaving it is leaving the room: the same
  // question as the lobby, and the same real leave behind its yes.
  const { asking, busy, requestLeave, cancel, confirm } = useLeaveGuard({
    enabled: Boolean(roomId) && !isFinished,
    onLeave: async () => {
      if (roomId) await leaveRoom(roomId);
    },
  });

  const leaveDialog = (
    <ConfirmDialog
      visible={asking}
      icon='logout'
      title={t("leaveRoomTitle")}
      body={t("leaveRoundBody")}
      confirmLabel={t("leaveRoomYes")}
      cancelLabel={t("leaveRoomNo")}
      busy={busy}
      onConfirm={confirm}
      onCancel={cancel}
    />
  );

  useRoomClosed(roomId, "game");

  const resultsNavigated = useRef(false);

  // The screen opens the results once: the round ending and the player tapping
  // the results button can both ask for it in the same moment.
  const openResults = useCallback(() => {
    if (resultsNavigated.current) return;

    resultsNavigated.current = true;

    router.replace({
      pathname: "/results/[id]",
      params: { id },
    });
  }, [id]);

  useEffect(() => {
    if (!isFinished) return;

    openResults();
  }, [isFinished, openResults]);

  const exit = () => {
    if (roomId) {
      router.replace({ pathname: "/room/[id]", params: { id: roomId } });
      return;
    }

    router.replace("/play");
  };

  if (!round) {
    return (
      <>
      <Screen
        edges={["top"]}
        onRefresh={loadRound}
        pinnedTop={<ScreenHeader title={t("busComplete")} onBack={() => { if (!requestLeave()) exit(); }} />}
      >
        <View style={{ padding: spacing.md, gap: spacing.md }}>

          <Card style={{ gap: spacing.sm, alignItems: "center" }}>
            <AppText variant='titleMd' align='center'>
              {loading ? t("loadingRound") : roundError || t("roundMissing")}
            </AppText>
            {loading ? null : (
              <Button label={t("retry")} variant='secondary' onPress={() => void loadRound()} />
            )}
          </Card>
        </View>
      </Screen>
      {leaveDialog}
      </>
    );
  }

  const categories = categoriesFromPayload(round.payload?.categories, roundLanguage(round.payload?.letter ?? ""));
  const filled = categories.filter(
    (category) => (answers[category.id] ?? "").trim().length > 0,
  ).length;

  return (
    <>
    <GameView
      letter={round.payload?.letter ?? ""}
      roundNumber={round.round_position ?? round.round_number}
      remaining={remaining}
      endMode={endMode}
      categories={categories}
      answers={answers}
      filled={filled}
      total={categories.length}
      saveStatus={saveStatus}
      finishing={finishing}
      error={finishError}
      isFinished={isFinished}
      myFinishedAt={myFinishedAt}
      myFinishSeconds={
        myFinishedAt && round
          ? Math.max(
              0,
              (new Date(myFinishedAt).getTime() - new Date(round.started_at).getTime()) / 1000,
            )
          : null
      }
      finishingMe={finishingMe}
      myError={myError}
      onFinishMe={handleFinishMe}
      friends={friends}
      onChange={handleChange}
      onBus={handleFinish}
      onShowResults={openResults}
      onRefresh={loadRound}
      onBack={() => { if (!requestLeave()) exit(); }}
    />
    {leaveDialog}
    </>
  );
}
