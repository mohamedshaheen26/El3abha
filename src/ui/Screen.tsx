import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  useWindowDimensions,
  View,
  type ScrollViewInstance,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { spacing } from "@/theme";
import { CONTENT_MAX_WIDTH, useIsDesktop } from "@/theme/breakpoints";
import { useTheme } from "@/theme/ThemeProvider";
import { AppText } from "@/ui/AppText";

// A thumb's drag, not a nudge: a page counts a pull only when the drag is long
// enough to mean it, and stops counting it the moment the drag turns upward.
const PULL_DISTANCE = 64;

// Every screen sits on the app background and keeps a readable column width on
// a wide browser window, the way the design's frames do.
export function Screen({
  children,
  scroll,
  contentStyle,
  bleedTop,
  pinnedTop,
  pinnedBottom,
  webBottomInset = 0,
  edges = ["top", "bottom"],
  keyboardAvoiding,
  scrollRef,
  onRefresh,
}: {
  children: ReactNode;
  scroll?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  // A band that runs the full width of the window, above the column: the top
  // bar, which sits edge to edge while the page below keeps its gutter.
  bleedTop?: ReactNode;
  // A bar that stays put while the page scrolls under it. The phone's own
  // header goes here, so the way back and the screen's title never scroll off.
  pinnedTop?: ReactNode;
  pinnedBottom?: ReactNode;
  webBottomInset?: number;
  edges?: ("top" | "bottom" | "left" | "right")[];
  // The page holds fields someone types into: keep the keyboard from covering
  // the page, so the field he is in can be brought above it.
  keyboardAvoiding?: boolean;
  // The scroll view itself, for a page that has to bring a field into view.
  scrollRef?: RefObject<ScrollViewInstance | null>;
  // What the page does when he pulls it down from the top: read itself again.
  // A page that passes nothing is a page with nothing to read again.
  onRefresh?: () => void | Promise<void>;
}) {
  const { colors } = useTheme();
  const isDesktop = useIsDesktop();
  const { width: windowWidth } = useWindowDimensions();

  const [refreshing, setRefreshing] = useState(false);
  const busy = useRef(false);
  const scroller = useRef<ScrollViewInstance | null>(null);

  // One refresh at a time: the spinner stays up for as long as the page is
  // reading itself again, and a second pull while it does is ignored.
  const runRefresh = useCallback(async () => {
    if (!onRefresh || busy.current) return;

    busy.current = true;
    setRefreshing(true);

    try {
      await onRefresh();
    } catch (err) {
      // The page keeps what it had: a refresh that failed is not an empty page.
      console.warn("Could not refresh the page:", err);
    } finally {
      busy.current = false;
      setRefreshing(false);
    }
  }, [onRefresh]);

  // The browser has no pull of its own to hand the page: react-native-web draws
  // RefreshControl as an empty view and keeps the scroll view's touch events to
  // itself. So the drag is counted on the element that really scrolls, from the
  // top only, and only while it is heading down.
  useEffect(() => {
    if (Platform.OS !== "web" || !onRefresh) return;

    const node = scroller.current as unknown as {
      getScrollableNode?: () => HTMLElement | null;
    } | null;
    const element = node?.getScrollableNode?.();

    if (!element) return;

    let startY: number | null = null;
    let pulled = 0;

    const start = (event: TouchEvent) => {
      startY = element.scrollTop <= 0 ? (event.touches[0]?.pageY ?? null) : null;
      pulled = 0;
    };

    const move = (event: TouchEvent) => {
      if (startY === null) return;

      pulled = (event.touches[0]?.pageY ?? startY) - startY;

      if (pulled < 0) {
        startY = null;
        pulled = 0;
      }
    };

    const end = () => {
      const distance = pulled;

      startY = null;
      pulled = 0;

      if (distance >= PULL_DISTANCE) void runRefresh();
    };

    element.addEventListener("touchstart", start, { passive: true });
    element.addEventListener("touchmove", move, { passive: true });
    element.addEventListener("touchend", end);
    element.addEventListener("touchcancel", end);

    return () => {
      element.removeEventListener("touchstart", start);
      element.removeEventListener("touchmove", move);
      element.removeEventListener("touchend", end);
      element.removeEventListener("touchcancel", end);
    };
  }, [onRefresh, runRefresh]);

  // The page keeps the scroll view for itself and still hands it on to the page
  // that asked for it, so the pull and the keyboard can both use it.
  const setScroller = useCallback(
    (node: ScrollViewInstance | null) => {
      scroller.current = node;

      if (scrollRef) scrollRef.current = node;
    },
    [scrollRef],
  );

  // On a wide window the column keeps a real gutter instead of growing until it
  // touches the edges: the design's frames are capped at 72rem with space around
  // them, and below that cap the same margin has to come out of the window.
  const columnWidth = Math.min(CONTENT_MAX_WIDTH, Math.max(0, windowWidth - spacing.xl * 2));

  const inner = (
    <View
      style={[
        isDesktop
          ? { width: columnWidth, maxWidth: CONTENT_MAX_WIDTH, alignSelf: "center", flexGrow: 1 }
          : { width: "100%", maxWidth: 720, alignSelf: "center", flexGrow: 1 },
        contentStyle,
      ]}
    >
      {/* The app's spinner is the scroll view's own; the browser has none, so
          the page shows one while it reads itself again. */}
      {Platform.OS === "web" && refreshing ? (
        <View style={{ paddingVertical: spacing.sm, alignItems: "center" }}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : null}
      {children}
    </View>
  );

  const band = bleedTop ? <View style={{ width: "100%" }}>{bleedTop}</View> : null;
  const pinned = pinnedTop ? <View style={{ width: "100%" }}>{pinnedTop}</View> : null;

  // The phone keeps its header above the page instead of in it: the bar stays
  // where it is while everything under it scrolls. The web's bar is part of the
  // page, so a wide window scrolls as one piece.
  const fixedBand = isDesktop ? null : band;
  const scrollingBand = isDesktop ? band : null;

  // The page dismisses the keyboard on a drag in the app, where the scroll view
  // only counts a real drag. On the web it counts every scroll event, including
  // the page's own scroll to the field he is in and the scroll the browser makes
  // when the keyboard opens, so there it closed the keyboard a moment after it
  // opened: the web page does not ask for the dismissal at all.
  const page = (
    <ScrollView
      ref={setScroller}
      contentContainerStyle={{ paddingBottom: spacing.xl, flexGrow: 1 }}
      keyboardShouldPersistTaps='handled'
      keyboardDismissMode={Platform.OS === "web" ? "none" : "on-drag"}
      // In the app the pull is the scroll view's own gesture, with its own
      // spinner, which is what a phone expects from a page that can refresh.
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void runRefresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
            progressBackgroundColor={colors.container}
          />
        ) : undefined
      }
    >
      {scrollingBand}
      {inner}
    </ScrollView>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background, paddingBottom: webBottomInset }} edges={edges}>
      {fixedBand}
      {pinned}
      {scroll ? (
        keyboardAvoiding ? (
          // The phone's window does not shrink for the keyboard when the app
          // draws edge to edge, so the page has to make the room itself: the
          // scroll view ends where the keyboard starts, and what is typed in
          // can be scrolled above it instead of hiding behind it.
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === "ios" ? "padding" : "height"}
          >
            {page}
            {pinnedBottom}
          </KeyboardAvoidingView>
        ) : (
          <>
            {page}
            {pinnedBottom}
          </>
        )
      ) : (
        <>
          {scrollingBand}
          {inner}
        </>
      )}
    </SafeAreaView>
  );
}

export function Section({
  title,
  hint,
  action,
  children,
}: {
  title?: string;
  hint?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={{ gap: spacing.md }}>
      {title ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: spacing.md,
          }}
        >
          <View style={{ flexShrink: 1, gap: 2 }}>
            <AppText variant='titleLg'>{title}</AppText>
            {hint ? <AppText variant='bodyMd' tone='muted'>{hint}</AppText> : null}
          </View>
          {action}
        </View>
      ) : null}
      <View style={{ gap: spacing.md }}>{children}</View>
    </View>
  );
}
