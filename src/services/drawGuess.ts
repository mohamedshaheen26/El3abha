import { supabase } from "@/lib/supabase";

// Everything the ارسم وخمن round screen needs from the database, and the shapes
// it comes back in. supabase/draw_guess.sql owns all of it; nothing here decides
// a rule, it only asks.

export type DrawPhase = "choosing" | "drawing" | "ended";

export type DrawCandidate = {
  word: string;
  normalized: string;
  category: string;
};

export type DrawGuessRow = {
  user_id: string;
  name: string;
  result: "correct" | "wrong";
  // Null for a correct guess while the round is still open: the text would be
  // the answer.
  text: string | null;
  close: boolean;
  points: number;
  at: string;
};

export type DrawStanding = {
  user_id: string;
  name: string;
  points: number;
};

// A player who guessed the word, with what that guess paid him. A round can have
// several, in the order they guessed it.
export type DrawWinner = {
  user_id: string;
  name: string;
  points: number;
};

export type DrawConstants = {
  // What the first, second and third correct guess in a round is worth; everyone
  // after the third gets guesser_points_after.
  guesser_rank_points: number[];
  guesser_points_after: number;
  // The drawer: drawer_points_first for the first correct guess in his round,
  // drawer_points_extra for each player after that.
  drawer_points_first: number;
  drawer_points_extra: number;
  candidates: number;
  swaps: number;
  pick_seconds: number;
  guess_min_interval_ms: number;
  guesses_per_round: number;
  canvas_max_points: number;
  canvas_max_bytes: number;
};

export type DrawRoundState = {
  round_id: string;
  phase: DrawPhase;
  is_drawer: boolean;
  drawer: { user_id: string; name: string | null };
  // The two words, only for the drawer, only before the pick.
  candidates: DrawCandidate[] | null;
  word: string | null;
  category: string | null;
  // Letters only: the space in a two-word word is not counted.
  letter_count: number | null;
  // The letters in each word, in order, so the mask can show the break between
  // the words instead of a dot for the space. Null until the drawer has picked.
  word_groups: number[] | null;
  duration_seconds: number;
  ends_at: string | null;
  pick_deadline: string | null;
  ended_reason: string | null;
  guesses: DrawGuessRow[];
  my_result: "correct" | "wrong" | null;
  my_match_points: number;
  // The first of `winners`, for anything that reads a single one.
  winner: DrawWinner | null;
  // Everyone who guessed the word this round, best paid first. Empty until the
  // round is over, like `word`.
  winners: DrawWinner[];
  // Who draws next, worked out by the server with start_draw_round's own rule,
  // so the ended screen can name him before the next round exists. Null while
  // the round is open, when the match is over, and on a database that has not
  // run supabase/draw_next_drawer.sql yet (the screen falls back to the
  // generic line).
  next_drawer?: { user_id: string; name: string | null } | null;
  win_target: number;
  match_over: boolean;
  standings: DrawStanding[];
  leader_points: number;
  can_swap: boolean;
  points: DrawConstants;
};

export type DrawGuessResult =
  | { result: "correct"; points: number }
  | { result: "close" | "wrong" | "invalid" | "slow" | "limit" | "closed" | "already" | "waiting" };

// The whole screen in one call. It is also what triggers the server's auto-pick
// when the drawer let his twelve seconds run out, so every screen polling it is
// what keeps the room moving.
export async function getDrawRoundState(roundId: string): Promise<DrawRoundState> {
  const { data, error } = await supabase.rpc("draw_round_state", { p_round_id: roundId });

  if (error) throw error;
  if (!data) throw new Error("The round state came back empty");

  return data as DrawRoundState;
}

export async function startDrawRound(roomId: string): Promise<string> {
  const { data, error } = await supabase.rpc("start_draw_round", { p_room_id: roomId });

  if (error) throw error;
  if (!data) throw new Error("Round was not created");

  return data as string;
}

export async function chooseDrawWord(roundId: string, index: number): Promise<string> {
  const { data, error } = await supabase.rpc("choose_draw_word", {
    p_round_id: roundId,
    p_index: index,
  });

  if (error) throw error;

  return (data as string | null) ?? "";
}

export async function swapDrawWords(roundId: string): Promise<DrawCandidate[]> {
  const { data, error } = await supabase.rpc("swap_draw_words", { p_round_id: roundId });

  if (error) throw error;

  return (data ?? []) as DrawCandidate[];
}

export async function submitDrawGuess(roundId: string, text: string): Promise<DrawGuessResult> {
  const { data, error } = await supabase.rpc("submit_draw_guess", {
    p_round_id: roundId,
    p_text: text,
  });

  if (error) throw error;

  return (data ?? { result: "wrong" }) as DrawGuessResult;
}

export async function pushCanvas(
  roundId: string,
  ops: unknown,
): Promise<{ saved: boolean; reason?: string; points?: number }> {
  const { data, error } = await supabase.rpc("push_canvas", { p_round_id: roundId, p_ops: ops });

  if (error) throw error;

  return (data ?? { saved: false }) as { saved: boolean; reason?: string; points?: number };
}

// The snapshot a player who reconnects rebuilds the drawing from. Read directly:
// the table is readable by everyone in the room.
export async function readCanvas(roundId: string): Promise<unknown[]> {
  const { data, error } = await supabase
    .from("draw_canvas")
    .select("ops")
    .eq("round_id", roundId)
    .maybeSingle();

  if (error) throw error;

  const ops = (data as { ops?: unknown } | null)?.ops;

  return Array.isArray(ops) ? ops : [];
}

// The room's draw settings, owned by the same migration.
export async function setRoomDrawWinTarget(roomId: string, points: number): Promise<void> {
  const { error } = await supabase.rpc("set_room_draw_win_target", {
    p_room_id: roomId,
    p_points: points,
  });

  if (error) throw error;
}

export async function setRoomDrawRoundSeconds(roomId: string, seconds: number): Promise<void> {
  const { error } = await supabase.rpc("set_room_draw_round_seconds", {
    p_room_id: roomId,
    p_seconds: seconds,
  });

  if (error) throw error;
}

export type DrawCategoryOption = { category: string; words: number };

export async function drawWordCounts(): Promise<DrawCategoryOption[]> {
  const { data, error } = await supabase.rpc("draw_word_counts");

  if (error) throw error;

  return ((data ?? []) as DrawCategoryOption[]).map((row) => ({
    category: row.category,
    words: Number(row.words),
  }));
}

export async function setRoomDrawCategories(roomId: string, categories: string[]): Promise<void> {
  const { error } = await supabase.rpc("set_room_draw_categories", {
    p_room_id: roomId,
    p_categories: categories,
  });

  if (error) throw error;
}

// The room a round belongs to, and who hosts it. The round screen needs both: one
// for the closed-room watch, one to know whether this player may end the drawing.
export async function getDrawRoundContext(
  roundId: string,
): Promise<{ roomId: string; hostId: string; sessionId: string }> {
  const { data: round, error: roundError } = await supabase
    .from("game_rounds")
    .select("session_id")
    .eq("id", roundId)
    .single();

  if (roundError) throw roundError;

  const { data: session, error: sessionError } = await supabase
    .from("game_sessions")
    .select("room_id")
    .eq("id", (round as { session_id: string }).session_id)
    .single();

  if (sessionError) throw sessionError;

  const { data: room, error: roomError } = await supabase
    .from("rooms")
    .select("id, host_id")
    .eq("id", (session as { room_id: string }).room_id)
    .single();

  if (roomError) throw roomError;

  return {
    roomId: (room as { id: string }).id,
    hostId: (room as { host_id: string }).host_id,
    sessionId: (round as { session_id: string }).session_id,
  };
}

// The next drawing, started without anybody pressing anything. Any player in the
// room may ask, and asking twice returns the same round: whoever gets there first
// creates it, everybody else is handed the round that already exists.
export async function advanceDrawRound(roomId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc("advance_draw_round", { p_room_id: roomId });

  if (error) throw error;

  return (data as string | null) ?? null;
}

// Where a player who is in a draw room belongs right now: the round being
// played, or the lobby when the last one is done.
export async function getDrawLiveRound(roomId: string): Promise<{
  roundId: string;
  ended: boolean;
  matchOver: boolean;
} | null> {
  const { data: session, error: sessionError } = await supabase
    .from("game_sessions")
    .select("id")
    .eq("room_id", roomId)
    .eq("status", "active")
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (sessionError) throw sessionError;
  if (!session) return null;

  const { data: round, error: roundError } = await supabase
    .from("game_rounds")
    .select("id, ended_at")
    .eq("session_id", session.id)
    .order("round_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (roundError) throw roundError;

  const row = round as { id: string; ended_at: string | null } | null;

  if (!row) return null;

  if (!row.ended_at) {
    return { roundId: row.id, ended: false, matchOver: false };
  }

  // A finished round is either waiting for its results or the match is over.
  const state = await getDrawRoundState(row.id).catch(() => null);

  return { roundId: row.id, ended: true, matchOver: Boolean(state?.match_over) };
}
