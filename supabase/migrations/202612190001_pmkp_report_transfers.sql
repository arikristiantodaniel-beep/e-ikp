alter table public.incident_reports
  add column if not exists current_owner_id uuid references auth.users(id) on delete set null;

alter table public.incident_reports
  alter column current_owner_id set default auth.uid();

create table if not exists public.incident_report_transfers (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.incident_reports(id) on delete cascade,
  from_unit text not null,
  from_owner_id uuid references auth.users(id) on delete set null,
  from_email text,
  to_unit text not null,
  to_owner_id uuid references auth.users(id) on delete set null,
  to_email text,
  reason text not null check (char_length(btrim(reason)) >= 10),
  transferred_by uuid references auth.users(id) on delete set null,
  transferred_by_email text,
  previous_verification jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists incident_report_transfers_report_created_idx
  on public.incident_report_transfers (report_id, created_at desc);

do $$
begin
  if not exists (
    select 1 from pg_publication where pubname = 'supabase_realtime'
  ) then
    raise exception 'Publication supabase_realtime does not exist.';
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'incident_report_transfers'
  ) then
    execute 'alter publication supabase_realtime add table public.incident_report_transfers';
  end if;
end;
$$;

alter table public.incident_report_transfers enable row level security;
revoke all on public.incident_report_transfers from public, anon, authenticated;
grant select on public.incident_report_transfers to authenticated;

drop policy if exists "PMKP can read report transfer history" on public.incident_report_transfers;
create policy "PMKP can read report transfer history"
on public.incident_report_transfers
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

create or replace function public.list_pmkp_reporter_accounts()
returns table (user_id uuid, email text, unit text)
language sql
security definer
set search_path = ''
as $$
  select profile.id, account.email, profile.unit
  from public.user_profiles profile
  join auth.users account on account.id = profile.id
  where profile.role = 'pelapor'
    and account.email is not null
    and exists (
      select 1
      from public.user_profiles pmkp
      where pmkp.id = (select auth.uid())
        and pmkp.role = 'pmkp'
    )
  order by profile.unit, account.email;
$$;

revoke all on function public.list_pmkp_reporter_accounts() from public, anon;
grant execute on function public.list_pmkp_reporter_accounts() to authenticated;

create or replace function public.transfer_incident_report(
  p_report_id uuid,
  p_target_user_id uuid,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  report_row public.incident_reports%rowtype;
  target_profile public.user_profiles%rowtype;
  source_owner_id uuid;
  source_email text;
  target_email text;
  pmkp_email text;
  transfer_id uuid;
begin
  if not exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pmkp'
  ) then
    raise insufficient_privilege using message = 'Only PMKP can transfer incident reports';
  end if;

  if p_reason is null or char_length(btrim(p_reason)) < 10 then
    raise check_violation using message = 'Transfer reason must contain at least 10 characters';
  end if;

  select report.*
  into report_row
  from public.incident_reports report
  where report.id = p_report_id
  for update;

  if not found then
    raise no_data_found using message = 'Incident report does not exist';
  end if;

  select profile.*
  into target_profile
  from public.user_profiles profile
  where profile.id = p_target_user_id
    and profile.role = 'pelapor';

  if not found then
    raise check_violation using message = 'Target account must have the Pelapor role';
  end if;

  source_owner_id := coalesce(report_row.current_owner_id, report_row.created_by);
  if source_owner_id = p_target_user_id then
    raise check_violation using message = 'Report is already assigned to this account';
  end if;

  if exists (
    select 1
    from public.incident_edit_requests request
    where request.report_id = p_report_id
      and request.status in ('pending', 'approved')
  ) then
    raise check_violation using message = 'Resolve the open correction request before transferring this report';
  end if;

  select account.email into source_email
  from auth.users account
  where account.id = source_owner_id;

  select account.email into target_email
  from auth.users account
  where account.id = p_target_user_id;

  select account.email into pmkp_email
  from auth.users account
  where account.id = auth.uid();

  insert into public.incident_report_transfers (
    report_id,
    from_unit,
    from_owner_id,
    from_email,
    to_unit,
    to_owner_id,
    to_email,
    reason,
    transferred_by,
    transferred_by_email,
    previous_verification
  )
  values (
    report_row.id,
    report_row.room,
    source_owner_id,
    source_email,
    target_profile.unit,
    p_target_user_id,
    target_email,
    btrim(p_reason),
    auth.uid(),
    pmkp_email,
    jsonb_build_object(
      'receiver_name', report_row.receiver_name,
      'receiver_signature_path', report_row.receiver_signature_path,
      'received_at', report_row.received_at,
      'verified_by', report_row.verified_by,
      'verified_at', report_row.verified_at,
      'final_grade', report_row.final_grade
    )
  )
  returning id into transfer_id;

  perform set_config('eikp.pmkp_transfer_id', transfer_id::text, true);

  update public.incident_reports
  set room = target_profile.unit,
      current_owner_id = p_target_user_id,
      receiver_name = null,
      receiver_signature_path = null,
      received_at = null,
      verified_by = null,
      verified_at = null,
      final_grade = null,
      status = 'submitted'
  where id = report_row.id;

  return transfer_id;
end;
$$;

revoke all on function public.transfer_incident_report(uuid, uuid, text) from public, anon;
grant execute on function public.transfer_incident_report(uuid, uuid, text) to authenticated;

drop policy if exists "Reporters can submit reports for their unit" on public.incident_reports;
create policy "Reporters can submit reports for their unit"
on public.incident_reports
for insert
to authenticated
with check (
  created_by = (select auth.uid())
  and current_owner_id = (select auth.uid())
  and exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pelapor'
      and profile.unit = incident_reports.room
  )
);

drop policy if exists "Reporters can read their own reports" on public.incident_reports;
create policy "Reporters can read their own reports"
on public.incident_reports
for select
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
);

drop policy if exists "Reporters can verify or apply an approved correction" on public.incident_reports;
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
        and request.status = 'completed'
    )
  )
);

drop policy if exists "Reporters can request report changes" on public.incident_edit_requests;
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
  and not exists (
    select 1
    from public.incident_edit_requests existing
    where existing.report_id = incident_edit_requests.report_id
      and existing.status in ('pending', 'approved')
  )
);

drop policy if exists "Reporters can read transferred report attachments" on storage.objects;
create policy "Reporters can read transferred report attachments"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'ikp-attachments'
  and exists (
    select 1
    from public.incident_reports report
    join public.user_profiles profile on profile.id = (select auth.uid())
    where coalesce(report.current_owner_id, report.created_by) = (select auth.uid())
      and profile.role = 'pelapor'
      and profile.unit = report.room
      and (
        report.attachment_path = storage.objects.name
        or report.reporter_signature_path = storage.objects.name
      )
  )
);

create or replace function public.guard_and_audit_report_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  old_values jsonb;
  new_values jsonb;
  changed_values jsonb;
  request_id uuid;
  requested_fields text[];
  transfer_context_id uuid;
  transfer_record public.incident_report_transfers%rowtype;
begin
  transfer_context_id := nullif(current_setting('eikp.pmkp_transfer_id', true), '')::uuid;
  if transfer_context_id is not null then
    select transfer.*
    into transfer_record
    from public.incident_report_transfers transfer
    where transfer.id = transfer_context_id
      and transfer.report_id = old.id
      and transfer.transferred_by = auth.uid();

    if not found
      or new.room is distinct from transfer_record.to_unit
      or new.current_owner_id is distinct from transfer_record.to_owner_id
      or new.receiver_name is not null
      or new.receiver_signature_path is not null
      or new.received_at is not null
      or new.verified_by is not null
      or new.verified_at is not null
      or new.final_grade is not null
      or new.status <> 'submitted'
      or (to_jsonb(new) - array[
        'room', 'current_owner_id', 'receiver_name', 'receiver_signature_path',
        'received_at', 'verified_by', 'verified_at', 'final_grade', 'status',
        'initial_grade', 'updated_at'
      ]) is distinct from (to_jsonb(old) - array[
        'room', 'current_owner_id', 'receiver_name', 'receiver_signature_path',
        'received_at', 'verified_by', 'verified_at', 'final_grade', 'status',
        'initial_grade', 'updated_at'
      ]) then
      raise insufficient_privilege using message = 'Invalid report transfer update';
    end if;

    return new;
  end if;

  old_values := to_jsonb(old) - array[
    'id', 'report_code', 'created_by', 'current_owner_id', 'room', 'initial_grade', 'final_grade',
    'receiver_name', 'receiver_signature_path', 'received_at', 'verified_by',
    'verified_at', 'status', 'created_at', 'updated_at'
  ];
  new_values := to_jsonb(new) - array[
    'id', 'report_code', 'created_by', 'current_owner_id', 'room', 'initial_grade', 'final_grade',
    'receiver_name', 'receiver_signature_path', 'received_at', 'verified_by',
    'verified_at', 'status', 'created_at', 'updated_at'
  ];

  select jsonb_object_agg(old_field.key, jsonb_build_object(
    'before', old_field.value,
    'after', new_field.value
  ))
  into changed_values
  from jsonb_each(old_values) as old_field(key, value)
  join jsonb_each(new_values) as new_field(key, value) using (key)
  where old_field.value is distinct from new_field.value;

  if changed_values is not null then
    if old.receiver_name is distinct from new.receiver_name
      or old.receiver_signature_path is distinct from new.receiver_signature_path
      or old.received_at is distinct from new.received_at then
      raise insufficient_privilege using message = 'Report corrections and Karu verification must be separate actions';
    end if;

    select request.id, request.requested_fields
    into request_id, requested_fields
    from public.incident_edit_requests request
    where request.report_id = old.id
      and request.requested_by = auth.uid()
      and request.status = 'approved'
    for update;

    if request_id is null then
      raise insufficient_privilege using message = 'PMKP approval is required before changing a submitted report';
    end if;

    if exists (
      select 1
      from jsonb_object_keys(changed_values) as changed_field(key)
      where not (
        (changed_field.key = any(array[
          'patient_name', 'medical_record_number', 'patient_age', 'age_group', 'gender', 'payer'
        ]) and 'patient_data' = any(requested_fields))
        or (changed_field.key = any(array[
          'incident_date', 'incident_time', 'incident_summary', 'chronology', 'incident_type',
          'related_service', 'impact', 'probability', 'incident_concerns', 'incident_location',
          'responsible_department', 'immediate_action', 'action_taken_by', 'happened_before',
          'previous_prevention'
        ]) and 'incident_details' = any(requested_fields))
        or (changed_field.key = any(array[
          'first_reporter', 'reporter_name', 'reported_at'
        ]) and 'reporter_details' = any(requested_fields))
        or (changed_field.key = 'attachment_path' and 'attachments' = any(requested_fields))
      )
    ) then
      raise insufficient_privilege using message = 'The correction includes fields not approved by PMKP';
    end if;

    insert into public.incident_edit_request_audit (
      request_id, report_id, changed_by, changes
    )
    values (
      request_id,
      old.id,
      auth.uid(),
      changed_values || jsonb_build_object(
        'receiver_name', jsonb_build_object('before', old.receiver_name, 'after', null),
        'receiver_signature_path', jsonb_build_object('before', old.receiver_signature_path, 'after', null),
        'received_at', jsonb_build_object('before', old.received_at, 'after', null)
      )
    );

    update public.incident_edit_requests
    set status = 'completed',
        completed_at = now(),
        updated_at = now()
    where id = request_id;

    new.receiver_name := null;
    new.receiver_signature_path := null;
    new.received_at := null;
    new.verified_by := null;
    new.verified_at := null;
    new.final_grade := null;
    new.status := 'submitted';
    return new;
  end if;

  if old.receiver_name is distinct from new.receiver_name
    or old.receiver_signature_path is distinct from new.receiver_signature_path
    or old.received_at is distinct from new.received_at then
    if old.status <> 'submitted'
      or old.receiver_signature_path is not null
      or new.status <> 'submitted'
      or nullif(btrim(new.receiver_name), '') is null
      or new.receiver_signature_path is null
      or new.received_at is null
      or new.receiver_signature_path not like (
        auth.uid()::text || '/' || old.id::text || '/receiver-signature-%'
      )
      or old.verified_by is not null
      or old.verified_at is not null then
      raise insufficient_privilege using message = 'Karu verification requires a new signature for an unverified report';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.guard_and_audit_report_changes() from public, anon, authenticated;

comment on column public.incident_reports.current_owner_id is
  'Current Pelapor account responsible for the report. created_by remains the immutable original submitter.';
comment on table public.incident_report_transfers is
  'Audit trail for PMKP report transfers; transfer keeps the report ID and requires Karu verification again.';

notify pgrst, 'reload schema';
