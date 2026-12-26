-- ارسم وخمن: the ended screen names the player who draws next.
--
-- Run this once in the Supabase SQL editor, after supabase/draw_multi_guesser_scoring.sql.
-- It replaces draw_round_state and nothing else, and it is that file's version of
-- the function with one field added, so the multi-guesser fields (`winners`, the
-- rank-based points on every guess, the drawer's 11 plus 2 per further guesser)
-- stay exactly as they were merged. Safe to run again: create-or-replace only.
--
-- Why the field is needed: the reveal that appears when a round ends now names
-- the player whose turn is next, and at that moment the next round does not
-- exist yet, so nothing else in the state can answer it. `next_drawer` is
-- worked out with start_draw_round's own rule, so it names the player that
-- function will actually pick: whoever has drawn the fewest rounds in this
-- match, then whoever joined first. It is null while the round is open and null
-- when the match is over.
--
-- The client falls back to the generic «الدور الجاي هيبدأ دلوقتي» when the field
-- is absent, so the screen keeps working on a project that has not run this.

-- ---------------------------------------------------------------------------
-- draw_round_state: draw_multi_guesser_scoring.sql's version, plus next_drawer
-- ---------------------------------------------------------------------------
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
  v_next_drawer jsonb;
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

  -- Who draws next, so the ended screen can name him before the next round
  -- exists. The rule is start_draw_round's own: whoever has drawn the fewest
  -- rounds in this match, then whoever joined first. It is worked out only once
  -- this round is over, and never when the match itself is over.
  if not v_open and not v_match_over then
    select jsonb_build_object('user_id', t.user_id, 'name', t.name)
    into v_next_drawer
    from (
      select
        rp.user_id,
        rp.joined_at,
        coalesce(rp.display_name, 'لاعب') as name,
        (
          select count(*)
          from public.draw_rounds dr
          join public.game_rounds gr on gr.id = dr.round_id
          where gr.session_id = v_session.id and dr.drawer_id = rp.user_id
        ) as drawn
      from public.room_players rp
      where rp.room_id = v_room.id
    ) t
    order by t.drawn, t.joined_at
    limit 1;
  end if;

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
    'next_drawer', v_next_drawer,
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
