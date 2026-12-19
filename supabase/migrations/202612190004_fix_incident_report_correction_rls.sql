drop policy if exists "Reporters can verify or apply an approved correction"
  on public.incident_reports;

create policy "Reporters can verify or apply an approved correction"
on public.incident_reports
for update
to authenticated
using (
  coalesce(current_owner_id, created_by) = (select auth.uid())
  and exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pelapor'
      and profile.unit = incident_reports.room
  )
  and (
    (
      status = 'submitted'
      and receiver_signature_path is null
      and verified_by is null
      and verified_at is null
      and not exists (
        select 1
        from public.incident_edit_requests request
        where request.report_id = incident_reports.id
          and request.status in ('pending', 'approved')
      )
    )
    or exists (
      select 1
      from public.incident_edit_requests request
      where request.report_id = incident_reports.id
        and request.requested_by = (select auth.uid())
        and request.status in ('approved', 'completed')
    )
  )
)
with check (
  created_by = incident_reports.created_by
  and coalesce(current_owner_id, created_by) = (select auth.uid())
  and exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pelapor'
      and profile.unit = incident_reports.room
  )
  and (
    (
      status = 'submitted'
      and receiver_name is not null
      and receiver_signature_path is not null
      and received_at is not null
      and not exists (
        select 1
        from public.incident_edit_requests request
        where request.report_id = incident_reports.id
          and request.status in ('pending', 'approved')
      )
    )
    or exists (
      select 1
      from public.incident_edit_requests request
      where request.report_id = incident_reports.id
        and request.requested_by = (select auth.uid())
        and request.status in ('approved', 'completed')
    )
  )
);
