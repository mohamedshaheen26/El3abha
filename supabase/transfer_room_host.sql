-- Handing the room to another player.
--
-- Run this once in the Supabase SQL editor, after supabase/draw_lone_player.sql.
-- Safe to run again: it is one create-or-replace and it changes no table.
--
-- The host now picks a player from the row's ⋮ menu and that player runs the
-- room from then on: the badge, the settings, the start button and the close
-- room button all follow the room's host, which lives in two places that have
-- to move together - public.rooms.host_id and public.room_players.is_host.
--
-- Nothing in the app can write those two: rooms and room_players are read-only
-- for clients (there is no update policy on either), and every change of the
-- roster goes through a security-definer function. So the hand-over is one
-- function too, and it is the only thing that can do it. Without this file the
-- menu's first item answers "could not find the function", which is what the
-- app says until the file is run.
--
-- What it does not do: it does not touch readiness, the round in play, or who
-- is drawing. The room is the same room with a different host.
create or replace function public.transfer_room_host(
    p_room_id uuid,
    p_target_user_id uuid
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
    v_user_id uuid := auth.uid();
    v_host_id uuid;
begin
    if v_user_id is null then
        raise exception 'Authentication required';
    end if;

    if p_target_user_id is null then
        raise exception 'Target player is required';
    end if;

    -- Lock the room, so two hand-overs at once cannot leave the room with a
    -- host that is not in the roster.
    select r.host_id
    into v_host_id
    from public.rooms r
    where r.id = p_room_id
      and r.status in ('waiting', 'playing')
    for update;

    if not found then
        raise exception 'Room not found or unavailable';
    end if;

    -- Only the host can hand the room over.
    if v_host_id <> v_user_id then
        raise exception 'Only the host can hand the room over';
    end if;

    -- He is already the host; there is nothing to move.
    if p_target_user_id = v_user_id then
        raise exception 'You are already the host';
    end if;

    -- The new host has to be in the room.
    if not exists (
        select 1
        from public.room_players rp
        where rp.room_id = p_room_id
          and rp.user_id = p_target_user_id
    ) then
        raise exception 'Player not found in this room';
    end if;

    -- Both rows move in the same statement pair, inside the lock: the room's
    -- host and the flag the roster is read from.
    update public.rooms
    set host_id = p_target_user_id
    where id = p_room_id;

    update public.room_players
    set is_host = (user_id = p_target_user_id)
    where room_id = p_room_id;
end;
$function$;
