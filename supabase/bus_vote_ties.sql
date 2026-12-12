-- Run after answer_votes.sql and calculate_bus_round_scores.sql.
-- A tied vote earns five for this answer only. Only a strict yes majority
-- teaches the dictionary. Existing closed rounds are not re-scored here.
begin;

alter table public.game_rounds
  add column if not exists bus_vote_results jsonb not null default '{}'::jsonb;

CREATE OR REPLACE FUNCTION public.calculate_bus_round_scores(
    p_round_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM public.game_rounds gr
        WHERE gr.id = p_round_id
          AND gr.ended_at IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'Round not found or not finished';
    END IF;

    WITH marked AS (
        SELECT
            a.answer_id,
            a.category,
            a.word,
            (a.usable AND a.letter_ok) AS counts_for_word,
            (a.usable AND a.letter_ok AND (a.known OR NOT a.covered)) AS scores,
            gr.bus_vote_results -> (a.answer_id::text) ->> a.category AS verdict
        FROM public.bus_round_answers(p_round_id) a
        JOIN public.game_rounds gr ON gr.id = p_round_id
    ),
    counts AS (
        SELECT category, word, count(*) AS answer_count
        FROM marked
        WHERE counts_for_word
        GROUP BY category, word
    ),
    scored AS (
        SELECT
            m.answer_id,
            m.category,
            CASE
                WHEN m.verdict = 'tied' THEN 5
                WHEN m.verdict = 'rejected' THEN 0
                WHEN NOT m.scores AND m.verdict IS DISTINCT FROM 'accepted' THEN 0
                WHEN c.answer_count = 1 THEN 10
                ELSE 5
            END AS points
        FROM marked m
        LEFT JOIN counts c
            ON c.category = m.category
            AND c.word = m.word
    ),
    totals AS (
        SELECT
            answer_id,
            SUM(points)::integer AS total_score,
            jsonb_object_agg(category, points) AS category_scores
        FROM scored
        GROUP BY answer_id
    )
    UPDATE public.player_answers pa
    SET
        score = t.total_score,
        category_scores = t.category_scores
    FROM totals t
    WHERE pa.id = t.answer_id;
END;
$$;

create or replace function public.cast_vote(
  p_round_id uuid,
  p_answer_id uuid,
  p_category text,
  p_vote boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_writer uuid;
  v_closed timestamptz;
  v_room_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select pa.user_id
  into v_writer
  from public.player_answers pa
  where pa.id = p_answer_id
    and pa.round_id = p_round_id;

  if not found then
    raise exception 'Answer not found in this round';
  end if;

  select gr.votes_closed_at, gs.room_id
  into v_closed, v_room_id
  from public.game_rounds gr
  join public.game_sessions gs on gs.id = gr.session_id
  where gr.id = p_round_id
  for update of gr;

  if not found then
    raise exception 'Round not found';
  end if;

  if v_closed is not null then
    raise exception 'The vote on this round is closed';
  end if;

  if not public.is_room_member(v_room_id) then
    raise exception 'Only players in the room can vote';
  end if;

  if v_writer = v_uid then
    raise exception 'A player cannot vote on his own answer';
  end if;

  insert into public.answer_votes (round_id, answer_id, category, voter_id, vote)
  values (p_round_id, p_answer_id, p_category, v_uid, p_vote)
  on conflict (answer_id, category, voter_id)
  do update set vote = excluded.vote, created_at = now();

  perform public.resolve_round_votes(p_round_id, false);

  return public.round_vote_status(p_round_id);
end;
$$;

create or replace function public.resolve_round_votes(
  p_round_id uuid,
  p_force boolean default false
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_closed timestamptz;
  v_room_id uuid;
  v_language text;
  v_doubtful integer;
  v_pending integer;
  v_host uuid;
  v_results jsonb;
begin
  select gr.votes_closed_at,
         gs.room_id,
         public.bus_round_language(gr.payload->>'letter')
  into v_closed, v_room_id, v_language
  from public.game_rounds gr
  join public.game_sessions gs on gs.id = gr.session_id
  where gr.id = p_round_id
  for update of gr;

  if not found then
    raise exception 'Round not found';
  end if;

  if v_closed is not null then
    return false;
  end if;

  select count(*)::integer into v_doubtful
  from public.round_doubtful_answers(p_round_id);

  if v_doubtful = 0 then
    update public.game_rounds
    set votes_closed_at = now()
    where id = p_round_id
      and votes_closed_at is null;

    return true;
  end if;

  if p_force then
    select r.host_id into v_host
    from public.rooms r
    where r.id = v_room_id;

    if v_uid is distinct from v_host then
      raise exception 'Only the host can close the vote early';
    end if;
  else
    select count(distinct rp.user_id)::integer into v_pending
    from public.round_voters(p_round_id) rp
    where exists (
      select 1
      from public.round_doubtful_answers(p_round_id) d
      where d.user_id <> rp.user_id
        and not exists (
          select 1
          from public.answer_votes av
          where av.answer_id = d.answer_id
            and av.category = d.category
            and av.voter_id = rp.user_id
        )
    );

    if coalesce(v_pending, 0) > 0 then
      return false;
    end if;
  end if;

  -- Freeze each answer's verdict before inserting accepted words. This keeps a
  -- tied or rejected answer from inheriting another player's majority for the
  -- same spelling, and keeps a later rescore independent of dictionary growth.
  with tally as (
    select a.answer_id, a.category,
      count(*) filter (where av.vote) as yes_count,
      count(*) filter (where not av.vote) as no_count
    from public.bus_round_answers(p_round_id) a
    left join public.answer_votes av on av.round_id = p_round_id
      and av.answer_id = a.answer_id and av.category = a.category
    where a.usable and a.letter_ok and a.covered and not a.known
    group by a.answer_id, a.category
  )
  select coalesce(jsonb_object_agg(answer_id::text, verdicts), '{}'::jsonb)
  into v_results
  from (
    select answer_id, jsonb_object_agg(category,
      case when yes_count > no_count then 'accepted'
           when yes_count = no_count then 'tied' else 'rejected' end
    ) as verdicts
    from tally group by answer_id
  ) by_answer;

  insert into public.dictionary_entries (language, category, word, normalized, source)
  select v_language, a.category, min(a.answer), a.word, 'vote'
  from public.bus_round_answers(p_round_id) a
  where v_results -> (a.answer_id::text) ->> a.category = 'accepted'
  group by a.category, a.word
  on conflict (language, category, normalized) do nothing;

  update public.game_rounds
  set votes_closed_at = now(), bus_vote_results = v_results
  where id = p_round_id;

  -- Score the saved verdicts, independent of the dictionary insert.
  perform public.calculate_bus_round_scores(p_round_id);

  return true;
end;
$$;

commit;
