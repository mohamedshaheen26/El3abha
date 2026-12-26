import { useLocalSearchParams } from "expo-router";

import { drawFixture } from "@/features/draw/previewFixtures";
import { DrawView } from "@/features/draw/DrawView";
import { useIsDesktop } from "@/theme/breakpoints";
import { PAPER, type Stroke } from "@/features/draw/useDrawCanvas";
import { ThemeProvider } from "@/theme/ThemeProvider";

// A dev-only route that renders one state of the draw round from a fixture, so
// the screens can be looked at (and screenshotted) without a room, a socket or
// two phones. Never linked from the app.
function bicycle(desktop: boolean): Stroke[] {
  const [w, h, width] = desktop ? [760, 460, 6] : [520, 340, 3.3];
  const scale = (points: number[]) =>
    points.map((point, i) => (point * 1000) / (i % 2 ? h : w));
  const wheel = (cx: number, cy: number, r: number) =>
    Array.from({ length: 65 }, (_, i) => {
      const a = (i / 64) * Math.PI * 2;
      return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
    }).flat();
  const paths = desktop
    ? [
        wheel(240, 310, 68),
        wheel(510, 310, 68),
        [240, 310, 355, 310, 445, 200, 305, 200, 240, 310],
        [510, 310, 435, 165, 475, 155],
        [305, 200, 292, 165],
        [270, 165, 318, 165],
      ]
    : [
        wheel(165, 225, 48),
        wheel(355, 225, 48),
        [165, 225, 245, 225, 310, 145, 210, 145, 165, 225],
        [355, 225, 302, 120, 332, 112],
        [210, 145, 200, 120],
        [185, 120, 220, 120],
      ];
  return paths.map((points, k) => ({
    k,
    c: k < 4 ? "#171A21" : "#7A0026",
    w: width,
    p: scale(points),
  }));
}

export default function DrawPreviewScreen() {
  const params = useLocalSearchParams<{
    state?: string;
    theme?: string;
    feedback?: string;
  }>();
  const desktop = useIsDesktop();
  const state = drawFixture(
    typeof params.state === "string" ? params.state : "guesser",
  );
  const scheme = params.theme === "light" ? "light" : "dark";

  return (
    <ThemeProvider initialScheme={scheme}>
      <DrawView
        state={state}
        strokes={
          state.phase === "choosing" ? [] : bicycle(desktop)
        }
        bg={PAPER}
        canUndo={false}
        canRedo={false}
        remaining={54}
        pickSecondsLeft={9}
        feedback={
          typeof params.feedback === "string" ? params.feedback : ""
        }
        busy={false}
        tooManyPoints={false}
        canvasStatus="joined"
        avatarKeys={
          new Map([
            ["u-karim", "avatar-1"],
            ["u-nada", "avatar-2"],
            ["u-salma", "avatar-3"],
            ["u-youssef", "avatar-4"],
          ])
        }
        onPick={() => {}}
        onSwap={() => {}}
        onGuess={() => {}}
        onClear={() => {}}
        onFill={() => {}}
        onUndo={() => {}}
        onRedo={() => {}}
        onBeginStroke={() => {}}
        onExtendStroke={() => {}}
        onEndStroke={() => {}}
        onRequestLeave={() => {}}
      />
    </ThemeProvider>
  );
}
