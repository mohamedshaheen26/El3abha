import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  PanResponder,
  Pressable,
  View,
  type LayoutChangeEvent,
} from "react-native";
import Svg, { Path } from "react-native-svg";

import { useLanguage } from "@/providers/LanguageProvider";
import { radius, spacing } from "@/theme";
import { useTheme } from "@/theme/ThemeProvider";
import { AppText } from "@/ui/AppText";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Screen } from "@/ui/Screen";
import { ScreenHeader } from "@/ui/ScreenHeader";

import { useStrokeChannel, type Stroke } from "./useStrokeChannel";

// A throwaway screen for proving the drawing surface and the stroke channel on a
// real phone. It is not linked from anywhere: open /dev/canvas?room=abc on two
// devices with the same room value and draw on either one.
//
// What it is for:
//   * does a finger draw smoothly on the phone, and on the web build
//   * does a stroke reach the other device, and how far behind
//   * what a send rate costs: at 10 messages a second in a room of six, Realtime
//     bills 10 x 5 = 50 events a second against the Free plan's 100
//   * what happens when the network drops: the strokes you drew stay, the ones
//     you missed never arrive, and the real game repairs that from a snapshot
//     row, which this screen deliberately does not have

export function CanvasSpike() {
  const { room } = useLocalSearchParams<{ room?: string }>();
  const code = (room ?? "test").slice(0, 24);
  const { t } = useLanguage();
  const { colors } = useTheme();

  const [rate, setRate] = useState(10);
  const [size, setSize] = useState({ width: 0, height: 0 });

  const { status, strokes, stats, beginStroke, extendStroke, endStroke, clear, rates } =
    useStrokeChannel(code, rate);

  const sizeRef = useRef(size);

  sizeRef.current = size;

  // Points are sent as a 0..1000 grid on both axes, so the other device draws the
  // same picture whatever its screen size is.
  const toGrid = useCallback((x: number, y: number) => {
    const { width, height } = sizeRef.current;

    if (width <= 0 || height <= 0) return null;

    return [
      Math.max(0, Math.min(1000, Math.round((x / width) * 1000))),
      Math.max(0, Math.min(1000, Math.round((y / height) * 1000))),
    ] as const;
  }, []);

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (event) => {
          const point = toGrid(event.nativeEvent.locationX, event.nativeEvent.locationY);

          if (point) beginStroke(point[0], point[1], colors.onSurface, 4);
        },
        onPanResponderMove: (event) => {
          const point = toGrid(event.nativeEvent.locationX, event.nativeEvent.locationY);

          if (point) extendStroke(point[0], point[1]);
        },
        onPanResponderRelease: () => endStroke(),
        onPanResponderTerminate: () => endStroke(),
      }),
    [toGrid, beginStroke, extendStroke, endStroke, colors.onSurface],
  );

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;

    setSize({ width, height });
  };

  const pathFor = (stroke: Stroke) => {
    if (stroke.p.length < 4) return "";

    let d = `M ${(stroke.p[0] / 1000) * size.width} ${(stroke.p[1] / 1000) * size.height}`;

    for (let i = 2; i + 1 < stroke.p.length; i += 2) {
      d += ` L ${(stroke.p[i] / 1000) * size.width} ${(stroke.p[i + 1] / 1000) * size.height}`;
    }

    return d;
  };

  // The fan-out arithmetic, on screen, because it is the number that decides
  // whether two drawing rooms can run at once on the Free plan.
  const fanOut = rate * 5;

  return (
    <Screen
      edges={["top"]}
      pinnedTop={<ScreenHeader title='Draw canvas spike' onBack={() => router.replace("/play")} />}
    >
      <View style={{ padding: spacing.md, gap: spacing.md }}>
        <Card style={{ gap: spacing.xs }}>
          <AppText variant='titleMd'>
            room: {code} · {status}
          </AppText>
          <AppText variant='labelMd' tone='muted'>
            {stats.sentPerSecond}/s out · {stats.received} received · {stats.lastPayloadBytes} B per
            message
          </AppText>
          <AppText variant='labelMd' tone='muted'>
            10 msgs/s x 5 listeners = {fanOut} events/s against the Free plan's 100
          </AppText>
        </Card>

        <View style={{ flexDirection: "row", gap: spacing.sm, alignItems: "center" }}>
          {rates.map((option) => {
            const selected = option === rate;

            return (
              <Pressable
                key={option}
                onPress={() => setRate(option)}
                style={{
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.xs,
                  borderRadius: radius.full,
                  borderWidth: 1,
                  borderColor: selected ? colors.primary : colors.outlineVariant,
                  backgroundColor: selected ? colors.primary : "transparent",
                }}
              >
                <AppText variant='labelMd' style={{ color: selected ? colors.onPrimary : colors.onSurface }}>
                  {option}/s
                </AppText>
              </Pressable>
            );
          })}

          <View style={{ flex: 1 }} />

          <Button label='Clear' variant='secondary' onPress={clear} />
        </View>

        <View
          onLayout={onLayout}
          {...pan.panHandlers}
          style={{
            height: 420,
            borderRadius: radius.lg,
            borderWidth: 1,
            borderColor: colors.outlineVariant,
            backgroundColor: colors.surface,
            overflow: "hidden",
          }}
        >
          {size.width > 0 ? (
            <Svg width={size.width} height={size.height} pointerEvents='none'>
              {strokes.map((stroke) => (
                <Path
                  key={stroke.k}
                  d={pathFor(stroke)}
                  stroke={stroke.c}
                  strokeWidth={stroke.w}
                  fill='none'
                  strokeLinecap='round'
                  strokeLinejoin='round'
                />
              ))}
            </Svg>
          ) : null}
        </View>

        <AppText variant='labelMd' tone='muted'>
          {t("player")}: draw here, then open the same room on the other device.
        </AppText>
      </View>
    </Screen>
  );
}
