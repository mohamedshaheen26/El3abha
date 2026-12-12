import { router } from "expo-router";
import { useState } from "react";

import { BUS_CATEGORIES, DEFAULT_BUS_CATEGORY_IDS } from "@/constants/busCategories";
import { customCategoryId } from "@/lib/categories";
import { generateRoomCode, normalizeRoomCode } from "@/lib/roomCode";
import { useAuth } from "@/providers/AuthProvider";
import { useLanguage } from "@/providers/LanguageProvider";
import {
  createRoom,
  setRoomCustomCategories,
  setRoomRoundCategories,
  setRoomRoundDuration,
  setRoomRoundsPerMatch,
  setRoomRoundEndMode,
} from "@/services/rooms";
import { setRoomDrawRoundSeconds, setRoomDrawWinTarget } from "@/services/drawGuess";
import type { RoomCategory } from "@/types/bus";
import type { GameType, RoundEndMode } from "@/types/room";

export function useCreateRoom(initialGame: GameType = "bus_complete") {
  const { t } = useLanguage();
  const { displayName } = useAuth();

  const [selected, setSelected] = useState<GameType>(initialGame);
  // The design names a new room after its host and hands out a code the host can
  // keep, retype or regenerate before the room exists.
  const [roomName, setRoomName] = useState(() =>
    t("roomNameDefault", { name: displayName ?? t("player") }),
  );
  const [code, setCodeState] = useState(() => generateRoomCode());
  const [endMode, setEndMode] = useState<RoundEndMode>("both");
  const [durationSeconds, setDurationSeconds] = useState(60);
  const [categoryIds, setCategoryIds] = useState<string[]>(DEFAULT_BUS_CATEGORY_IDS);
  const [customCategories, setCustomCategories] = useState<RoomCategory[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  // At least one category has to stay picked.
  const toggleCategory = (categoryId: string) => {
    setCategoryIds((current) => {
      if (current.includes(categoryId)) {
        return current.length > 1
          ? current.filter((id) => id !== categoryId)
          : current;
      }

      return [...current, categoryId];
    });
  };

  const addCustomCategory = (label: string) => {
    const trimmed = label.trim();

    if (!trimmed) return false;

    const taken = [
      ...BUS_CATEGORIES.map((category) => category.id as string),
      ...customCategories.map((category) => category.id),
    ];

    const category: RoomCategory = {
      id: customCategoryId(trimmed, taken),
      label: trimmed,
    };

    setCustomCategories((current) => [...current, category]);
    // A category the host just made is one they want to play with.
    setCategoryIds((current) => [...current, category.id]);

    return true;
  };

  const removeCustomCategory = (categoryId: string) => {
    setCustomCategories((current) =>
      current.filter((category) => category.id !== categoryId),
    );
    setCategoryIds((current) => {
      const next = current.filter((id) => id !== categoryId);

      return next.length > 0 ? next : [...DEFAULT_BUS_CATEGORY_IDS];
    });
  };

  const handleCreateRoom = async () => {
    if (loading) return;

    try {
      setLoading(true);
      setError("");

      const result = await createRoom(selected, 8, {
        name: roomName.trim() || undefined,
        code: normalizeRoomCode(code) || undefined,
      });

      try {
        if (selected === "draw_guess") {
          // The database supplies all seven drawing categories by default.
          await setRoomDrawWinTarget(result.roomId, 80);
          await setRoomDrawRoundSeconds(result.roomId, 90);
        } else {
          await setRoomRoundEndMode(result.roomId, endMode);
          await setRoomRoundDuration(result.roomId, durationSeconds);
          // A new room is a five-round match, like the design; the host can change
          // it in the room before the game starts.
          await setRoomRoundsPerMatch(result.roomId, 5);
          // The custom list goes first: the category ids are checked against it.
          await setRoomCustomCategories(result.roomId, customCategories);
          await setRoomRoundCategories(result.roomId, categoryIds);
        }
      } catch (settingsError) {
        // The room exists either way; without the migrations it keeps the
        // defaults, which is what it played with before this screen existed.
        console.warn("Could not save the room settings:", settingsError);
      }

      router.push({
        pathname: "/room/[id]",
        params: { id: result.roomId },
      });
    } catch (err) {
      const message =
        err && typeof err === "object" && "message" in err
          ? String((err as { message?: unknown }).message ?? "")
          : "";

      setError(
        /already taken/i.test(message) ? t("roomCodeTaken") : message || t("tryAgain"),
      );
    } finally {
      setLoading(false);
    }
  };

  const changeCode = (value: string) => {
    setCodeState(normalizeRoomCode(value));
    setError("");
  };

  const regenerateCode = () => {
    setCodeState(generateRoomCode());
    setError("");
  };

  return {
    selected,
    setSelected,
    roomName,
    setRoomName,
    code,
    changeCode,
    regenerateCode,
    endMode,
    setEndMode,
    durationSeconds,
    setDurationSeconds,
    categoryIds,
    customCategories,
    loading,
    error,
    toggleCategory,
    addCustomCategory,
    removeCustomCategory,
    handleCreateRoom,
  };
}
