update public.historical_ikp_reports
set owner_unit = 'RADIOLOGI'
where upper(btrim(coalesce(source_department, ''))) = 'RADIOLOGI'
  and owner_unit is null;
