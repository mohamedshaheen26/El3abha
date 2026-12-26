-- ارسم وخمن (draw and guess): the database half of the second game.
--
-- Run this once in the Supabase SQL editor, after every other migration in
-- README section 3 (it reads rooms.round_categories, rooms.language,
-- rooms.round_duration_seconds and public.dictionary_entries).
--
-- Nothing in the app calls anything here yet. Every function is reachable from
-- the SQL editor, so the whole game can be played by hand before a single line
-- of UI exists. Safe to run again: every statement is create-or-replace,
-- add-if-not-exists or drop-then-create.
--
-- The rules this file encodes, as he set them:
--   * the match is a race to rooms.draw_win_target points, not a fixed number of
--     rounds, so nothing here counts rounds or caps a match;
--   * every player draws in turn, 90 seconds each, and the drawer is the member
--     who has drawn the fewest rounds so far in the match;
--   * before drawing, the drawer is offered two words, may swap the pair once,
--     and picks one; if he picks nothing in twelve seconds the server picks for
--     him, and the clock starts at the pick either way;
--   * the first correct guess ends the drawing and pays a flat 10 to the guesser
--     and 11 to the drawer, whenever in the round it lands, and the next drawer
--     starts.
--
-- What this file cannot do:
--   * It cannot draw anything. The strokes are client-side; draw_canvas only
--     holds the snapshot a reconnecting player rebuilds from.
--   * It cannot stop a player from reading a word they are allowed to read. The
--     drawer sees the word, and everyone sees it once the round has ended.
--   * It cannot start the next drawing by itself. The host still presses the
--     button in the lobby, exactly as the bus game works today.

-- ---------------------------------------------------------------------------
-- 1) Numbers in one place
-- ---------------------------------------------------------------------------
-- Flat points, whenever in the round they land: a fast guess is worth exactly
-- what a slow one is worth. The drawer is paid one more than the guesser, on
-- purpose: he is the one who got them to the drawing. Change them here and both
-- the scoring and the screen follow.
create or replace function public.draw_constants()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'guesser_points', 10,
    'drawer_points', 11,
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

-- ---------------------------------------------------------------------------
-- 2) The win target, a room setting like the others
-- ---------------------------------------------------------------------------
alter table public.rooms
  add column if not exists draw_win_target int not null default 80;

alter table public.rooms
  drop constraint if exists rooms_draw_win_target_check;

alter table public.rooms
  add constraint rooms_draw_win_target_check
  check (draw_win_target between 10 and 500);

comment on column public.rooms.draw_win_target is
  'ارسم وخمن: points that end the match, offered as 80 to 200 in steps of 20. Ignored by the bus game.';

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'rooms' and column_name = 'rounds_per_match'
  ) then
    execute 'comment on column public.rooms.rounds_per_match is '
         || quote_literal('Bus Complete only. A draw_guess match ends on rooms.draw_win_target instead.');
  end if;
end $$;

create or replace function public.set_room_draw_win_target(
  p_room_id uuid,
  p_points int
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_room public.rooms%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_points is null or p_points < 10 or p_points > 500 then
    raise exception 'The win target must be between 10 and 500 points';
  end if;

  select * into v_room from public.rooms r where r.id = p_room_id for update;

  if not found then
    raise exception 'Room not found';
  end if;

  if v_room.host_id <> v_user_id then
    raise exception 'Only the host can change the room settings';
  end if;

  if v_room.status <> 'waiting' then
    raise exception 'Room settings cannot change after the game starts';
  end if;

  update public.rooms set draw_win_target = p_points where id = p_room_id;
end;
$function$;

grant execute on function public.set_room_draw_win_target(uuid, int) to authenticated;

-- The bus game keeps its own round length in round_duration_seconds, which
-- defaults to 60. A drawing round has its own, so a draw room created and never
-- opened in the settings still gives the drawer 90 seconds rather than 60.
alter table public.rooms
  add column if not exists draw_round_seconds int not null default 90;

alter table public.rooms
  drop constraint if exists rooms_draw_round_seconds_check;

alter table public.rooms
  add constraint rooms_draw_round_seconds_check
  check (draw_round_seconds between 60 and 120);

comment on column public.rooms.draw_round_seconds is
  'ارسم وخمن: seconds each player gets to draw. The bus game uses round_duration_seconds.';

create or replace function public.set_room_draw_round_seconds(
  p_room_id uuid,
  p_seconds int
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_room public.rooms%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_seconds is null or p_seconds < 60 or p_seconds > 120 then
    raise exception 'The drawing time is 60, 90 or 120 seconds';
  end if;

  select * into v_room from public.rooms r where r.id = p_room_id for update;

  if not found then
    raise exception 'Room not found';
  end if;

  if v_room.host_id <> v_user_id then
    raise exception 'Only the host can change the room settings';
  end if;

  if v_room.status <> 'waiting' then
    raise exception 'Room settings cannot change after the game starts';
  end if;

  update public.rooms set draw_round_seconds = p_seconds where id = p_room_id;
end;
$function$;

grant execute on function public.set_room_draw_round_seconds(uuid, int) to authenticated;

-- ---------------------------------------------------------------------------
-- 3) Which categories can actually be drawn
-- ---------------------------------------------------------------------------
-- The host picks the categories in the room, and they are stored in the same
-- round_categories / custom_categories columns the bus game uses, through the
-- same two functions. What a draw room needs on top is the word count, because
-- a category the dictionary does not cover cannot produce a word at all.
create or replace function public.draw_categories_available(p_room_id uuid)
returns table (category text, words bigint, custom boolean)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    c.id,
    (
      select count(*)
      from public.dictionary_entries d
      where d.language = coalesce(r.language, 'ar')
        and d.category = c.id
    ) as words,
    exists (
      select 1
      from jsonb_array_elements(coalesce(r.custom_categories, '[]'::jsonb)) e
      where e ->> 'id' = c.id
    ) as custom
  from public.rooms r
  cross join lateral unnest(r.round_categories) as c(id)
  where r.id = p_room_id;
$function$;

grant execute on function public.draw_categories_available(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4) How close two words are
-- ---------------------------------------------------------------------------
-- A small Levenshtein so "قريبة جداً" needs no extension. Only ever used for a
-- hint: a near miss scores nothing.
create or replace function public.draw_distance(p_a text, p_b text)
returns int
language plpgsql
immutable
as $function$
declare
  v_s text := coalesce(p_a, '');
  v_t text := coalesce(p_b, '');
  v_ls int := length(coalesce(p_a, ''));
  v_lt int := length(coalesce(p_b, ''));
  v_prev int[] := array[]::int[];
  v_cur int[];
  v_i int;
  v_j int;
  v_cost int;
begin
  if v_ls = 0 then return v_lt; end if;
  if v_lt = 0 then return v_ls; end if;
  -- Further apart than the "close" test ever asks about, so the real distance
  -- is not worth computing.
  if abs(v_ls - v_lt) > 2 then return abs(v_ls - v_lt); end if;

  for v_j in 0..v_lt loop
    v_prev := v_prev || v_j;
  end loop;

  for v_i in 1..v_ls loop
    v_cur := array[v_i];

    for v_j in 1..v_lt loop
      v_cost := case when substr(v_s, v_i, 1) = substr(v_t, v_j, 1) then 0 else 1 end;

      v_cur := v_cur || least(
        v_prev[v_j + 1] + 1,
        v_cur[v_j] + 1,
        v_prev[v_j] + v_cost
      );
    end loop;

    v_prev := v_cur;
  end loop;

  return v_prev[v_lt + 1];
end;
$function$;

-- ---------------------------------------------------------------------------
-- 5) The tables
-- ---------------------------------------------------------------------------
-- The secret half of a drawing round: the two words the drawer was offered, the
-- one he picked, and why the round ended. Readable by the drawer while the round
-- is open and by the whole room once it has ended, which is also the reveal.
create table if not exists public.draw_rounds (
  round_id uuid primary key references public.game_rounds(id) on delete cascade,
  drawer_id uuid not null references auth.users(id) on delete cascade,
  -- [{word, normalized, category}, {word, normalized, category}]
  candidates jsonb not null default '[]'::jsonb,
  word text,
  normalized_word text,
  category text,
  language text not null default 'ar' check (language in ('ar', 'en')),
  chosen_at timestamptz,
  -- When the drawer used his one swap of the pair. Null means the swap is
  -- still his to use.
  swapped_at timestamptz,
  ended_reason text check (ended_reason in ('guessed', 'drawer_ended', 'host_ended', 'timeout')),
  created_at timestamptz not null default now()
);

create index if not exists draw_rounds_drawer_idx on public.draw_rounds (drawer_id);

-- The visible half: the stroke log a player who reconnects rebuilds the canvas
-- from. One row per round, replaced every few seconds by the drawer, never
-- appended per stroke: the live strokes go over Realtime broadcast and are
-- worthless five seconds later.
create table if not exists public.draw_canvas (
  round_id uuid primary key references public.game_rounds(id) on delete cascade,
  ops jsonb not null default '[]'::jsonb,
  point_count int not null default 0,
  updated_at timestamptz not null default now()
);

-- Every guess, including the correct one. No select policy on purpose: the text
-- of a correct guess is the answer, so the feed comes from draw_round_state(),
-- which masks it until the round is over.
create table if not exists public.draw_guesses (
  id bigserial primary key,
  round_id uuid not null references public.game_rounds(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  guess text not null,
  normalized text not null,
  correct boolean not null default false,
  closeness int,
  points int not null default 0,
  guessed_at timestamptz not null default now()
);

create index if not exists draw_guesses_round_idx on public.draw_guesses (round_id, guessed_at);

-- One correct guess per player per round, whatever the network does.
create unique index if not exists draw_guesses_one_correct
  on public.draw_guesses (round_id, user_id) where correct;

alter table public.draw_rounds enable row level security;
alter table public.draw_canvas enable row level security;
alter table public.draw_guesses enable row level security;

drop policy if exists draw_rounds_drawer_or_revealed on public.draw_rounds;
create policy draw_rounds_drawer_or_revealed on public.draw_rounds
for select to authenticated
using (
  drawer_id = (select auth.uid())
  or exists (
    select 1 from public.game_rounds gr
    where gr.id = draw_rounds.round_id and gr.ended_at is not null
  )
);

drop policy if exists draw_canvas_room_read on public.draw_canvas;
create policy draw_canvas_room_read on public.draw_canvas
for select to authenticated
using (
  exists (
    select 1
    from public.game_rounds gr
    join public.game_sessions gs on gs.id = gr.session_id
    where gr.id = draw_canvas.round_id and public.is_room_member(gs.room_id)
  )
);

grant select on public.draw_rounds, public.draw_canvas to authenticated;

-- ---------------------------------------------------------------------------
-- 6) Starting a drawing round
-- ---------------------------------------------------------------------------
-- Two words for a drawer, never one already played or offered in this match.
-- Shared by the first deal and by the one swap, so the rule lives in one place.
create or replace function public.draw_deal_words(
  p_session_id uuid,
  p_language text,
  p_categories text[],
  p_count int
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_candidates jsonb := '[]'::jsonb;
  v_taken text[] := array[]::text[];
  v_word text;
  v_norm text;
  v_cat text;
  v_i int;
begin
  for v_i in 1..greatest(coalesce(p_count, 2), 1) loop
    select d.word, d.normalized, d.category
    into v_word, v_norm, v_cat
    from public.dictionary_entries d
    where d.language = coalesce(p_language, 'ar')
      and d.category = any (p_categories)
      and not (d.normalized = any (v_taken))
      and not exists (
        select 1
        from public.draw_rounds dr
        join public.game_rounds gr on gr.id = dr.round_id
        where gr.session_id = p_session_id
          and (
            dr.normalized_word = d.normalized
            or exists (
              select 1 from jsonb_array_elements(dr.candidates) e
              where e ->> 'normalized' = d.normalized
            )
          )
      )
    order by random()
    limit 1;

    exit when not found;

    v_taken := v_taken || v_norm;
    v_candidates := v_candidates || jsonb_build_object(
      'word', v_word,
      'normalized', v_norm,
      'category', v_cat
    );
  end loop;

  return v_candidates;
end;
$function$;

grant execute on function public.draw_deal_words(uuid, text, text[], int) to authenticated;

-- Mirrors start_next_bus_round: same room lock, same "the previous round must be
-- finished" check, same readiness reset, same host-only guard. Two differences.
-- The round number counts the rounds the session actually has, instead of
-- copying the current_round + 1 that stores a session's first round as round 2.
-- And the word is chosen here, on the server, never by the client.
create or replace function public.start_draw_round(p_room_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_room public.rooms%rowtype;
  v_session public.game_sessions%rowtype;
  v_round_id uuid;
  v_round_number int;
  v_drawer uuid;
  v_language text;
  v_categories text[];
  v_candidates jsonb := '[]'::jsonb;
  v_taken text[] := array[]::text[];
  v_word text;
  v_norm text;
  v_cat text;
  v_players int;
  v_not_ready int;
  v_last_ended timestamptz;
  v_i int;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select * into v_room from public.rooms r where r.id = p_room_id for update;

  if not found then
    raise exception 'Room not found';
  end if;

  if v_room.host_id <> v_user_id then
    raise exception 'Only the host can start the round';
  end if;

  if v_room.status <> 'playing' or v_room.game_type <> 'draw_guess' then
    raise exception 'Room is not an active ارسم وخمن game';
  end if;

  select gs.* into v_session
  from public.game_sessions gs
  where gs.room_id = p_room_id and gs.status = 'active'
  order by gs.started_at desc
  limit 1
  for update;

  if not found then
    raise exception 'Active game session not found';
  end if;

  select gr.ended_at into v_last_ended
  from public.game_rounds gr
  where gr.session_id = v_session.id
  order by gr.round_number desc
  limit 1;

  if found and v_last_ended is null then
    raise exception 'Previous round is not finished';
  end if;

  select count(*), count(*) filter (where not rp.is_ready)
  into v_players, v_not_ready
  from public.room_players rp
  where rp.room_id = p_room_id;

  if v_players < 2 then
    raise exception 'At least 2 players are required';
  end if;

  if v_not_ready > 0 then
    raise exception 'All players must be ready';
  end if;

  -- The drawer is whoever has drawn the fewest rounds in this match, so a full
  -- cycle covers everybody and then starts again. It repairs itself when
  -- somebody leaves or joins mid-match, which a stored order would not.
  select rp.user_id into v_drawer
  from public.room_players rp
  where rp.room_id = p_room_id
  order by (
    select count(*)
    from public.draw_rounds dr
    join public.game_rounds gr on gr.id = dr.round_id
    where gr.session_id = v_session.id and dr.drawer_id = rp.user_id
  ), rp.joined_at
  limit 1;

  if v_drawer is null then
    raise exception 'No player to draw';
  end if;

  v_language := coalesce(v_room.language, 'ar');

  select array_agg(c.category)
  into v_categories
  from public.draw_categories_available(p_room_id) c
  where c.words > 0;

  if v_categories is null then
    raise exception 'مفيش كلمات للفئات المختارة. اختار فئات تانية أو رن supabase/dictionary_seed.sql';
  end if;

  v_candidates := public.draw_deal_words(
    v_session.id,
    v_language,
    v_categories,
    coalesce((public.draw_constants() ->> 'candidates')::int, 2)
  );

  if jsonb_array_length(v_candidates) = 0 then
    raise exception 'مفيش كلمات جديدة للفئات المختارة. زود فئات أو ابدأ ماتش جديد';
  end if;

  select coalesce(count(*), 0) + 1 into v_round_number
  from public.game_rounds gr
  where gr.session_id = v_session.id;

  insert into public.game_rounds (session_id, round_number, payload, started_at)
  values (
    v_session.id,
    v_round_number,
    jsonb_build_object(
      'game', 'draw_guess',
      'state', 'choosing',
      'duration_seconds', 90,
      'categories', v_categories
    ),
    now()
  )
  returning id into v_round_id;

  -- The bus game's BEFORE INSERT trigger writes rooms.round_duration_seconds
  -- into every new round. A drawing round takes its own length instead.
  update public.game_rounds
  set payload = payload || jsonb_build_object(
    'duration_seconds', coalesce(v_room.draw_round_seconds, 90)
  )
  where id = v_round_id;

  insert into public.draw_rounds (round_id, drawer_id, candidates, language)
  values (v_round_id, v_drawer, v_candidates, v_language);

  insert into public.draw_canvas (round_id) values (v_round_id);

  update public.game_sessions
  set current_round = v_round_number
  where id = v_session.id;

  update public.room_players
  set is_ready = false
  where room_id = p_room_id;

  return v_round_id;
end;
$function$;

grant execute on function public.start_draw_round(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7) The drawer picks one of his two words
-- ---------------------------------------------------------------------------
-- The clock starts here, not when the round row was made, so the drawer is not
-- charged for the time he spends choosing. started_at is the one column the
-- countdown and the overdue sweep both read, so moving it is enough.
create or replace function public.choose_draw_word(p_round_id uuid, p_index int)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_draw public.draw_rounds%rowtype;
  v_ended timestamptz;
  v_pick jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select * into v_draw from public.draw_rounds dr where dr.round_id = p_round_id for update;

  if not found then
    raise exception 'This round is not a drawing round';
  end if;

  if v_draw.drawer_id <> v_user_id then
    raise exception 'Only the drawer picks the word';
  end if;

  select gr.ended_at into v_ended from public.game_rounds gr where gr.id = p_round_id;

  if v_ended is not null then
    raise exception 'The round has already ended';
  end if;

  if v_draw.chosen_at is not null then
    raise exception 'The word is already picked';
  end if;

  if p_index is null or p_index < 1 or p_index > jsonb_array_length(v_draw.candidates) then
    raise exception 'Pick one of the two words you were given';
  end if;

  v_pick := v_draw.candidates -> (p_index - 1);

  update public.draw_rounds
  set word = v_pick ->> 'word',
      normalized_word = v_pick ->> 'normalized',
      category = v_pick ->> 'category',
      chosen_at = now()
  where round_id = p_round_id;

  update public.game_rounds
  set started_at = now(),
      payload = coalesce(payload, '{}'::jsonb) || jsonb_build_object('state', 'active')
  where id = p_round_id
    and ended_at is null;

  return v_pick ->> 'word';
end;
$function$;

grant execute on function public.choose_draw_word(uuid, int) to authenticated;

-- One swap of the pair, before the pick. The two new words are dealt the same
-- way as the first pair, and the pick clock restarts with them so a swap at
-- second eleven does not leave him with one second to choose.
create or replace function public.swap_draw_words(p_round_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_draw public.draw_rounds%rowtype;
  v_ended timestamptz;
  v_room_id uuid;
  v_categories text[];
  v_deal jsonb;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  select * into v_draw from public.draw_rounds dr where dr.round_id = p_round_id for update;

  if not found then
    raise exception 'This round is not a drawing round';
  end if;

  if v_draw.drawer_id <> v_uid then
    raise exception 'Only the drawer swaps the words';
  end if;

  select gr.ended_at, gs.room_id
  into v_ended, v_room_id
  from public.game_rounds gr
  join public.game_sessions gs on gs.id = gr.session_id
  where gr.id = p_round_id;

  if v_ended is not null then
    raise exception 'The round has already ended';
  end if;

  if v_draw.chosen_at is not null then
    raise exception 'The word is already picked';
  end if;

  if v_draw.swapped_at is not null then
    raise exception 'The words are swapped once';
  end if;

  select coalesce(array_agg(c.category), array[]::text[])
  into v_categories
  from public.draw_categories_available(v_room_id) c
  where c.words > 0;

  v_deal := public.draw_deal_words(
    (select gr.session_id from public.game_rounds gr where gr.id = p_round_id),
    v_draw.language,
    v_categories,
    coalesce((public.draw_constants() ->> 'candidates')::int, 2)
  );

  -- Nothing new left in the room's categories: he keeps the pair he has.
  if jsonb_array_length(v_deal) = 0 then
    return v_draw.candidates;
  end if;

  update public.draw_rounds
  set candidates = v_deal,
      swapped_at = now(),
      created_at = now()
  where round_id = p_round_id;

  return v_deal;
end;
$function$;

grant execute on function public.swap_draw_words(uuid) to authenticated;

-- The drawer who never picks does not hold the room: after the pick seconds the
-- server picks the first word for him. Called from draw_round_state (so any
-- screen reading the round triggers it), from submit_draw_guess, and from the
-- cron for a room nobody has open.
create or replace function public.pick_word_if_due(p_round_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_draw public.draw_rounds%rowtype;
  v_ended timestamptz;
  v_pick jsonb;
  v_seconds int := coalesce((public.draw_constants() ->> 'pick_seconds')::int, 12);
begin
  select * into v_draw from public.draw_rounds dr where dr.round_id = p_round_id for update;

  if not found or v_draw.chosen_at is not null then
    return false;
  end if;

  if jsonb_array_length(v_draw.candidates) = 0 then
    return false;
  end if;

  select gr.ended_at into v_ended from public.game_rounds gr where gr.id = p_round_id;

  if v_ended is not null then
    return false;
  end if;

  if v_draw.created_at > now() - make_interval(secs => v_seconds::double precision) then
    return false;
  end if;

  v_pick := v_draw.candidates -> 0;

  update public.draw_rounds
  set word = v_pick ->> 'word',
      normalized_word = v_pick ->> 'normalized',
      category = v_pick ->> 'category',
      chosen_at = now()
  where round_id = p_round_id;

  update public.game_rounds
  set started_at = now(),
      payload = coalesce(payload, '{}'::jsonb) || jsonb_build_object('state', 'active')
  where id = p_round_id
    and ended_at is null;

  return true;
end;
$function$;

grant execute on function public.pick_word_if_due(uuid) to authenticated;

-- The cron's half: pick for every drawer whose twelve seconds ran out.
create or replace function public.auto_pick_due_draw_rounds()
returns int
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_picked int := 0;
  v_round_id uuid;
begin
  for v_round_id in
    select dr.round_id
    from public.draw_rounds dr
    join public.game_rounds gr on gr.id = dr.round_id
    join public.game_sessions gs on gs.id = gr.session_id
    join public.rooms r on r.id = gs.room_id
    where dr.chosen_at is null
      and gr.ended_at is null
      and gs.status = 'active'
      and r.status = 'playing'
    for update of dr skip locked
  loop
    if public.pick_word_if_due(v_round_id) then
      v_picked := v_picked + 1;
    end if;
  end loop;

  return v_picked;
end;
$function$;

grant execute on function public.auto_pick_due_draw_rounds() to authenticated;

-- ---------------------------------------------------------------------------
-- 8) What the round screen reads
-- ---------------------------------------------------------------------------
-- One call for the whole screen, because the drawer and the guesser need
-- different halves of the same facts and neither may see the other's. A
-- security-definer function is the only place the word can be masked properly:
-- the table itself is readable by the drawer only.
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

  select jsonb_build_object(
    'user_id', dg.user_id,
    'name', coalesce(rp.display_name, 'لاعب'),
    'points', dg.points
  )
  into v_winner
  from public.draw_guesses dg
  left join public.room_players rp
    on rp.room_id = v_room.id and rp.user_id = dg.user_id
  where dg.round_id = p_round_id and dg.correct
  limit 1;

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
    'letter_count', case when v_draw.chosen_at is not null then length(v_draw.normalized_word) else null end,
    'duration_seconds', v_duration,
    'ends_at', v_ends_at,
    'ended_reason', v_draw.ended_reason,
    'guesses', v_guesses,
    'my_result', v_my_result,
    'my_match_points', v_my_points,
    'winner', case when v_open then null else v_winner end,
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

-- ---------------------------------------------------------------------------
-- 9) A guess
-- ---------------------------------------------------------------------------
-- One call per guess: no autosave, no keystroke streaming. The first correct
-- guess ends the round in the same transaction, which is what pays the points
-- and lets the lobby offer the next drawer without anybody pressing anything.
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
  v_language text;
  v_norm text;
  v_count int;
  v_last timestamptz;
  v_points int := coalesce((public.draw_constants() ->> 'guesser_points')::int, 10);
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

  if v_draw.drawer_id = v_uid then
    raise exception 'The drawer cannot guess his own word';
  end if;

  if exists (
    select 1 from public.draw_guesses dg
    where dg.round_id = p_round_id and dg.user_id = v_uid and dg.correct
  ) then
    return jsonb_build_object('result', 'already');
  end if;

  -- Somebody already got it; the round is ending in the same breath.
  if exists (
    select 1 from public.draw_guesses dg
    where dg.round_id = p_round_id and dg.correct
  ) then
    return jsonb_build_object('result', 'closed');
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
    insert into public.draw_guesses (round_id, user_id, guess, normalized, correct, points)
    values (p_round_id, v_uid, trim(p_text), v_norm, true, v_points)
    on conflict do nothing;

    update public.draw_rounds
    set ended_reason = coalesce(ended_reason, 'guessed')
    where round_id = p_round_id;

    -- The trigger on game_rounds scores the round and, if the target was
    -- reached, puts the room back to waiting.
    update public.game_rounds
    set ended_at = now()
    where id = p_round_id and ended_at is null;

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
-- 10) The canvas snapshot
-- ---------------------------------------------------------------------------
-- The drawer replaces the log every few seconds with the strokes he holds. Not
-- an append: a replace cannot drift from what is on his screen, and the row
-- stays bounded whatever happens. The live strokes never come through here.
create or replace function public.push_canvas(p_round_id uuid, p_ops jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_draw public.draw_rounds%rowtype;
  v_ended timestamptz;
  v_points int := 0;
  v_max_points int := coalesce((public.draw_constants() ->> 'canvas_max_points')::int, 4000);
  v_max_bytes int := coalesce((public.draw_constants() ->> 'canvas_max_bytes')::int, 100000);
  v_stroke jsonb;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if p_ops is null or jsonb_typeof(p_ops) <> 'array' then
    raise exception 'Invalid canvas';
  end if;

  select * into v_draw from public.draw_rounds dr where dr.round_id = p_round_id;

  if not found then
    raise exception 'This round is not a drawing round';
  end if;

  if v_draw.drawer_id <> v_uid then
    raise exception 'Only the drawer writes the canvas';
  end if;

  select gr.ended_at into v_ended from public.game_rounds gr where gr.id = p_round_id;

  if v_ended is not null then
    return jsonb_build_object('saved', false, 'reason', 'ended');
  end if;

  if octet_length(p_ops::text) > v_max_bytes then
    return jsonb_build_object('saved', false, 'reason', 'too_large');
  end if;

  for v_stroke in select * from jsonb_array_elements(p_ops) loop
    v_points := v_points + coalesce(jsonb_array_length(v_stroke -> 'p'), 0) / 2;
  end loop;

  if v_points > v_max_points then
    return jsonb_build_object('saved', false, 'reason', 'too_many_points', 'points', v_points);
  end if;

  update public.draw_canvas
  set ops = p_ops,
      point_count = v_points,
      updated_at = now()
  where round_id = p_round_id;

  return jsonb_build_object('saved', true, 'points', v_points);
end;
$function$;

grant execute on function public.push_canvas(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 11) Ending a round by hand
-- ---------------------------------------------------------------------------
create or replace function public.end_draw_round(p_round_id uuid, p_reason text default 'drawer_ended')
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_uid uuid := auth.uid();
  v_draw public.draw_rounds%rowtype;
  v_room_id uuid;
  v_host uuid;
  v_reason text;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  v_reason := case
                when p_reason in ('drawer_ended', 'host_ended', 'timeout') then p_reason
                else 'drawer_ended'
              end;

  select * into v_draw from public.draw_rounds dr where dr.round_id = p_round_id;

  if not found then
    raise exception 'This round is not a drawing round';
  end if;

  select gs.room_id, r.host_id
  into v_room_id, v_host
  from public.game_rounds gr
  join public.game_sessions gs on gs.id = gr.session_id
  join public.rooms r on r.id = gs.room_id
  where gr.id = p_round_id;

  if not public.is_room_member(v_room_id) then
    raise exception 'Only players in the room can end its round';
  end if;

  if v_uid <> v_draw.drawer_id and v_uid <> v_host then
    raise exception 'Only the drawer or the host can end this round';
  end if;

  update public.draw_rounds
  set ended_reason = coalesce(ended_reason, v_reason)
  where round_id = p_round_id;

  update public.game_rounds
  set ended_at = now()
  where id = p_round_id and ended_at is null;
end;
$function$;

grant execute on function public.end_draw_round(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 12) Scoring a drawing round
-- ---------------------------------------------------------------------------
-- One correct guess, so one guesser and one drawer are paid. Rows go into
-- player_answers, the ledger the profile, the round results and the final
-- results already read, so a draw match totals up like a bus match.
create or replace function public.score_draw_round(p_round_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_draw public.draw_rounds%rowtype;
  v_room_id uuid;
  v_guesser uuid;
  v_guesser_points int := 0;
  v_drawer_points int := coalesce((public.draw_constants() ->> 'drawer_points')::int, 11);
begin
  select * into v_draw from public.draw_rounds dr where dr.round_id = p_round_id;

  if not found then
    return;
  end if;

  select gs.room_id into v_room_id
  from public.game_rounds gr
  join public.game_sessions gs on gs.id = gr.session_id
  where gr.id = p_round_id;

  -- A round that ran out of time with nobody guessing is still a finished
  -- round, and the results screen says why.
  update public.draw_rounds
  set ended_reason = coalesce(ended_reason, 'timeout')
  where round_id = p_round_id;

  select dg.user_id, dg.points
  into v_guesser, v_guesser_points
  from public.draw_guesses dg
  where dg.round_id = p_round_id and dg.correct
  limit 1;

  if v_guesser is null then
    return;
  end if;

  insert into public.player_answers (round_id, user_id, answer_payload, score, submitted_at)
  values (p_round_id, v_guesser, '{}'::jsonb, v_guesser_points, now())
  on conflict (round_id, user_id) do update set score = excluded.score;

  insert into public.player_answers (round_id, user_id, answer_payload, score, submitted_at)
  values (p_round_id, v_draw.drawer_id, '{}'::jsonb, v_drawer_points, now())
  on conflict (round_id, user_id) do update set score = excluded.score;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 13) The round-end trigger learns about the second game
-- ---------------------------------------------------------------------------
-- on_bus_round_finished is the only trigger on game_rounds.ended_at, so the
-- draw branch goes at the top of it and the bus path below is left exactly as it
-- was. The draw match ends on the win target instead of on rounds_per_match.
create or replace function public.on_bus_round_finished()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
DECLARE
    v_room_id uuid;
    v_game_type public.game_type;
    v_rounds_played int;
    v_session_started_at timestamptz;
    v_per_match int;
    v_room_status public.room_status;
    v_newer_sessions int;
    v_target int;
    v_leader int;
BEGIN
    IF OLD.ended_at IS NULL AND NEW.ended_at IS NOT NULL THEN
        SELECT s.room_id, s.started_at, r.rounds_per_match, r.status, r.game_type, r.draw_win_target
        INTO v_room_id, v_session_started_at, v_per_match, v_room_status, v_game_type, v_target
        FROM public.game_sessions s
        JOIN public.rooms r ON r.id = s.room_id
        WHERE s.id = NEW.session_id;

        -- ارسم وخمن: one correct guess pays two people, and the match is over the
        -- moment somebody reaches the win target.
        IF v_game_type = 'draw_guess' THEN
            PERFORM public.score_draw_round(NEW.id);

            IF v_room_id IS NOT NULL AND v_room_status = 'playing' THEN
                SELECT max(t.points) INTO v_leader
                FROM (
                    SELECT pa.user_id, sum(coalesce(pa.score, 0))::int AS points
                    FROM public.game_rounds gr
                    JOIN public.player_answers pa ON pa.round_id = gr.id
                    WHERE gr.session_id = NEW.session_id
                    GROUP BY pa.user_id
                ) t;

                IF v_target IS NOT NULL AND coalesce(v_leader, 0) >= v_target THEN
                    -- Only the room's newest session may reopen it.
                    SELECT count(*) INTO v_newer_sessions
                    FROM public.game_sessions s2
                    WHERE s2.room_id = v_room_id
                      AND s2.started_at > v_session_started_at;

                    IF v_newer_sessions = 0 THEN
                        UPDATE public.game_sessions
                        SET settings = coalesce(settings, '{}'::jsonb)
                                       || jsonb_build_object('match_over', true)
                        WHERE id = NEW.session_id;

                        UPDATE public.rooms
                        SET status = 'waiting',
                            started_at = NULL
                        WHERE id = v_room_id
                          AND status = 'playing';

                        UPDATE public.room_players rp
                        SET is_ready = false
                        WHERE rp.room_id = v_room_id;
                    END IF;
                END IF;
            END IF;

            RETURN NEW;
        END IF;

        PERFORM public.calculate_bus_round_scores(NEW.id);

        -- A match ends with its last round. The room goes back to waiting then,
        -- so the host can start another match in it: a new session from round
        -- one, the points from zero and the settings open again. The rounds and
        -- answers already played stay where they are, under their own session.
        --
        -- How many rounds this match has actually played, counted from the
        -- rounds themselves. The session's current_round is not that number:
        -- it runs one ahead (the first round of a session is stored as round 2
        -- and sets current_round to 2), so comparing it with rounds_per_match
        -- ended every match one round early. A match of three rounds ended
        -- after two.
        SELECT count(*)
        INTO v_rounds_played
        FROM public.game_rounds gr
        WHERE gr.session_id = NEW.session_id
          AND gr.ended_at IS NOT NULL;

        IF v_room_id IS NOT NULL
           AND v_room_status = 'playing'
           AND v_per_match > 0
           AND v_rounds_played >= v_per_match THEN
            -- Only the room's newest session may reopen it: a late write to an
            -- older match must not disturb the one being played now.
            SELECT count(*)
            INTO v_newer_sessions
            FROM public.game_sessions s2
            WHERE s2.room_id = v_room_id
              AND s2.started_at > v_session_started_at;

            IF v_newer_sessions = 0 THEN
                UPDATE public.rooms
                SET status = 'waiting',
                    started_at = NULL
                WHERE id = v_room_id
                  AND status = 'playing';

                -- Everyone marks ready again for the next match, the host
                -- included, so nobody is carried into a new match by the
                -- readiness they gave for the last one.
                UPDATE public.room_players rp
                SET is_ready = false
                WHERE rp.room_id = v_room_id
                  AND EXISTS (
                      SELECT 1
                      FROM public.rooms r2
                      WHERE r2.id = v_room_id
                        AND r2.status = 'waiting'
                  );
            END IF;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

-- The trigger itself is unchanged and already exists; it is recreated here only
-- so this file can be run on a database that never had it.
DROP TRIGGER IF EXISTS calculate_bus_scores_after_finish ON public.game_rounds;

CREATE TRIGGER calculate_bus_scores_after_finish
AFTER UPDATE OF ended_at
ON public.game_rounds
FOR EACH ROW
EXECUTE FUNCTION public.on_bus_round_finished();

-- ---------------------------------------------------------------------------
-- 14) The overdue sweep learns about the second game
-- ---------------------------------------------------------------------------
-- Same job as before, plus the two draw cases: a drawing round closes once its
-- clock has run out from the pick, and a round whose drawer never picked closes
-- after the pick timeout instead of hanging the room forever.
create or replace function public.close_overdue_bus_rounds()
returns int
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_closed int := 0;
  v_round_id uuid;
begin
  -- A drawer who never picked is answered here, not by closing his round: the
  -- server picks for him and the clock then runs from that pick.
  perform public.auto_pick_due_draw_rounds();

  for v_round_id in
    select gr.id
    from public.game_rounds gr
    join public.game_sessions gs on gs.id = gr.session_id
    join public.rooms r on r.id = gs.room_id
    where gr.ended_at is null
      and gs.status = 'active'
      and r.status = 'playing'
      and (
        -- ارسم وخمن, word picked: the clock runs from the pick.
        (
          r.game_type = 'draw_guess'
          and exists (
            select 1 from public.draw_rounds dr
            where dr.round_id = gr.id
              and dr.chosen_at is not null
              and gr.started_at
                  + make_interval(secs => coalesce(
                      case when gr.payload ->> 'duration_seconds' ~ '^[0-9]{1,4}$'
                           then (gr.payload ->> 'duration_seconds')::int end,
                      r.round_duration_seconds,
                      90
                    ))
                  + interval '5 seconds' < now()
          )
        )
        -- Bus Complete, exactly as before. A room set to end on the bus alone
        -- has no clock, so its rounds are never closed here.
        or (
          r.game_type <> 'draw_guess'
          and r.round_end_mode <> 'bus'
          and gr.started_at
              + make_interval(secs => coalesce(
                  case when gr.payload ->> 'duration_seconds' ~ '^[0-9]{1,4}$'
                       then (gr.payload ->> 'duration_seconds')::int end,
                  r.round_duration_seconds,
                  60
                ))
              + interval '5 seconds' < now()
        )
      )
    for update of gr skip locked
  loop
    update public.game_rounds
    set ended_at = now()
    where id = v_round_id
      and ended_at is null;

    v_closed := v_closed + 1;
  end loop;

  return v_closed;
end;
$function$;

grant execute on function public.close_overdue_bus_rounds() to authenticated;

-- ---------------------------------------------------------------------------
-- 15) What to run to see it work
-- ---------------------------------------------------------------------------
-- In the SQL editor, as the host of a draw room that is already playing:
--
--   -- while the room is still waiting: a 10 point target, so one correct guess
--   -- ends the match and the target rule is visible without playing five rounds
--   select public.set_room_draw_win_target('<room id>', 10);
--   select public.set_room_draw_round_seconds('<room id>', 90);
--   select public.start_draw_round('<room id>');            -- returns the round id
--   select public.draw_round_state('<round id>');           -- phase = choosing
--   select public.swap_draw_words('<round id>');            -- one swap of the pair
--   select public.choose_draw_word('<round id>', 1);        -- returns the word
--   -- or wait 12 seconds and read the state: the server picks for him
--   select public.draw_round_state('<round id>');           -- phase = drawing
--   select public.submit_draw_guess('<round id>', 'قطة');   -- as another player
--   --   expect {"result": "correct", "points": 10}
--   select * from public.player_answers where round_id = '<round id>';
--   --   expect two rows: the guesser 10, the drawer 11
--   select status from public.rooms where id = '<room id>';
--   --   expect waiting: with a 10 point target, that guess was the match
--
-- A guess made from the SQL editor runs as the same auth.uid() as the host, so
-- to try the guesser side, either log in as another player or set the request
-- claim: select set_config('request.jwt.claims', '{"sub":"<other user id>"}', true);
