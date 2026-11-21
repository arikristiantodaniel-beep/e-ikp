-- Enable unit-scoped simple investigations from the existing unit account.
-- Users can only read and investigate submitted Biru/Hijau reports in their unit.

alter table public.ikp_investigations
  add column if not exists problem_category text
    check (problem_category in ('CMP', 'SDP')),
  add column if not exists timeline_entries jsonb not null default '[]'::jsonb,
  add column if not exists action_entries jsonb not null default '[]'::jsonb,
  add column if not exists recommendation_entries jsonb not null default '[]'::jsonb;

alter table public.ikp_investigations
  alter column timeline drop not null,
  alter column problem drop not null,
  alter column immediate_cause drop not null,
  alter column root_cause drop not null,
  alter column contributor_component drop not null,
  alter column contributor_subcomponent drop not null,
  alter column action_taken drop not null,
  alter column action_owner drop not null,
  alter column action_date drop not null,
  alter column recommendation_short_term drop not null,
  alter column recommendation_medium_term drop not null,
  alter column recommendation_long_term drop not null,
  alter column manager_name drop not null,
  alter column investigation_start_date drop not null;

alter table public.ikp_investigations
  alter column created_by set default auth.uid();

create unique index if not exists ikp_investigations_one_per_report_idx
  on public.ikp_investigations (report_id);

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

revoke all on public.ikp_investigations from public, anon, authenticated;
grant select, insert on public.ikp_investigations to authenticated;

comment on column public.ikp_investigations.timeline_entries is
  'Structured rows for the printable simple-investigation timeline.';
comment on column public.ikp_investigations.action_entries is
  'Structured action, owner, and date rows for the printable simple-investigation form.';
comment on column public.ikp_investigations.recommendation_entries is
  'Structured short-, medium-, and long-term recommendations for the printable form.';
