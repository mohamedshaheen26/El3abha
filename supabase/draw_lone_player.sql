-- ارسم وخمن: a room with one player in it does not play.
--
-- Run this once in the Supabase SQL editor, after supabase/draw_next_drawer.sql.
-- Safe to run again: every statement is create-or-replace, and the one schema
-- change drops the old check before it adds the new one.
--
-- The bug he hit: everybody left the room while a round was running, one player
-- stayed behind, and he went on playing on his own. The round stayed open, the
-- room stayed 'playing', and when the drawer was the one who left, the player
-- left behind sat on the reveal asking for a next drawing that could never be
-- created ("At least 2 players are required", retried every two seconds).
--
-- Nothing ended a drawing match except the win target, and leave_room() only
-- ever dealt with the host: it hands the room to the next player, or cancels the
-- room when nobody is left. A room that drops to one player therefore stayed in
-- a match that needs two, and the five-second sweep kept ticking a round nobody
-- could finish.
--
-- What this file adds:
--   1) abandon_lone_draw_room(): the one place that knows a drawing match cannot
--      go on. It ends the round that is open with the reason 'players_left',
--      marks the session match_over so nothing starts another round in it, and
--      puts the room back to 'waiting' - the lobby, with its code on screen,
--      where the host can start a new match the moment somebody joins.
--   2) leave_room() calls it on the way out, so the player left behind is moved
--      the moment the other one leaves.
--   3) tick_draw_rounds() calls it too, every five seconds, so a room whose
--      clients stopped polling - or a player removed from the roster by a kick -
--      cannot keep a dead round alive.
--
-- The two-player round, the automatic next drawing and the timeout are
-- untouched: all three need two players, and the new checks only fire below two.

-- ---------------------------------------------------------------------------
-- 1) 'players_left' is a reason a round can end
-- ---------------------------------------------------------------------------
-- The column has carried a check since draw_guess.sql. The constraint is found
-- by what it checks rather than by name, so this file does not depend on how the
-- first version happened to name it, and running it twice replaces its own
-- constraint instead of stacking a second one.
do $do$
declare
  v_name text;
begin
  for v_name in
    select con.conname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace nsp on nsp.oid = rel.relnamespace
    where nsp.nspname = 'public'
      and rel.relname = 'draw_rounds'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%ended_reason%'
  loop
    execute format('alter table public.draw_rounds drop constraint %I', v_name);
  end loop;
end
$do$;

alter table public.draw_rounds
  add constraint draw_rounds_ended_reason_check
  check (ended_reason in ('guessed', 'drawer_ended', 'host_ended', 'timeout', 'players_left'));

-- ---------------------------------------------------------------------------
-- 2) The rule, in one place
-- ---------------------------------------------------------------------------
-- Called by leave_room() and by the sweep, and by nothing the app can reach:
-- a player must not be able to abandon somebody else's match. It returns true
-- only when it actually stopped a match, so its callers can be read as a
-- question ("did this leave the room unplayable?").
create or replace function public.abandon_lone_draw_room(p_room_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_room public.rooms%rowtype;
  v_session_id uuid;
  v_players int;
  v_open_round uuid;
begin
  select * into v_room from public.rooms r where r.id = p_room_id for update;

  if not found then
    return false;
  end if;

  -- Only a drawing room that is actually in a match. A lobby with one player is
  -- a lobby, not a match to end.
  if v_room.game_type <> 'draw_guess' or v_room.status <> 'playing' then
    return false;
  end if;

  select count(*) into v_players
  from public.room_players rp
  where rp.room_id = p_room_id;

  if v_players >= 2 then
    return false;
  end if;

  select gs.id into v_session_id
  from public.game_sessions gs
  where gs.room_id = p_room_id and gs.status = 'active'
  order by gs.started_at desc
  limit 1;

  if v_session_id is not null then
    -- The round that is open, if there is one. Between two rounds there is
    -- nothing to end, and the match still has to stop.
    select gr.id into v_open_round
    from public.game_rounds gr
    where gr.session_id = v_session_id
      and gr.ended_at is null
    order by gr.round_number desc
    limit 1;

    if v_open_round is not null then
      -- The reason first, so the trigger that fires on ended_at below sees a
      -- finished round rather than overwriting it with 'timeout'.
      update public.draw_rounds
      set ended_reason = coalesce(ended_reason, 'players_left')
      where round_id = v_open_round;

      update public.game_rounds
      set ended_at = now()
      where id = v_open_round
        and ended_at is null;
    end if;

    -- The match is over: the same flag the win target sets, so every screen and
    -- every sweep treats this session as finished. Nothing starts another round
    -- in it, and the next match is a new session, from zero.
    update public.game_sessions
    set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('match_over', true)
    where id = v_session_id;
  end if;

  -- Back to the lobby: the room code is on that screen, and the host's start
  -- button is there for when a second player joins.
  update public.rooms
  set status = 'waiting',
      started_at = null
  where id = p_room_id
    and status = 'playing';

  update public.room_players
  set is_ready = false
  where room_id = p_room_id;

  return true;
end;
$function$;

revoke execute on function public.abandon_lone_draw_room(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3) Leaving a room is what usually drops it to one player
-- ---------------------------------------------------------------------------
-- The function is unchanged except for the last block: the host handover, the
-- membership check and the cancel-when-empty path are exactly as they were.
CREATE OR REPLACE FUNCTION public.leave_room(
    p_room_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_user_id uuid := auth.uid();
    v_room public.rooms%ROWTYPE;
    v_next_host_id uuid;
BEGIN
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    -- Lock room to prevent concurrent host changes
    SELECT r.*
    INTO v_room
    FROM public.rooms r
    WHERE r.id = p_room_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Room not found';
    END IF;

    -- Verify membership
    IF NOT EXISTS (
        SELECT 1
        FROM public.room_players rp
        WHERE rp.room_id = p_room_id
          AND rp.user_id = v_user_id
    ) THEN
        RAISE EXCEPTION 'You are not a member of this room';
    END IF;

    -- Remove current player
    DELETE FROM public.room_players
    WHERE room_id = p_room_id
      AND user_id = v_user_id;

    -- If the leaving player is the host
    IF v_room.host_id = v_user_id THEN

        -- Select oldest remaining player
        SELECT rp.user_id
        INTO v_next_host_id
        FROM public.room_players rp
        WHERE rp.room_id = p_room_id
        ORDER BY rp.joined_at ASC, rp.id ASC
        LIMIT 1;

        IF v_next_host_id IS NOT NULL THEN

            UPDATE public.rooms
            SET host_id = v_next_host_id
            WHERE id = p_room_id;

            UPDATE public.room_players
            SET
                is_host = (user_id = v_next_host_id),
                is_ready = false
            WHERE room_id = p_room_id;

        ELSE
            -- No players remain
            UPDATE public.rooms
            SET
                status = 'cancelled',
                finished_at = now()
            WHERE id = p_room_id;

            UPDATE public.game_sessions
            SET
                status = 'cancelled',
                finished_at = now()
            WHERE room_id = p_room_id
              AND status = 'active';
        END IF;
    END IF;

    -- A drawing match needs two players. When this leave drops the room below
    -- that, the open round ends here instead of running on for a player who is
    -- alone, and the room goes back to its lobby. A room with nobody left was
    -- cancelled above, and this then does nothing.
    IF v_room.game_type = 'draw_guess' AND v_room.status = 'playing' THEN
        PERFORM public.abandon_lone_draw_room(p_room_id);
    END IF;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 4) The sweep, for a room whose clients are not watching
-- ---------------------------------------------------------------------------
-- Same function as supabase/draw_departed_drawer.sql, with the player count
-- checked before anything else: a room with one player is abandoned, not
-- advanced. That also covers a player removed by a kick, which never goes
-- through leave_room().
create or replace function public.tick_draw_rounds()
returns void
language plpgsql
security definer
set search_path = ''
set lock_timeout = '500ms'
as $function$
declare
  v_room public.rooms%rowtype;
  v_round record;
  v_session record;
begin
  for v_room in
    select * from public.rooms r
    where r.status = 'playing' and r.game_type = 'draw_guess'
    for update skip locked
  loop
    begin
      -- One player cannot draw for anybody and nobody can guess for him.
      if (select count(*) from public.room_players rp where rp.room_id = v_room.id) < 2 then
        perform public.abandon_lone_draw_room(v_room.id);
        continue;
      end if;

      select gs.id, gs.settings into v_session
      from public.game_sessions gs
      where gs.room_id = v_room.id and gs.status = 'active'
      order by gs.started_at desc limit 1;
      if not found or coalesce((v_session.settings ->> 'match_over')::boolean, false) then
        continue;
      end if;

      select gr.id, gr.started_at, gr.ended_at, gr.payload, dr.chosen_at, dr.drawer_id into v_round
      from public.game_rounds gr
      join public.draw_rounds dr on dr.round_id = gr.id
      where gr.session_id = v_session.id
      order by gr.round_number desc limit 1;
      if not found then
        continue;
      end if;

      if v_round.ended_at is not null then
        if v_round.ended_at <= clock_timestamp() - interval '3 seconds' then
          perform public.draw_create_round(v_room.id);
        end if;
      elsif not exists (
        select 1 from public.room_players rp
        where rp.room_id = v_room.id and rp.user_id = v_round.drawer_id
      ) and (select count(*) from public.room_players rp where rp.room_id = v_room.id) >= 2 then
        -- A departed drawer cannot finish drawing. If nobody chose, use the
        -- first candidate so the normal reveal can still show the word.
        update public.draw_rounds
        set word = coalesce(word, candidates -> 0 ->> 'word'),
            ended_reason = 'drawer_ended'
        where round_id = v_round.id;
        update public.game_rounds set ended_at = clock_timestamp()
        where id = v_round.id and ended_at is null;
      elsif v_round.chosen_at is null then
        perform public.pick_word_if_due(v_round.id);
      elsif v_round.started_at + make_interval(secs => coalesce(
        (v_round.payload ->> 'duration_seconds')::int, v_room.draw_round_seconds, 90
      )) <= clock_timestamp() then
        update public.game_rounds set ended_at = clock_timestamp()
        where id = v_round.id and ended_at is null;
        -- The scoring trigger records timeout and writes no points without a
        -- correct guess. The next tick starts the next turn after the reveal.
      end if;
    exception when lock_not_available then
      null; -- Retry next tick without blocking other rooms.
    when raise_exception then
      raise warning 'Could not advance draw room %: %', v_room.id, sqlerrm;
    end;
  end loop;
end;
$function$;

revoke execute on function public.tick_draw_rounds() from public, anon, authenticated;

-- What this does not do:
--   * It does not stop the round for a player who leaves the app without
--     leaving the room: the roster still holds him, and the app has no
--     heartbeat. Such a room plays on with a drawer who is not drawing until its
--     round clock runs out, exactly as before.
--   * It does not close the room. The remaining player is in a lobby he can
--     start again from, so the room stays alive until the usual half-hour sweep
--     (room_lifecycle.sql) closes it if nobody comes back.
