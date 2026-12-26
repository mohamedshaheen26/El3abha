-- ارسم وخمن: a round that keeps going after the first correct guess.
--
-- Run this once in the Supabase SQL editor, after every other drawing file
-- (draw_guess.sql, draw_round_clock.sql, draw_letter_count.sql). It recreates
-- draw_constants, submit_draw_guess, score_draw_round and draw_round_state, so
-- it has to be the last of them. Safe to run again: every statement is
-- create-or-replace.
--
-- The rules it encodes, as he set them:
--   * a correct guess no longer ends the round. Everybody keeps guessing until
--     the clock runs out, or until every player except the drawer has guessed
--     it once;
--   * a correct guess is paid by its place in the round: the first 10, the
--     second 9, the third 8, and 4 for everyone after that;
--   * the drawer is paid 11 for the first correct guess in his round and 2 more
--     for each further player who guesses it, so three guessers pay him 15;
--   * a player who already guessed it cannot guess again, and the word stays
--     hidden from the guessers until the round is actually over.
--
-- What this file does not change: the per-player guess limit, the pause between
-- two guesses, the closeness feedback, the drawer's word pick, the canvas, and
-- the round clock. The next round still starts itself three seconds after this
-- one ends, as supabase/draw_auto_advance.sql built it.
--
-- Nothing here is reachable from the client except through draw_round_state and
-- submit_draw_guess, both of which it recreates with the same arguments.

-- ---------------------------------------------------------------------------
-- 1) The numbers, in one place
-- ---------------------------------------------------------------------------
-- guesser_rank_points is the pay for the first, second and third correct guess
-- in a round; everyone after the third gets guesser_points_after. The drawer is
-- paid drawer_points_first for the first correct guess and drawer_points_extra
-- for each one after it. The screen reads this same object through
-- draw_round_state, so the points it shows are the points that were paid.
create or replace function public.draw_constants()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'guesser_rank_points', jsonb_build_array(10, 9, 8),
    'guesser_points_after', 4,
    'drawer_points_first', 11,
    'drawer_points_extra', 2,
    'candidates', 2,
    'swaps', 1,
    'pick_seconds', 12,
    'guess_min_interval_ms', 700,
    'guesses_per_round', 25,
    'canvas_max_points', 4000,
    'canvas_max_bytes', 100000,
    'pick_timeout_seconds', 120
  );
$$;

-- One place decides what a place in the round is worth, so the guess row and the
-- scoring cannot disagree. A rank of 1 is the first correct guess of the round.
create or replace function public.draw_guesser_points(p_rank int)
returns int
language sql
immutable
set search_path = ''
as $$
  select case
           when p_rank is null or p_rank < 1 then 0
           else coalesce(
             (
               public.draw_constants() -> 'guesser_rank_points'
             ) ->> (p_rank - 1),
             public.draw_constants() ->> 'guesser_points_after'
           )::int
         end;
$$;

-- What the drawer is paid for a round in which p_correct_guesses players got it.
create or replace function public.draw_drawer_points(p_correct_guesses int)
returns int
language sql
immutable
set search_path = ''
as $$
  select case
           when p_correct_guesses is null or p_correct_guesses < 1 then 0
           else (public.draw_constants() ->> 'drawer_points_first')::int
                + (p_correct_guesses - 1)
                  * (public.draw_constants() ->> 'drawer_points_extra')::int
         end;
$$;

grant execute on function public.draw_guesser_points(int) to authenticated;
grant execute on function public.draw_drawer_points(int) to authenticated;

-- ---------------------------------------------------------------------------
-- 2) A guess no longer ends the round
-- ---------------------------------------------------------------------------
-- Same function as supabase/draw_round_clock.sql, with three changes: the pay
-- comes from the guess's place in the round, the "somebody already got it, so
-- this round is closed" answer is gone, and a correct guess ends the round only
-- when every player except the drawer now has one.
create or replace function public.submit_draw_guess(p_round_id uuid, p_text text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_round public.game_rounds%rowtype;
  v_draw public.draw_rounds%rowtype;
  v_room_id uuid;
  v_duration int;
  v_language text;
  v_norm text;
  v_count int;
  v_last timestamptz;
  v_rank int;
  v_points int;
  v_correct int;
  v_guessers int;
  v_min_gap int := coalesce((public.draw_constants() ->> 'guess_min_interval_ms')::int, 700);
  v_max int := coalesce((public.draw_constants() ->> 'guesses_per_round')::int, 25);
  v_distance int;
  v_close boolean;
  v_result text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_round from public.game_rounds gr where gr.id = p_round_id;

  if not found then
    raise exception 'Round not found';
  end if;

  select gs.room_id into v_room_id
  from public.game_sessions gs where gs.id = v_round.session_id;

  if not public.is_room_member(v_room_id) then
    raise exception 'Only players in the room can guess';
  end if;

  -- Serialize the deadline and the scoring with the room's server clock. This
  -- row is also what keeps two correct guesses landing at the same instant from
  -- being given the same place in the round: they queue here, one after the
  -- other.
  select r.draw_round_seconds into v_duration
  from public.rooms r where r.id = v_room_id for update;
  select * into v_round from public.game_rounds gr where gr.id = p_round_id;

  select * into v_draw from public.draw_rounds dr where dr.round_id = p_round_id;

  if not found then
    raise exception 'This round is not a drawing round';
  end if;

  if v_round.ended_at is not null then
    return jsonb_build_object('result', 'closed');
  end if;

  if v_draw.chosen_at is null then
    return jsonb_build_object('result', 'waiting');
  end if;

  if v_round.started_at + make_interval(secs => coalesce(
    (v_round.payload ->> 'duration_seconds')::int, v_duration, 90
  )) <= clock_timestamp() then
    return jsonb_build_object('result', 'closed');
  end if;

  if v_draw.drawer_id = v_uid then
    raise exception 'The drawer cannot guess his own word';
  end if;

  -- One correct guess per player per round. A player who already has his keeps
  -- this answer whatever else he types, and it is what pays him.
  if exists (
    select 1 from public.draw_guesses dg
    where dg.round_id = p_round_id and dg.user_id = v_uid and dg.correct
  ) then
    return jsonb_build_object('result', 'already');
  end if;

  v_language := coalesce(v_draw.language, 'ar');
  v_norm := public.normalize_word(p_text, v_language);

  if v_norm is null
     or length(v_norm) > 60
     or not public.is_answer_usable(p_text, v_language) then
    return jsonb_build_object('result', 'invalid');
  end if;

  select count(*), max(dg.guessed_at)
  into v_count, v_last
  from public.draw_guesses dg
  where dg.round_id = p_round_id and dg.user_id = v_uid;

  if v_count >= v_max then
    return jsonb_build_object('result', 'limit');
  end if;

  if v_last is not null and v_last > now() - make_interval(secs => (v_min_gap / 1000.0)::double precision) then
    return jsonb_build_object('result', 'slow');
  end if;

  if v_norm = v_draw.normalized_word then
    -- The place this guess takes: how many players got it before him.
    select count(*) into v_rank
    from public.draw_guesses dg
    where dg.round_id = p_round_id and dg.correct;

    v_points := public.draw_guesser_points(v_rank + 1);

    insert into public.draw_guesses (round_id, user_id, guess, normalized, correct, points)
    values (p_round_id, v_uid, trim(p_text), v_norm, true, v_points)
    on conflict do nothing;

    -- The round carries on. It stops early only when there is nobody left who
    -- has not guessed it: every member of the room except the drawer.
    select count(*) into v_correct
    from public.draw_guesses dg
    where dg.round_id = p_round_id and dg.correct;

    select count(*) into v_guessers
    from public.room_players rp
    where rp.room_id = v_room_id and rp.user_id <> v_draw.drawer_id;

    if v_guessers > 0 and v_correct >= v_guessers then
      update public.draw_rounds
      set ended_reason = coalesce(ended_reason, 'guessed')
      where round_id = p_round_id;

      -- The trigger on game_rounds scores the round and, if the target was
      -- reached, puts the room back to waiting.
      update public.game_rounds
      set ended_at = now()
      where id = p_round_id and ended_at is null;
    end if;

    return jsonb_build_object('result', 'correct', 'points', v_points);
  end if;

  v_distance := public.draw_distance(v_norm, coalesce(v_draw.normalized_word, ''));
  v_close := v_distance > 0 and (
    (length(coalesce(v_draw.normalized_word, '')) <= 5 and v_distance = 1)
    or v_distance = 2
  );

  insert into public.draw_guesses (round_id, user_id, guess, normalized, correct, closeness, points)
  values (p_round_id, v_uid, trim(p_text), v_norm, false, v_distance, 0);

  v_result := case when v_close then 'close' else 'wrong' end;

  return jsonb_build_object('result', v_result);
end;
$function$;

grant execute on function public.submit_draw_guess(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Scoring pays every guesser, and the drawer for each of them
-- ---------------------------------------------------------------------------
-- Still one row per player per round in player_answers, the ledger the profile,
-- the round results and the final results read. Every row is written from the
-- guesses themselves, so running this twice rewrites the same numbers instead of
-- paying twice.
create or replace function public.score_draw_round(p_round_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_draw public.draw_rounds%rowtype;
  v_guesser_count int;
  v_drawer_points int;
begin
  select * into v_draw from public.draw_rounds dr where dr.round_id = p_round_id;

  if not found then
    return;
  end if;

  -- A round that ran out of time with nobody guessing is still a finished
  -- round, and the results screen says why.
  update public.draw_rounds
  set ended_reason = coalesce(ended_reason, 'timeout')
  where round_id = p_round_id;

  select count(*) into v_guesser_count
  from public.draw_guesses dg
  where dg.round_id = p_round_id and dg.correct;

  if v_guesser_count = 0 then
    return;
  end if;

  -- Each guesser keeps the points his guess was given when he made it.
  insert into public.player_answers (round_id, user_id, answer_payload, score, submitted_at)
  select p_round_id, dg.user_id, '{}'::jsonb, dg.points, now()
  from public.draw_guesses dg
  where dg.round_id = p_round_id and dg.correct
  on conflict (round_id, user_id) do update set score = excluded.score;

  v_drawer_points := public.draw_drawer_points(v_guesser_count);

  insert into public.player_answers (round_id, user_id, answer_payload, score, submitted_at)
  values (p_round_id, v_draw.drawer_id, '{}'::jsonb, v_drawer_points, now())
  on conflict (round_id, user_id) do update set score = excluded.score;
end;
$function$;

grant execute on function public.score_draw_round(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4) The screen reads every winner, not one
-- ---------------------------------------------------------------------------
-- Same shape as supabase/draw_letter_count.sql, with `winners` added: every
-- player who guessed the word, best paid first, so the round result can name
-- them all instead of picking one. `winner` stays as the first of them, for
-- anything still reading a single one.
--
-- Nothing else moves: the word is still null for a guesser while the round is
-- open, a correct guess still hides its text until the round is over, and the
-- phase stays 'drawing' for as long as game_rounds.ended_at is null, which is
-- what keeps the screen off the ended card.
create or replace function public.draw_round_state(p_round_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := (select auth.uid());
  v_round public.game_rounds%rowtype;
  v_draw public.draw_rounds%rowtype;
  v_room public.rooms%rowtype;
  v_session public.game_sessions%rowtype;
  v_is_drawer boolean;
  v_open boolean;
  v_duration int;
  v_ends_at timestamptz;
  v_guesses jsonb;
  v_my_result text;
  v_my_points int;
  v_drawer_name text;
  v_winners jsonb;
  v_winner jsonb;
  v_match_over boolean;
  v_standings jsonb;
  v_leader_points int;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  -- Reading the round is also what picks for a drawer whose twelve seconds ran
  -- out, so a room with any screen open never sits waiting on him.
  perform public.pick_word_if_due(p_round_id);

  select * into v_round from public.game_rounds gr where gr.id = p_round_id;
  if not found then
    raise exception 'Round not found';
  end if;

  select * into v_session from public.game_sessions gs where gs.id = v_round.session_id;
  select * into v_room from public.rooms r where r.id = v_session.room_id;

  if not public.is_room_member(v_room.id) then
    raise exception 'Only players in the room can read its round';
  end if;

  select * into v_draw from public.draw_rounds dr where dr.round_id = p_round_id;
  if not found then
    raise exception 'This round is not a drawing round';
  end if;

  v_is_drawer := v_draw.drawer_id = v_uid;
  v_open := v_round.ended_at is null;
  v_duration := coalesce((v_round.payload ->> 'duration_seconds')::int, v_room.draw_round_seconds, 90);
  v_ends_at := case
                 when v_draw.chosen_at is null then null
                 else v_round.started_at + make_interval(secs => v_duration)
               end;

  select rp.display_name into v_drawer_name
  from public.room_players rp
  where rp.room_id = v_room.id and rp.user_id = v_draw.drawer_id;

  select coalesce(jsonb_agg(g order by g ->> 'at'), '[]'::jsonb)
  into v_guesses
  from (
    select jsonb_build_object(
      'user_id', dg.user_id,
      'name', coalesce(rp.display_name, 'لاعب'),
      'result', case when dg.correct then 'correct' else 'wrong' end,
      -- The answer is the text of the correct guess, so it stays hidden until
      -- the round is over. A wrong guess is shown as typed.
      'text', case when dg.correct and v_open then null else dg.guess end,
      'close', coalesce(dg.closeness, 99) <= 2,
      'points', dg.points,
      'at', dg.guessed_at
    ) as g
    from public.draw_guesses dg
    left join public.room_players rp
      on rp.room_id = v_room.id and rp.user_id = dg.user_id
    where dg.round_id = p_round_id
  ) t;

  select case when dg.correct then 'correct' else 'wrong' end
  into v_my_result
  from public.draw_guesses dg
  where dg.round_id = p_round_id and dg.user_id = v_uid
  order by dg.correct desc, dg.guessed_at desc
  limit 1;

  select coalesce(sum(pa.score), 0)::int into v_my_points
  from public.player_answers pa
  join public.game_rounds gr on gr.id = pa.round_id
  where gr.session_id = v_round.session_id and pa.user_id = v_uid;

  -- Everyone who got it, best paid first: the order the round result lists them
  -- in is the order they guessed it.
  select coalesce(
           jsonb_agg(
             jsonb_build_object(
               'user_id', t.user_id,
               'name', t.name,
               'points', t.points
             )
             order by t.points desc, t.at
           ),
           '[]'::jsonb
         )
  into v_winners
  from (
    select
      dg.user_id,
      coalesce(rp.display_name, 'لاعب') as name,
      dg.points,
      dg.guessed_at as at
    from public.draw_guesses dg
    left join public.room_players rp
      on rp.room_id = v_room.id and rp.user_id = dg.user_id
    where dg.round_id = p_round_id and dg.correct
  ) t;

  v_winner := case when jsonb_array_length(v_winners) > 0 then v_winners -> 0 else null end;

  v_match_over := coalesce((v_session.settings ->> 'match_over')::boolean, false);

  -- Every player's match total, so the header can show the race and the lobby
  -- can show the standings. Built from the roster, so a player with no points
  -- yet still appears.
  select coalesce(
           jsonb_agg(
             jsonb_build_object('user_id', t.user_id, 'name', t.name, 'points', t.points)
             order by t.points desc, t.name
           ),
           '[]'::jsonb
         )
  into v_standings
  from (
    select
      rp.user_id,
      coalesce(rp.display_name, 'لاعب') as name,
      coalesce((
        select sum(pa.score)
        from public.player_answers pa
        join public.game_rounds g2 on g2.id = pa.round_id
        where g2.session_id = v_round.session_id
          and pa.user_id = rp.user_id
      ), 0)::int as points
    from public.room_players rp
    where rp.room_id = v_room.id
  ) t;

  select coalesce(max((e ->> 'points')::int), 0) into v_leader_points
  from jsonb_array_elements(v_standings) e;

  return jsonb_build_object(
    'round_id', p_round_id,
    'phase', case
               when not v_open then 'ended'
               when v_draw.chosen_at is null then 'choosing'
               else 'drawing'
             end,
    'is_drawer', v_is_drawer,
    'drawer', jsonb_build_object('user_id', v_draw.drawer_id, 'name', v_drawer_name),
    -- The two words are the drawer's to see, and nobody else's until the round
    -- has ended. The picker is the reason this function exists.
    'candidates', case when v_is_drawer and v_open and v_draw.chosen_at is null
                       then v_draw.candidates else null end,
    'word', case when v_is_drawer or not v_open then v_draw.word else null end,
    'category', case when v_draw.chosen_at is not null then v_draw.category else null end,
    -- A space is not a letter. «عربة أطفال» is nine letters, not ten: the count
    -- the header shows is the letters alone, and the mask draws the break
    -- between the words instead of a dot for the space.
    'letter_count', case
                      when v_draw.chosen_at is not null then
                        length(replace(v_draw.normalized_word, ' ', ''))
                      else null
                    end,
    -- How many letters each word holds, in order, so the guesser's mask can put
    -- the gap where the space is: «عربة أطفال» is [4, 5]. It says no more than
    -- the count already did, and it never carries a letter.
    'word_groups', case
                     when v_draw.chosen_at is not null then
                       (
                         select coalesce(array_agg(length(t.part) order by t.position), '{}'::int[])
                         from unnest(string_to_array(v_draw.normalized_word, ' '))
                           with ordinality as t(part, position)
                         where t.part <> ''
                       )
                     else null
                   end,
    'duration_seconds', v_duration,
    'ends_at', v_ends_at,
    'ended_reason', v_draw.ended_reason,
    'guesses', v_guesses,
    'my_result', v_my_result,
    'my_match_points', v_my_points,
    'winner', case when v_open then null else v_winner end,
    'winners', case when v_open then '[]'::jsonb else v_winners end,
    'win_target', v_room.draw_win_target,
    'match_over', v_match_over,
    'standings', v_standings,
    'leader_points', coalesce(v_leader_points, 0),
    'pick_deadline', case
                       when v_draw.chosen_at is null then
                         v_draw.created_at + make_interval(
                           secs => coalesce((public.draw_constants() ->> 'pick_seconds')::int, 12)::double precision
                         )
                       else null
                     end,
    'can_swap', v_is_drawer and v_open and v_draw.chosen_at is null and v_draw.swapped_at is null,
    'points', public.draw_constants()
  );
end;
$function$;

grant execute on function public.draw_round_state(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5) What to run to see it work
-- ---------------------------------------------------------------------------
-- The pay table on its own, without a room:
--   select public.draw_guesser_points(1), public.draw_guesser_points(2),
--          public.draw_guesser_points(3), public.draw_guesser_points(4),
--          public.draw_guesser_points(9);
--   -- 10, 9, 8, 4, 4
--   select public.draw_drawer_points(1), public.draw_drawer_points(2),
--          public.draw_drawer_points(3);
--   -- 11, 13, 15
--
-- What a finished round paid:
--   select rp.display_name, pa.score
--   from public.player_answers pa
--   join public.room_players rp on rp.user_id = pa.user_id
--   where pa.round_id = '<round id>';
