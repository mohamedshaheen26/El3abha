import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";

import { openChannel } from "@/lib/realtime";
import { pushCanvas, readCanvas } from "@/services/drawGuess";

// The drawing surface's other half: the strokes.
//
// Live strokes go over Realtime broadcast, never through the database: a stroke
// is worth nothing five seconds after it is drawn, and a table row per stroke
// costs the same message budget as a broadcast plus a write. The database only
// holds the snapshot the drawer pushes every few seconds, which is what a player
// who reconnects rebuilds from.
//
// The budget this is written to, measured on this project: 10 messages a second
// from the drawer, about 213 bytes each, is roughly 43 events a second in a room
// of six against the Free plan's 100. Two drawing rooms fit, three do not.

// The paper the drawing sits on. Clearing puts it back to white; filling the
// background makes it the colour that was picked, and the eraser then paints
// that same colour.
export const PAPER = "#FFFFFF";

// A shape is the two corners the drawer dragged between; a freehand stroke is
// the whole trail. Both travel as the same record, so a shape needs no second
// message type and every player already knows how to hold one.
export type ShapeKind = "line" | "rect" | "ellipse" | "triangle";

export type Stroke = {
  k: number;
  c: string;
  w: number;
  p: number[];
  t?: ShapeKind;
};

// What the canvas is worth coming back to: the strokes and the paper under them.
type Snapshot = { strokes: Stroke[]; bg: string };

type Payload = {
  type: "chunk" | "end" | "clear" | "remove" | "restore";
  k?: number;
  n?: number;
  c?: string;
  w?: number;
  t?: ShapeKind;
  through?: number;
  bg?: string;
  p?: number[];
  strokes?: Stroke[];
};

const CHUNK_POINTS = 60;
const SEND_INTERVAL_MS = 100;
const SNAPSHOT_INTERVAL_MS = 3000;
const SNAPSHOT_POLL_MS = 5000;
const MAX_POINTS = 4000;
// How far back the drawer can step. The design caps its history at forty.
const MAX_UNDO = 40;

function pointsOf(stroke: Stroke) {
  return Math.floor(stroke.p.length / 2);
}

function totalPoints(strokes: Stroke[]) {
  return strokes.reduce((sum, stroke) => sum + pointsOf(stroke), 0);
}

// Two copies of the same drawing: the snapshot from the database and what arrived
// live. The longer copy of a stroke wins, so a poll can never erase a stroke the
// broadcast already finished, and a stroke the drawer finished while the poll was
// in flight is not lost either.
function mergeStrokes(fromServer: Stroke[], fromLive: Stroke[]): Stroke[] {
  const byKey = new Map<number, Stroke>();

  fromServer.forEach((stroke) => byKey.set(stroke.k, stroke));

  fromLive.forEach((stroke) => {
    const existing = byKey.get(stroke.k);

    if (!existing || stroke.p.length >= existing.p.length) byKey.set(stroke.k, stroke);
  });

  return [...byKey.values()].sort((a, b) => a.k - b.k);
}

function asStrokes(value: unknown): Stroke[] {
  if (!Array.isArray(value)) return [];

  return value.filter((item): item is Stroke => {
    const stroke = item as Stroke;

    return (
      typeof stroke?.k === "number" &&
      Array.isArray(stroke?.p) &&
      typeof stroke?.c === "string" &&
      typeof stroke?.w === "number"
    );
  });
}

// The snapshot carries the paper as one entry of its own, next to the strokes:
// the colour to paint it with and the sequence number every older stroke is
// filtered by. A reader that finds no such entry is looking at a drawing made
// before the toolbar had a background, which is white paper.
function latestPaper(ops: unknown[]): { k: number; bg: string } | null {
  let paper: { k: number; bg: string } | null = null;

  ops.forEach((op) => {
    const entry = op as { k?: unknown; bg?: unknown; p?: unknown };

    if (typeof entry?.bg !== "string" || Array.isArray(entry.p)) return;
    if (typeof entry.k !== "number") return;
    if (paper && entry.k <= paper.k) return;

    paper = { k: entry.k, bg: entry.bg };
  });

  return paper;
}

export function useDrawCanvas({
  roundId,
  isDrawer,
  canDraw,
}: {
  roundId: string;
  isDrawer: boolean;
  canDraw: boolean;
}) {
  const [status, setStatus] = useState<"connecting" | "joined" | "error">("connecting");
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [tooManyPoints, setTooManyPoints] = useState(false);
  const [bg, setBg] = useState(PAPER);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const serverRef = useRef<Stroke[]>([]);
  const liveRef = useRef<Stroke[]>([]);
  const pendingRef = useRef<number[]>([]);
  const strokeRef = useRef<{ k: number; c: string; w: number; n: number; t?: ShapeKind } | null>(null);
  const nextStrokeRef = useRef(1);
  const endedRef = useRef<Set<number>>(new Set());
  const removedRef = useRef<Set<number>>(new Set());
  // The last background reset: its sequence number is the point every older
  // stroke was wiped at, and its colour is the paper. One record, because a
  // fill and a clear are the same act with a different colour.
  const paperRef = useRef<{ k: number; bg: string }>({ k: -1, bg: PAPER });
  const pointCountRef = useRef(0);
  const canDrawRef = useRef(canDraw);
  const undoRef = useRef<Snapshot[]>([]);
  const redoRef = useRef<Snapshot[]>([]);

  canDrawRef.current = canDraw;

  const publish = useCallback(() => {
    setStrokes(mergeStrokes(serverRef.current, liveRef.current));
  }, []);

  const send = useCallback((payload: Payload) => {
    const channel = channelRef.current;

    if (!channel) return;

    void channel.send({ type: "broadcast", event: "stroke", payload });
  }, []);

  const syncHistory = useCallback(() => {
    setCanUndo(undoRef.current.length > 0);
    setCanRedo(redoRef.current.length > 0);
  }, []);

  const snapshot = useCallback(
    (): Snapshot => ({
      strokes: mergeStrokes(serverRef.current, liveRef.current),
      bg: paperRef.current.bg,
    }),
    [],
  );

  // Called before every change the drawer makes, so one press of undo puts back
  // exactly what was there a moment ago.
  const record = useCallback(() => {
    undoRef.current.push(snapshot());

    if (undoRef.current.length > MAX_UNDO) undoRef.current.shift();

    redoRef.current = [];
    syncHistory();
  }, [snapshot, syncHistory]);

  // A step back or forward replaces the whole drawing rather than replaying the
  // edit that was undone: an undo can bring back a wiped canvas, and there is no
  // single stroke message that says that. The step is rare and one message.
  const apply = useCallback(
    (next: Snapshot) => {
      const kept = new Set(next.strokes.map((stroke) => stroke.k));
      const known = new Set<number>();

      serverRef.current.forEach(({ k }) => known.add(k));
      liveRef.current.forEach(({ k }) => known.add(k));
      removedRef.current.forEach((k) => known.add(k));

      const removed = new Set<number>();

      known.forEach((k) => {
        if (!kept.has(k)) removed.add(k);
      });

      removedRef.current = removed;

      const lowest = next.strokes.length
        ? Math.min(...next.strokes.map(({ k }) => k))
        : nextStrokeRef.current - 1;

      paperRef.current = { k: lowest - 1, bg: next.bg };
      serverRef.current = next.strokes;
      liveRef.current = next.strokes;
      setBg(next.bg);
      pointCountRef.current = totalPoints(next.strokes);
      setTooManyPoints(false);
      publish();
      send({
        type: "restore",
        through: paperRef.current.k,
        bg: next.bg,
        strokes: next.strokes,
      });
      void pushCanvas(roundId, [
        ...next.strokes,
        { k: paperRef.current.k, bg: next.bg },
      ]).catch(() => {});
    },
    [publish, roundId, send],
  );

  const undo = useCallback(() => {
    if (!canDrawRef.current) return;

    const previous = undoRef.current.pop();

    if (!previous) return;

    redoRef.current.push(snapshot());
    apply(previous);
    syncHistory();
  }, [apply, snapshot, syncHistory]);

  const redo = useCallback(() => {
    if (!canDrawRef.current) return;

    const next = redoRef.current.pop();

    if (!next) return;

    undoRef.current.push(snapshot());
    apply(next);
    syncHistory();
  }, [apply, snapshot, syncHistory]);

  // Every player subscribes to the same round topic for broadcasts.
  useEffect(() => {
    serverRef.current = [];
    liveRef.current = [];
    endedRef.current = new Set();
    removedRef.current = new Set();
    paperRef.current = { k: -1, bg: PAPER };
    pointCountRef.current = 0;
    undoRef.current = [];
    redoRef.current = [];
    setStatus("connecting");
    setBg(PAPER);
    setCanUndo(false);
    setCanRedo(false);
    nextStrokeRef.current = Date.now();
    setStrokes([]);

    const close = openChannel(`draw-${roundId}`, (channel) => {
      channelRef.current = channel;

      return channel
        .on("broadcast", { event: "stroke" }, ({ payload }) => {
          const data = payload as Payload;

          if (data.type === "clear") {
            const through = typeof data.through === "number"
              ? data.through
              : nextStrokeRef.current - 1;
            const paper = typeof data.bg === "string" ? data.bg : PAPER;

            liveRef.current = [];
            serverRef.current = [];
            paperRef.current = {
              k: Math.max(through, paperRef.current.k),
              bg: paper,
            };
            pointCountRef.current = 0;
            setBg(paperRef.current.bg);
            publish();
            return;
          }

          // A step back or forward: the drawer's whole canvas, replacing ours.
          if (data.type === "restore" && Array.isArray(data.strokes)) {
            const restored = asStrokes(data.strokes);
            const kept = new Set(restored.map(({ k }) => k));
            const known = new Set<number>();

            serverRef.current.forEach(({ k }) => known.add(k));
            liveRef.current.forEach(({ k }) => known.add(k));
            removedRef.current.forEach((k) => known.add(k));

            const removed = new Set<number>();

            known.forEach((k) => {
              if (!kept.has(k)) removed.add(k);
            });

            removedRef.current = removed;
            paperRef.current = {
              k: typeof data.through === "number" ? data.through : -1,
              bg: typeof data.bg === "string" ? data.bg : PAPER,
            };
            serverRef.current = restored;
            liveRef.current = restored;
            pointCountRef.current = totalPoints(restored);
            setBg(paperRef.current.bg);
            publish();
            return;
          }

          if (data.type === "remove" && typeof data.k === "number") {
            removedRef.current.add(data.k);
            liveRef.current = liveRef.current.filter((stroke) => stroke.k !== data.k);
            serverRef.current = serverRef.current.filter((stroke) => stroke.k !== data.k);
            publish();
            return;
          }

          if (data.type === "end" && typeof data.k === "number") {
            endedRef.current.add(data.k);
            return;
          }

          if (data.type !== "chunk" || typeof data.k !== "number" || !Array.isArray(data.p)) return;

          // A late chunk for a stroke that already ended, or a duplicate, is
          // dropped: the snapshot poll repairs anything genuinely missing.
          if (endedRef.current.has(data.k) || removedRef.current.has(data.k) || data.k <= paperRef.current.k) return;

          const index = liveRef.current.findIndex((stroke) => stroke.k === data.k);

          if (index === -1) {
            liveRef.current = [
              ...liveRef.current,
              { k: data.k, c: data.c ?? "#111", w: data.w ?? 4, p: [...data.p], t: data.t },
            ];
          } else {
            const next = [...liveRef.current];

            next[index] = { ...next[index], p: [...next[index].p, ...data.p] };
            liveRef.current = next;
          }

          publish();
        });
    }, {
      sharedTopic: true,
      onStatus(next) {
        if (next === "SUBSCRIBED") setStatus("joined");
        else if (next === "CHANNEL_ERROR" || next === "TIMED_OUT") setStatus("error");
      },
    });

    return () => {
      channelRef.current = null;
      close();
    };
  }, [roundId, publish]);

  // The snapshot: read on mount, then on a slow poll, which is what repairs a
  // stroke missed while the socket was down.
  useEffect(() => {
    let cancelled = false;

    const load = () => {
      void readCanvas(roundId)
        .then((ops) => {
          if (cancelled) return;

          const paper = latestPaper(ops);

          if (paper && paper.k >= paperRef.current.k) {
            paperRef.current = paper;
            setBg(paper.bg);
          }

          const through = paperRef.current.k;

          serverRef.current = asStrokes(ops).filter(({ k }) => k > through && !removedRef.current.has(k));
          pointCountRef.current = totalPoints(mergeStrokes(serverRef.current, liveRef.current));
          publish();
        })
        .catch(() => {
          // A snapshot that cannot be read is not an error the player needs: the
          // live strokes still arrive.
        });
    };

    load();

    const timer = setInterval(load, SNAPSHOT_POLL_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [roundId, publish]);

  // The drawer's flush: everything drawn since the last tick, one message.
  useEffect(() => {
    if (!isDrawer) return;

    const timer = setInterval(() => {
      const stroke = strokeRef.current;
      const pending = pendingRef.current;

      if (!stroke || pending.length < 2) return;

      const take = Math.min(CHUNK_POINTS, Math.floor(pending.length / 2)) * 2;
      const chunk = pending.splice(0, take);

      send({ type: "chunk", k: stroke.k, n: stroke.n, c: stroke.c, w: stroke.w, t: stroke.t, p: chunk });
      stroke.n += 1;
    }, SEND_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [isDrawer, send]);

  // The snapshot the drawer keeps in the database, every three seconds. Replacing
  // rather than appending, so it cannot drift from what is on his screen.
  useEffect(() => {
    if (!isDrawer) return;

    const push = () => {
      const ops = mergeStrokes(serverRef.current, liveRef.current);

      if (ops.length === 0 && paperRef.current.k < 0) return;

      void pushCanvas(roundId, [...ops, { k: paperRef.current.k, bg: paperRef.current.bg }])
        .then((result) => setTooManyPoints(result.reason === "too_many_points"))
        .catch(() => {});
    };

    const timer = setInterval(push, SNAPSHOT_INTERVAL_MS);

    return () => {
      clearInterval(timer);
      push();
    };
  }, [isDrawer, roundId]);

  const beginStroke = useCallback(
    (x: number, y: number, color: string, width: number, kind?: ShapeKind) => {
      if (!canDrawRef.current) return;
      if (pointCountRef.current > MAX_POINTS) {
        setTooManyPoints(true);
        return;
      }

      record();

      const k = nextStrokeRef.current++;

      strokeRef.current = { k, c: color, w: width, n: 0, t: kind };

      if (kind) {
        // A shape is the two corners and nothing else: the preview stays on the
        // drawer's screen and one message carries the finished shape.
        pendingRef.current = [];
        liveRef.current = [...liveRef.current, { k, c: color, w: width, p: [x, y, x, y], t: kind }];
      } else {
        pendingRef.current = [x, y];
        liveRef.current = [...liveRef.current, { k, c: color, w: width, p: [x, y] }];
      }

      publish();
    },
    [publish, record],
  );

  const extendStroke = useCallback(
    (x: number, y: number) => {
      const stroke = strokeRef.current;

      if (!stroke || !canDrawRef.current) return;

      const index = liveRef.current.findIndex((item) => item.k === stroke.k);

      if (index === -1) return;

      const next = [...liveRef.current];

      if (stroke.t) {
        // Dragging a shape moves its far corner; the near one never moves.
        const [x0, y0] = next[index].p;

        next[index] = { ...next[index], p: [x0, y0, x, y] };
      } else {
        pendingRef.current.push(x, y);
        pointCountRef.current += 1;
        next[index] = { ...next[index], p: [...next[index].p, x, y] };
      }

      liveRef.current = next;
      publish();
    },
    [publish],
  );

  const endStroke = useCallback(() => {
    const stroke = strokeRef.current;

    if (!stroke) return;

    const pending = pendingRef.current;

    if (stroke.t) {
      const drawn = liveRef.current.find((item) => item.k === stroke.k);

      if (drawn) send({ type: "chunk", k: stroke.k, n: stroke.n, c: stroke.c, w: stroke.w, t: stroke.t, p: drawn.p });
    } else if (pending.length >= 2) {
      send({ type: "chunk", k: stroke.k, n: stroke.n, c: stroke.c, w: stroke.w, p: pending });
    }

    pendingRef.current = [];
    send({ type: "end", k: stroke.k });
    strokeRef.current = null;
  }, [send]);

  // A fill and a clear are the same act: the paper becomes one colour and
  // everything drawn before it goes with it.
  const resetPaper = useCallback(
    (color: string) => {
      if (!canDrawRef.current) return;

      record();

      const through = nextStrokeRef.current - 1;

      liveRef.current = [];
      serverRef.current = [];
      pendingRef.current = [];
      pointCountRef.current = 0;
      paperRef.current = { k: through, bg: color };
      setBg(color);
      setTooManyPoints(false);
      publish();
      send({ type: "clear", through, bg: color });
      void pushCanvas(roundId, [{ k: through, bg: color }]).catch(() => {});
    },
    [publish, record, roundId, send],
  );

  const clear = useCallback(() => resetPaper(PAPER), [resetPaper]);
  const fill = useCallback((color: string) => resetPaper(color), [resetPaper]);

  return useMemo(
    () => ({
      status,
      strokes,
      bg,
      tooManyPoints,
      canUndo,
      canRedo,
      beginStroke,
      extendStroke,
      endStroke,
      clear,
      fill,
      undo,
      redo,
    }),
    [
      status,
      strokes,
      bg,
      tooManyPoints,
      canUndo,
      canRedo,
      beginStroke,
      extendStroke,
      endStroke,
      clear,
      fill,
      undo,
      redo,
    ],
  );
}
