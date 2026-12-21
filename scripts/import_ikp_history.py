import argparse
import hashlib
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path, PurePosixPath
from xml.etree import ElementTree


ROOT = Path(__file__).resolve().parents[1]
MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
DOC_REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
PKG_REL_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
NS = {"m": MAIN_NS, "r": DOC_REL_NS, "p": PKG_REL_NS}

SYSTEM_UNITS = {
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
    "POLIKLINIK",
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
}
UNIT_ALIASES = {"rawat jalan": "poliklinik"}

GRADE_MATRIX = {
    1: ["BIRU", "BIRU", "HIJAU", "KUNING", "MERAH"],
    2: ["BIRU", "BIRU", "HIJAU", "KUNING", "MERAH"],
    3: ["BIRU", "HIJAU", "KUNING", "MERAH", "MERAH"],
    4: ["HIJAU", "HIJAU", "KUNING", "MERAH", "MERAH"],
    5: ["HIJAU", "HIJAU", "KUNING", "MERAH", "MERAH"],
}

STATUS_MAP = {
    "selesai (data historis)": "completed",
    "belum investigasi": "submitted",
    "draf (belum diverifikasi)": "draft",
}


def column_letters(cell_reference):
    return re.sub(r"\d+$", "", cell_reference)


def cell_value(cell, shared_strings):
    cell_type = cell.attrib.get("t")
    if cell_type == "inlineStr":
        return "".join(text.text or "" for text in cell.findall(".//m:t", NS))

    value = cell.find("m:v", NS)
    if value is None or value.text is None:
        return ""
    if cell_type == "s":
        return shared_strings[int(value.text)]
    return value.text


def resolve_sheet_path(target):
    normalized = str(PurePosixPath("xl") / target)
    parts = []
    for part in PurePosixPath(normalized).parts:
        if part == "..":
            if parts:
                parts.pop()
        elif part != ".":
            parts.append(part)
    return "/".join(parts)


def read_workbook(path):
    with zipfile.ZipFile(path) as workbook:
        names = set(workbook.namelist())
        shared_strings = []
        if "xl/sharedStrings.xml" in names:
            strings_root = ElementTree.fromstring(workbook.read("xl/sharedStrings.xml"))
            for item in strings_root.findall("m:si", NS):
                shared_strings.append(
                    "".join(text.text or "" for text in item.findall(".//m:t", NS))
                )

        workbook_root = ElementTree.fromstring(workbook.read("xl/workbook.xml"))
        relationships_root = ElementTree.fromstring(
            workbook.read("xl/_rels/workbook.xml.rels")
        )
        relationships = {
            relationship.attrib["Id"]: relationship.attrib["Target"]
            for relationship in relationships_root.findall("p:Relationship", NS)
        }

        sheets = []
        for sheet in workbook_root.findall("m:sheets/m:sheet", NS):
            relation_id = sheet.attrib[f"{{{DOC_REL_NS}}}id"]
            target = resolve_sheet_path(relationships[relation_id])
            sheet_root = ElementTree.fromstring(workbook.read(target))

            sheet_rel_path = str(
                PurePosixPath(target).parent
                / "_rels"
                / f"{PurePosixPath(target).name}.rels"
            )
            sheet_relationships = {}
            if sheet_rel_path in names:
                rel_root = ElementTree.fromstring(workbook.read(sheet_rel_path))
                sheet_relationships = {
                    relation.attrib["Id"]: relation.attrib["Target"]
                    for relation in rel_root.findall("p:Relationship", NS)
                }

            hyperlinks = {}
            for hyperlink in sheet_root.findall("m:hyperlinks/m:hyperlink", NS):
                relation_id = hyperlink.attrib.get(f"{{{DOC_REL_NS}}}id")
                if relation_id and relation_id in sheet_relationships:
                    hyperlinks[hyperlink.attrib["ref"]] = sheet_relationships[relation_id]
                elif hyperlink.attrib.get("location"):
                    hyperlinks[hyperlink.attrib["ref"]] = hyperlink.attrib["location"]

            rows = []
            for row in sheet_root.findall("m:sheetData/m:row", NS):
                row_number = int(row.attrib["r"])
                values = {
                    cell.attrib["r"]: cell_value(cell, shared_strings)
                    for cell in row.findall("m:c", NS)
                }
                rows.append((row_number, values))
            sheets.append((sheet.attrib["name"], rows, hyperlinks))
        return sheets


def normalize_grade(value):
    grade = (value or "").strip().upper()
    return grade if grade in {"BIRU", "HIJAU", "KUNING", "MERAH"} else None


def map_impact(value):
    text = (value or "").strip().casefold()
    if "kematian" in text:
        return 5
    if "irreversibel" in text or "cedera berat" in text:
        return 4
    if "reversibel" in text or "cedera sedang" in text:
        return 3
    if "cedera ringan" in text:
        return 2
    if "tidak ada cedera" in text:
        return 1
    return None


def map_probability(value):
    text = (value or "").strip().casefold()
    if "sangat jarang" in text:
        return 1
    if "jarang" in text:
        return 2
    if "mungkin" in text:
        return 3
    if "sangat sering" in text:
        return 5
    if "sering" in text:
        return 4
    return None


def calculate_system_grade(impact_value, probability_value):
    impact = map_impact(impact_value)
    probability = map_probability(probability_value)
    if impact is None or probability is None:
        return None
    return GRADE_MATRIX[probability][impact - 1]


def get_header_values(row_values):
    return {
        column_letters(reference): value.strip()
        for reference, value in row_values.items()
        if value.strip()
    }


def get_cell(row_values, column):
    return (row_values.get(column, "") or "").strip()


def match_system_unit(value):
    normalized_value = (value or "").strip().casefold()
    normalized_value = UNIT_ALIASES.get(normalized_value, normalized_value)
    return next(
        (unit for unit in SYSTEM_UNITS if unit.casefold() == normalized_value),
        None,
    )


def deduplicate_records(records):
    unique_records = []
    seen_report_codes = {}
    seen_rows_without_code = set()
    skipped_duplicates = 0

    for record in records:
        fingerprint = json.dumps(
            record["source_data"],
            ensure_ascii=False,
            sort_keys=True,
            separators=(",", ":"),
        )
        report_code = record["source_report_code"]

        if report_code:
            normalized_code = report_code.strip().casefold()
            previous_fingerprint = seen_report_codes.get(normalized_code)
            if previous_fingerprint is not None:
                if previous_fingerprint != fingerprint:
                    raise ValueError(
                        "ID Laporan sumber duplikat dengan isi berbeda; "
                        "periksa workbook sebelum impor."
                    )
                skipped_duplicates += 1
                continue
            seen_report_codes[normalized_code] = fingerprint
        else:
            if fingerprint in seen_rows_without_code:
                skipped_duplicates += 1
                continue
            seen_rows_without_code.add(fingerprint)

        unique_records.append(record)

    return unique_records, skipped_duplicates


def build_records(workbook_path):
    sheets = read_workbook(workbook_path)
    records = []
    report_sheets = [
        sheet for sheet in sheets if sheet[0].strip().casefold() == "data_ikp"
    ]
    if not report_sheets:
        raise ValueError("Sheet Data_IKP tidak ditemukan.")
    for sheet_name, rows, hyperlinks in report_sheets:
        header_row = next(
            ((number, values) for number, values in rows if number == 1), None
        )
        if header_row is None:
            raise ValueError(f"Sheet {sheet_name!r} tidak memiliki header pada baris 1.")
        headers = get_header_values(header_row[1])
        required_headers = {
            "ID Laporan",
            "Ruangan",
            "Departemen Penyebab",
            "Dampak Insiden",
            "Probabilitas",
        }
        missing_headers = required_headers - set(headers.values())
        if missing_headers:
            raise ValueError(
                f"Sheet {sheet_name!r} kehilangan kolom wajib: "
                + ", ".join(sorted(missing_headers))
            )

        column_by_header = {header: column for column, header in headers.items()}
        for row_number, row_values in rows:
            if row_number == 1 or not any(value.strip() for value in row_values.values()):
                continue

            source_data = {
                headers[column_letters(reference)]: value
                for reference, value in row_values.items()
                if column_letters(reference) in headers and value != ""
            }
            report_code = get_cell(
                row_values, column_by_header["ID Laporan"] + str(row_number)
            ) or None
            department = get_cell(
                row_values, column_by_header["Departemen Penyebab"] + str(row_number)
            ) or None
            source_unit = get_cell(
                row_values, column_by_header["Ruangan"] + str(row_number)
            ) or None
            owner_unit = match_system_unit(source_unit) or match_system_unit(department)

            impact = get_cell(
                row_values, column_by_header["Dampak Insiden"] + str(row_number)
            )
            probability = get_cell(
                row_values, column_by_header["Probabilitas"] + str(row_number)
            )
            system_grade = calculate_system_grade(impact, probability)

            attachment_reference = None
            attachment_column = column_by_header.get("Link Lampiran Foto/Dokumen")
            if attachment_column:
                cell_reference = attachment_column + str(row_number)
                attachment_reference = (
                    get_cell(row_values, cell_reference)
                    or hyperlinks.get(cell_reference)
                    or None
                )

            reported_at = source_data.get("Waktu Lapor")
            incident_date = source_data.get("Tgl Insiden")
            received_at = source_data.get("Tgl Terima")
            source_grade = source_data.get("Grading Risiko (Sistem/Atasan)")
            source_final_grade = source_data.get("Grading Final (Verifikasi PMKP)")
            source_status = source_data.get("Status Terkini")
            source_reporter_name = (source_data.get("Nama Pelapor") or "").strip()
            normalized_status = STATUS_MAP.get(
                (source_status or "").strip().casefold()
            )
            stable_identity = report_code or f"row:{row_number}"
            source_key = hashlib.sha256(
                f"{sheet_name}\0{stable_identity}".encode("utf-8")
            ).hexdigest()

            records.append(
                {
                    "source_key": source_key,
                    "source_workbook": workbook_path.name,
                    "source_sheet": sheet_name,
                    "source_row": row_number,
                    "source_report_code": report_code,
                    "source_unit": source_unit,
                    "source_department": department,
                    "owner_unit": owner_unit,
                    "normalized_reporter_name": source_reporter_name
                    or "Tidak tercatat (migrasi historis)",
                    "source_reported_at": reported_at,
                    "source_incident_date": incident_date,
                    "source_received_at": received_at,
                    "source_status": source_status,
                    "normalized_status": normalized_status,
                    "source_grade": source_grade,
                    "source_final_grade": source_final_grade,
                    "system_grade": system_grade,
                    "attachment_reference": attachment_reference,
                    "source_data": source_data,
                }
            )
    return records


def read_env_file(path):
    values = {}
    if not path.exists():
        return values
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
            value = value[1:-1]
        values[key.strip()] = value
    return values


def import_records(records):
    env_values = read_env_file(ROOT / ".env.local")
    url = os.environ.get("NEXT_PUBLIC_SUPABASE_URL") or env_values.get(
        "NEXT_PUBLIC_SUPABASE_URL"
    )
    key = os.environ.get("SUPABASE_SERVICE_ROLE_KEY") or env_values.get(
        "SUPABASE_SERVICE_ROLE_KEY"
    )
    if not url or not key:
        raise RuntimeError(
            "Konfigurasi Supabase atau service role key tidak tersedia di environment/.env.local."
        )

    endpoint = url.rstrip("/") + "/rest/v1/historical_ikp_reports"
    query = urllib.parse.urlencode({"on_conflict": "source_key"})
    request = urllib.request.Request(
        f"{endpoint}?{query}",
        data=json.dumps(records, ensure_ascii=False).encode("utf-8"),
        headers={
            "apikey": key,
            "Authorization": f"Bearer {key}",
            "Content-Type": "application/json",
            "Prefer": "resolution=merge-duplicates,return=minimal",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            if response.status not in {200, 201, 204}:
                raise RuntimeError(
                    f"Supabase mengembalikan status HTTP {response.status}."
                )
    except urllib.error.HTTPError as error:
        raise RuntimeError(
            f"Supabase menolak impor (HTTP {error.code}); periksa migration arsip, "
            "RLS, dan nama kolom. Rincian respons tidak ditampilkan agar data pasien "
            "tidak tercetak di log."
        ) from None
    except urllib.error.URLError as error:
        raise RuntimeError(
            f"Gagal terhubung ke Supabase: {error.reason}."
        ) from None


def main():
    parser = argparse.ArgumentParser(
        description="Dry-run/import arsip historis IKP dari workbook XLSX."
    )
    parser.add_argument("--file", required=True, help="Path workbook XLSX.")
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Tulis/upsert ke tabel private historical_ikp_reports.",
    )
    args = parser.parse_args()
    workbook_path = Path(args.file).expanduser().resolve()
    if not workbook_path.is_file():
        parser.error("Workbook tidak ditemukan.")
    if workbook_path.suffix.casefold() != ".xlsx":
        parser.error("File harus berformat .xlsx.")

    try:
        records, skipped_duplicates = deduplicate_records(build_records(workbook_path))
    except (OSError, KeyError, ValueError, zipfile.BadZipFile) as error:
        parser.error(f"Workbook tidak dapat diproses: {error}")
    if not records:
        parser.error("Workbook tidak memiliki baris laporan.")

    exact_unit_count = sum(record["owner_unit"] is not None for record in records)
    missing_codes = sum(record["source_report_code"] is None for record in records)
    grade_disagreements = sum(
        normalize_grade(record["source_grade"])
        != record["system_grade"]
        for record in records
        if normalize_grade(record["source_grade"]) and record["system_grade"]
    )
    attachment_count = sum(
        record["attachment_reference"] is not None for record in records
    )

    print("Ringkasan aman (nilai pasien tidak dicetak):")
    print(f"- Laporan diproses: {len(records)}")
    print(f"- Unit terpetakan persis: {exact_unit_count}")
    print(f"- Disimpan sebagai historis tanpa unit: {len(records) - exact_unit_count}")
    print(f"- ID laporan kosong: {missing_codes}")
    print(f"- Baris identik yang dilewati: {skipped_duplicates}")
    print(f"- Perbedaan grading Excel vs perhitungan sistem: {grade_disagreements}")
    print(f"- Referensi lampiran: {attachment_count}")

    if args.apply:
        import_records(records)
        print(f"Impor selesai: {len(records)} baris di-upsert ke arsip historis.")
    else:
        print("Dry-run saja. Gunakan --apply setelah migration arsip dijalankan.")


if __name__ == "__main__":
    try:
        main()
    except RuntimeError as error:
        print(str(error), file=sys.stderr)
        sys.exit(1)
