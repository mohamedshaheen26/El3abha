import { normalizeRoomCode } from "@/lib/roomCode";
import { defaultAvatarKey } from "@/lib/avatar";
import { avatarKeysFor } from "@/lib/playerAvatars";
import { openChannel } from "@/lib/realtime";
import { supabase } from "@/lib/supabase";
import type { BusLanguage } from "@/constants/letters";
import type { RoomCategory } from "@/types/bus";
import type {
  CreateRoomResult,
  GameType,
  Room,
  RoomPlayer,
  RoundEndMode,
  RoomCategoryId,
} from "@/types/room";

// Create a new room. The design's create-room screen names the room and lets the
// host pick the code; both are optional so an older database keeps working.
export async function createRoom(
  gameType: GameType,
  maxPlayers = 8,
  options: { name?: string; code?: string } = {},
): Promise<CreateRoomResult> {
  const base = { p_game_type: gameType, p_max_players: maxPlayers };

  let { data, error } = await supabase.rpc("create_room", {
    ...base,
    p_name: options.name ?? null,
    p_code: options.code ?? null,
  });

  // Before supabase/room_name_and_code.sql is applied the function only takes
  // the game and the player limit, and PostgREST says so. The room is still
  // created; it just gets the server's own code and no name.
  if (error && isMissingRoomParams(error)) {
    ({ data, error } = await supabase.rpc("create_room", base));
  }

  if (error) throw error;

  const result = Array.isArray(data) ? data[0] : data;

  if (!result?.room_id || !result?.room_code) {
    throw new Error("Invalid response from create_room");
  }

  return {
    roomId: result.room_id,
    roomCode: result.room_code,
  };
}

// PostgREST answers "Could not find the function ... in the schema cache" when
// the arguments do not match the deployed function.
function isMissingRoomParams(error: { code?: string; message?: string }) {
  return (
    error.code === "PGRST202" ||
    /could not find the function/i.test(error.message ?? "")
  );
}

// Join an existing room using its code. Codes are written as "JMA482"; a code
// handed out earlier with a dash in it still normalises to the same six
// characters before the lookup.
export async function joinRoom(code: string): Promise<string> {
  const normalizedCode = normalizeRoomCode(code);

  if (!/^[A-Z0-9]{6}$/.test(normalizedCode)) {
    throw new Error("Invalid room code");
  }

  const { data, error } = await supabase.rpc("join_room", {
    p_code: normalizedCode,
  });

  if (error) throw error;

  if (!data) {
    throw new Error("Room was not returned");
  }

  return data;
}

// Get room details
export async function getRoom(roomId: string): Promise<{
  room: Room;
  players: RoomPlayer[];
}> {
  const [roomResult, playersResult] = await Promise.all([
    supabase.from("rooms").select("*").eq("id", roomId).single(),

    supabase
      .from("room_players")
      .select("*")
      .eq("room_id", roomId)
      .order("joined_at", { ascending: true }),
  ]);

  if (roomResult.error) throw roomResult.error;
  if (playersResult.error) throw playersResult.error;

  return {
    room: roomResult.data as Room,
    players: await withAvatars(playersResult.data as RoomPlayer[]),
  };
}

// Every player's chosen avatar lives on their profile, so the room's list reads
// it from there. An account with no choice yet gets the avatar its id always
// gives it, so a row never falls back to the empty silhouette.
async function withAvatars(players: RoomPlayer[]): Promise<RoomPlayer[]> {
  const avatars = await avatarKeysFor(players.map((player) => player.user_id));

  return players.map((player) => ({
    ...player,
    avatar_key: avatars.get(player.user_id) ?? defaultAvatarKey(player.user_id),
  }));
}

// Choose how a round ends. The host sets it once, right after creating the room.
export async function setRoomRoundEndMode(
  roomId: string,
  mode: RoundEndMode,
): Promise<void> {
  const { error } = await supabase.rpc("set_room_round_end_mode", {
    p_room_id: roomId,
    p_mode: mode,
  });

  if (error) throw error;
}

// Choose the categories a round uses. The host sets them right after creating
// the room, and the room needs at least one.
export async function setRoomRoundCategories(
  roomId: string,
  categoryIds: RoomCategoryId[],
): Promise<void> {
  const { error } = await supabase.rpc("set_room_round_categories", {
    p_room_id: roomId,
    p_categories: categoryIds,
  });

  if (error) throw error;
}

// The language the room plays in. The host picks it in the room, and
// room_language.sql owns the column it writes.
export async function setRoomLanguage(
  roomId: string,
  language: BusLanguage,
): Promise<void> {
  const { error } = await supabase.rpc("set_room_language", {
    p_room_id: roomId,
    p_language: language,
  });

  if (error) throw error;
}

// How long a round lasts in this room. The room_round_duration.sql migration
// owns the column and the trigger that writes it into every new round.
export async function setRoomRoundDuration(
  roomId: string,
  seconds: number,
): Promise<void> {
  const { error } = await supabase.rpc("set_room_round_duration", {
    p_room_id: roomId,
    p_seconds: seconds,
  });

  if (error) throw error;
}

// How many rounds a match lasts. The room_rounds_per_match.sql migration owns
// the column; 0 means no limit.
export async function setRoomRoundsPerMatch(
  roomId: string,
  rounds: number,
): Promise<void> {
  const { error } = await supabase.rpc("set_room_rounds_per_match", {
    p_room_id: roomId,
    p_rounds: rounds,
  });

  if (error) throw error;
}

// The host ends the room for everyone. close_room.sql owns the function; it
// stamps closed_at so every player's app can send them home.
export async function closeRoom(roomId: string): Promise<void> {
  const { error } = await supabase.rpc("close_room", { p_room_id: roomId });

  if (error) throw error;
}

// How many rounds this match is meant to last. 0 means no limit.
export async function getRoundsPerMatch(roomId: string): Promise<number> {
  const { data, error } = await supabase
    .from("rooms")
    .select("rounds_per_match")
    .eq("id", roomId)
    .single();

  if (error) throw error;

  return Number((data as { rounds_per_match?: number | null }).rounds_per_match ?? 0);
}

// The round the session is on right now.
export async function getSessionRoundNumber(sessionId: string): Promise<number> {
  const { data, error } = await supabase
    .from("game_sessions")
    .select("current_round")
    .eq("id", sessionId)
    .single();

  if (error) throw error;

  return Number((data as { current_round?: number | null }).current_round ?? 1);
}

// The categories the host typed himself, from room_custom_categories.sql.
export async function setRoomCustomCategories(
  roomId: string,
  categories: RoomCategory[],
): Promise<void> {
  const { error } = await supabase.rpc("set_room_custom_categories", {
    p_room_id: roomId,
    p_categories: categories.map((category) => ({
      id: category.id,
      label: category.label,
    })),
  });

  if (error) throw error;
}

// Set current player's ready state
export async function setRoomReady(
  roomId: string,
  isReady: boolean,
): Promise<void> {
  const { error } = await supabase.rpc("set_room_ready", {
    p_room_id: roomId,
    p_is_ready: isReady,
  });

  if (error) throw error;
}

// Start game (host only)
export async function startRoom(roomId: string): Promise<string> {
  const { data, error } = await supabase.rpc("start_room", {
    p_room_id: roomId,
  });

  if (error) throw error;

  if (!data) {
    throw new Error("Game session was not created");
  }

  return data;
}

// Listen for room and player changes
export function subscribeToRoom(roomId: string, onChange: () => void) {
  return openChannel(`room-${roomId}`, (channel) =>
    channel
    // Room changes
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "rooms",
        filter: `id=eq.${roomId}`,
      },
      () => onChange(),
    )

    // Player INSERT and UPDATE
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "room_players",
        filter: `room_id=eq.${roomId}`,
      },
      () => onChange(),
    )
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "room_players",
        filter: `room_id=eq.${roomId}`,
      },
      () => onChange(),
    )

    // Player DELETE - no filter supported
    .on(
      "postgres_changes",
      {
        event: "DELETE",
        schema: "public",
        table: "room_players",
      },
      (payload) => {
        onChange();
      },
    )

    // Game sessions
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "game_sessions",
        filter: `room_id=eq.${roomId}`,
      },
      () => onChange(),
    )

    // game_rounds does not contain room_id
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "game_rounds",
      },
      () => onChange(),
    )

  );
}

export async function kickRoomPlayer(
  roomId: string,
  targetUserId: string,
): Promise<void> {
  const { error } = await supabase.rpc("kick_room_player", {
    p_room_id: roomId,
    p_target_user_id: targetUserId,
  });

  if (error) throw error;
}

// The host hands the room over. rooms.host_id and the roster's is_host move
// together inside the function, so every screen reads the same host on its next
// load; only the current host may call it, which the function checks itself.
export async function transferRoomHost(
  roomId: string,
  targetUserId: string,
): Promise<void> {
  const { error } = await supabase.rpc("transfer_room_host", {
    p_room_id: roomId,
    p_target_user_id: targetUserId,
  });

  if (error) throw error;
}

export async function isRoomMember(
  roomId: string,
  userId: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("room_players")
    .select("id")
    .eq("room_id", roomId)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) throw error;

  return !!data;
}
