import { type ComponentRef, useEffect, useMemo, useRef, useState } from "react";
import {
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from "react-native";
import Svg, { Path } from "react-native-svg";

import { defaultAvatarKey } from "@/lib/avatar";
import { letterCount } from "@/lib/wordLetters";
import { Avatar } from "@/ui/Avatar";
import { drawCategoryLabel } from "@/constants/drawCategories";
import { useLanguage } from "@/providers/LanguageProvider";
import { fonts, radius, spacing } from "@/theme";
import { useIsDesktop } from "@/theme/breakpoints";
import { useTheme } from "@/theme/ThemeProvider";
import { AppText } from "@/ui/AppText";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Icon, type IconName } from "@/ui/Icon";
import { InlineError } from "@/ui/InlineError";
import { Screen } from "@/ui/Screen";

import type { DrawRoundState } from "@/services/drawGuess";
import type { Stroke } from "./useDrawCanvas";

export type DrawViewProps = {
  state: DrawRoundState;
  strokes: Stroke[];
  remaining: number;
  pickSecondsLeft: number;
  feedback: string;
  busy: boolean;
  error?: string;
  tooManyPoints: boolean;
  canvasStatus: "connecting" | "joined" | "error";
  avatarKeys?: ReadonlyMap<string, string>;
  onPick: (index: number) => void;
  onSwap: () => void;
  onGuess: (text: string) => void;
  onClear: () => void;
  onBeginStroke: (x: number, y: number, color: string, width: number) => void;
  onExtendStroke: (x: number, y: number) => void;
  onEndStroke: () => void;
  exitDialogOpen?: boolean;
  onRequestLeave: () => void;
};

const clock = (seconds: number) =>
  `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

// The design draws on white paper in both themes, so the pen starts dark and the
// paper never follows the palette.
const PAPER = "#FFFFFF";
// The ended round's reveal: a dark panel on the white paper. The paper never
// follows the palette, so the panel carries the dark theme's own colours instead
// of reading them from useTheme, and the scrim behind it pushes the drawing back
// far enough that the word always wins.
const REVEAL_SCRIM = "rgba(255,255,255,0.55)";
const REVEAL_PANEL = "#0F1115";
const REVEAL_PANEL_BORDER = "rgba(255,255,255,0.12)";
const REVEAL_LABEL = "#A8B0BE";
const REVEAL_WORD = "#F1F3F5";
const REVEAL_NEXT = "#FFB2B9";
const REVEAL_RULE = "rgba(255,255,255,0.10)";
// The brush's three widths, thin to thick, and the dot the toolbar shows for
// each. The phone gets the same three as the desktop, in the same order.
const PEN_WIDTHS = [3, 6, 12];
const PEN_DOTS = [6, 10, 16];
const PEN_COLORS = [
  "#171A21",
  "#7A0026",
  "#006A63",
  "#2563EB",
  "#D97706",
  "#DC2626",
  "#16A34A",
];

const SCRIM = "rgba(6,7,10,0.72)";
// The export blurs the board behind the sheet. Only the browser can do it, and a
// phone without the blur still reads the scrim as "the round is waiting".
const BLUR =
  Platform.OS === "web" ? ({ backdropFilter: "blur(10px)" } as object) : null;

// The export tints a surface with the brand colour instead of filling it solid:
// a drawing player's row, a correct guess, the word chip. A hex plus an alpha is
// the only way to say that in one style on both platforms.
function withAlpha(hex: string, alpha: number) {
  const value = hex.replace("#", "");
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);

  return `rgba(${r},${g},${b},${alpha})`;
}

// On mobile browsers the OS keyboard can shrink the visual viewport without
// resizing the layout viewport. Reserve just that hidden part at the bottom.
function useWebBottomInset(enabled: boolean) {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    if (!enabled || Platform.OS !== "web" || !window.visualViewport) return;
    const viewport = window.visualViewport;
    const measure = () => {
      const covered = viewport.scale === 1
        ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
        : 0;
      setInset(Math.round(covered));
    };
    measure();
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    return () => {
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
    };
  }, [enabled]);
  return enabled ? inset : 0;
}

export function DrawView(props: DrawViewProps) {
  const { state, remaining, pickSecondsLeft } = props;
  const { t } = useLanguage();
  const { colors } = useTheme();
  const isDesktop = useIsDesktop();
  const [pen, setPen] = useState(PEN_COLORS[0]);

  const choosing = state.phase === "choosing";
  const ended = state.phase === "ended";
  const canDraw = state.is_drawer && state.phase === "drawing";
  const pinGuess = !isDesktop && state.phase === "drawing" && !state.is_drawer;
  const webBottomInset = useWebBottomInset(pinGuess);
  const mobileComposer = pinGuess ? (
    <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12,
      backgroundColor: colors.background, borderTopWidth: 1, borderColor: colors.outlineVariant }}>
      <GuessBox {...props} />
    </View>
  ) : undefined;

  const canvas = (
    <CanvasCard {...props} pen={pen} canDraw={canDraw} onPen={setPen} />
  );
  const players = (
    <Players state={state} avatarKeys={props.avatarKeys} desktop={isDesktop} />
  );
  const result =
    ended && state.match_over ? <MatchResult state={state} /> : null;
  const guesses = <GuessesCard {...props} desktop={isDesktop} />;

  return (
    <Screen
      scroll
      keyboardAvoiding
      pinnedBottom={mobileComposer}
      webBottomInset={webBottomInset}
      edges={pinGuess ? ["top", "bottom"] : ["top"]}
      contentStyle={{ maxWidth: 1280, width: "100%" }}
      pinnedTop={
        <TopBar
          state={state}
          isDesktop={isDesktop}
          clock={clock(choosing ? pickSecondsLeft : remaining)}
          onLeave={props.onRequestLeave}
        />
      }
    >
      <View style={{ flex: 1, padding: isDesktop ? 24 : 16, gap: 16 }}>
        {props.canvasStatus !== "joined" ? (
          <AppText variant="labelMd" tone="muted">
            {t("drawReconnecting")}
          </AppText>
        ) : null}
        {props.tooManyPoints ? (
          <AppText variant="labelMd" tone="muted">
            {t("drawCanvasFull")}
          </AppText>
        ) : null}

        {isDesktop ? (
          <View
            style={{ flexDirection: "row", gap: 24, alignItems: "flex-start" }}
          >
            <View style={{ flex: 8, minWidth: 0 }}>{canvas}</View>
            <View style={{ flex: 3.88, minWidth: 0, gap: 20 }}>
              {players}
              {guesses}
              {result}
            </View>
          </View>
        ) : (
          <View style={{ gap: 16 }}>
            {canvas}
            {players}
            {guesses}
            {result}
          </View>
        )}

        <InlineError message={props.error} />
      </View>

      <Modal
        transparent
        visible={choosing && !props.exitDialogOpen}
        animationType="fade"
        onRequestClose={props.onRequestLeave}
      >
        <View
          style={[
            {
              flex: 1,
              backgroundColor: SCRIM,
              justifyContent: "center",
            },
            BLUR,
          ]}
        >
          <View style={{ flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: spacing.md, paddingVertical: spacing.sm }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("exit")}
              onPress={props.onRequestLeave}
              style={{ width: 38, height: 38, alignItems: "center", justifyContent: "center", borderRadius: radius.md, backgroundColor: colors.containerLowest }}
            >
              <Icon name="logout" size={16} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }}
            contentContainerStyle={{
              flexGrow: 1, justifyContent: "center", paddingHorizontal: isDesktop ? spacing.lg : spacing.md,
              paddingVertical: spacing.md,
            }}>
            {state.is_drawer ? (
              <PickSheet {...props} isDesktop={isDesktop} />
            ) : (
              <WaitingSheet name={state.drawer.name ?? t("player")} isDesktop={isDesktop} pickSecondsLeft={pickSecondsLeft} />
            )}
          </ScrollView>
        </View>
      </Modal>
    </Screen>
  );
}

function TopBar({
  state,
  isDesktop,
  clock: time,
  onLeave,
}: {
  state: DrawRoundState;
  isDesktop: boolean;
  clock: string;
  onLeave: () => void;
}) {
  const { t } = useLanguage();
  const { colors, isDark, toggleScheme } = useTheme();
  // The word is the drawer's (and everyone's once the round is over). Everyone
  // else gets the mask: one group of dots per word, with the gap a space stands
  // for between them, so a two-word word never reads as more letters than it has.
  const revealed = state.is_drawer && state.word ? state.word : null;
  const groups = revealed
    ? []
    : state.word_groups && state.word_groups.length > 0
      ? state.word_groups
      : state.letter_count != null
        ? [state.letter_count]
        : [];
  // Letters only, whichever way the count arrived: the groups the server sent,
  // the word itself, or a count from a server that still counts the space.
  const letters =
    state.word_groups && state.word_groups.length > 0
      ? state.word_groups.reduce((total, group) => total + group, 0)
      : revealed
        ? letterCount(revealed)
        : state.letter_count;
  const row = { flexDirection: "row" as const, alignItems: "center" as const };
  const timer = (
    <View
      style={{
        ...row,
        gap: isDesktop ? 8 : 4,
        paddingHorizontal: isDesktop ? 16 : 8,
        paddingVertical: isDesktop ? 8 : 5,
        borderRadius: radius.full,
        backgroundColor: colors.warningContainer,
        borderWidth: 1,
        borderColor: withAlpha(colors.warning, 0.4),
      }}
    >
      <Icon
        name="timer"
        size={isDesktop ? 16 : 14}
        color={colors.onWarningContainer}
      />
      <AppText
        variant={isDesktop ? "monoLg" : "monoMd"}
        style={{ color: colors.onWarningContainer, writingDirection: "ltr" }}
      >
        {time}
      </AppText>
    </View>
  );
  const target = (
    <View
      style={{
        ...row,
        flexShrink: 1,
        gap: isDesktop ? 8 : 3,
        paddingHorizontal: isDesktop ? 12 : 6,
        paddingVertical: isDesktop ? 6 : 4,
        borderRadius: radius.full,
        backgroundColor: withAlpha(
          colors.secondaryContainer,
          isDark ? 0.5 : 0.6,
        ),
      }}
    >
      <Icon
        name="emoji-events"
        size={isDesktop ? 16 : 13}
        color={colors.onSecondaryContainer}
      />
      <AppText
        variant={isDesktop ? "labelMd" : "labelSm"}
        numberOfLines={1}
        style={{ flexShrink: 1, color: colors.onSecondaryContainer }}
      >
        {isDesktop
          ? t("drawRaceTarget", { target: state.win_target })
          : `${t("drawTarget")} ${state.win_target}`}
      </AppText>
      {isDesktop && (
        <AppText
          variant="monoMd"
          style={{
            writingDirection: "ltr",
            color: colors.onSecondaryContainer,
            opacity: 0.85,
          }}
        >{`(${state.leader_points}/${state.win_target})`}</AppText>
      )}
    </View>
  );
  const wordPill = (
    <View
      style={{
        ...row,
        flexShrink: 1,
        gap: isDesktop ? 10 : 4,
        paddingHorizontal: isDesktop ? 20 : 7,
        paddingVertical: isDesktop ? 8 : 4,
        borderRadius: radius.full,
        backgroundColor: withAlpha(colors.primaryContainer, isDark ? 0.3 : 0.2),
        borderWidth: 1,
        borderColor: withAlpha(colors.accentText, 0.3),
      }}
    >
      {isDesktop && (
        <AppText variant="labelMd" tone="muted">
          {t("drawWordIs")}
        </AppText>
      )}
      {revealed ? (
        <AppText
          variant={isDesktop ? "titleLg" : "titleMd"}
          tone="accent"
          numberOfLines={1}
          style={{ flexShrink: 1 }}
        >
          {revealed}
        </AppText>
      ) : groups.length > 0 ? (
        <View
          style={{
            ...row,
            gap: isDesktop ? 12 : 7,
            flexShrink: 1,
          }}
        >
          {groups.map((count, index) => (
            <AppText
              key={index}
              variant={isDesktop ? "titleLg" : "titleMd"}
              tone="accent"
              numberOfLines={1}
            >
              {"•".repeat(count)}
            </AppText>
          ))}
        </View>
      ) : (
        <AppText
          variant={isDesktop ? "titleLg" : "titleMd"}
          tone="accent"
          numberOfLines={1}
          style={{ flexShrink: 1 }}
        >
          …
        </AppText>
      )}
      {letters != null && (
        <AppText
          variant={isDesktop ? "monoMd" : "labelSm"}
          tone="muted"
          style={
            isDesktop
              ? {
                  paddingHorizontal: 8,
                  borderRadius: radius.full,
                  backgroundColor: colors.containerLowest,
                }
              : undefined
          }
        >
          {isDesktop
            ? t("drawLetters", { count: letters })
            : `(${letters})`}
        </AppText>
      )}
    </View>
  );
  const exit = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("exit")}
      onPress={onLeave}
      style={{
        ...row,
        justifyContent: "center",
        gap: 8,
        width: 38,
        height: 38,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        borderRadius: radius.md,
      }}
    >
      <Icon name="logout" size={16} />
    </Pressable>
  );
  const theme = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("theme")}
      onPress={toggleScheme}
      style={{
        width: isDesktop ? 36 : 28,
        height: isDesktop ? 36 : 28,
        justifyContent: "center",
        alignItems: "center",
        borderRadius: radius.full,
        backgroundColor: colors.containerLow,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
      }}
    >
      <Icon
        name={isDark ? "light-mode" : "dark-mode"}
        size={isDesktop ? 16 : 13}
      />
    </Pressable>
  );
  return (
    <View
      style={{
        backgroundColor: colors.containerLowest,
        borderBottomWidth: 1,
        borderColor: colors.outlineVariant,
      }}
    >
      <View
        style={{
          ...row,
          width: "100%",
          maxWidth: 1280,
          alignSelf: "center",
          justifyContent: "space-between",
          gap: isDesktop ? 16 : 5,
          paddingHorizontal: isDesktop ? 24 : 16,
          paddingVertical: isDesktop ? 14 : 12,
        }}
      >
        {isDesktop ? (
          <View style={{ ...row, gap: 12 }}>
            {exit}
            <AppText variant="titleLg">{t("drawGuess")}</AppText>
            {target}
          </View>
        ) : (
          <>
            {exit}
            {target}
          </>
        )}
        {wordPill}
        <View style={{ ...row, gap: isDesktop ? 12 : 4 }}>
          {theme}
          {timer}
        </View>
      </View>
    </View>
  );
}

function CanvasCard({
  state,
  strokes,
  pen,
  canDraw,
  onPen,
  onBeginStroke,
  onExtendStroke,
  onEndStroke,
  onClear,
}: DrawViewProps & {
  pen: string;
  canDraw: boolean;
  onPen: (color: string) => void;
}) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const isDesktop = useIsDesktop();
  const { height: viewportHeight } = useWindowDimensions();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [penWidth, setPenWidth] = useState(6);
  const [erasing, setErasing] = useState(false);

  const toGrid = (x: number, y: number) => {
    if (size.width <= 0 || size.height <= 0) return null;

    return [
      Math.max(0, Math.min(1000, Math.round((x / size.width) * 1000))),
      Math.max(0, Math.min(1000, Math.round((y / size.height) * 1000))),
    ] as const;
  };

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => canDraw,
        onMoveShouldSetPanResponder: () => canDraw,
        onPanResponderGrant: (event) => {
          const point = toGrid(
            event.nativeEvent.locationX,
            event.nativeEvent.locationY,
          );

          if (point)
            onBeginStroke(
              point[0],
              point[1],
              erasing ? PAPER : pen,
              erasing ? 18 : penWidth,
            );
        },
        onPanResponderMove: (event) => {
          const point = toGrid(
            event.nativeEvent.locationX,
            event.nativeEvent.locationY,
          );

          if (point) onExtendStroke(point[0], point[1]);
        },
        onPanResponderRelease: () => onEndStroke(),
        onPanResponderTerminate: () => onEndStroke(),
      }),
    // toGrid reads size, which is state, so both are dependencies.
    [
      canDraw,
      size.width,
      size.height,
      onBeginStroke,
      onExtendStroke,
      onEndStroke,
      pen,
      penWidth,
      erasing,
    ],
  );

  const pathFor = (stroke: Stroke) => {
    if (stroke.p.length < 4 || size.width <= 0) return "";

    let d = `M ${(stroke.p[0] / 1000) * size.width} ${(stroke.p[1] / 1000) * size.height}`;

    for (let i = 2; i + 1 < stroke.p.length; i += 2) {
      d += ` L ${(stroke.p[i] / 1000) * size.width} ${(stroke.p[i + 1] / 1000) * size.height}`;
    }

    return d;
  };

  const onLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;

    setSize({ width, height });
  };

  return (
    <Card
      padded={false}
      style={{
        padding: isDesktop ? 16 : 12,
        gap: isDesktop ? 16 : 12,
        borderRadius: 28,
      }}
    >
      <View
        onLayout={onLayout}
        {...(canDraw ? pan.panHandlers : {})}
        style={{
          aspectRatio: isDesktop ? 760 / 460 : 520 / 340,
          maxHeight: isDesktop ? undefined : Math.max(140, viewportHeight - 160),
          ...(Platform.OS === "web" && canDraw ? { touchAction: "none" as const } : {}),
          width: "100%",
          backgroundColor: PAPER,
          borderWidth: 1,
          borderColor: colors.outlineVariant,
          borderRadius: 20,
          overflow: "hidden",
        }}
      >
        {size.width > 0 ? (
          <Svg
            width="100%"
            height="100%"
            viewBox={`0 0 ${size.width} ${size.height}`}
            preserveAspectRatio="none"
            pointerEvents="none"
            style={{ position: "absolute", top: 0, left: 0 }}
          >
            {strokes.map((stroke) => (
              <Path
                key={stroke.k}
                d={pathFor(stroke)}
                stroke={stroke.c}
                strokeWidth={stroke.w}
                fill="none"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </Svg>
        ) : null}

        {state.phase === "ended" && !state.match_over ? (
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: isDesktop ? spacing.lg : spacing.md,
              paddingVertical: isDesktop ? spacing.lg : spacing.md,
              backgroundColor: REVEAL_SCRIM,
            }}
          >
            <RoundReveal state={state} desktop={isDesktop} />
          </View>
        ) : null}
      </View>

      {state.is_drawer && state.phase === "drawing" && (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 8,
            paddingTop: isDesktop ? 4 : 0,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {(isDesktop ? PEN_COLORS : PEN_COLORS.slice(0, 5)).map((color) => (
              <Pressable
                key={color}
                accessibilityRole="button"
                accessibilityLabel={color}
                accessibilityState={{ selected: !erasing && pen === color }}
                onPress={() => {
                  onPen(color);
                  setErasing(false);
                }}
                style={{
                  width: isDesktop ? 32 : 28,
                  height: isDesktop ? 32 : 28,
                  borderRadius: radius.full,
                  backgroundColor: color,
                  borderWidth: !erasing && pen === color ? 2 : 1,
                  borderColor:
                    !erasing && pen === color
                      ? colors.accentText
                      : colors.outlineVariant,
                }}
              />
            ))}
          </View>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: isDesktop ? 8 : 6,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                padding: isDesktop ? 4 : 3,
                borderRadius: 20,
                backgroundColor: colors.containerLow,
                borderWidth: 1,
                borderColor: colors.outlineVariant,
              }}
            >
              {PEN_WIDTHS.map((width, index) => (
                <Pressable
                  key={width}
                  accessibilityRole="button"
                  accessibilityLabel={t("drawBrushSize", { width })}
                  accessibilityState={{ selected: penWidth === width }}
                  onPress={() => setPenWidth(width)}
                  style={{
                    width: isDesktop ? 32 : 30,
                    height: isDesktop ? 32 : 30,
                    borderRadius: 12,
                    justifyContent: "center",
                    alignItems: "center",
                    backgroundColor:
                      penWidth === width ? colors.primary : "transparent",
                  }}
                >
                  <View
                    style={{
                      width: PEN_DOTS[index],
                      height: PEN_DOTS[index],
                      borderRadius: radius.full,
                      backgroundColor:
                        penWidth === width
                          ? colors.onPrimary
                          : colors.onSurface,
                    }}
                  />
                </Pressable>
              ))}
            </View>
            <ToolButton
              compact={!isDesktop}
              icon="auto-fix-high"
              label={t("drawEraser")}
              selected={erasing}
              onPress={() => setErasing((current) => !current)}
            />
            <ToolButton
              compact={!isDesktop}
              icon="delete-sweep"
              label={t("drawClear")}
              onPress={onClear}
            />
          </View>
        </View>
      )}
    </Card>
  );
}

function ToolButton({
  icon,
  label,
  onPress,
  compact,
  selected,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  compact?: boolean;
  selected?: boolean;
}) {
  const { colors } = useTheme();

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.xs,
        paddingHorizontal: compact ? 8 : spacing.sm,
        paddingVertical: compact ? 7 : 6,
        borderRadius: radius.md,
        backgroundColor: selected ? colors.container : colors.containerLow,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
      }}
    >
      <Icon name={icon} size={compact ? 17 : 15} tone="muted" />
      {compact ? null : (
        <AppText variant="labelMd" tone="muted">
          {label}
        </AppText>
      )}
    </Pressable>
  );
}

function scoreTone(state: DrawRoundState, userId: string) {
  if (userId === state.drawer.user_id) return "primary" as const;
  if (
    state.guesses.some(
      (guess) => guess.user_id === userId && guess.result === "correct",
    )
  ) {
    return "success" as const;
  }

  return undefined;
}

function Players({
  state,
  avatarKeys,
  desktop,
}: Pick<DrawViewProps, "state" | "avatarKeys"> & { desktop: boolean }) {
  const { t } = useLanguage();
  const { colors, isDark } = useTheme();
  const activeDrawer = state.standings.find(
    (player) => player.user_id === state.drawer.user_id,
  );
  const players = [
    ...(activeDrawer ? [activeDrawer] : []),
    ...state.standings.filter(
      (player) => player.user_id !== activeDrawer?.user_id,
    ),
  ];
  const tiles = players.map((player) => {
    const tone = scoreTone(state, player.user_id);
    const correct = state.guesses.find(
      (guess) => guess.user_id === player.user_id && guess.result === "correct",
    );
    return (
      <View
        key={player.user_id}
        style={{
          flexBasis: desktop ? undefined : "47%",
          flexGrow: desktop ? 0 : 1,
          flexDirection: "row",
          alignItems: "center",
          padding: desktop ? 9 : 10,
          gap: 10,
          borderRadius: 20,
          borderWidth: 1,
          borderColor:
            tone === "primary"
              ? withAlpha(colors.accentText, 0.25)
              : desktop || tone === "success"
                ? "transparent"
                : colors.outlineVariant,
          backgroundColor:
            tone === "primary"
              ? withAlpha(colors.primaryContainer, isDark ? 0.25 : 0.15)
              : tone === "success"
                ? withAlpha(colors.secondaryContainer, isDark ? 0.3 : 0.4)
                : desktop
                  ? colors.containerLow
                  : colors.containerLowest,
        }}
      >
        <Avatar
          avatarKey={
            avatarKeys?.get(player.user_id) ?? defaultAvatarKey(player.user_id)
          }
          bordered
          size={desktop ? 40 : 32}
        />
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="bodyMd" numberOfLines={1}>
            {player.name}
          </AppText>
          {desktop && tone === "primary" && (
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
            >
              <Icon name="brush" size={11} tone="accent" />
              <AppText variant="labelSm" tone="accent">
                {t("drawDrawingNow")}
              </AppText>
            </View>
          )}
          {desktop && correct && (
            <AppText variant="labelSm" style={{ color: colors.secondary }}>
              {t("drawScoredGuess", { points: correct.points })}
            </AppText>
          )}
        </View>
        <AppText variant="monoMd">{player.points}</AppText>
      </View>
    );
  });
  if (!desktop)
    return (
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {tiles}
      </View>
    );
  return (
    <Card
      style={{ padding: 20, borderRadius: 28, gap: 14 }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <AppText variant="titleMd">{`${t("drawPlayers")} (${players.length})`}</AppText>
        <AppText variant="labelMd" style={{ color: colors.secondary }}>
          {t("drawPoints")}
        </AppText>
      </View>
      <View style={{ gap: 10 }}>{tiles}</View>
    </Card>
  );
}

function GuessesCard(props: DrawViewProps & { desktop: boolean }) {
  const { state, desktop } = props;
  const { t } = useLanguage();
  const { colors } = useTheme();
  const listRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const guesses = state.guesses;
  const count = guesses.length;

  // Everybody in the room reads the whole round, the drawer included, so the
  // list keeps every guess and follows the newest one instead of cutting the
  // older ones off.
  useEffect(() => {
    if (!count) return;
    listRef.current?.scrollToEnd({ animated: false });
  }, [count]);

  if (
    state.phase === "choosing" ||
    (!count && (state.phase === "ended" || !desktop))
  )
    return null;
  return (
    <Card
      style={{
        borderRadius: 28,
        padding: desktop ? 20 : 14,
        gap: desktop ? 16 : 12,
      }}
    >
      {desktop && <AppText variant="titleMd">{t("drawGuesses")}</AppText>}
      {!!count && (
        <ScrollView
          ref={listRef}
          style={{ maxHeight: desktop ? 260 : 210 }}
          contentContainerStyle={{ gap: desktop ? 8 : 6 }}
          nestedScrollEnabled
          showsVerticalScrollIndicator={count > 4}
        >
          {guesses.map((guess, index) => {
            const correct = guess.result === "correct";
            const color = correct
              ? colors.onSecondaryContainer
              : colors.onSurfaceVariant;
            return (
              <View
                key={`${guess.user_id}-${guess.at}-${index}`}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 12,
                  paddingVertical: correct ? 6 : 8,
                  borderRadius: 12,
                  backgroundColor: correct
                    ? colors.secondaryContainer
                    : colors.containerLow,
                }}
              >
                <Avatar
                  avatarKey={
                    props.avatarKeys?.get(guess.user_id) ??
                    defaultAvatarKey(guess.user_id)
                  }
                  size={desktop ? 20 : 18}
                />
                {correct && (
                  <Icon name="check-circle-outline" size={16} color={color} />
                )}
                <AppText
                  variant={correct ? "labelMd" : "bodyMd"}
                  numberOfLines={1}
                  style={{ flexShrink: 1, color }}
                >
                  {correct
                    ? `${guess.name} ${t("drawGuessedIt")}`
                    : `${guess.name}: ${guess.text ?? ""}`}
                </AppText>
              </View>
            );
          })}
        </ScrollView>
      )}
      {desktop && state.phase === "drawing" && !state.is_drawer && (
        <View
          style={
            desktop
              ? {
                  borderTopWidth: 1,
                  borderColor: colors.outlineVariant,
                  paddingTop: 8,
                }
              : undefined
          }
        >
          <GuessBox {...props} />
        </View>
      )}
    </Card>
  );
}

function GuessBox(props: DrawViewProps) {
  const { state, feedback, onGuess } = props;
  const { t, language } = useLanguage();
  const { colors } = useTheme();
  const [text, setText] = useState("");

  if (state.my_result === "correct") {
    return (
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: spacing.xs,
          paddingVertical: spacing.sm,
          borderRadius: radius.full,
          backgroundColor: colors.secondaryContainer,
        }}
      >
        <Icon
          name="check-circle"
          size={16}
          color={colors.onSecondaryContainer}
        />
        <AppText
          variant="labelLg"
          style={{ color: colors.onSecondaryContainer }}
        >
          {t("drawYouGuessedIt")}
        </AppText>
      </View>
    );
  }

  const hint =
    feedback === "close"
      ? t("drawVeryClose")
      : feedback === "wrong"
        ? t("drawWrong")
        : feedback === "slow"
          ? t("drawTooFast")
          : feedback === "limit"
            ? t("drawTooMany")
            : "";

  const submit = () => {
    const value = text.trim();

    if (!value) return;

    setText("");
    onGuess(value);
  };

  return (
    <View style={{ gap: 6 }}>
      <View
        style={{ flexDirection: "row", gap: spacing.sm, alignItems: "center" }}
      >
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={submit}
          placeholder={t("drawGuessPlaceholder")}
          placeholderTextColor={colors.onSurfaceVariant}
          returnKeyType="send"
          style={{
            flex: 1,
            minWidth: 0,
            fontFamily: fonts.body,
            fontSize: Platform.OS === "web" ? 16 : 14,
            textAlign: language === "ar" ? "right" : "left",
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: colors.outlineVariant,
            backgroundColor: colors.containerLow,
            color: colors.onSurface,
          }}
        />
        <Pressable
          accessibilityRole="button"
          onPress={submit}
          style={{
            paddingHorizontal: 14,
            paddingVertical: 8,
            backgroundColor: colors.primary,
            borderRadius: radius.md,
          }}
        >
          <AppText variant="labelLg" tone="onPrimary">
            {t("drawSend")}
          </AppText>
        </Pressable>
      </View>
      {/* The feedback has its own line under the field, and says what it has to
          say in its colour alone: the field keeps the border, the background and
          the placeholder it has with no feedback showing. */}
      {hint ? (
        <AppText
          variant="labelMd"
          style={{
            textAlign: language === "ar" ? "right" : "left",
            color:
              feedback === "close" ? colors.warning : colors.onSurfaceVariant,
          }}
        >
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

function Chip({
  icon,
  label,
  background,
  color,
}: {
  icon?: IconName;
  label: string;
  background: string;
  color: string;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: spacing.sm + 2,
        paddingVertical: 6,
        borderRadius: radius.full,
        backgroundColor: background,
      }}
    >
      {icon ? <Icon name={icon} size={14} color={color} /> : null}
      <AppText variant="labelMd" style={{ color }}>
        {label}
      </AppText>
    </View>
  );
}

function PickSheet({
  state,
  busy,
  pickSecondsLeft,
  onPick,
  onSwap,
  isDesktop,
}: DrawViewProps & { isDesktop: boolean }) {
  const { t, language } = useLanguage();
  const { colors } = useTheme();
  const candidates = state.candidates ?? [];

  const head = (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <Chip
        icon="edit"
        label={t("drawYourTurnChip")}
        background={withAlpha(colors.primaryContainer, 0.4)}
        color={colors.accentText}
      />
      <View style={{ flex: 1 }} />
      <Chip
        icon="schedule"
        label={clock(pickSecondsLeft)}
        background={colors.warningContainer}
        color={colors.onWarningContainer}
      />
    </View>
  );

  const intro = (
    <View style={{ gap: 2 }}>
      <AppText variant="headlineMd" align="center">
        {t("drawPickTitle")}
      </AppText>
      <AppText variant="bodyMd" tone="muted" align="center">
        {t("drawPickHint")}
      </AppText>
    </View>
  );

  const footer = (
    <View style={{ gap: spacing.sm }}>
      <Button
        label={t("drawSwap")}
        variant="secondary"
        icon="refresh"
        disabled={!state.can_swap || busy}
        onPress={onSwap}
      />
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
        }}
      >
        <Icon name="info-outline" size={14} tone="muted" />
        <AppText variant="labelMd" tone="muted" align="center">
          {t("drawAutoPickNote")}
        </AppText>
      </View>
    </View>
  );

  if (!isDesktop) {
    return (
      <View
        style={{
          width: "100%",
          backgroundColor: colors.containerLowest,
          borderRadius: radius.lg,
          borderWidth: 1,
          borderColor: colors.outlineVariant,
          padding: spacing.md,
          gap: spacing.md,
        }}
      >
        {head}
        {intro}
        <View style={{ gap: spacing.sm }}>
          {candidates.map((candidate, index) => (
            <Pressable
              key={candidate.normalized}
              onPress={() => onPick(index + 1)}
              disabled={busy}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.sm,
                padding: spacing.sm + 2,
                borderRadius: radius.md,
                backgroundColor: colors.containerLow,
                borderWidth: 1,
                borderColor: colors.outlineVariant,
              }}
            >
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 20,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: withAlpha(colors.primaryContainer, 0.45),
                }}
              >
                <Icon name="arrow-back" size={18} color={colors.accentText} />
              </View>
              <View style={{ flex: 1, alignItems: "flex-end", gap: 2 }}>
                <View
                  style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
                >
                  <AppText variant="labelMd" tone="muted">
                    {t("drawLetters", { count: letterCount(candidate.normalized) })}
                  </AppText>
                  <Chip
                    label={drawCategoryLabel(candidate.category, language)}
                    background={colors.secondaryContainer}
                    color={colors.onSecondaryContainer}
                  />
                </View>
                <AppText variant="headlineMd">{candidate.word}</AppText>
              </View>
            </Pressable>
          ))}
        </View>
        {footer}
      </View>
    );
  }

  return (
    <View
      style={{
        width: 560,
        alignSelf: "center",
        backgroundColor: colors.containerLowest,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        padding: spacing.md,
        gap: spacing.md,
      }}
    >
      {head}
      {intro}
      <View style={{ flexDirection: "row", gap: spacing.sm }}>
        {candidates.map((candidate, index) => (
          <Pressable
            key={candidate.normalized}
            onPress={() => onPick(index + 1)}
            disabled={busy}
            style={{
              flex: 1,
              padding: spacing.sm + 2,
              borderRadius: radius.md,
              backgroundColor: colors.containerLow,
              borderWidth: 1,
              borderColor: colors.outlineVariant,
              gap: spacing.sm,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Chip
                label={drawCategoryLabel(candidate.category, language)}
                background={colors.secondaryContainer}
                color={colors.onSecondaryContainer}
              />
              <View style={{ flex: 1 }} />
              <AppText variant="labelMd" tone="muted">
                {t("drawLetters", { count: letterCount(candidate.normalized) })}
              </AppText>
            </View>
            <AppText variant="headlineMd" align="center">
              {candidate.word}
            </AppText>
            <View
              style={{ height: 1, backgroundColor: colors.outlineVariant }}
            />
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 4,
              }}
            >
              <Icon name="arrow-back" size={14} tone="accent" />
              <AppText variant="labelMd" style={{ color: colors.accentText }}>
                {t("drawChooseWord")}
              </AppText>
            </View>
          </Pressable>
        ))}
      </View>
      {footer}
    </View>
  );
}

function WaitingSheet({
  name,
  isDesktop,
  pickSecondsLeft,
}: {
  name: string;
  isDesktop: boolean;
  pickSecondsLeft: number;
}) {
  const { t } = useLanguage();
  const { colors } = useTheme();

  return (
    <View
      style={{
        width: isDesktop ? 560 : "100%",
        alignSelf: "center",
        backgroundColor: colors.containerLowest,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderColor: colors.outlineVariant,
        padding: spacing.md,
        gap: spacing.md,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Chip
          icon="hourglass-bottom"
          label={t("drawReadyChip")}
          background={withAlpha(colors.secondaryContainer, 0.4)}
          color={colors.tertiary}
        />
        <View style={{ flex: 1 }} />
        <Chip
          icon="schedule"
          label={clock(pickSecondsLeft)}
          background={colors.warningContainer}
          color={colors.onWarningContainer}
        />
      </View>

      <View style={{ alignItems: "center", gap: spacing.sm }}>
        <View
          style={{
            width: 92,
            height: 92,
            borderRadius: 46,
            borderWidth: 2,
            borderColor: colors.accentText,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.containerLow,
          }}
        >
          <AppText variant="labelLg" numberOfLines={1}>
            {name}
          </AppText>
          <View
            style={{
              position: "absolute",
              bottom: 0,
              left: 4,
              width: 28,
              height: 28,
              borderRadius: 14,
              backgroundColor: colors.primary,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Icon name="edit" size={14} tone="onPrimary" />
          </View>
        </View>

        <AppText variant="titleLg" align="center">
          {t("drawWaitingTitle", { name })}
        </AppText>
        <AppText variant="bodyMd" tone="muted" align="center">
          {t("drawWaitingSub")}
        </AppText>

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: spacing.sm,
            alignSelf: "stretch",
            paddingVertical: spacing.sm,
            paddingHorizontal: spacing.md,
            borderRadius: radius.full,
            borderWidth: 1,
            borderStyle: "dashed",
            borderColor: colors.outlineVariant,
            backgroundColor: colors.containerLow,
          }}
        >
          <AppText variant="labelMd" tone="muted">
            {t("drawWaitingChoice")}
          </AppText>
          <View style={{ flexDirection: "row", gap: 4 }}>
            {[0, 1, 2].map((dot) => (
              <View
                key={dot}
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 3,
                  backgroundColor: colors.onSurfaceVariant,
                  opacity: 1 - dot * 0.28,
                }}
              />
            ))}
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Icon name="bolt" size={14} tone="muted" />
          <AppText variant="labelMd" tone="muted">
            {t("drawSpeedHint")}
          </AppText>
        </View>
      </View>
    </View>
  );
}

// The round is over and the match goes on: the word, and who draws next. It is a
// panel on the paper, not loose text on it, because the drawing is still there
// behind and the word has to win at a glance. Who guessed is in the guesses panel
// already, so the reveal names nobody and repeats no points.
function RoundReveal({
  state,
  desktop,
}: {
  state: DrawRoundState;
  desktop: boolean;
}) {
  const { t } = useLanguage();
  const next = state.next_drawer?.name;

  return (
    <View
      style={{
        alignItems: "center",
        alignSelf: "center",
        maxWidth: desktop ? 520 : "100%",
        paddingVertical: desktop ? spacing.lg : spacing.md,
        paddingHorizontal: desktop ? spacing.xl : spacing.md,
        borderRadius: radius.xl,
        borderWidth: 1,
        borderColor: REVEAL_PANEL_BORDER,
        backgroundColor: REVEAL_PANEL,
        shadowColor: "#000000",
        shadowOpacity: 0.45,
        shadowRadius: 24,
        shadowOffset: { width: 0, height: 12 },
        elevation: 8,
      }}
    >
      <AppText
        align="center"
        style={{
          fontFamily: fonts.label,
          fontSize: desktop ? 14 : 12,
          lineHeight: desktop ? 20 : 18,
          letterSpacing: 0.5,
          color: REVEAL_LABEL,
        }}
      >
        {t("drawTheWordWas")}
      </AppText>
      <AppText
        align="center"
        style={{
          marginTop: desktop ? spacing.sm : 2,
          fontFamily: fonts.display,
          fontSize: desktop ? 56 : 34,
          lineHeight: desktop ? 66 : 44,
          color: REVEAL_WORD,
        }}
      >
        {state.word ?? t("drawNoWord")}
      </AppText>
      <View
        style={{
          alignSelf: "stretch",
          height: 1,
          marginVertical: desktop ? spacing.md : spacing.sm,
          backgroundColor: REVEAL_RULE,
        }}
      />
      <AppText
        align="center"
        style={{
          fontFamily: fonts.label,
          fontSize: desktop ? 18 : 14,
          lineHeight: desktop ? 26 : 20,
          color: REVEAL_NEXT,
        }}
      >
        {next ? t("drawNextTurnName", { name: next }) : t("drawNextTurn")}
      </AppText>
    </View>
  );
}

// The end of a match: who won, and the whole table with the target beside it.
// There is no separate results screen for a draw match; the round screen is where
// the drawing ends, so it is where the match ends too.
function MatchResult({ state }: { state: DrawRoundState }) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const winner = state.standings[0];

  return (
    <Card style={{ gap: spacing.sm }}>
      <AppText variant="headlineMd" align="center">
        {winner ? t("drawMatchWon", { name: winner.name }) : t("drawMatchOver")}
      </AppText>
      <AppText variant="labelMd" tone="muted" align="center">
        {`${t("drawTarget")} ${state.win_target}`}
      </AppText>

      {state.standings.map((player, index) => (
        <View
          key={player.user_id}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.sm,
          }}
        >
          <AppText variant="labelMd" tone="muted">
            {index + 1}
          </AppText>
          <AppText variant="bodyMd" style={{ flexShrink: 1 }} numberOfLines={1}>
            {player.name}
          </AppText>
          <View style={{ flex: 1 }} />
          <AppText variant="labelMd" style={{ color: colors.accentText }}>
            {player.points}
          </AppText>
        </View>
      ))}

      <AppText variant="labelMd" tone="muted" align="center">
        {t("drawGoingToResults")}
      </AppText>
    </Card>
  );
}
