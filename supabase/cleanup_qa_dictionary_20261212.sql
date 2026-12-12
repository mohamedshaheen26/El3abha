-- One-time production QA cleanup. Run once in the Supabase SQL editor.
-- One atomic statement. Any mismatch raises an exception and rolls back.
do $cleanup$
declare
  v_words constant text[] := array['قنوليش', 'قمومبيش', 'قزروفيك'];
  v_at constant timestamptz := '2026-12-12T22:41:35.740580+00:00';
  v_before integer;
  v_deleted integer;
  v_after integer;
begin
  select count(*) into v_before from (
    select id from public.dictionary_entries
    where language = 'ar' and category = 'boy' and source = 'vote'
      and created_at = v_at and word = any(v_words)
    for update
  ) as exact_qa_rows;
  if v_before <> 3 then
    raise exception 'Expected exactly 3 QA rows; found %. Nothing deleted.', v_before;
  end if;

  delete from public.dictionary_entries
  where language = 'ar' and category = 'boy' and source = 'vote'
    and created_at = v_at and word = any(v_words);
  get diagnostics v_deleted = row_count;

  select count(*) into v_after from public.dictionary_entries
  where language = 'ar' and category = 'boy' and source = 'vote'
    and created_at = v_at and word = any(v_words);
  if v_deleted <> 3 or v_after <> 0 then
    raise exception 'Unexpected cleanup counts: before %, deleted %, remaining %. Rolled back.',
      v_before, v_deleted, v_after;
  end if;
  raise notice 'QA rows before: %; deleted: %; remaining: %.', v_before, v_deleted, v_after;
end;
$cleanup$;
