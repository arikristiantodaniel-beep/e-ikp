-- Allow reporters to correct or remove their own reports before review starts.

drop policy if exists "Reporters can read their own reports" on public.incident_reports;
create policy "Reporters can read their own reports"
on public.incident_reports
for select
to authenticated
using (
  created_by = (select auth.uid())
  and exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pelapor'
      and profile.unit = incident_reports.room
  )
);

drop policy if exists "Reporters can update their own unreviewed reports" on public.incident_reports;
create policy "Reporters can update their own unreviewed reports"
on public.incident_reports
for update
to authenticated
using (
  created_by = (select auth.uid())
  and status = 'submitted'
  and receiver_name is null
  and receiver_signature_path is null
  and received_at is null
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
  and receiver_name is null
  and receiver_signature_path is null
  and received_at is null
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
  and receiver_name is null
  and receiver_signature_path is null
  and received_at is null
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

revoke update on public.incident_reports from public, anon, authenticated;
grant update (
  reported_at,
  patient_name,
  medical_record_number,
  patient_age,
  age_group,
  gender,
  payer,
  incident_date,
  incident_time,
  incident_summary,
  chronology,
  incident_type,
  related_service,
  impact,
  probability,
  first_reporter,
  incident_concerns,
  incident_location,
  responsible_department,
  immediate_action,
  action_taken_by,
  happened_before,
  previous_prevention,
  reporter_name,
  attachment_path
) on public.incident_reports to authenticated;

revoke delete on public.incident_reports from public, anon, authenticated;
grant delete on public.incident_reports to authenticated;

create or replace function public.set_incident_initial_grade()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  impact_value integer;
  probability_value integer;
begin
  if new.impact !~ '^[1-5]$' or new.probability !~ '^[1-5]$' then
    raise exception 'Impact and probability must be between 1 and 5';
  end if;

  impact_value := new.impact::integer;
  probability_value := new.probability::integer;

  new.initial_grade := case
    when probability_value <= 2 and impact_value <= 2 then 'BIRU'::public.ikp_grade
    when probability_value <= 2 and impact_value = 3 then 'HIJAU'::public.ikp_grade
    when probability_value <= 2 and impact_value = 4 then 'KUNING'::public.ikp_grade
    when probability_value <= 2 then 'MERAH'::public.ikp_grade
    when probability_value = 3 and impact_value = 1 then 'BIRU'::public.ikp_grade
    when probability_value = 3 and impact_value = 2 then 'HIJAU'::public.ikp_grade
    when probability_value = 3 and impact_value = 3 then 'KUNING'::public.ikp_grade
    when probability_value = 3 then 'MERAH'::public.ikp_grade
    when impact_value <= 2 then 'HIJAU'::public.ikp_grade
    when impact_value = 3 then 'KUNING'::public.ikp_grade
    else 'MERAH'::public.ikp_grade
  end;
  return new;
end;
$$;

drop trigger if exists incident_reports_set_initial_grade on public.incident_reports;
create trigger incident_reports_set_initial_grade
before insert or update on public.incident_reports
for each row execute function public.set_incident_initial_grade();
