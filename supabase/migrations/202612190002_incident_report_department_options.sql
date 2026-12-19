create table if not exists public.incident_report_department_options (
  name text primary key
    check (name = btrim(name) and char_length(name) between 2 and 80),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade
);

create unique index if not exists incident_report_department_options_name_lower_uidx
  on public.incident_report_department_options (lower(name));

alter table public.incident_report_department_options enable row level security;

revoke all on public.incident_report_department_options from anon, authenticated;
grant select on public.incident_report_department_options to authenticated;
grant insert (name) on public.incident_report_department_options to authenticated;

drop policy if exists "Authenticated users can read report departments"
  on public.incident_report_department_options;
create policy "Authenticated users can read report departments"
  on public.incident_report_department_options
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.user_profiles profile
      where profile.id = (select auth.uid())
    )
  );

drop policy if exists "Profile users can add report departments"
  on public.incident_report_department_options;
create policy "Profile users can add report departments"
  on public.incident_report_department_options
  for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1
      from public.user_profiles profile
      where profile.id = (select auth.uid())
    )
  );

notify pgrst, 'reload schema';
