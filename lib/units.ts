export const HOSPITAL_UNITS = [
  "IGD",
  "ICU,PICU",
  "NICU",
  "BOROBUDUR 1 A",
  "BOROBUDUR 1B",
  "BOROBUDUR 2",
  "BOROBUDUR 3",
  "CANDI NGAWEN",
  "CANDI PAWON",
  "CANDI SELOGRIYO",
  "CANDI MENDUT",
  "IBS",
  "RAWAT JALAN",
  "VK",
  "PONEK",
  "CSSD",
  "AMBULANCE",
  "KAMAR JENAZAH",
  "IPSRS",
  "LAUNDRY",
  "GIZI",
  "PENDAFTARAN RAWAT JALAN",
  "REKAM MEDIS",
  "RADIOLOGI",
] as const;

export function getUnitDisplayName(unit: string) {
  return unit === "POLIKLINIK" ? "RAWAT JALAN" : unit;
}

export function isHospitalUnit(unit: string) {
  return unit === "POLIKLINIK" || HOSPITAL_UNITS.some((knownUnit) => knownUnit === unit);
}

export function getUnitLoginEmail(unit: string) {
  const accountUnit = unit === "RAWAT JALAN" ? "POLIKLINIK" : unit;
  const username = accountUnit
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

  return `${username}@eikp.invalid`;
}
