drop policy if exists "Reporters can delete their own unreviewed reports" on public.incident_reports;

drop policy if exists "PMKP can delete incident reports" on public.incident_reports;
create policy "PMKP can delete incident reports"
on public.incident_reports
for delete
to authenticated
using (
  exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pmkp'
  )
);

drop policy if exists "PMKP can delete report attachments" on storage.objects;
create policy "PMKP can delete report attachments"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'ikp-attachments'
  and exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pmkp'
  )
);
