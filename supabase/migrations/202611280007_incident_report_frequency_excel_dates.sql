create or replace function public.incident_report_frequency(p_incident_summary text)
returns table (
  unit_count integer,
  hospital_count integer,
  suggested_probability integer,
  lookback_years integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  caller_unit text;
  normalized_query text;
  matched_unit_count integer;
  matched_hospital_count integer;
begin
  if auth.uid() is null then
    raise insufficient_privilege using message = 'Akun harus masuk untuk mencari riwayat insiden.';
  end if;

  select profile.unit
  into caller_unit
  from public.user_profiles as profile
  where profile.id = auth.uid()
    and profile.role = 'pelapor';

  if caller_unit is null then
    raise insufficient_privilege using message = 'Fitur ini hanya tersedia untuk akun unit.';
  end if;

  normalized_query := btrim(
    regexp_replace(lower(coalesce(p_incident_summary, '')), '[^[:alnum:]]+', ' ', 'g')
  );

  if char_length(normalized_query) < 3 or char_length(normalized_query) > 240 then
    raise invalid_parameter_value using message = 'Ringkasan insiden harus terdiri dari 3 sampai 240 karakter.';
  end if;

  with parsed_archive as (
    select
      archive.owner_unit,
      archive.source_report_code,
      archive.normalized_status,
      btrim(
        regexp_replace(
          lower(coalesce(archive.source_data ->> 'Insiden', '')),
          '[^[:alnum:]]+',
          ' ',
          'g'
        )
      ) as normalized_summary,
      case
        when btrim(archive.source_incident_date) ~ '^[0-9]+([.][0-9]+)?$' then
          case
            when btrim(archive.source_incident_date)::numeric between 1 and 100000
              then date '1899-12-30'
                + floor(btrim(archive.source_incident_date)::numeric)::integer
            else null
          end
        when btrim(archive.source_incident_date) ~ '^[0-9]{1,2}/[0-9]{1,2}/[0-9]{4}$'
          then to_date(btrim(archive.source_incident_date), 'DD/MM/YYYY')
        when btrim(archive.source_incident_date) ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
          then to_date(btrim(archive.source_incident_date), 'YYYY-MM-DD')
        else null
      end as incident_date
    from public.historical_ikp_reports as archive
  ),
  matching_reports as (
    select
      report.room,
      btrim(
        regexp_replace(lower(coalesce(report.incident_summary, '')), '[^[:alnum:]]+', ' ', 'g')
      ) as normalized_summary
    from public.incident_reports as report
    where report.status <> 'rejected'
      and report.incident_date >= (current_date - interval '10 years')::date
      and report.incident_date <= current_date

    union all

    select
      archive.owner_unit as room,
      archive.normalized_summary
    from parsed_archive as archive
    where archive.normalized_status is distinct from 'rejected'
      and archive.incident_date between (current_date - interval '10 years')::date and current_date
      and (
        archive.source_report_code is null
        or not exists (
          select 1
          from public.incident_reports as current_report
          where current_report.report_code = archive.source_report_code
        )
      )
  )
  select
    count(*) filter (where report.room = caller_unit)::integer,
    count(*)::integer
  into matched_unit_count, matched_hospital_count
  from matching_reports as report
  where position(normalized_query in report.normalized_summary) > 0;

  return query
  select
    matched_unit_count,
    matched_hospital_count,
    case
      when matched_hospital_count = 0 then null
      when matched_hospital_count = 1 then 1
      when matched_hospital_count <= 4 then 2
      when matched_hospital_count <= 10 then 3
      when matched_hospital_count < 120 then 4
      else 5
    end,
    10;
end;
$$;

revoke all on function public.incident_report_frequency(text) from public, anon;
grant execute on function public.incident_report_frequency(text) to authenticated;

comment on function public.incident_report_frequency(text) is
  'Returns aggregated matching-report counts and a preliminary probability suggestion for authorized unit reporters. Historical archive dates accept Excel serials, DD/MM/YYYY, or YYYY-MM-DD values. No patient details are returned.';

notify pgrst, 'reload schema';
