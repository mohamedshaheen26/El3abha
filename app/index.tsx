import { Redirect } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { useAuth } from "@/providers/AuthProvider";
import { colors } from "@/theme";

// The app opens on the home page. A visitor with no account is signed in as a
// guest on the way there, and the bar carries the way into a real one.
export default function Index() {
  const { loading } = useAuth();

  if (loading) {
    return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.background }}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>;
  }
  return <Redirect href="/play" />;
}
