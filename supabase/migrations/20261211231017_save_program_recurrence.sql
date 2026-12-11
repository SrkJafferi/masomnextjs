-- Save the selected occurrence and add any missing dates in one transaction.
create or replace function public.save_program_recurrence(
  p_program jsonb,
  p_dates date[],
  p_id uuid default null
)
returns table (
  program_id uuid,
  created_count integer,
  skipped_count integer,
  previous_poster_path text
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_program public.programs;
  v_original public.programs;
  v_group_id uuid;
  v_dates date[];
  -- The same whitespace characters matched by JavaScript's \s in the preview.
  v_spaces constant text := U&'[\0009-\000D\0020\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]+';
  v_title text;
begin
  if not public.is_admin() then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  if coalesce(cardinality(p_dates), 0) not between 1 and 366 then
    raise exception 'Invalid repeat dates' using errcode = '22023';
  end if;

  v_program := jsonb_populate_record(null::public.programs, p_program);
  v_title := lower(btrim(regexp_replace(v_program.title, v_spaces, ' ', 'g')));

  -- Serialize recurrence saves so concurrent requests cannot both add the
  -- same dates. Ordinary program reads and other CMS tables are unaffected.
  perform pg_advisory_xact_lock(267063, 1);

  if p_id is not null then
    select * into strict v_original
    from public.programs
    where id = p_id
    for update;

    if not (p_program ? 'poster_path') then
      v_program.poster_path := v_original.poster_path;
    end if;
  end if;

  v_group_id := coalesce(v_original.recurrence_group_id, gen_random_uuid());
  v_dates := array(
    select distinct d.start_date
    from unnest(p_dates) as d(start_date)
    where d.start_date is not null
      and (p_id is null or d.start_date <> v_program.start_date)
  );

  with inserted as (
    insert into public.programs (
      title, description, poster_path, start_date, end_date, start_time,
      end_time, location, link_url, is_published, sort_order, recurrence_group_id
    )
    select
      v_program.title,
      v_program.description,
      v_program.poster_path,
      d.start_date,
      d.start_date + (v_program.end_date - v_program.start_date),
      v_program.start_time,
      v_program.end_time,
      v_program.location,
      v_program.link_url,
      v_program.is_published,
      v_program.sort_order,
      v_group_id
    from unnest(v_dates) as d(start_date)
    where not exists (
      select 1
      from public.programs as p
      where p.start_date = d.start_date
        and (p_id is null or p.id <> p_id)
        and left(p.start_time::text, 5) is not distinct from left(v_program.start_time::text, 5)
        and lower(btrim(regexp_replace(p.title, v_spaces, ' ', 'g'))) = v_title
    )
    returning id
  )
  select (array_agg(id))[1], count(*)::integer
  into program_id, created_count
  from inserted;

  if p_id is not null then
    update public.programs
    set title = v_program.title,
        description = v_program.description,
        poster_path = v_program.poster_path,
        start_date = v_program.start_date,
        end_date = v_program.end_date,
        start_time = v_program.start_time,
        end_time = v_program.end_time,
        location = v_program.location,
        link_url = v_program.link_url,
        is_published = v_program.is_published,
        sort_order = v_program.sort_order,
        recurrence_group_id = case
          when created_count > 0 then v_group_id
          else v_original.recurrence_group_id
        end
    where id = p_id;
    if not found then
      raise no_data_found;
    end if;
    program_id := p_id;
    previous_poster_path := v_original.poster_path;
  end if;

  skipped_count := cardinality(v_dates) - created_count;
  return next;
end;
$$;

revoke execute on function public.save_program_recurrence(jsonb, date[], uuid)
  from public, anon;
grant execute on function public.save_program_recurrence(jsonb, date[], uuid)
  to authenticated;
