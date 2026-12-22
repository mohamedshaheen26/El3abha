import { router, useIsFocused } from "expo-router";
import { useEffect, useState } from "react";

import { useJoinRoom } from "@/features/joinRoom/useJoinRoom";
import { useAvatar } from "@/lib/avatar";
import { markRoomPromptShown, roomPromptShown } from "@/lib/roomResumePrompt";
import { useCurrentRoom, type CurrentRoom } from "@/lib/useCurrentRoom";
import { useAuth } from "@/providers/AuthProvider";
import { useFlashMessage } from "@/lib/flash";
import { useLanguage } from "@/providers/LanguageProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { leaveRoom } from "@/services/busComplete";

import { HomeView } from "./HomeView";
import { RoomResumeDialog } from "./RoomResumeDialog";

export function HomeScreen() {
  const { user, displayName, signOut } = useAuth();
  const { t, toggleLanguage } = useLanguage();
  const { toggleScheme } = useTheme();
  const { avatarKey } = useAvatar();
  const { code, loading, error, changeCode, clearError, handleJoinRoom } = useJoinRoom();

  const { message: notice, clear: clearNotice } = useFlashMessage();

  // The room he is still on the roster of, if any. Closing the app or the tab
  // never leaves a room, so opening the app again is the moment he has to be
  // asked about it instead of being dropped back into it.
  const { room, reload } = useCurrentRoom();
  // The question belongs to this page: it waits until the home tab is the one
  // he is looking at, so it can never sit over a room or another screen.
  const focused = useIsFocused();
  const [promptRoom, setPromptRoom] = useState<CurrentRoom | null>(null);
  const [leavingRoom, setLeavingRoom] = useState(false);
  const [roomError, setRoomError] = useState("");

  useEffect(() => {
    if (!focused || !room) return;

    // A room that is over is not a room to go back to. The database already
    // leaves those out; this is the same rule on the way in.
    if (room.status !== "waiting" && room.status !== "playing") return;

    // Once per app open: answering this question is what settles it, and asking
    // again on the next visit to this page would undo the answer.
    if (roomPromptShown()) return;

    markRoomPromptShown();
    setPromptRoom(room);
  }, [room, focused]);

  const returnToRoom = () => {
    const target = promptRoom;

    setRoomError("");
    setPromptRoom(null);

    if (target) router.push({ pathname: "/room/[id]", params: { id: target.id } });
  };

  // The real leave: it takes him off the roster, so the room stops resuming him
  // and the page's create and join controls open again.
  const leaveOpenRoom = async () => {
    const target = promptRoom;

    if (!target || leavingRoom) return;

    setLeavingRoom(true);
    setRoomError("");

    try {
      await leaveRoom(target.id);
      setPromptRoom(null);
      await reload();
    } catch {
      setRoomError(t("roomResumeLeaveFailed"));
    } finally {
      setLeavingRoom(false);
    }
  };

  return (
    <>
      <HomeView
        notice={notice}
        onDismissNotice={clearNotice}
        playerName={displayName ?? t("player")}
        avatarKey={avatarKey}
        code={code}
        joining={loading}
        joinError={error}
        onChangeCode={changeCode}
        onJoin={() => void handleJoinRoom()}
        onClearError={clearError}
        onCreateRoom={() => router.push("/create-room")}
        // With no session the page shows the games, and the hero carries the way
        // in where a player would find the way into a room.
        canPlay={Boolean(user)}
        onSignIn={() => router.push("/(auth)/login")}
        onToggleLanguage={toggleLanguage}
        onToggleTheme={toggleScheme}
        onOpenProfile={() => router.push("/play/profile")}
        onSignOut={() => {
          void signOut().then(() => router.replace("/play"));
        }}
        currentRoom={room}
        onRefreshRoom={reload}
      />

      <RoomResumeDialog
        room={promptRoom}
        leaving={leavingRoom}
        error={roomError}
        onReturn={returnToRoom}
        onLeave={() => void leaveOpenRoom()}
      />
    </>
  );
}
