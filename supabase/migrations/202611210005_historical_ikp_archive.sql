create table if not exists public.historical_ikp_reports (
  id uuid primary key default gen_random_uuid(),
  source_key text not null unique,
  source_workbook text not null,
  source_sheet text not null,
  source_row integer not null,
  source_report_code text,
  source_unit text,
  source_department text,
  owner_unit text,
  normalized_reporter_name text,
  source_reported_at text,
  source_incident_date text,
  source_received_at text,
  source_status text,
  normalized_status public.ikp_report_status,
  source_grade text,
  source_final_grade text,
  system_grade public.ikp_grade,
  attachment_reference text,
  source_data jsonb not null,
  imported_at timestamptz not null default now()
);

create index if not exists historical_ikp_reports_owner_unit_idx
  on public.historical_ikp_reports (owner_unit);

create index if not exists historical_ikp_reports_source_code_idx
  on public.historical_ikp_reports (source_report_code);

alter table public.historical_ikp_reports enable row level security;

revoke all on public.historical_ikp_reports from anon, authenticated;
grant select on public.historical_ikp_reports to authenticated;
grant all on public.historical_ikp_reports to service_role;

drop policy if exists "Unit reporters and PMKP can read historical IKP reports"
  on public.historical_ikp_reports;
create policy "Unit reporters and PMKP can read historical IKP reports"
on public.historical_ikp_reports
for select
to authenticated
using (
  exists (
    select 1
    from public.user_profiles profile
    where profile.id = (select auth.uid())
      and profile.role = 'pmkp'
  )
  or (
    owner_unit is not null
    and exists (
      select 1
      from public.user_profiles profile
      where profile.id = (select auth.uid())
        and profile.role = 'pelapor'
        and profile.unit = historical_ikp_reports.owner_unit
    )
  )
);

comment on table public.historical_ikp_reports is
  'Confidential raw historical IKP import. Values are preserved as supplied by the source workbook; unresolved unit assignments remain null.';
comment on column public.historical_ikp_reports.source_data is
  'Original workbook row keyed by its column headings. Contains sensitive patient and incident data.';
comment on column public.historical_ikp_reports.owner_unit is
  'Only populated when the source department exactly matches an existing unit. Null rows are visible only to PMKP.';

create or replace function public.historical_ikp_count_entries(p_counts jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'label', entry.key,
          'count', entry.value::integer,
          'suppressed', false
        )
        order by entry.key
      ) filter (where entry.value::integer >= 5),
      '[]'::jsonb
    )
    ||
    case
      when coalesce(bool_or(entry.value::integer < 5), false) then
        jsonb_build_array(
          jsonb_build_object(
            'label', 'Kategori dengan jumlah di bawah 5 (disamarkan)',
            'count', null,
            'suppressed', true
          )
        )
      else '[]'::jsonb
    end
  from jsonb_each_text(coalesce(p_counts, '{}'::jsonb)) as entry(key, value);
$$;

revoke all on function public.historical_ikp_count_entries(jsonb) from public, anon, authenticated;

create or replace function public.get_historical_ikp_summary()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  summary jsonb;
begin
  if current_user_id is null or not exists (
    select 1
    from public.user_profiles profile
    where profile.id = current_user_id
      and profile.role in ('pelapor', 'pmkp')
  ) then
    raise exception 'Not authorized to view historical IKP summary'
      using errcode = '42501';
  end if;

  with base as (
    select
      owner_unit,
      source_department,
      normalized_status,
      source_grade,
      system_grade
    from public.historical_ikp_reports
  ),
  department_counts as (
    select coalesce(source_department, 'Tidak tercatat') as label, count(*)::integer as value
    from base
    group by coalesce(source_department, 'Tidak tercatat')
  ),
  status_counts as (
    select normalized_status::text as label, count(*)::integer as value
    from base
    where normalized_status is not null
    group by normalized_status
  ),
  system_grade_counts as (
    select system_grade::text as label, count(*)::integer as value
    from base
    where system_grade is not null
    group by system_grade
  ),
  source_grade_counts as (
    select
      case
        when upper(btrim(source_grade)) in ('BIRU', 'HIJAU', 'KUNING', 'MERAH')
          then upper(btrim(source_grade))
        else 'Tidak terklasifikasi'
      end as label,
      count(*)::integer as value
    from base
    where source_grade is not null
    group by 1
  )
  select jsonb_build_object(
    'total', count(*),
    'mapped', count(*) filter (where owner_unit is not null),
    'unassigned', count(*) filter (where owner_unit is null),
    'gradeDisagreements', count(*) filter (
      where upper(btrim(source_grade)) in ('BIRU', 'HIJAU', 'KUNING', 'MERAH')
        and system_grade is not null
        and upper(btrim(source_grade)) <> system_grade::text
    ),
    'departmentCounts', public.historical_ikp_count_entries(
      coalesce((select jsonb_object_agg(label, value) from department_counts), '{}'::jsonb)
    ),
    'statusCounts', public.historical_ikp_count_entries(
      coalesce((select jsonb_object_agg(label, value) from status_counts), '{}'::jsonb)
    ),
    'systemGradeCounts', public.historical_ikp_count_entries(
      coalesce((select jsonb_object_agg(label, value) from system_grade_counts), '{}'::jsonb)
    ),
    'sourceGradeCounts', public.historical_ikp_count_entries(
      coalesce((select jsonb_object_agg(label, value) from source_grade_counts), '{}'::jsonb)
    )
  )
  into summary
  from base;

  return summary;
end;
$$;

revoke all on function public.get_historical_ikp_summary() from public, anon;
grant execute on function public.get_historical_ikp_summary() to authenticated;
