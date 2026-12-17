create table if not exists public.incident_edit_requests (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.incident_reports(id) on delete cascade,
  requested_by uuid not null references auth.users(id) on delete restrict,
  reason text not null check (length(btrim(reason)) >= 10),
  requested_fields text[] not null
    check (
      cardinality(requested_fields) > 0
      and requested_fields <@ array['patient_data', 'incident_details', 'reporter_details', 'attachments']::text[]
    ),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'completed')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  decision_note text,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists incident_edit_requests_report_created_idx
  on public.incident_edit_requests (report_id, created_at desc);
create index if not exists incident_edit_requests_status_created_idx
  on public.incident_edit_requests (status, created_at desc);
create unique index if not exists incident_edit_requests_one_open_per_report_idx
  on public.incident_edit_requests (report_id)
  where status in ('pending', 'approved');

create table if not exists public.incident_edit_request_audit (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.incident_edit_requests(id) on delete cascade,
  report_id uuid not null references public.incident_reports(id) on delete cascade,
  changed_by uuid references auth.users(id) on delete set null,
  changes jsonb not null,
  created_at timestamptz not null default now()
);

alter table public.incident_edit_requests enable row level security;
alter table public.incident_edit_request_audit enable row level security;

drop policy if exists "Reporters and PMKP can read edit requests" on public.incident_edit_requests;
create policy "Reporters and PMKP can read edit requests"
on public.incident_edit_requests
for select
to authenticated
using (
  requested_by = (select auth.uid())
  or exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pmkp'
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
      and report.created_by = (select auth.uid())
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

drop policy if exists "PMKP can read edit request audit" on public.incident_edit_request_audit;
create policy "PMKP can read edit request audit"
on public.incident_edit_request_audit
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

drop policy if exists "Reporters can read own edit request audit" on public.incident_edit_request_audit;
create policy "Reporters can read own edit request audit"
on public.incident_edit_request_audit
for select
to authenticated
using (
  exists (
    select 1
    from public.incident_edit_requests request
    where request.id = incident_edit_request_audit.request_id
      and request.requested_by = (select auth.uid())
  )
);

revoke all on public.incident_edit_requests from public, anon, authenticated;
grant select on public.incident_edit_requests to authenticated;
grant insert (report_id, requested_by, reason, requested_fields)
  on public.incident_edit_requests to authenticated;
revoke all on public.incident_edit_request_audit from public, anon, authenticated;
grant select on public.incident_edit_request_audit to authenticated;

create or replace function public.review_incident_edit_request(
  p_request_id uuid,
  p_decision text,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1
    from public.user_profiles profile
    where profile.id = auth.uid()
      and profile.role = 'pmkp'
  ) then
    raise insufficient_privilege using message = 'Only PMKP can review edit requests';
  end if;

  if p_decision is null or p_decision not in ('approved', 'rejected') then
    raise invalid_parameter_value using message = 'Decision must be approved or rejected';
  end if;

  if p_decision = 'rejected' and length(btrim(coalesce(p_note, ''))) < 5 then
    raise check_violation using message = 'A rejection reason is required';
  end if;

  update public.incident_edit_requests
  set status = p_decision,
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      decision_note = nullif(btrim(coalesce(p_note, '')), ''),
      updated_at = now()
  where id = p_request_id
    and status = 'pending';

  if not found then
    raise no_data_found using message = 'Edit request is not pending or does not exist';
  end if;
end;
$$;

revoke all on function public.review_incident_edit_request(uuid, text, text) from public, anon;
grant execute on function public.review_incident_edit_request(uuid, text, text) to authenticated;

drop policy if exists "Reporters can update their own unreviewed reports" on public.incident_reports;
drop policy if exists "Reporters can verify or apply an approved correction" on public.incident_reports;
create policy "Reporters can verify or apply an approved correction"
on public.incident_reports
for update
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
  created_by = (select auth.uid())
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
begin
  old_values := to_jsonb(old) - array[
    'id', 'report_code', 'created_by', 'room', 'initial_grade', 'final_grade',
    'receiver_name', 'receiver_signature_path', 'received_at', 'verified_by',
    'verified_at', 'status', 'created_at', 'updated_at'
  ];
  new_values := to_jsonb(new) - array[
    'id', 'report_code', 'created_by', 'room', 'initial_grade', 'final_grade',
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

drop trigger if exists incident_reports_guard_and_audit_changes on public.incident_reports;
create trigger incident_reports_guard_and_audit_changes
before update on public.incident_reports
for each row execute function public.guard_and_audit_report_changes();

revoke all on function public.guard_and_audit_report_changes() from public, anon, authenticated;
