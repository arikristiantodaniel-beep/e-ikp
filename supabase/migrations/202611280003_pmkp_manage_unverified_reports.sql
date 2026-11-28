drop policy if exists "PMKP can read Karu-verified incident reports" on public.incident_reports;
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
