drop policy if exists "Reporters can request report changes"
  on public.incident_edit_requests;

create policy "Reporters can request report changes"
on public.incident_edit_requests
for insert
to authenticated
with check (
  requested_by = (select auth.uid())
  and status = 'pending'
  and reviewed_by is null
  and reviewed_at is null
  and completed_at is null
  and exists (
    select 1
    from public.incident_reports report
    join public.user_profiles profile on profile.id = (select auth.uid())
    where report.id = incident_edit_requests.report_id
      and coalesce(report.current_owner_id, report.created_by) = (select auth.uid())
      and profile.role = 'pelapor'
      and profile.unit = report.room
  )
);
