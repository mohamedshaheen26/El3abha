import { supabase } from "@/lib/supabase";
import type { GameType, RoomStatus } from "@/types/room";

export type ProfileStats = {
  matches: number;
  rounds: number;
  points: number;
  // Null when the answer rows of a round are not all readable, so a win count
  // is never invented from a partial picture.
  wins: number | null;
};

export type RecentMatch = {
  id: string;
  code: string;
  gameType: GameType;
  status: RoomStatus;
  createdAt: string;
  // The points this player scored in that match, from the match's stored
  // totals (match_scores.sql). Null until the match has totals.
  score?: number | null;
  // Where the player finished in that match, and how many rounds it lasted.
  // Both are null when the match has no stored totals.
  rank?: number | null;
  rounds?: number | null;
  finishedSessionId?: string;
};

type AnswerRow = { round_id: string; user_id: string; score: number | null };

async function getPlayedRoomIds(userId: string) {
  const { data, error } = await supabase
    .from("room_players")
    .select("room_id")
    .eq("user_id", userId);

  if (error) throw error;

  return [...new Set((data ?? []).map((row) => row.room_id as string))];
}

// Of those rooms, the ones that actually started a match. A room the player
// opened or joined but that never reached a round is a lobby, not a match, so
// it is left out of the list and the counter. A failed read returns null and
// the caller falls back to every room rather than hiding real matches.
async function getSessionRoomIds(roomIds: string[]): Promise<string[] | null> {
  if (roomIds.length === 0) return [];

  const { data, error } = await supabase
    .from("game_sessions")
    .select("room_id")
    .in("room_id", roomIds);

  if (error) return null;

  return [...new Set((data ?? []).map((row) => row.room_id as string))];
}

// Everything the profile cards show, read from the tables the game already
// writes. Nothing here writes to the database.
export async function getProfileStats(userId: string): Promise<ProfileStats> {
  const roomIds = await getPlayedRoomIds(userId);
  const playedRoomIds = (await getSessionRoomIds(roomIds)) ?? roomIds;

  const { data: answers, error: answersError } = await supabase
    .from("player_answers")
    .select("round_id, user_id, score")
    .eq("user_id", userId);

  if (answersError) throw answersError;

  const mine = (answers ?? []) as AnswerRow[];
  const roundIds = [...new Set(mine.map((row) => row.round_id))];
  const points = mine.reduce((total, row) => total + (row.score ?? 0), 0);

  return {
    matches: playedRoomIds.length,
    rounds: roundIds.length,
    points,
    wins: await countWins(userId, roundIds),
  };
}

// A round is a win when the player's score is the highest in it. The check is
// skipped when the round's other answers cannot be read, which is what a
// row-level security rule would do to this query.
async function countWins(userId: string, roundIds: string[]): Promise<number | null> {
  if (roundIds.length === 0) return 0;

  const { data, error } = await supabase
    .from("player_answers")
    .select("round_id, user_id, score")
    .in("round_id", roundIds.slice(0, 100));

  if (error) return null;

  const byRound = new Map<string, AnswerRow[]>();

  ((data ?? []) as AnswerRow[]).forEach((row) => {
    byRound.set(row.round_id, [...(byRound.get(row.round_id) ?? []), row]);
  });

  let wins = 0;

  byRound.forEach((rows) => {
    // Only one player visible means the other answers were filtered out.
    if (rows.length < 2) return;

    const best = Math.max(...rows.map((row) => row.score ?? 0));
    const mine = rows.find((row) => row.user_id === userId);

    if (mine && (mine.score ?? 0) >= best) wins += 1;
  });

  return wins;
}

export async function getRecentMatches(
  userId: string,
  limit = 5,
): Promise<RecentMatch[]> {
  const roomIds = await getPlayedRoomIds(userId);

  if (roomIds.length === 0) return [];

  // Only rooms that reached a session are matches; the rest are lobbies.
  const playedRoomIds = (await getSessionRoomIds(roomIds)) ?? roomIds;

  if (playedRoomIds.length === 0) return [];

  const { data, error } = await supabase
    .from("rooms")
    .select("id, code, game_type, status, created_at, rounds_per_match")
    .in("id", playedRoomIds)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) throw error;

  const rooms = data ?? [];

  // The match totals live on the session, so one extra read gives every row its
  // score, the place the player finished in, and the match's last session.
  // Without match_scores.sql the column is missing and every score stays null,
  // which the list already handles.
  const scoreByRoom = new Map<string, number>();
  const rankByRoom = new Map<string, number>();
  const roundsByRoom = new Map<string, number>();
  const lastSessionByRoom = new Map<string, string>();
  const finishedSessionByRoom = new Map<string, string>();

  try {
    const { data: sessions, error: sessionsError } = await supabase
      .from("game_sessions")
      .select("id, room_id, player_totals, started_at, status, settings")
      .in("room_id", roomIds)
      .order("started_at", { ascending: true });

    if (sessionsError) throw sessionsError;

    (sessions ?? []).forEach((session) => {
      const totals = (session.player_totals ?? {}) as Record<string, number>;
      const score = totals[userId];
      const roomId = String(session.room_id);
      if (session.status === "finished" || session.settings?.match_over) {
        finishedSessionByRoom.set(roomId, String(session.id));
      } else {
        finishedSessionByRoom.delete(roomId);
      }

      // Later sessions overwrite earlier ones, so the row shows the last match
      // played in that room.
      if (typeof score === "number") {
        // Everyone with more points finished above this player, so the place is
        // one past them. Ties share a place, as they do in the results table.
        const ahead = Object.entries(totals).filter(
          ([other, points]) => other !== userId && typeof points === "number" && points > score,
        ).length;

        scoreByRoom.set(roomId, score);

        // A player who finished on zero is not given a place, the same rule the
        // round results use (rankLabel in src/lib/results.ts), so a match nobody
        // scored in does not read as a first place for everyone.
        if (score > 0) rankByRoom.set(roomId, ahead + 1);
        else rankByRoom.delete(roomId);
        if (session.id) lastSessionByRoom.set(roomId, session.id as string);
      }
    });

    // How many rounds that last match actually played.
    const sessionIds = [...lastSessionByRoom.values()];

    if (sessionIds.length > 0) {
      const endedRoundsByRoom = new Map<string, number>();
      const { data: rounds, error: roundsError } = await supabase
        .from("game_rounds")
        .select("session_id, ended_at, votes_closed_at")
        .in("session_id", sessionIds);

      if (roundsError) throw roundsError;

      const roomBySession = new Map(
        [...lastSessionByRoom.entries()].map(([roomId, sessionId]) => [sessionId, roomId]),
      );

      (rounds ?? []).forEach((round) => {
        const roomId = roomBySession.get(round.session_id as string);

        if (roomId) {
          roundsByRoom.set(roomId, (roundsByRoom.get(roomId) ?? 0) + 1);
          if (round.ended_at && round.votes_closed_at) endedRoundsByRoom.set(roomId, (endedRoundsByRoom.get(roomId) ?? 0) + 1);
        }
      });

      for (const room of rooms) {
        const cap = Number(room.rounds_per_match ?? 0);
        const sid = lastSessionByRoom.get(room.id);
        if (room.game_type === "bus_complete" && sid && cap > 0 && (endedRoundsByRoom.get(room.id) ?? 0) >= cap) {
          finishedSessionByRoom.set(room.id, sid);
        }
      }
    }
  } catch (err) {
    console.warn("Could not read the match totals:", err);
  }

  return rooms.map((room) => ({
    id: room.id as string,
    code: room.code as string,
    gameType: room.game_type as GameType,
    status: room.status as RoomStatus,
    createdAt: room.created_at as string,
    score: scoreByRoom.get(room.id as string) ?? null,
    rank: rankByRoom.get(room.id as string) ?? null,
    rounds: roundsByRoom.get(room.id as string) ?? null,
    finishedSessionId: finishedSessionByRoom.get(room.id as string),
  }));
}
