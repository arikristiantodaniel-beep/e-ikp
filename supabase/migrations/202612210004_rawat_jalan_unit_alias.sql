update public.historical_ikp_reports
set owner_unit = 'POLIKLINIK'
where upper(btrim(coalesce(source_department, ''))) = 'RAWAT JALAN'
  and owner_unit is null;

create or replace function public.get_historical_ikp_unit_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  caller_unit text;
  summary jsonb;
begin
  if current_user_id is null then
    raise exception 'Login required to view unit historical archive'
      using errcode = '42501';
  end if;

  select profile.unit
  into caller_unit
  from public.user_profiles as profile
  where profile.id = current_user_id
    and profile.role = 'pelapor';

  if caller_unit is null then
    raise exception 'Only unit reporters can view their unit historical archive'
      using errcode = '42501';
  end if;

  with unit_reports as (
    select
      archive.source_row,
      archive.normalized_status,
      nullif(btrim(archive.source_grade), '') as source_grade,
      archive.system_grade,
      left(
        nullif(btrim(archive.source_data ->> 'Insiden'), ''),
        240
      ) as incident,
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
    where upper(btrim(coalesce(archive.source_unit, ''))) = upper(btrim(caller_unit))
      or archive.owner_unit = caller_unit
  )
  select jsonb_build_object(
    'unit', caller_unit,
    'total', count(*),
    'recentReports',
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'incidentDate', latest.incident_date,
            'incident', latest.incident,
            'sourceGrade', latest.source_grade,
            'systemGrade', latest.system_grade::text,
            'status', latest.normalized_status::text
          )
          order by latest.incident_date desc nulls last, latest.source_row desc
        )
        from (
          select
            incident_date,
            incident,
            source_grade,
            system_grade,
            normalized_status,
            source_row
          from unit_reports
          where incident is not null
          order by incident_date desc nulls last, source_row desc
          limit 5
        ) as latest
      ),
      '[]'::jsonb
    )
  )
  into summary
  from unit_reports;

  return summary;
end;
$$;

revoke all on function public.get_historical_ikp_unit_summary() from public, anon;
grant execute on function public.get_historical_ikp_unit_summary() to authenticated;

comment on function public.get_historical_ikp_unit_summary() is
  'Returns a unit reporter only reports whose Excel Ruangan matches the account or whose owner_unit was mapped to it. Patient name, medical record number, and full chronology are excluded.';

notify pgrst, 'reload schema';
