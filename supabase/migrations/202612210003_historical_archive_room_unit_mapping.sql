with known_units(unit) as (
  values
    ('IGD'),
    ('ICU,PICU'),
    ('NICU'),
    ('BOROBUDUR 1 A'),
    ('BOROBUDUR 1B'),
    ('BOROBUDUR 2'),
    ('BOROBUDUR 3'),
    ('CANDI NGAWEN'),
    ('CANDI PAWON'),
    ('CANDI SELOGRIYO'),
    ('CANDI MENDUT'),
    ('IBS'),
    ('POLIKLINIK'),
    ('VK'),
    ('PONEK'),
    ('CSSD'),
    ('AMBULANCE'),
    ('KAMAR JENAZAH'),
    ('IPSRS'),
    ('LAUNDRY'),
    ('GIZI'),
    ('PENDAFTARAN RAWAT JALAN'),
    ('REKAM MEDIS')
)
update public.historical_ikp_reports as archive
set owner_unit = known_units.unit
from known_units
where upper(btrim(coalesce(archive.source_unit, ''))) = upper(known_units.unit)
  and archive.owner_unit is distinct from known_units.unit;

comment on column public.historical_ikp_reports.owner_unit is
  'Unit assignment: exact case-insensitive Ruangan match takes precedence, with exact Departemen Penyebab match as importer fallback. Null rows remain restricted to PMKP for raw archive access.';
