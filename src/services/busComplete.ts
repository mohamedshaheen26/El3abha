import { BUS_CATEGORIES } from "@/constants/busCategories";
import { isBusLanguage, type BusLanguage } from "@/constants/letters";
import {
  builtInCategories,
  categoriesFromPayload,
  roomCategories,
} from "@/lib/categories";
import { pickUnusedLetter, roundLanguage } from "@/lib/letters";
import { avatarKeysFor } from "@/lib/playerAvatars";
import { isRoundEndMode } from "@/lib/roundEndMode";
import { supabase } from "@/lib/supabase";
import type {
  BusAnswers,
  BusPlayerResult,
  BusRound,
  BusRoundContext,
  DoubtfulAnswer,
  RoomCategory,
  RoundVoteStatus,
} from "@/types/bus";
import type { RoundEndMode } from "@/types/room";
import { openChannel } from "@/lib/realtime";

export function getRandomLetter(language: BusLanguage = "ar"): string {
  return pickUnusedLetter([], undefined, Math.random, language);
}

// The active game session of a room, or null when there is none.
async function getActiveBusSessionId(roomId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("game_sessions")
    .select("id")
    .eq("room_id", roomId)
    .eq("status", "active")
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;

  return data?.id ?? null;
}

// Letters already played in this session, oldest first.
async function getUsedLetters(sessionId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("game_rounds")
    .select("payload, round_number")
    .eq("session_id", sessionId)
    .order("round_number", { ascending: true });

  if (error) throw error;

  return (data ?? [])
    .map((round) => (round.payload as { letter?: string } | null)?.letter)
    .filter((letter): letter is string => typeof letter === "string" && letter !== "");
}

// The letter for the next round of a session: one that has not been played in
// it yet, so a round never repeats a letter of an earlier round.
async function pickLetterForSession(
  sessionId: string,
  language: BusLanguage,
): Promise<string> {
  const used = await getUsedLetters(sessionId);

  return pickUnusedLetter(used, used[used.length - 1], Math.random, language);
}

// The language this room plays in. The host picks it in the room, so the round
// is played in it whoever starts the round and whatever language their app is
// set to. The column arrives with room_language.sql; until it is run, and for a
// room that never chose, the round is Arabic.
async function getRoomLanguage(roomId: string): Promise<BusLanguage> {
  try {
    const { data, error } = await supabase
      .from("rooms")
      .select("language")
      .eq("id", roomId)
      .single();

    if (error) throw error;

    const value = (data as { language?: unknown } | null)?.language;

    return isBusLanguage(value) ? value : "ar";
  } catch (err) {
    console.warn("Could not read the room language:", err);

    return "ar";
  }
}

// The categories this room plays with: the built-in ones it picked plus the
// host's own. Each column is asked for on its own so a database that has not run
// one of the migrations still returns the rest instead of nothing.
async function getRoomCategories(
  roomId: string,
  language: BusLanguage,
): Promise<RoomCategory[]> {
  const read = async (columns: string) => {
    const { data, error } = await supabase
      .from("rooms")
      .select(columns)
      .eq("id", roomId)
      .single();

    if (error) throw error;

    return data as {
      round_categories?: unknown;
      custom_categories?: unknown;
    } | null;
  };

  try {
    const room = await read("round_categories, custom_categories");

    return roomCategories(room?.round_categories, room?.custom_categories, language);
  } catch {
    // No custom_categories column yet: fall back to the picked built-in ones.
    try {
      const room = await read("round_categories");

      return roomCategories(room?.round_categories, [], language);
    } catch (err) {
      console.warn("Could not read the room categories:", err);

      return builtInCategories(language);
    }
  }
}

async function getRoomIdForSession(sessionId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("game_sessions")
    .select("room_id")
    .eq("id", sessionId)
    .single();

  if (error) throw error;

  return data?.room_id ?? null;
}

// The categories a round was played with, taken from the round itself.
export async function getBusRoundCategories(
  roundId: string,
): Promise<RoomCategory[]> {
  const { data, error } = await supabase
    .from("game_rounds")
    .select("payload")
    .eq("id", roundId)
    .single();

  if (error) throw error;

  const payload = data?.payload as { categories?: unknown; letter?: string } | null;

  return categoriesFromPayload(payload?.categories, roundLanguage(payload?.letter ?? ""));
}

export async function startBusRound(
  sessionId: string,
  letter?: string,
): Promise<string> {
  const roomId = await getRoomIdForSession(sessionId).catch(() => null);
  const language = roomId ? await getRoomLanguage(roomId) : "ar";

  const chosen = letter ?? (await pickLetterForSession(sessionId, language));
  const categories = roomId
    ? await getRoomCategories(roomId, language)
    : builtInCategories(language);

  const { data, error } = await supabase.rpc("start_bus_round", {
    p_session_id: sessionId,
    p_letter: chosen,
    p_categories: categories.map((category) => ({
      id: category.id,
      label: category.label,
    })),
  });

  if (error) throw error;

  if (!data) {
    throw new Error("Round was not created");
  }

  return data;
}

export async function startNextBusRound(roomId: string): Promise<string> {
  const language = await getRoomLanguage(roomId);
  // The database function takes the letter from the client, so the letter is
  // picked here from the rounds this session already played, out of the letters
  // of the language the round is played in.
  let chosen = getRandomLetter(language);

  try {
    const sessionId = await getActiveBusSessionId(roomId);

    if (sessionId) {
      chosen = await pickLetterForSession(sessionId, language);
    }
  } catch (err) {
    // A failed lookup should not block the round: fall back to a random letter.
    console.warn("Could not read the used letters:", err);
  }

  const categories = await getRoomCategories(roomId, language);

  const { data, error } = await supabase.rpc("start_next_bus_round", {
    p_room_id: roomId,
    p_letter: chosen,
    p_categories: categories.map((category) => ({
      id: category.id,
      label: category.label,
    })),
  });

  if (error) throw error;

  if (!data) {
    throw new Error("Next round was not created");
  }

  return data;
}

export async function getBusRound(roundId: string): Promise<BusRound> {
  const { data, error } = await supabase
    .from("game_rounds")
    .select("*")
    .eq("id", roundId)
    .single();

  if (error) throw error;

  const round = data as BusRound;

  // round_number is stored off by one for the first round of a session, so show
  // the round's real position inside the session instead of the stored value.
  const { data: sessionRounds } = await supabase
    .from("game_rounds")
    .select("id")
    .eq("session_id", round.session_id)
    .order("started_at", { ascending: true });

  const position = (sessionRounds ?? []).findIndex((item) => item.id === round.id);

  return {
    ...round,
    round_position: position >= 0 ? position + 1 : round.round_number,
  };
}

// How the room decided a round ends. Falls back to "both" (the old behaviour)
// when the room predates the setting or the column is not there yet.
export async function getRoundEndMode(roundId: string): Promise<RoundEndMode> {
  try {
    const { data: round, error: roundError } = await supabase
      .from("game_rounds")
      .select("session_id")
      .eq("id", roundId)
      .single();

    if (roundError) throw roundError;

    const { data: session, error: sessionError } = await supabase
      .from("game_sessions")
      .select("room_id")
      .eq("id", round.session_id)
      .single();

    if (sessionError) throw sessionError;

    const { data: room, error: roomError } = await supabase
      .from("rooms")
      .select("round_end_mode")
      .eq("id", session.room_id)
      .single();

    if (roomError) throw roomError;

    return isRoundEndMode(room?.round_end_mode) ? room.round_end_mode : "both";
  } catch (err) {
    console.warn("Could not read the round end mode:", err);

    return "both";
  }
}

export async function submitBusAnswers(
  roundId: string,
  answers: BusAnswers,
): Promise<void> {
  const { data: userData, error: userError } = await supabase.auth.getUser();

  if (userError) throw userError;

  if (!userData.user) {
    throw new Error("Authentication required");
  }

  const { data, error } = await supabase
    .from("player_answers")
    .upsert(
      {
        round_id: roundId,
        user_id: userData.user.id,
        answer_payload: answers,
        submitted_at: new Date().toISOString(),
      },
      {
        onConflict: "round_id,user_id",
      },
    )
    .select();

  if (error) {
    console.error("Save answers error:", error);
    throw error;
  }
}

// Whether the round is already over. The database refuses a player's answers
// once a round has ended - the other player pressed the bus, or his clock ran
// out - so the screen asks this before it treats a refused save as a lost
// answer. A round that cannot be read is not reported as over: the caller keeps
// the real error it already has.
export async function isBusRoundOver(roundId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("game_rounds")
    .select("ended_at")
    .eq("id", roundId)
    .maybeSingle();

  if (error) throw error;

  return Boolean(data?.ended_at);
}

export async function finishBusRound(roundId: string): Promise<void> {
  const { error } = await supabase.rpc("finish_bus_round", {
    p_round_id: roundId,
  });

  if (error) throw error;
}

// The player's own "خلصت". The server stamps the time, once: a second call
// keeps the first time, so nobody can improve his place by tapping again.
export async function finishMyRound(roundId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc("finish_my_round", {
    p_round_id: roundId,
  });

  if (error) throw error;

  return (data as string | null) ?? null;
}

// When this player finished the round, or null when he has not. A database that
// has not run round_finish_time.sql has no column to read, and that is not an
// error here: the round simply has no finish times, as it did before.
export async function getMyFinish(roundId: string): Promise<string | null> {
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData?.user?.id;

  if (!userId) return null;

  const { data, error } = await supabase
    .from("player_answers")
    .select("finished_at")
    .eq("round_id", roundId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) return null;

  return (data as { finished_at?: string | null } | null)?.finished_at ?? null;
}

export function subscribeToBusRound(roundId: string, onChange: () => void) {
  return openChannel(`bus-round-${roundId}`, (channel) =>
    channel.on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "game_rounds",
        filter: `id=eq.${roundId}`,
      },
      onChange,
    ),
  );
}

// Where a player who is in this room belongs right now. The room row only says
// the match is on: it stays 'playing' between the rounds, and it does not change
// when the host starts the next one. The round does, so the round is what is
// read. One that is still being played, or one that has ended while its vote is
// still open, is where the player has to be. A round that ended with its vote
// closed is finished, and the lobby is where its players wait for the next one.
export type RoomLiveTarget = {
  roundId: string;
  ended: boolean;
  voteOpen: boolean;
};

export async function getRoomLiveTarget(
  roomId: string,
): Promise<RoomLiveTarget | null> {
  const sessionId = await getActiveBusSessionId(roomId);

  if (!sessionId) return null;

  const { data, error } = await supabase
    .from("game_rounds")
    .select("id, ended_at")
    .eq("session_id", sessionId)
    .order("round_number", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;

  const round = data as { id: string; ended_at: string | null } | null;

  if (!round) return null;

  if (!round.ended_at) {
    return { roundId: round.id, ended: false, voteOpen: false };
  }

  // A round whose words nobody doubted, or a database that has not run
  // answer_votes.sql, has no vote to go back to: the player belongs in the lobby.
  let voteOpen = false;

  try {
    const status = await getRoundVoteStatus(round.id);

    voteOpen = !status.closed && status.doubtful > 0;
  } catch {
    voteOpen = false;
  }

  return { roundId: round.id, ended: true, voteOpen };
}

export async function getBusRoundResults(
  roundId: string,
): Promise<BusPlayerResult[]> {
  const { data: round, error: roundError } = await supabase
    .from("game_rounds")
    .select("id, session_id, ended_at, payload, started_at")
    .eq("id", roundId)
    .single();

  if (roundError) throw roundError;

  if (!round.ended_at) {
    throw new Error("الجولة لم تنتهِ بعد");
  }

  const { data: session, error: sessionError } = await supabase
    .from("game_sessions")
    .select("room_id")
    .eq("id", round.session_id)
    .single();

  if (sessionError) throw sessionError;

  const { data: answers, error: answersError } = await supabase
    .from("player_answers")
    .select("user_id, answer_payload, score, category_scores")
    .eq("round_id", roundId);

  if (answersError) throw answersError;

  // The finish times are read on their own: the column only exists once
  // round_finish_time.sql has run, and the results must still open without it.
  const finishByUser = new Map<string, string>();

  const { data: finishes, error: finishesError } = await supabase
    .from("player_answers")
    .select("user_id, finished_at")
    .eq("round_id", roundId);

  if (!finishesError) {
    (finishes ?? []).forEach((row) => {
      const at = (row as { finished_at?: string | null }).finished_at;

      if (at) finishByUser.set(row.user_id as string, at);
    });
  }

  const startedAt = new Date(round.started_at as string).getTime();
  // A player who never tapped used the round to its end, so the end is his time.
  const roundEnd = round.ended_at
    ? new Date(round.ended_at as string).getTime()
    : Date.now();

  const { data: players, error: playersError } = await supabase
    .from("room_players")
    .select("user_id, display_name")
    .eq("room_id", session.room_id);

  if (playersError) throw playersError;

  const answersMap = new Map(
    (answers ?? []).map((answer) => [answer.user_id, answer]),
  );

  // Start from the room roster, not from the answers: player_answers only holds
  // players who sent something, so building the results from it made a player
  // who wrote nothing vanish from the ranking entirely.
  const roster: { userId: string; displayName: string }[] = (players ?? []).map(
    (player) => ({
      userId: player.user_id,
      displayName: player.display_name || "لاعب",
    }),
  );

  const rosterIds = new Set(roster.map((player) => player.userId));

  // An answer left by someone who is no longer in the room still counts, so a
  // score is never lost.
  (answers ?? []).forEach((answer) => {
    if (!rosterIds.has(answer.user_id)) {
      roster.push({ userId: answer.user_id, displayName: "لاعب" });
    }
  });

  const avatars = await avatarKeysFor(roster.map((player) => player.userId));

  return roster
    .map((player) => {
      const answer = answersMap.get(player.userId);

      const finishedAt = finishByUser.get(player.userId) ?? null;
      const finishedMs = finishedAt ? new Date(finishedAt).getTime() : roundEnd;

      return {
        userId: player.userId,
        displayName: player.displayName,
        avatarKey: avatars.get(player.userId) ?? null,
        answers: (answer?.answer_payload as Record<string, string>) ?? {},
        score: answer?.score ?? 0,
        categoryScores:
          (answer?.category_scores as Record<string, number>) ?? {},
        finishedAt,
        elapsedMs: Math.max(0, finishedMs - startedAt),
      };
    })
    // Points first, then whoever finished the round sooner.
    .sort((a, b) => b.score - a.score || (a.elapsedMs ?? 0) - (b.elapsedMs ?? 0));
}

export async function getBusRoundContext(
  roundId: string,
): Promise<BusRoundContext> {
  const { data: userData, error: userError } = await supabase.auth.getUser();

  if (userError) throw userError;
  if (!userData.user) throw new Error("Authentication required");

  const { data: round, error: roundError } = await supabase
    .from("game_rounds")
    .select("session_id")
    .eq("id", roundId)
    .single();

  if (roundError) throw roundError;

  const { data: session, error: sessionError } = await supabase
    .from("game_sessions")
    .select("room_id")
    .eq("id", round.session_id)
    .single();

  if (sessionError) throw sessionError;

  const { data: room, error: roomError } = await supabase
    .from("rooms")
    .select("id, host_id")
    .eq("id", session.room_id)
    .single();

  if (roomError) throw roomError;

  return {
    sessionId: round.session_id,
    roomId: room.id,
    hostId: room.host_id,
    currentUserId: userData.user.id,
  };
}

export async function leaveRoom(roomId: string): Promise<void> {
  const { error } = await supabase.rpc("leave_room", {
    p_room_id: roomId,
  });

  if (error) throw error;
}

// The words the dictionary does not know, which the players vote on. A database
// without supabase/answer_votes.sql answers with an error; the caller treats
// that as "nothing to vote on", so the results still open.
type DoubtfulRow = {
  answer_id: string;
  user_id: string;
  category: string;
  answer: string;
  word: string;
  display_name: string | null;
  yes_votes: number | null;
  no_votes: number | null;
  my_vote: boolean | null;
  is_mine: boolean | null;
};

export async function getDoubtfulAnswers(
  roundId: string,
): Promise<DoubtfulAnswer[]> {
  const { data, error } = await supabase.rpc("round_doubtful_answers", {
    p_round_id: roundId,
  });

  if (error) throw error;

  return ((data ?? []) as DoubtfulRow[]).map((row) => ({
    answerId: row.answer_id,
    userId: row.user_id,
    category: row.category,
    answer: row.answer,
    displayName: row.display_name || "لاعب",
    yesVotes: row.yes_votes ?? 0,
    noVotes: row.no_votes ?? 0,
    myVote: row.my_vote ?? null,
    isMine: Boolean(row.is_mine),
  }));
}

export async function getRoundVoteStatus(
  roundId: string,
): Promise<RoundVoteStatus> {
  const { data, error } = await supabase.rpc("round_vote_status", {
    p_round_id: roundId,
  });

  if (error) throw error;

  const status = (data ?? {}) as Partial<RoundVoteStatus>;

  return {
    closed: Boolean(status.closed),
    doubtful: status.doubtful ?? 0,
    pendingPlayers: status.pendingPlayers ?? 0,
    myPending: status.myPending ?? 0,
    canClose: Boolean(status.canClose),
  };
}

// One vote. The server refuses the writer of the answer and a round whose vote
// has closed, and closes the vote by itself once everyone has voted.
export async function castAnswerVote(
  roundId: string,
  answerId: string,
  category: string,
  vote: boolean,
): Promise<RoundVoteStatus> {
  const { data, error } = await supabase.rpc("cast_vote", {
    p_round_id: roundId,
    p_answer_id: answerId,
    p_category: category,
    p_vote: vote,
  });

  if (error) throw error;

  const status = (data ?? {}) as Partial<RoundVoteStatus>;

  return {
    closed: Boolean(status.closed),
    doubtful: status.doubtful ?? 0,
    pendingPlayers: status.pendingPlayers ?? 0,
    myPending: status.myPending ?? 0,
    canClose: Boolean(status.canClose),
  };
}

// The host closing the vote early, for a player who has left the screen.
export async function closeRoundVotes(roundId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("resolve_round_votes", {
    p_round_id: roundId,
    p_force: true,
  });

  if (error) throw error;

  return Boolean(data);
}

// Asking the server to settle the vote, without the host's early close: it
// closes the vote when nobody is left to vote on anything, and does nothing
// while someone still is. A screen that missed the end of a vote - the phone was
// asleep, or the vote was closed while it was not listening - uses this instead
// of guessing, because the rule stays on the server.
export async function settleRoundVotes(roundId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc("resolve_round_votes", {
    p_round_id: roundId,
    p_force: false,
  });

  if (error) throw error;

  return Boolean(data);
}

export function subscribeToRoundVotes(
  roundId: string,
  onChange: () => void,
) {
  return openChannel(`round-votes-${roundId}`, (channel) =>
    channel
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "answer_votes",
          filter: `round_id=eq.${roundId}`,
        },
        onChange,
      )
      // The round itself, so the screen leaves the vote the moment it closes.
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "game_rounds",
          filter: `id=eq.${roundId}`,
        },
        onChange,
      ),
  );
}
