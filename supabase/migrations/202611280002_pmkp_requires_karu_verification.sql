drop policy if exists "Reporters can update their own unreviewed reports" on public.incident_reports;
create policy "Reporters can update their own unreviewed reports"
on public.incident_reports
for update
to authenticated
using (
  created_by = (select auth.uid())
  and status = 'submitted'
  and final_grade is null
  and verified_by is null
  and verified_at is null
  and receiver_signature_path is null
  and exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pelapor'
      and profile.unit = incident_reports.room
  )
)
with check (
  created_by = (select auth.uid())
  and status = 'submitted'
  and final_grade is null
  and verified_by is null
  and verified_at is null
  and (
    (
      receiver_name is null
      and receiver_signature_path is null
      and received_at is null
    )
    or (
      nullif(btrim(receiver_name), '') is not null
      and receiver_signature_path is not null
      and received_at is not null
    )
  )
  and exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pelapor'
      and profile.unit = incident_reports.room
  )
);

drop policy if exists "PMKP can read all incident reports" on public.incident_reports;
create policy "PMKP can read Karu-verified incident reports"
on public.incident_reports
for select
to authenticated
using (
  receiver_name is not null
  and receiver_signature_path is not null
  and received_at is not null
  and exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pmkp'
  )
);

drop policy if exists "PMKP can read all investigations" on public.ikp_investigations;
create policy "PMKP can read investigations for Karu-verified reports"
on public.ikp_investigations
for select
to authenticated
using (
  exists (
    select 1
    from public.incident_reports report
    where report.id = ikp_investigations.report_id
      and report.receiver_name is not null
      and report.receiver_signature_path is not null
      and report.received_at is not null
      and exists (
        select 1
        from public.user_profiles profile
        where profile.id = (select auth.uid())
          and profile.role = 'pmkp'
      )
  )
);

drop policy if exists "PMKP can read report triage" on public.pmkp_report_triage;
create policy "PMKP can read triage for Karu-verified reports"
on public.pmkp_report_triage
for select
to authenticated
using (
  exists (
    select 1
    from public.incident_reports report
    where report.id = pmkp_report_triage.report_id
      and report.receiver_name is not null
      and report.receiver_signature_path is not null
      and report.received_at is not null
      and exists (
        select 1
        from public.user_profiles profile
        where profile.id = (select auth.uid())
          and profile.role = 'pmkp'
      )
  )
);

drop policy if exists "PMKP can create report triage" on public.pmkp_report_triage;
create policy "PMKP can create report triage"
on public.pmkp_report_triage
for insert
to authenticated
with check (
  received_by = (select auth.uid())
  and updated_by = (select auth.uid())
  and exists (
    select 1
    from public.incident_reports report
    where report.id = pmkp_report_triage.report_id
      and report.receiver_name is not null
      and report.receiver_signature_path is not null
      and report.received_at is not null
  )
  and exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pmkp'
  )
);

drop policy if exists "PMKP can update report triage" on public.pmkp_report_triage;
create policy "PMKP can update report triage"
on public.pmkp_report_triage
for update
to authenticated
using (
  exists (
    select 1
    from public.incident_reports report
    where report.id = pmkp_report_triage.report_id
      and report.receiver_name is not null
      and report.receiver_signature_path is not null
      and report.received_at is not null
  )
  and exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pmkp'
  )
)
with check (
  updated_by = (select auth.uid())
  and exists (
    select 1
    from public.incident_reports report
    where report.id = pmkp_report_triage.report_id
      and report.receiver_name is not null
      and report.receiver_signature_path is not null
      and report.received_at is not null
  )
  and exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pmkp'
  )
);
