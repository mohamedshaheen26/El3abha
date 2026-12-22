import { router } from "expo-router";
import { useState } from "react";

import { useAuth } from "@/providers/AuthProvider";
import { useLanguage } from "@/providers/LanguageProvider";

export type SignUpAction = "signup" | "google" | "guest";

// The create-account card's actions. The name the player types goes with the
// sign-up itself, so the account is made with it instead of being renamed a
// moment later.
export function useSignUpForm() {
  const { signUp, signInAsGuest, signInWithGoogle } = useAuth();
  const { t } = useLanguage();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function submit(action: SignUpAction) {
    setError("");
    setNotice("");

    if (action === "signup") {
      if (!name.trim()) {
        setError(t("enterPlayerName"));
        return;
      }

      if (!email.trim() || password.length < 6) {
        setError(t("validation"));
        return;
      }

      if (confirm !== password) {
        setError(t("passwordMismatch"));
        return;
      }
    }

    try {
      setBusy(true);

      if (action === "signup") {
        await signUp(email.trim(), password, name.trim());

        setNotice(t("checkEmail"));
      } else if (action === "google") {
        if (await signInWithGoogle()) router.replace("/play");
      } else {
        await signInAsGuest();

        router.replace("/play");
      }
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

  return {
    name,
    email,
    password,
    confirm,
    busy,
    error,
    notice,
    setName,
    setEmail,
    setPassword,
    setConfirm,
    submit,
  };
}
