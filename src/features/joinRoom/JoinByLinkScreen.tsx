import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { joinErrorMessage } from "@/lib/joinRoomError";
import { normalizeRoomCode } from "@/lib/roomCode";
import { useAuth } from "@/providers/AuthProvider";
import { useLanguage } from "@/providers/LanguageProvider";
import { joinRoom } from "@/services/rooms";
import { spacing } from "@/theme";
import { AppText } from "@/ui/AppText";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Screen } from "@/ui/Screen";

// The link a friend receives. It has to work for someone who has nothing set
// up: no account becomes a guest, the room is joined, and he lands inside it.
// A code that is wrong, a room that is full, and a room that stopped taking
// players all come back through the same messages the join field uses.
export function JoinByLinkScreen() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { user, loading, signInAsGuest } = useAuth();
  const { t } = useLanguage();

  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const started = useRef(false);
  const [joinedRoom, setJoinedRoom] = useState<string | null>(null);

  const join = useCallback(async () => {
    const normalized = normalizeRoomCode(code ?? "");

    if (normalized.length !== 6) {
      setError(t("invalidRoomCode"));
      setBusy(false);
      return;
    }

    try {
      setBusy(true);
      setError("");

      // A friend who just tapped the link has no account yet: he becomes a
      // guest and carries on into the room with the same session.
      if (!user) await signInAsGuest();

      const roomId = await joinRoom(normalized);

      setJoinedRoom(roomId);
    } catch (err) {
      setError(joinErrorMessage(err, t));
      setBusy(false);
    }
  }, [code, signInAsGuest, t, user]);

  useEffect(() => {
    // The saved session is read first, so a player who is already signed in is
    // not turned into a second guest.
    if (loading || started.current) return;

    started.current = true;
    void join();
  }, [join, loading]);

  // Let the guest session propagate before switching to the authenticated lobby.
  useEffect(() => {
    if (!loading && user && joinedRoom) {
      router.replace({ pathname: "/room/[id]", params: { id: joinedRoom } });
    }
  }, [joinedRoom, loading, user]);

  return (
    <Screen edges={["top", "bottom"]}>
      <View style={{ flex: 1, justifyContent: "center", padding: spacing.lg }}>
        <Card style={{ gap: spacing.md, alignItems: "center" }}>
          <AppText variant='titleLg' align='center'>
            {error ? t("joinLinkFailed") : t("joiningRoom")}
          </AppText>

          {error ? (
            <AppText variant='bodyMd' tone='muted' align='center'>
              {error}
            </AppText>
          ) : null}

          {error ? (
            <>
              <Button
                label={t("tryAgain")}
                onPress={() => void join()}
                disabled={busy}
              />
              <Button
                label={t("backHome")}
                variant='secondary'
                onPress={() => router.replace("/play")}
              />
            </>
          ) : null}
        </Card>
      </View>
    </Screen>
  );
}
