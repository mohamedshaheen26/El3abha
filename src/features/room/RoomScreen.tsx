import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";

import {
  customCategoryId,
  normalizeCategoryIds,
  normalizeCustomCategories,
} from "@/lib/categories";
import { copyText } from "@/lib/clipboard";
import { SITE_URL } from "@/lib/site";
import { useAuth } from "@/providers/AuthProvider";
import { useLanguage } from "@/providers/LanguageProvider";
import { useLeaveGuard } from "@/lib/useLeaveGuard";
import { useTheme } from "@/theme/ThemeProvider";
import { ConfirmDialog } from "@/ui/ConfirmDialog";
import { showToast } from "@/ui/Toast";
import {
  setRoomCustomCategories,
  setRoomLanguage,
  setRoomRoundCategories,
  setRoomRoundDuration,
  setRoomRoundsPerMatch,
  setRoomRoundEndMode,
} from "@/services/rooms";
import type { BusLanguage } from "@/constants/letters";
import type { RoomCategory } from "@/types/bus";
import type { RoundEndMode } from "@/types/room";
import { BUS_CATEGORIES, DEFAULT_BUS_CATEGORY_IDS } from "@/constants/busCategories";
import { DEFAULT_DRAW_CATEGORY_IDS } from "@/constants/drawCategories";

import { RoomView } from "./RoomView";
import { drawWordCounts, setRoomDrawCategories, setRoomDrawRoundSeconds, setRoomDrawWinTarget } from "@/services/drawGuess";
import type { DrawCategoryOption } from "@/services/drawGuess";

import { useRoom } from "./useRoom";

const noop = () => {};

export function RoomScreen() {
  const { t } = useLanguage();
  const { loading: authLoading } = useAuth();
  const {
    user,
    room,
    players,
    loading,
    actionLoading,
    error,
    kicked,
    currentPlayer,
    isHost,
    allReady,
    loadRoom,
    handleToggleReady,
    handleStartGame,
    handleStartNextRound,
    handleCloseRoom,
    handleLeaveRoom,
    leaveRoomSilently,
    handleKickPlayer,
    handleTransferHost,
  } = useRoom();

  // A room link opened without a session goes to the sign-in card: the room has
  // nothing to show a visitor who is not in.
  useEffect(() => {
    if (!authLoading && !user) router.replace("/(auth)/login");
  }, [authLoading, user]);

  const [endMode, setEndMode] = useState<RoundEndMode>("both");
  // The language the room plays in, which the host picks here and every player
  // reads from the room. Arabic is what a room that never chose plays in.
  const [gameLanguage, setGameLanguage] = useState<BusLanguage>("ar");
  const [durationSeconds, setDurationSeconds] = useState(60);
  // 0 means the room has no limit, which is how rooms played before the
  // rounds-per-match migration. The stepper starts at 5 for a new room.
  const [roundsPerMatch, setRoundsPerMatch] = useState(5);
  const [categoryIds, setCategoryIds] = useState<string[]>(
    normalizeCategoryIds(null),
  );
  const [customCategories, setCustomCategories] = useState<RoomCategory[]>([]);
  // ارسم وخمن: the points that end a match and the length of one drawing, both
  // read from the room and written back through their own setters.
  const [drawWinTarget, setDrawWinTarget] = useState(80);
  const [drawSeconds, setDrawSeconds] = useState(90);
  const [drawCategoryOptions, setDrawCategoryOptions] = useState<DrawCategoryOption[]>([]);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  const [linkCopied, setLinkCopied] = useState(false);
  const [linkCopyFailed, setLinkCopyFailed] = useState(false);
  // The host's close button asks first: it ends the room for everybody.
  const [askingClose, setAskingClose] = useState(false);

  // Follow the room's stored settings whenever the room changes.
  useEffect(() => {
    if (!room) return;

    setEndMode(room.round_end_mode ?? "both");
    setGameLanguage(room.language === "en" ? "en" : "ar");
    setDurationSeconds(room.round_duration_seconds ?? 60);
    setRoundsPerMatch(room.rounds_per_match && room.rounds_per_match > 0 ? room.rounds_per_match : 5);
    setCategoryIds(room.game_type === "draw_guess"
      ? room.draw_categories ?? DEFAULT_DRAW_CATEGORY_IDS
      : normalizeCategoryIds(room.round_categories));
    setCustomCategories(normalizeCustomCategories(room.custom_categories));
    setDrawWinTarget(room.draw_win_target ?? 80);
    setDrawSeconds(room.draw_round_seconds ?? 90);
  }, [room]);

  // Counts for all seven choices, including categories the host has turned off.
  useEffect(() => {
    if (room?.game_type !== "draw_guess") return;

    let active = true;

    setDrawCategoryOptions([]);
    void drawWordCounts()
      .then((options) => {
        if (active) setDrawCategoryOptions(options);
      })
      .catch((err) => {
        if (active) console.warn("Could not load draw word counts:", err);
      });

    return () => {
      active = false;
    };
  }, [room?.id, room?.game_type]);

  const changeDrawWinTarget = useCallback(
    async (points: number) => {
      if (!room || settingsSaving) return;

      const previous = drawWinTarget;

      setDrawWinTarget(points);
      setSettingsSaving(true);
      setSettingsError("");

      try {
        await setRoomDrawWinTarget(room.id, points);
      } catch (err) {
        setDrawWinTarget(previous);
        setSettingsError(t("tryAgain"));
        console.warn("Could not save the win target:", err);
      } finally {
        setSettingsSaving(false);
      }
    },
    [room, drawWinTarget, settingsSaving, t],
  );

  const changeDrawSeconds = useCallback(
    async (seconds: number) => {
      if (!room || settingsSaving) return;

      const previous = drawSeconds;

      setDrawSeconds(seconds);
      setSettingsSaving(true);
      setSettingsError("");

      try {
        await setRoomDrawRoundSeconds(room.id, seconds);
      } catch (err) {
        setDrawSeconds(previous);
        setSettingsError(t("tryAgain"));
        console.warn("Could not save the drawing time:", err);
      } finally {
        setSettingsSaving(false);
      }
    },
    [room, drawSeconds, settingsSaving, t],
  );

  const changeEndMode = useCallback(
    async (mode: RoundEndMode) => {
      if (!room || settingsSaving) return;

      const previous = endMode;

      setEndMode(mode);
      setSettingsSaving(true);
      setSettingsError("");

      try {
        await setRoomRoundEndMode(room.id, mode);
      } catch (err) {
        // Put the switch back rather than showing a setting the room does not
        // actually have.
        setEndMode(previous);
        setSettingsError(t("tryAgain"));
        console.warn("Could not save the round end mode:", err);
      } finally {
        setSettingsSaving(false);
      }
    },
    [room, endMode, settingsSaving, t],
  );

  const changeLanguage = useCallback(
    async (language: BusLanguage) => {
      if (!room || settingsSaving) return;

      const previous = gameLanguage;

      setGameLanguage(language);
      setSettingsSaving(true);
      setSettingsError("");

      try {
        await setRoomLanguage(room.id, language);
      } catch (err) {
        // The room_language.sql migration may not be run yet, and the round is
        // played in whatever the room actually holds, so put the choice back.
        setGameLanguage(previous);
        setSettingsError(t("tryAgain"));
        console.warn("Could not save the room language:", err);
      } finally {
        setSettingsSaving(false);
      }
    },
    [room, gameLanguage, settingsSaving, t],
  );

  const changeDuration = useCallback(
    async (seconds: number) => {
      if (!room || settingsSaving) return;
      // When the bus ends the round nothing is timing it, so the round length is
      // not a setting the room has: it is not written while that mode is on.
      if (endMode === "bus") return;

      const previous = durationSeconds;

      setDurationSeconds(seconds);
      setSettingsSaving(true);
      setSettingsError("");

      try {
        await setRoomRoundDuration(room.id, seconds);
      } catch (err) {
        setDurationSeconds(previous);
        setSettingsError(t("tryAgain"));
        console.warn("Could not save the round length:", err);
      } finally {
        setSettingsSaving(false);
      }
    },
    [room, endMode, durationSeconds, settingsSaving, t],
  );

  const changeRounds = useCallback(
    async (rounds: number) => {
      if (!room || settingsSaving) return;

      const previous = roundsPerMatch;

      setRoundsPerMatch(rounds);
      setSettingsSaving(true);
      setSettingsError("");

      try {
        await setRoomRoundsPerMatch(room.id, rounds);
      } catch (err) {
        setRoundsPerMatch(previous);
        setSettingsError(t("tryAgain"));
        console.warn("Could not save the rounds per match:", err);
      } finally {
        setSettingsSaving(false);
      }
    },
    [room, roundsPerMatch, settingsSaving, t],
  );

  const toggleCategory = useCallback(
    async (id: string) => {
      if (!room || settingsSaving) return;

      // A round needs at least one category, so the last one stays.
      if (categoryIds.includes(id) && categoryIds.length === 1) return;

      const next = categoryIds.includes(id)
        ? categoryIds.filter((categoryId) => categoryId !== id)
        : [...categoryIds, id];

      const previous = categoryIds;

      setCategoryIds(next);
      setSettingsSaving(true);
      setSettingsError("");

      try {
        if (room.game_type === "draw_guess") {
          await setRoomDrawCategories(room.id, next);
        } else {
          await setRoomRoundCategories(room.id, next);
        }
      } catch (err) {
        setCategoryIds(previous);
        setSettingsError(t("tryAgain"));
        console.warn("Could not save the round categories:", err);
      } finally {
        setSettingsSaving(false);
      }
    },
    [room, categoryIds, settingsSaving, t],
  );

  // A custom category has to exist on the room before an id can be picked, so
  // the list is saved first and the picked ids right after it.
  const addCustomCategory = useCallback(
    async (label: string) => {
      if (!room || settingsSaving) return;

      const trimmed = label.trim();

      if (!trimmed) return;

      const taken = [
        ...BUS_CATEGORIES.map((category) => category.id as string),
        ...customCategories.map((category) => category.id),
      ];

      const category: RoomCategory = {
        id: customCategoryId(trimmed, taken),
        label: trimmed,
      };

      const previousCategories = customCategories;
      const previousIds = categoryIds;
      const nextCategories = [...customCategories, category];
      const nextIds = [...categoryIds, category.id];

      setCustomCategories(nextCategories);
      setCategoryIds(nextIds);
      setSettingsSaving(true);
      setSettingsError("");

      try {
        await setRoomCustomCategories(room.id, nextCategories);
        await setRoomRoundCategories(room.id, nextIds);
      } catch (err) {
        setCustomCategories(previousCategories);
        setCategoryIds(previousIds);
        setSettingsError(t("tryAgain"));
        console.warn("Could not save the custom category:", err);
      } finally {
        setSettingsSaving(false);
      }
    },
    [room, categoryIds, customCategories, settingsSaving, t],
  );

  const removeCustomCategory = useCallback(
    async (id: string) => {
      if (!room || settingsSaving) return;

      const previousCategories = customCategories;
      const previousIds = categoryIds;
      const nextCategories = customCategories.filter(
        (category) => category.id !== id,
      );
      const remainingIds = categoryIds.filter((categoryId) => categoryId !== id);
      const nextIds =
        remainingIds.length > 0 ? remainingIds : [...DEFAULT_BUS_CATEGORY_IDS];

      setCustomCategories(nextCategories);
      setCategoryIds(nextIds);
      setSettingsSaving(true);
      setSettingsError("");

      try {
        // Saving the shorter list drops the id from the room's picks too, so
        // the order here is what keeps the room consistent.
        await setRoomCustomCategories(room.id, nextCategories);
        await setRoomRoundCategories(room.id, nextIds);
      } catch (err) {
        setCustomCategories(previousCategories);
        setCategoryIds(previousIds);
        setSettingsError(t("tryAgain"));
        console.warn("Could not remove the custom category:", err);
      } finally {
        setSettingsSaving(false);
      }
    },
    [room, categoryIds, customCategories, settingsSaving, t],
  );

  const copyLink = useCallback(async () => {
    if (!room) return;

    // The code plus the site that works. The old text pointed at el3abha.app,
    // which has no DNS at all, and at a /join path the app never had.
    const link = t("inviteMessage", {
      url: `${SITE_URL}/join/${room.code}`,
    });
    const copied = await copyText(link);

    // The button only says the link was copied when it really was; a phone that
    // refused says so instead of pretending.
    setLinkCopyFailed(!copied);
    setLinkCopied(copied);

    if (copied) setTimeout(() => setLinkCopied(false), 2000);
  }, [room, t]);

  const goHome = useCallback(() => router.replace("/play"), []);

  // The host can close the room while a player is still sitting here. The room
  // row carries closed_at, so the next refresh sends them home with a note.
  useEffect(() => {
    if (!room?.closed_at) return;

    showToast(t("roomClosedByHost"), { icon: "meeting-room" });
    router.replace("/play");
  }, [room?.closed_at, t]);

  // Anything that would take him out of the room asks first; only the dialog's
  // yes really leaves, which takes him off the roster the others see.
  const { asking, busy, requestLeave, cancel, confirm } = useLeaveGuard({
    enabled: Boolean(room) && !kicked && !room?.closed_at,
    onLeave: leaveRoomSilently,
  });

  const leaveDialog = (
    <ConfirmDialog
      visible={asking}
      icon='logout'
      title={t("leaveRoomTitle")}
      body={t("leaveRoomBody")}
      confirmLabel={t("leaveRoomYes")}
      cancelLabel={t("leaveRoomNo")}
      busy={busy}
      onConfirm={confirm}
      onCancel={cancel}
    />
  );

  const closeDialog = (
    <ConfirmDialog
      visible={askingClose}
      icon='meeting-room'
      title={t("closeRoomTitle")}
      body={t("closeRoomHint")}
      confirmLabel={t("closeRoomYes")}
      cancelLabel={t("closeRoomNo")}
      busy={actionLoading}
      onConfirm={() => {
        setAskingClose(false);
        void handleCloseRoom();
      }}
      onCancel={() => setAskingClose(false)}
    />
  );

  if (!room) {
    return (
      <>
      <RoomView
        room={null}
        linkCopyFailed={false}
        players={[]}
        isHost={false}
        allReady={false}
        actionLoading={false}
        error={loading ? t("loadingRoom") : error || t("roomMissing")}
        endMode={endMode}
        durationSeconds={durationSeconds}
        roundsPerMatch={roundsPerMatch}
        categoryIds={categoryIds}
        customCategories={customCategories}
        gameLanguage={gameLanguage}
        settingsSaving={false}
        drawWinTarget={drawWinTarget}
        drawSeconds={drawSeconds}
        drawCategoryOptions={drawCategoryOptions}
        linkCopied={false}
        onChangeLanguage={noop}
        onChangeEndMode={noop}
        onChangeDuration={noop}
        onChangeRounds={noop}
        onChangeDrawWinTarget={noop}
        onChangeDrawSeconds={noop}
        onToggleCategory={noop}
        onAddCustomCategory={noop}
        onRemoveCustomCategory={noop}
        onToggleReady={noop}
        onStartGame={noop}
        onStartNextRound={noop}
        onCloseRoom={noop}
        onLeave={goHome}
        onRequestLeave={requestLeave}
        onKick={noop}
        onTransferHost={noop}
        onRefresh={loadRoom}
        onCopyLink={noop}
        onBackHome={goHome}
      />
      {leaveDialog}
      </>
    );
  }

  return (
    <>
    <RoomView
      room={room}
      players={players}
      currentUserId={user?.id}
      isHost={isHost}
      currentPlayer={currentPlayer}
      allReady={allReady}
      actionLoading={actionLoading}
      error={[error, settingsError].filter(Boolean).join(" • ")}
      endMode={endMode}
      durationSeconds={durationSeconds}
      roundsPerMatch={roundsPerMatch}
      categoryIds={categoryIds}
      customCategories={customCategories}
      gameLanguage={gameLanguage}
      settingsSaving={settingsSaving}
      drawWinTarget={drawWinTarget}
      drawSeconds={drawSeconds}
      drawCategoryOptions={drawCategoryOptions}
      linkCopied={linkCopied}
      linkCopyFailed={linkCopyFailed}
      onChangeLanguage={changeLanguage}
      onChangeEndMode={changeEndMode}
      onChangeDuration={changeDuration}
      onChangeRounds={changeRounds}
      onChangeDrawWinTarget={changeDrawWinTarget}
      onChangeDrawSeconds={changeDrawSeconds}
      onToggleCategory={toggleCategory}
      onAddCustomCategory={addCustomCategory}
      onRemoveCustomCategory={removeCustomCategory}
      onToggleReady={handleToggleReady}
      onStartGame={handleStartGame}
      onStartNextRound={handleStartNextRound}
      onCloseRoom={() => setAskingClose(true)}
      onLeave={handleLeaveRoom}
      onRequestLeave={requestLeave}
      onKick={handleKickPlayer}
      onTransferHost={handleTransferHost}
      onRefresh={loadRoom}
      onCopyLink={copyLink}
      onBackHome={goHome}
    />
    {leaveDialog}
    {closeDialog}
    </>
  );
}
