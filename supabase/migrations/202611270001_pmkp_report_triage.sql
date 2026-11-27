create table if not exists public.pmkp_report_triage (
  report_id uuid primary key references public.incident_reports(id) on delete cascade,
  received_at timestamptz not null default now(),
  received_by uuid not null default auth.uid() references auth.users(id),
  verified_grade public.ikp_grade not null,
  investigation_type text not null check (investigation_type in ('simple', 'rca')),
  decision_reason text not null check (char_length(btrim(decision_reason)) >= 10),
  responsible_person text not null check (char_length(btrim(responsible_person)) > 0),
  responsible_unit text not null check (char_length(btrim(responsible_unit)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid not null default auth.uid() references auth.users(id)
);

alter table public.pmkp_report_triage enable row level security;

revoke all on public.pmkp_report_triage from public, anon, authenticated;
grant select, insert, update on public.pmkp_report_triage to authenticated;

drop policy if exists "PMKP can read report triage" on public.pmkp_report_triage;
create policy "PMKP can read report triage"
on public.pmkp_report_triage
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
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pmkp'
  )
)
with check (
  updated_by = (select auth.uid())
  and exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pmkp'
  )
);

create or replace function public.set_pmkp_report_triage_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.received_at = old.received_at;
  new.received_by = old.received_by;
  new.created_at = old.created_at;
  new.updated_at = now();
  new.updated_by = auth.uid();
  return new;
end;
$$;

drop trigger if exists pmkp_report_triage_set_updated_at on public.pmkp_report_triage;
create trigger pmkp_report_triage_set_updated_at
before update on public.pmkp_report_triage
for each row execute function public.set_pmkp_report_triage_updated_at();

comment on table public.pmkp_report_triage is
  'PMKP receipt, verified grading, investigation-path decision, rationale, and assignment for incident reports.';
