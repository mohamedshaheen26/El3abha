import { useEffect, useState, useSyncExternalStore } from "react";
import { Animated, Easing, Platform, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { elevation, HEADER_HEIGHT, radius, spacing } from "@/theme";
import { useTheme } from "@/theme/ThemeProvider";
import { AppText } from "@/ui/AppText";
import { Icon, type IconName } from "@/ui/Icon";

// One way for the app to say that something happened and then get out of the
// way. It floats over the page instead of sitting in it, so a message never
// pushes the content down or leaves a hole behind when it goes.
//
// The queue lives outside React because the message is often raised by code
// that is not a screen - a hook that saw the room close, a service that failed -
// and it has to survive the navigation that follows. The host is drawn once, at
// the root, so the same message looks the same on every screen.
export type ToastTone = "info" | "error" | "success";

export type ToastOptions = {
  tone?: ToastTone;
  // The glyph in front of the message. Each tone has its own when this is left
  // out; a message that names a thing (a room, a room code) can pass its own.
  icon?: IconName;
  durationMs?: number;
  // Messages about the same thing share a key. A second one takes the first
  // one's place instead of stacking on top of it, so five players arriving one
  // after another are one line on screen, not five.
  key?: string;
};

type ToastItem = {
  id: number;
  message: string;
  tone: ToastTone;
  icon?: IconName;
  durationMs: number;
  key?: string;
};

// Long enough to read a short sentence twice, short enough that it is gone
// before it becomes furniture. A failure keeps a little longer, because it is
// the one a player may have to act on.
const INFO_DURATION_MS = 4200;
const ERROR_DURATION_MS = 6000;

// A burst of three is a stack; a fourth is a wall. The oldest leaves instead.
const MAX_VISIBLE = 3;

const DEFAULT_ICONS: Record<ToastTone, IconName> = {
  info: "info-outline",
  error: "error-outline",
  success: "check-circle",
};

let nextId = 1;
let items: ToastItem[] = [];
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);

  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return items;
}

export function showToast(message: string, options: ToastOptions = {}) {
  if (!message) return null;

  const tone = options.tone ?? "info";
  const item: ToastItem = {
    id: nextId++,
    message,
    tone,
    icon: options.icon,
    durationMs: options.durationMs ?? (tone === "error" ? ERROR_DURATION_MS : INFO_DURATION_MS),
    key: options.key,
  };

  const kept = options.key
    ? items.filter((existing) => existing.key !== options.key)
    : items;

  items = [...kept, item].slice(-MAX_VISIBLE);
  emit();

  return item.id;
}

export function dismissToast(id: number) {
  const next = items.filter((item) => item.id !== id);

  if (next.length === items.length) return;

  items = next;
  emit();
}

export function dismissAllToasts() {
  if (items.length === 0) return;

  items = [];
  emit();
}

function useToasts() {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

// A failure that belongs to the page rather than to a field: it arrives as a
// toast, and it goes when the page stops holding it or when the player leaves
// it. Nothing raised on a screen he has already left can still be on screen,
// which is the reason the old root banner was taken out in the first place.
export function useErrorToast(message: string | null | undefined, icon?: IconName) {
  const text = message ?? "";

  useEffect(() => {
    if (!text) return;

    const id = showToast(text, { tone: "error", icon });

    return () => {
      if (id) dismissToast(id);
    };
  }, [text, icon]);
}

// Drawn once, at the root, over every screen. It sits under the top bar - the
// one the app and every screen share - so it never covers the header's controls,
// and it never reaches the bottom of the window where the phone's tabs are.
export function ToastHost() {
  const toasts = useToasts();
  const insets = useSafeAreaInsets();

  if (toasts.length === 0) return null;

  return (
    <View
      pointerEvents='box-none'
      accessibilityLiveRegion='polite'
      style={{
        position: "absolute",
        top: insets.top + HEADER_HEIGHT + spacing.sm,
        left: 0,
        right: 0,
        alignItems: "center",
        paddingHorizontal: spacing.md,
        gap: spacing.sm,
        zIndex: 100,
      }}
    >
      {toasts.map((item) => (
        <ToastRow key={item.id} item={item} />
      ))}
    </View>
  );
}

function ToastRow({ item }: { item: ToastItem }) {
  const { colors, isDark } = useTheme();
  const [appear] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(appear, {
      toValue: 1,
      duration: 180,
      easing: Easing.out(Easing.quad),
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [appear]);

  // Every toast takes its own leave, so one that is replaced by a newer message
  // does not take the newer one with it.
  useEffect(() => {
    const timer = setTimeout(() => dismissToast(item.id), item.durationMs);

    return () => {
      clearTimeout(timer);
    };
  }, [item.id, item.durationMs]);

  const tone = item.tone === "info" ? "accent" : item.tone;

  return (
    <Animated.View
      style={{
        width: "100%",
        maxWidth: 560,
        opacity: appear,
        transform: [
          {
            translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }),
          },
        ],
      }}
    >
      {/* The whole strip is the way out: a message that needed a dismiss button
          before needs nothing more than a tap now. */}
      <Pressable
        accessibilityRole='button'
        accessibilityLabel={item.message}
        onPress={() => dismissToast(item.id)}
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: spacing.sm,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm + 2,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: colors.outlineVariant,
          backgroundColor: colors.container,
          ...elevation.lifted(isDark),
        }}
      >
        <Icon name={item.icon ?? DEFAULT_ICONS[item.tone]} size={18} tone={tone} />
        <AppText variant='bodyMd' style={{ flex: 1 }}>
          {item.message}
        </AppText>
        <Icon name='close' size={16} tone='muted' />
      </Pressable>
    </Animated.View>
  );
}
