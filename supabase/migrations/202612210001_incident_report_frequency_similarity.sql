create extension if not exists pg_trgm with schema extensions;

drop function if exists public.incident_report_frequency(text);

create function public.incident_report_frequency(p_incident_summary text)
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
      archive.id,
      archive.owner_unit,
      archive.source_report_code,
      archive.normalized_status,
      btrim(
        regexp_replace(
          lower(concat_ws(
            ' ',
            archive.source_data ->> 'Insiden',
            archive.source_data ->> 'Kronologi',
            archive.source_data ->> 'Kronologi Kejadian',
            archive.source_data ->> 'Kronologis'
          )),
          '[^[:alnum:]]+',
          ' ',
          'g'
        )
      ) as normalized_incident,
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
      report.id,
      report.room,
      btrim(
        regexp_replace(
          lower(concat_ws(' ', report.incident_summary, report.chronology)),
          '[^[:alnum:]]+',
          ' ',
          'g'
        )
      ) as normalized_incident
    from public.incident_reports as report
    where report.status <> 'rejected'
      and report.incident_date >= (current_date - interval '10 years')::date
      and report.incident_date <= current_date

    union all

    select
      archive.id,
      archive.owner_unit as room,
      archive.normalized_incident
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
  ),
  candidate_matches as (
    select distinct report.id, report.room
    from matching_reports as report
    where position(normalized_query in report.normalized_incident) > 0
      or (
        cardinality(regexp_split_to_array(normalized_query, ' ')) >= 2
        and (
          extensions.word_similarity(normalized_query, report.normalized_incident) >= 0.5
          or extensions.similarity(normalized_query, report.normalized_incident) >= 0.25
        )
      )
  )
  select
    count(*) filter (where report.room = caller_unit)::integer,
    count(*)::integer
  into matched_unit_count, matched_hospital_count
  from candidate_matches as report;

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
  'Returns aggregate matching-report counts and a preliminary probability suggestion for authorized unit reporters. Matches are based on exact phrases and pg_trgm text similarity against active reports and incident/chronology fields in the Excel archive. No report details are returned.';

notify pgrst, 'reload schema';
