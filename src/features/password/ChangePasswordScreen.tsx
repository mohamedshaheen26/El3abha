import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import { AuthCard } from "@/features/auth/AuthCard";
import { AuthField } from "@/features/auth/AuthField";
import { useAuth } from "@/providers/AuthProvider";
import { useLanguage } from "@/providers/LanguageProvider";
import { spacing } from "@/theme";
import { useTheme } from "@/theme/ThemeProvider";
import { Button } from "@/ui/Button";
import { InlineError } from "@/ui/InlineError";

// The card from the design: the new password twice, then the note once it is
// saved. It is also where the recovery mail lands. There is no field for the old
// password, by his call: the player who comes from a recovery link does not know
// it, and Supabase does not ask for it.
function readRecoveryTokens() {
  if (typeof window === "undefined") return null;

  const hash = window.location.hash.replace(/^#/, "");
  if (!hash) return null;

  const params = new URLSearchParams(hash);
  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");

  if (!accessToken || !refreshToken) return null;

  return { accessToken, refreshToken };
}

export function ChangePasswordScreen() {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const { session, loading, restoreSession, changePassword } = useAuth();

  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    const tokens = readRecoveryTokens();

    if (!tokens) {
      setChecked(true);
      return;
    }

    void restoreSession(tokens.accessToken, tokens.refreshToken)
      .then(() => {
        // The tokens sit in the address bar; drop them so a refresh does not
        // replay a link that has already been used.
        window.history.replaceState({}, "", window.location.pathname);
      })
      .catch(() => setError(t("linkExpired")))
      .finally(() => setChecked(true));
    // Runs once, for the link this page was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save() {
    setError("");

    if (next.length < 6) {
      setError(t("passwordTooShort"));
      return;
    }

    if (next !== confirm) {
      setError(t("passwordMismatch"));
      return;
    }

    try {
      setBusy(true);

      await changePassword(next);

      // The card is done with: the player lands on the home page signed in with
      // the new password, instead of reading a note on the form.
      router.replace("/play");
    } catch (e) {
      setError(
        e && typeof e === "object" && "message" in e
          ? String((e as { message?: unknown }).message ?? "") || t("tryAgain")
          : t("tryAgain"),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      icon='key'
      title={t("changePasswordTitle")}
      subtitle={t("changePasswordSubtitle")}
      footerText=''
      footerAction={t("backToAccount")}
      onFooterAction={() => router.replace("/play/profile")}
    >
      {loading || !checked ? (
        <View style={{ alignItems: "center", paddingVertical: spacing.lg }}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : !session ? (
        <View style={{ gap: spacing.md }}>
          <InlineError message={error || t("linkExpired")} />
          <Button
            label={t("requestNewLink")}
            onPress={() => router.replace("/(auth)/forgot")}
          />
        </View>
      ) : (
        <>
          <AuthField
            label={t("newPassword")}
            value={next}
            onChangeText={(value) => {
              setNext(value);
              setError("");
            }}
            placeholder='••••••••'
            icon='lock-reset'
            latin
            secure
          />

          <AuthField
            label={t("confirmNewPassword")}
            value={confirm}
            onChangeText={(value) => {
              setConfirm(value);
              setError("");
            }}
            placeholder='••••••••'
            icon='lock-reset'
            latin
            secure
          />

          <InlineError message={error} />

          <Button label={t("saveNewPassword")} loading={busy} onPress={() => void save()} />
        </>
      )}
    </AuthCard>
  );
}
