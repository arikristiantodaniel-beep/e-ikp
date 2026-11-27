-- Enable PMKP dashboard subscriptions; row visibility remains controlled by RLS.
do $$
begin
  if not exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) then
    raise exception 'Publication supabase_realtime does not exist.';
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'incident_reports'
  ) then
    execute 'alter publication supabase_realtime add table public.incident_reports';
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'ikp_investigations'
  ) then
    execute 'alter publication supabase_realtime add table public.ikp_investigations';
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'pmkp_report_triage'
  ) then
    execute 'alter publication supabase_realtime add table public.pmkp_report_triage';
  end if;
end;
$$;
