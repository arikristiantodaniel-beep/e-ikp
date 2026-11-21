-- Store receipt signatures while keeping reports editable under the shared unit account.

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
  and exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pelapor'
      and profile.unit = incident_reports.room
  )
);

drop policy if exists "Reporters can delete their own unreviewed reports" on public.incident_reports;
create policy "Reporters can delete their own unreviewed reports"
on public.incident_reports
for delete
to authenticated
using (
  created_by = (select auth.uid())
  and status = 'submitted'
  and final_grade is null
  and verified_by is null
  and verified_at is null
  and exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pelapor'
      and profile.unit = incident_reports.room
  )
);

grant update (
  receiver_name,
  receiver_signature_path,
  received_at
) on public.incident_reports to authenticated;
