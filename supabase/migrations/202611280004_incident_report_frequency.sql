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

  select
    count(*) filter (where report.room = caller_unit)::integer,
    count(*)::integer
  into matched_unit_count, matched_hospital_count
  from public.incident_reports as report
  where report.status <> 'rejected'
    and report.incident_date >= (current_date - interval '10 years')::date
    and report.incident_date <= current_date
    and position(
      normalized_query in btrim(
        regexp_replace(lower(coalesce(report.incident_summary, '')), '[^[:alnum:]]+', ' ', 'g')
      )
    ) > 0;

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
  'Returns only aggregated matching-report counts and a preliminary probability suggestion for authorized unit reporters. Matches are limited to structured incident summaries from the last 10 years; no patient details are returned.';

notify pgrst, 'reload schema';
