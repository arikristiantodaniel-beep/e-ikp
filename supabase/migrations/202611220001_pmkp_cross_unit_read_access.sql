-- PMKP may review submitted reports and their investigations across all units.
-- These are read-only policies; existing reporter policies remain unchanged.

drop policy if exists "PMKP can read all incident reports" on public.incident_reports;
create policy "PMKP can read all incident reports"
on public.incident_reports
for select
to authenticated
using (
  exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pmkp'
  )
);

drop policy if exists "PMKP can read all investigations" on public.ikp_investigations;
create policy "PMKP can read all investigations"
on public.ikp_investigations
for select
to authenticated
using (
  exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pmkp'
  )
);
