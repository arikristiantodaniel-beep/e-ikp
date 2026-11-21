-- Use the existing unit Pelapor account for simple investigations.
-- Anyone using that unit account can investigate submitted Biru/Hijau reports in that unit.

drop policy if exists "Karu can read low-risk reports in their unit" on public.incident_reports;
drop policy if exists "Karu can read investigations in their unit" on public.ikp_investigations;
drop policy if exists "Karu can create investigations in their unit" on public.ikp_investigations;

drop policy if exists "Unit reporters can read low-risk reports for investigation" on public.incident_reports;
create policy "Unit reporters can read low-risk reports for investigation"
on public.incident_reports
for select
to authenticated
using (
  status in ('submitted', 'investigating')
  and coalesce(final_grade, initial_grade) in ('BIRU', 'HIJAU')
  and exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pelapor'
      and profile.unit = incident_reports.room
  )
);

drop policy if exists "Unit reporters can read investigations in their unit" on public.ikp_investigations;
create policy "Unit reporters can read investigations in their unit"
on public.ikp_investigations
for select
to authenticated
using (
  exists (
    select 1
    from public.incident_reports report
    join public.user_profiles profile on profile.id = (select auth.uid())
    where report.id = ikp_investigations.report_id
      and profile.role = 'pelapor'
      and profile.unit = report.room
      and report.status in ('submitted', 'investigating')
      and coalesce(report.final_grade, report.initial_grade) in ('BIRU', 'HIJAU')
  )
);

drop policy if exists "Unit reporters can create investigations in their unit" on public.ikp_investigations;
create policy "Unit reporters can create investigations in their unit"
on public.ikp_investigations
for insert
to authenticated
with check (
  created_by = (select auth.uid())
  and exists (
    select 1
    from public.incident_reports report
    join public.user_profiles profile on profile.id = (select auth.uid())
    where report.id = ikp_investigations.report_id
      and profile.role = 'pelapor'
      and profile.unit = report.room
      and report.status = 'submitted'
      and coalesce(report.final_grade, report.initial_grade) in ('BIRU', 'HIJAU')
  )
);
