import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import { GENERATED_GUEST_NAME } from "@/constants/guestName";
import { applyProfileAvatar, defaultAvatarKey } from "@/lib/avatar";
import { guestDisplayName } from "@/lib/guestName";
import { supabase } from "@/lib/supabase";

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  // Name the guest typed in the entry flow. Null when they have none yet.
  displayName: string | null;
  loading: boolean;
  signInAsGuest: () => Promise<void>;
  updateDisplayName: (name: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName?: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  // The recovery mail comes back with a pair of tokens instead of a session,
  // because the client does not read the URL by itself.
  restoreSession: (accessToken: string, refreshToken: string) => Promise<void>;
  changePassword: (password: string) => Promise<void>;
  // Resolves true when the player is signed in on this screen (the phone's
  // browser sheet closed with a session), false when the web page is leaving or
  // he backed out.
  signInWithGoogle: () => Promise<boolean>;
  // The same flow with the other provider. It answers the same way: true when
  // the session came back on this screen, false when the page is leaving.
  signInWithFacebook: () => Promise<boolean>;
  signOut: () => Promise<void>;
};
const AuthContext = createContext<AuthContextValue | null>(null);

// The app's own scheme, registered in app.json. On a phone Supabase sends the
// player back here when Google is done, and the answer rides on that URL.
const NATIVE_REDIRECT = "el3abha://auth-callback";

// The answer arrives either as tokens in the fragment (implicit) or as a code
// (PKCE). A fragment is not a query, so it is read by hand rather than with
// URLSearchParams on the whole address.
function readRedirectParams(url: string): Record<string, string> {
  const hashAt = url.indexOf("#");
  const queryAt = url.indexOf("?");
  const start = hashAt >= 0 ? hashAt + 1 : queryAt >= 0 ? queryAt + 1 : -1;
  const params: Record<string, string> = {};

  if (start < 0) return params;

  for (const pair of url.slice(start).split("&")) {
    if (!pair) continue;

    const [rawKey, rawValue = ""] = pair.split("=");
    params[decodeURIComponent(rawKey)] = decodeURIComponent(rawValue.replace(/\+/g, " "));
  }

  return params;
}

// Every account has a profile row: the database trigger writes one when the
// account is made, and this repairs an account that was made before it.
async function ensureProfileRow(user: User) {
  const { data, error } = await supabase
    .from("profiles")
    .select("id")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    console.warn("Could not read the profile:", error.message);
    return;
  }

  if (data) return;

  const meta = user.user_metadata ?? {};
  const fromMeta = [meta.display_name, meta.full_name, meta.name].find(
    (value): value is string => typeof value === "string" && value.trim().length > 0,
  );
  const name =
    fromMeta?.trim() ||
    (user.email ? user.email.split("@")[0] : user.is_anonymous ? "Guest" : "Player");

  const { error: insertError } = await supabase.from("profiles").insert({
    id: user.id,
    display_name: name,
    avatar_key: defaultAvatarKey(user.id),
  });

  if (insertError) console.warn("Could not create the profile:", insertError.message);
}

// The name and the avatar the account carries. A generated guest name is not a
// name the player chose, so it reads as none.
async function loadProfile(user: User | null) {
  if (!user) return null;

  // The whole row, so the name still reads on a database that has not run
  // profile_avatar.sql yet; the avatar is ignored there.
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    console.warn("Could not read the profile:", error.message);
    return null;
  }

  applyProfileAvatar(data?.avatar_key);

  const name = (data?.display_name ?? "").trim();

  return name && !GENERATED_GUEST_NAME.test(name) ? name : null;
}

async function ensureGuestDisplayName(user: User) {
  if (!user.is_anonymous) return;

  const { data, error } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("id", user.id)
    .maybeSingle();

  if (error) {
    console.warn("Could not read guest profile:", error.message);
    return;
  }

  if (data?.display_name && data.display_name !== "Guest") return;

  const { error: updateError } = await supabase
    .from("profiles")
    .update({ display_name: guestDisplayName(user.id) })
    .eq("id", user.id);

  if (updateError) {
    console.warn("Could not set guest display name:", updateError.message);
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Nothing is created when the app opens: a visitor who only looks at the
    // home page leaves no account behind, and the guest one is made at the
    // first room action instead.
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      setLoading(false);

      if (data.session?.user) {
        await ensureProfileRow(data.session.user);
        await ensureGuestDisplayName(data.session.user);
        setDisplayName(await loadProfile(data.session.user));
      }
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setLoading(false);

      // A new account gets its row here too, so the name and the avatar are on
      // the account from the first moment it is signed in.
      void (async () => {
        if (nextSession?.user) await ensureProfileRow(nextSession.user);

        const name = await loadProfile(nextSession?.user ?? null);

        // A name the player typed a moment ago outranks a read that started
        // before it was saved, so an empty read only clears the name when
        // nobody is signed in.
        if (name) setDisplayName(name);
        else if (!nextSession?.user) setDisplayName(null);
      })();
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  async function signInAsGuest() {
    // Already signed in (for example a retry after the name could not be
    // saved): keep the same anonymous user instead of creating another one.
    const { data: current } = await supabase.auth.getSession();

    if (current.session?.user) {
      await ensureProfileRow(current.session.user);
      await ensureGuestDisplayName(current.session.user);
      return;
    }

    const { data, error } = await supabase.auth.signInAnonymously();
    if (error) throw error;
    if (data.user) {
      await ensureProfileRow(data.user);
      await ensureGuestDisplayName(data.user);
      // The name is on the account before the screen that asked for a guest
      // opens, so a new room is named after the player who is making it.
      setDisplayName(await loadProfile(data.user));
    }
  }

  async function updateDisplayName(name: string) {
    const trimmed = name.trim();
    if (!trimmed) return;

    const { data, error } = await supabase.auth.getUser();
    if (error) throw error;
    if (!data.user) throw new Error("Authentication required");

    const { error: updateError } = await supabase
      .from("profiles")
      .update({ display_name: trimmed })
      .eq("id", data.user.id);

    if (updateError) throw updateError;

    setDisplayName(trimmed);
  }
  async function signIn(email: string, password: string) {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
  }
  async function signUp(email: string, password: string, displayName?: string) {
    // The name travels with the sign-up, so the row the database writes for a
    // new account already has it instead of the player renaming themselves.
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: displayName ? { data: { display_name: displayName } } : undefined,
    });
    if (error) throw error;
  }
  // Supabase sends its own recovery mail. On the web the link comes back to the
  // page that asked for it.
  async function sendPasswordReset(email: string) {
    const { error } = await supabase.auth.resetPasswordForEmail(
      email,
      // The mail's link lands on the card that sets the new password.
      Platform.OS === "web"
        ? { redirectTo: `${window.location.origin}/change-password` }
        : undefined,
    );
    if (error) throw error;
  }
  async function restoreSession(accessToken: string, refreshToken: string) {
    const { error } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    if (error) throw error;
  }
  async function changePassword(password: string) {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
  }
  // One flow for both providers: they differ only in whose consent screen the
  // player sees, and the way back is the same on each platform.
  async function signInWithProvider(provider: "google" | "facebook"): Promise<boolean> {
    const name = provider === "facebook" ? "Facebook" : "Google";

    // The web build leaves the page for the provider's consent screen and comes
    // back signed in on the same page, exactly as before. He comes back to /play
    // and not to the site's root: the root is the static landing page, which has
    // no client to read the tokens the provider returns, so a session left there
    // is never stored. /play is the app shell, and it is where he lands anyway.
    if (Platform.OS === "web") {
      const { error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: `${window.location.origin}/play` },
      });

      if (error) throw error;
      return false;
    }

    // On a phone there is no page to come back to, so the flow runs in an in-app
    // browser: ask Supabase for the authorize URL without letting it navigate,
    // open that URL in the browser sheet, and let the scheme bring the answer
    // back to the app.
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: NATIVE_REDIRECT, skipBrowserRedirect: true },
    });

    if (error) throw error;
    if (!data?.url) throw new Error(`${name} did not return a sign-in link.`);

    const result = await WebBrowser.openAuthSessionAsync(data.url, NATIVE_REDIRECT);

    // Dismissed or cancelled: he changed his mind, which is not a failure.
    if (result.type !== "success") return false;

    const params = readRedirectParams(result.url);

    if (params.error) throw new Error(params.error_description || params.error);

    if (params.code) {
      const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(params.code);

      if (exchangeError) throw exchangeError;
      return true;
    }

    if (!params.access_token || !params.refresh_token) {
      throw new Error(`${name} sent no session back.`);
    }

    await restoreSession(params.access_token, params.refresh_token);

    return true;
  }
  async function signInWithGoogle(): Promise<boolean> {
    return signInWithProvider("google");
  }
  async function signInWithFacebook(): Promise<boolean> {
    return signInWithProvider("facebook");
  }
  async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }

  return <AuthContext.Provider value={{
      session,
      user: session?.user ?? null,
      displayName,
      loading,
      signInAsGuest,
      updateDisplayName,
      signIn,
      signUp,
      sendPasswordReset,
      restoreSession,
      changePassword,
      signInWithGoogle,
      signInWithFacebook,
      signOut,
    }}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}