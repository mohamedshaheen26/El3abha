import { usePathname, useRouter } from "expo-router";
import { useEffect, type ReactNode } from "react";
import { ActivityIndicator, Platform, View } from "react-native";

import { useAuth } from "@/providers/AuthProvider";
import { useTheme } from "@/theme/ThemeProvider";

// The cards a visitor with no session may stand on: the way in, the way to a new
// account, the password reset, and the recovery card, which carries its own
// tokens in the address and is the one page that reads them.
const OPEN_ROUTES = ["/login", "/signup", "/forgot", "/change-password"];

// The app is behind a session on a phone. Nothing inside it draws until the
// session is known: while it is loading the app's own waiting screen is what is
// on, and a visitor without one is sent to the sign-in card from wherever he
// landed, including a cold start on /play or a deep link into a room.
//
// The web build is left as it is: its site is browsable without signing in, and
// its sign-in pill is the way in from there.
export function AuthGate({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const gated = Platform.OS !== "web";

  const open = OPEN_ROUTES.includes(pathname);
  // Signed in, the sign-in cards have nothing left to offer. The recovery card
  // is the exception: a player signed in from the mail still sets a password on
  // it, so it is not taken away from him.
  const signedInOnAuthCard = Boolean(session) && open && pathname !== "/change-password";
  const signedOutInApp = gated && !loading && !session && !open;

  useEffect(() => {
    if (loading) return;

    if (signedOutInApp) {
      router.replace("/(auth)/login");
      return;
    }

    if (signedInOnAuthCard) router.replace("/play");
  }, [loading, signedOutInApp, signedInOnAuthCard, router]);

  // Neither the games nor a flash of them: the waiting screen holds until the
  // session is settled and the visitor is standing on a card he may stand on.
  if (gated && (loading || signedOutInApp)) return <AuthLoading />;

  return <>{children}</>;
}

// The app's own waiting state, the one the launch screen shows.
function AuthLoading() {
  const { colors } = useTheme();

  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.background,
      }}
    >
      <ActivityIndicator size='large' color={colors.primary} />
    </View>
  );
}
