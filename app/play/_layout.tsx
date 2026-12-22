import { Tabs, router } from "expo-router";
import { View } from "react-native";

import { useAuth } from "@/providers/AuthProvider";
import { useLanguage } from "@/providers/LanguageProvider";
import { useTheme } from "@/theme/ThemeProvider";
import { useIsDesktop } from "@/theme/breakpoints";
import { BOTTOM_TABS, BottomBarView, useBottomTabs } from "@/ui/BottomBar";

export default function TabsLayout() {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const isDesktop = useIsDesktop();

  const tabs = useBottomTabs();
  const { user } = useAuth();

  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: colors.background },
        }}
        tabBar={
          isDesktop
            ? () => null
            : ({ state, navigateToTab }) => (
                <BottomBarView
                  tabs={tabs}
                  activeKey={state.routes[state.index]?.name ?? "index"}
                  onPress={(key) => {
                    // حسابي belongs to a player. The tab stays on the bar for a
                    // visitor, but tapping it opens the sign-in card instead of
                    // a page they have no account for.
                    if (key === "profile" && !user) {
                      router.push("/(auth)/login");
                      return;
                    }

                    const route = state.routes.find((item) => item.name === key);

                    if (route) navigateToTab(route.key);
                  }}
                />
              )
        }
      >
        {BOTTOM_TABS.map((tab) => (
          <Tabs.Screen key={tab.name} name={tab.name} options={{ title: t(tab.labelKey) }} />
        ))}
      </Tabs>
    </View>
  );
}
