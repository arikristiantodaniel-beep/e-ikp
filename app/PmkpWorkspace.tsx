"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type JsonRecord = Record<string, unknown>;
type WorkspaceTab = "dashboard" | "incoming" | "all" | "archive" | "investigations" | "rca" | "triage" | "requests";
type CountRow = { label: string; count: number };

type HistoricalReport = {
  id: string;
  source_key: string;
  source_workbook: string;
  source_sheet: string;
  source_row: number;
  source_report_code: string | null;
  source_unit: string | null;
  source_department: string | null;
  owner_unit: string | null;
  source_reported_at: string | null;
  source_incident_date: string | null;
  source_status: string | null;
  source_grade: string | null;
  source_final_grade: string | null;
  system_grade: string | null;
  source_data: JsonRecord;
};

type CurrentReport = JsonRecord & {
  id: string;
  report_code: string;
  reported_at: string;
  patient_name: string;
  room: string;
  incident_summary: string;
  incident_type: string;
  initial_grade: string | null;
  final_grade: string | null;
  status: string;
  receiver_name: string | null;
  received_at: string | null;
  updated_at: string;
  attachment_path: string | null;
  reporter_signature_path: string | null;
  receiver_signature_path: string | null;
};

type CurrentInvestigation = JsonRecord & {
  id: string;
  report_id: string;
  updated_at: string;
  needs_further_investigation: boolean | null;
  investigation_complete: boolean | null;
};

type PmkpTriage = {
  report_id: string;
  received_at: string;
  verified_grade: string;
  investigation_type: "simple" | "rca";
  decision_reason: string;
  responsible_person: string;
  responsible_unit: string;
  updated_at: string;
};

type EditRequest = {
  id: string;
  report_id: string;
  requested_by: string;
  reason: string;
  requested_fields: string[];
  status: "pending" | "approved" | "rejected" | "completed";
  decision_note: string | null;
  created_at: string;
  reviewed_at: string | null;
};

type EditRequestAudit = {
  id: string;
  request_id: string;
  report_id: string;
  changed_by: string | null;
  changes: JsonRecord;
  created_at: string;
};

const fieldLabels: Record<string, string> = {
  action_date: "Tanggal tindakan",
  action_owner: "Penanggung jawab tindakan",
  action_taken: "Tindakan dilakukan",
  attachment_reference: "Referensi lampiran",
  age_group: "Kelompok umur",
  chronology: "Kronologi kejadian",
  contributor_component: "Komponen kontributor",
  contributor_subcomponent: "Subkomponen",
  created_at: "Waktu dibuat",
  changed_by: "Akun pengubah",
  department: "Departemen penyebab",
  first_reporter: "Orang pertama melapor",
  final_grade: "Grading final",
  gender: "Jenis kelamin",
  happened_before: "Pernah terjadi sebelumnya",
  impact: "Dampak insiden",
  immediate_cause: "Penyebab langsung",
  immediate_action: "Tindakan segera",
  incident_date: "Tanggal insiden",
  incident_concerns: "Insiden menyangkut",
  incident_location: "Lokasi kejadian",
  incident_summary: "Ringkasan insiden",
  incident_time: "Waktu insiden",
  incident_type: "Jenis insiden",
  investigation_complete: "Investigasi lengkap",
  investigation_end_date: "Tanggal selesai investigasi",
  investigation_start_date: "Tanggal mulai investigasi",
  manager_name: "Nama manajer/Karu",
  medical_record_number: "Nomor rekam medis",
  needs_further_investigation: "Perlu investigasi lanjut/RCA",
  patient_age: "Umur pasien",
  patient_name: "Nama pasien",
  payer: "Penanggung biaya",
  probability: "Probabilitas",
  problem: "Masalah (CMP/SDP)",
  problem_category: "Kategori masalah",
  previous_prevention: "Tindakan pencegahan sebelumnya",
  received_at: "Tanggal diterima",
  received_by: "Diterima oleh",
  recommendation_long_term: "Rekomendasi jangka panjang",
  recommendation_medium_term: "Rekomendasi jangka menengah",
  recommendation_short_term: "Rekomendasi jangka pendek",
  related_service: "Terkait pelayanan/pemeriksaan",
  reporter_name: "Nama pelapor",
  responsible_department: "Departemen penyebab",
  responsible_person: "Penanggung jawab triase",
  responsible_unit: "Unit penanggung jawab",
  reported_at: "Waktu laporan",
  decision_reason: "Alasan keputusan triase",
  investigation_type: "Jenis investigasi",
  verified_grade: "Grading terverifikasi PMKP",
  revised_grade: "Grading ulang",
  root_cause: "Akar masalah",
  room: "Ruangan/bangsal",
  action_taken_by: "Dilakukan oleh",
  source_department: "Departemen sumber",
  source_final_grade: "Grading final dari arsip",
  source_grade: "Grading dari arsip",
  source_incident_date: "Tanggal insiden dari arsip",
  source_report_code: "ID laporan arsip",
  source_reported_at: "Waktu laporan dari arsip",
  source_status: "Status dari arsip",
  source_unit: "Unit sumber",
  status: "Status laporan",
  system_grade: "Grading sistem",
  timeline: "Kronologi investigasi",
};

const tabs: { key: WorkspaceTab; label: string }[] = [
  { key: "dashboard", label: "Dashboard" },
  { key: "incoming", label: "Laporan masuk" },
  { key: "all", label: "Semua laporan" },
  { key: "archive", label: "Arsip Excel" },
  { key: "investigations", label: "Investigasi sederhana" },
  { key: "rca", label: "Tindak lanjut RCA" },
  { key: "triage", label: "Prioritas triase" },
  { key: "requests", label: "Permohonan edit" },
];

const editRequestFieldLabels: Record<string, string> = {
  patient_data: "Data pasien",
  incident_details: "Rincian insiden dan tindakan",
  reporter_details: "Identitas pelapor dan tanggal laporan",
  attachments: "Lampiran",
};

function displayValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Ya" : "Tidak";
  if (typeof value === "object") return JSON.stringify(value, null, 2);
  return String(value);
}

function auditStoragePaths(changes: unknown): string[] {
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) return [];
  const record = changes as Record<string, unknown>;
  return ["attachment_path", "reporter_signature_path", "receiver_signature_path"].flatMap((key) => {
    const change = record[key];
    if (!change || typeof change !== "object" || Array.isArray(change)) return [];
    const values = change as Record<string, unknown>;
    return [values.before, values.after].filter((path): path is string => typeof path === "string" && path.length > 0);
  });
}

function labelFor(key: string): string {
  return fieldLabels[key] ?? key.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function normalizedKey(value: string): string {
  return value.toLocaleLowerCase("id-ID").replace(/[^a-z0-9]/g, "");
}

function rawSourceValue(data: JsonRecord, candidates: string[]): unknown {
  const match = Object.entries(data).find(([key]) => {
    const normalized = normalizedKey(key);
    return candidates.some((candidate) => normalized.includes(candidate));
  });
  return match?.[1];
}

function hasArchivedRcaFlag(data: JsonRecord): boolean {
  for (const [key, value] of Object.entries(data)) {
    const normalized = normalizedKey(key);
    if (!normalized.includes("investigas") && !normalized.includes("rca")) continue;
    if (!normalized.includes("lanjut") && !normalized.includes("rca")) continue;
    const answer = String(value ?? "").trim().toLocaleLowerCase("id-ID");
    if (/^(ya|yes|true|1|perlu|diperlukan|rca)\b/.test(answer) || answer.includes("perlu investigasi")) return true;
  }
  return false;
}

function visibleFields(record: JsonRecord): [string, unknown][] {
  const internalFields = new Set([
    "created_by",
    "id",
    "reporter_signature_path",
    "receiver_signature_path",
    "manager_signature_path",
    "verified_by",
  ]);
  return Object.entries(record).filter(([key, value]) => !internalFields.has(key) && value !== null && value !== "");
}

function DetailFields({ data }: { data: JsonRecord }) {
  const fields = visibleFields(data);
  return (
    <dl className="pmkp-detail-grid">
      {fields.map(([key, value]) => (
        <div className="pmkp-detail-field" key={key}>
          <dt>{labelFor(key)}</dt>
          <dd>{typeof value === "object" && value !== null ? <pre>{displayValue(value)}</pre> : displayValue(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function sourcePatient(data: JsonRecord): string {
  return displayValue(rawSourceValue(data, ["namapasien", "pasien"]));
}

function sourceUnit(report: HistoricalReport): string {
  const rawUnit = rawSourceValue(report.source_data, ["ruangan", "bangsal", "unit"]);
  return report.source_department || report.source_unit || report.owner_unit ||
    (rawUnit === null || rawUnit === undefined || rawUnit === "" ? "Unit tidak dipetakan" : String(rawUnit));
}

function reportGrade(report: CurrentReport, triage?: PmkpTriage): string {
  const currentTriage = triage && !predatesReport(triage.updated_at, report) ? triage : undefined;
  return currentTriage?.verified_grade || report.final_grade || report.initial_grade || "Belum dinilai";
}

function isKaruVerified(report: CurrentReport): boolean {
  return Boolean(report.receiver_name?.trim() && report.receiver_signature_path && report.received_at);
}

function predatesReport(updatedAt: string | null | undefined, report: CurrentReport): boolean {
  if (!updatedAt || !report.updated_at) return false;
  const reviewTime = Date.parse(updatedAt);
  const reportTime = Date.parse(report.updated_at);
  return Number.isFinite(reviewTime) && Number.isFinite(reportTime) && reviewTime < reportTime;
}

function isIncomingReport(report: CurrentReport, triage?: PmkpTriage): boolean {
  return report.status.toLocaleLowerCase("id-ID") === "submitted" &&
    isKaruVerified(report) &&
    (!triage || predatesReport(triage.updated_at, report));
}

function isPriorityForTriage(
  report: CurrentReport,
  investigation: CurrentInvestigation | undefined,
  triage: PmkpTriage | undefined,
): boolean {
  if (triage && !predatesReport(triage.updated_at, report)) return false;
  if (investigation && !predatesReport(investigation.updated_at, report) &&
      investigation.needs_further_investigation !== null &&
      investigation.needs_further_investigation !== undefined) return false;
  const isSentinel = report.incident_type?.toLocaleLowerCase("id-ID") === "sentinel";
  return isSentinel || reportGrade(report) === "MERAH";
}

function reportWorkflowLabel(
  report: CurrentReport,
  investigation: CurrentInvestigation | undefined,
  triage: PmkpTriage | undefined,
): string {
  if (report.status.toLocaleLowerCase("id-ID") === "submitted" && !isKaruVerified(report)) {
    return "Menunggu verifikasi Karu";
  }
  if (isIncomingReport(report, triage)) return "Menunggu tinjauan PMKP";
  const currentTriage = triage && !predatesReport(triage.updated_at, report) ? triage : undefined;
  const currentInvestigation = investigation && !predatesReport(investigation.updated_at, report)
    ? investigation
    : undefined;
  if (currentTriage?.investigation_type === "rca") return "Tindak lanjut RCA";
  if (currentTriage?.investigation_type === "simple") return "Investigasi sederhana";
  if (currentInvestigation?.needs_further_investigation === true) return "Perlu tindak lanjut RCA";
  if (isPriorityForTriage(report, currentInvestigation, currentTriage)) return "Prioritas triase PMKP";
  if (currentInvestigation?.needs_further_investigation === false) return "Investigasi sederhana";
  if (currentInvestigation) return "Status investigasi perlu ditetapkan";
  const statusLabels: Record<string, string> = {
    completed: "Selesai",
    draft: "Draf",
    investigating: "Dalam investigasi",
    rejected: "Ditolak",
    submitted: "Terkirim",
  };
  return statusLabels[report.status] ?? report.status;
}

function countBy<T>(items: T[], getLabel: (item: T) => string): CountRow[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    const label = getLabel(item) || "Tidak diketahui";
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((left, right) => right.count - left.count || left.label.localeCompare(right.label, "id"));
}

function monthlyCounts(reports: CurrentReport[]): CountRow[] {
  const now = new Date();
  return Array.from({ length: 6 }, (_, index) => {
    const month = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
    const label = new Intl.DateTimeFormat("id-ID", { month: "short" }).format(month);
    const count = reports.filter((report) => {
      const date = new Date(report.reported_at);
      return date.getFullYear() === month.getFullYear() && date.getMonth() === month.getMonth();
    }).length;
    return { label, count };
  });
}

function gradeGradient(rows: CountRow[]): string {
  const colors: Record<string, string> = {
    BIRU: "#6295c7",
    HIJAU: "#3b9c74",
    KUNING: "#db9a31",
    MERAH: "#9b303a",
    "BELUM DINILAI": "#a0a0a8",
  };
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  if (!total) return "#eeeeF1";
  let start = 0;
  const segments = rows
    .filter((row) => row.count > 0)
    .map((row) => {
      const end = start + (row.count / total) * 100;
      const segment = `${colors[row.label] ?? "#a0a0a8"} ${start}% ${end}%`;
      start = end;
      return segment;
    });
  return `conic-gradient(${segments.join(", ")})`;
}

export default function PmkpWorkspace({ supabase }: { supabase: SupabaseClient }) {
  const [historicalReports, setHistoricalReports] = useState<HistoricalReport[]>([]);
  const [currentReports, setCurrentReports] = useState<CurrentReport[]>([]);
  const [investigations, setInvestigations] = useState<CurrentInvestigation[]>([]);
  const [triageRecords, setTriageRecords] = useState<PmkpTriage[]>([]);
  const [editRequests, setEditRequests] = useState<EditRequest[]>([]);
  const [editRequestAudits, setEditRequestAudits] = useState<EditRequestAudit[]>([]);
  const [triagingReport, setTriagingReport] = useState<CurrentReport | null>(null);
  const [tab, setTab] = useState<WorkspaceTab>("dashboard");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [deleteNotice, setDeleteNotice] = useState("");
  const [deletingReportId, setDeletingReportId] = useState<string | null>(null);
  const [reviewingRequestId, setReviewingRequestId] = useState<string | null>(null);
  const [requestNotes, setRequestNotes] = useState<Record<string, string>>({});
  const [requestError, setRequestError] = useState("");
  const [requestNotice, setRequestNotice] = useState("");
  const [realtimeStatus, setRealtimeStatus] = useState("Menghubungkan pembaruan langsung...");
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    const [archiveResult, reportResult, investigationResult, triageResult, requestResult, auditResult] = await Promise.all([
      supabase.from("historical_ikp_reports").select("*").order("source_row", { ascending: false }),
      supabase.from("incident_reports").select("*").order("reported_at", { ascending: false }),
      supabase.from("ikp_investigations").select("*").order("created_at", { ascending: false }),
      supabase.from("pmkp_report_triage").select("*").order("received_at", { ascending: false }),
      supabase.from("incident_edit_requests").select("*").order("created_at", { ascending: false }),
      supabase.from("incident_edit_request_audit").select("*").order("created_at", { ascending: false }),
    ]);

    const triageErrorMessage = triageResult.error?.message.includes("pmkp_report_triage") &&
      triageResult.error.message.includes("schema cache")
      ? "Data triase PMKP belum tersedia di Supabase. Jalankan migrasi 202611270001_pmkp_report_triage.sql."
      : triageResult.error && `Data triase PMKP gagal dimuat: ${triageResult.error.message}`;
    const errors = [
      archiveResult.error && `Arsip Excel gagal dimuat: ${archiveResult.error.message}`,
      reportResult.error && `Laporan baru gagal dimuat: ${reportResult.error.message}`,
      investigationResult.error && `Data investigasi gagal dimuat: ${investigationResult.error.message}`,
      triageErrorMessage,
      requestResult.error && `Permohonan perubahan gagal dimuat: ${requestResult.error.message.includes("incident_edit_requests") ? `${requestResult.error.message}. Jalankan migrasi 202612170001_reporter_edit_requests.sql.` : requestResult.error.message}`,
      auditResult.error && `Jejak koreksi gagal dimuat: ${auditResult.error.message}`,
    ].filter((message): message is string => Boolean(message));
    setLoadError([...new Set(errors)].join(" "));

    if (!archiveResult.error) setHistoricalReports((archiveResult.data ?? []) as unknown as HistoricalReport[]);
    if (!reportResult.error) setCurrentReports((reportResult.data ?? []) as unknown as CurrentReport[]);
    if (!investigationResult.error) setInvestigations((investigationResult.data ?? []) as unknown as CurrentInvestigation[]);
    if (!triageResult.error) setTriageRecords((triageResult.data ?? []) as unknown as PmkpTriage[]);
    if (!requestResult.error) setEditRequests((requestResult.data ?? []) as unknown as EditRequest[]);
    if (!auditResult.error) setEditRequestAudits((auditResult.data ?? []) as unknown as EditRequestAudit[]);
    if (!errors.length) setLastUpdated(new Date());
    setLoading(false);
  }, [supabase]);

  async function handleDeleteReport(report: CurrentReport) {
    if (deletingReportId) return;
    const confirmed = window.confirm(
      `Hapus permanen laporan ${report.report_code}? Laporan, data investigasi, keputusan triase, dan lampirannya akan dihapus dan tidak dapat dipulihkan.`,
    );
    if (!confirmed) return;

    setDeletingReportId(report.id);
    setDeleteError("");
    setDeleteNotice("");
    const { data: auditRows, error: auditError } = await supabase
      .from("incident_edit_request_audit")
      .select("changes")
      .eq("report_id", report.id);
    if (auditError) {
      setDeleteError(`Riwayat koreksi gagal diperiksa; laporan tidak dihapus: ${auditError.message}`);
      setDeletingReportId(null);
      return;
    }

    const { data: deletedReport, error } = await supabase
      .from("incident_reports")
      .delete()
      .eq("id", report.id)
      .select("id")
      .maybeSingle();

    if (error || !deletedReport) {
      setDeleteError(`Laporan gagal dihapus: ${error?.message ?? "Laporan tidak ditemukan atau akses PMKP tidak aktif."}`);
      setDeletingReportId(null);
      return;
    }

    const filePaths = Array.from(new Set([
      report.attachment_path,
      report.reporter_signature_path,
      report.receiver_signature_path,
      ...(auditRows ?? []).flatMap((row) => auditStoragePaths(row.changes)),
    ].filter((path): path is string => Boolean(path))));
    let cleanupWarning = "";
    if (filePaths.length) {
      const { error: cleanupError } = await supabase.storage
        .from("ikp-attachments")
        .remove(filePaths);
      if (cleanupError) {
        cleanupWarning = ` Laporan sudah dihapus, tetapi lampiran/tanda tangannya gagal dibersihkan: ${cleanupError.message}`;
      }
    }

    await loadRecords();
    setDeleteNotice(cleanupWarning || `Laporan ${report.report_code} berhasil dihapus.`);
    setDeletingReportId(null);
  }

  async function handleReviewEditRequest(request: EditRequest, decision: "approved" | "rejected") {
    if (reviewingRequestId || request.status !== "pending") return;
    const note = requestNotes[request.id]?.trim() ?? "";
    if (decision === "rejected" && note.length < 5) {
      setRequestError("Isi alasan penolakan minimal 5 karakter sebelum menolak permohonan.");
      return;
    }

    setReviewingRequestId(request.id);
    setRequestError("");
    setRequestNotice("");
    const { error } = await supabase.rpc("review_incident_edit_request", {
      p_request_id: request.id,
      p_decision: decision,
      p_note: note || null,
    });
    if (error) {
      setRequestError(`Keputusan permohonan gagal disimpan: ${error.message}`);
      setReviewingRequestId(null);
      return;
    }

    await loadRecords();
    setRequestNotice(decision === "approved"
      ? "Permohonan disetujui. Unit dapat memperbaiki laporan dan wajib meminta verifikasi Karu ulang."
      : "Permohonan ditolak; alasan penolakan tersimpan.");
    setReviewingRequestId(null);
  }

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  useEffect(() => {
    const channel = supabase
      .channel("pmkp-live-dashboard")
      .on("postgres_changes", { event: "*", schema: "public", table: "incident_reports" }, () => {
        void loadRecords();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "ikp_investigations" }, () => {
        void loadRecords();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "pmkp_report_triage" }, () => {
        void loadRecords();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "incident_edit_requests" }, () => {
        void loadRecords();
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") setRealtimeStatus("Pembaruan langsung aktif");
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setRealtimeStatus("Pembaruan langsung tidak tersedia; gunakan Muat ulang.");
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [loadRecords, supabase]);

  const investigationByReport = useMemo(
    () => new Map(investigations.map((investigation) => [investigation.report_id, investigation])),
    [investigations],
  );
  const triageByReport = useMemo(
    () => new Map(triageRecords.map((record) => [record.report_id, record])),
    [triageRecords],
  );

  const incomingReports = currentReports.filter((report) =>
    isIncomingReport(report, triageByReport.get(report.id)));
  const simpleInvestigations = currentReports.filter((report) =>
    (!predatesReport(triageByReport.get(report.id)?.updated_at, report) &&
      triageByReport.get(report.id)?.investigation_type === "simple") ||
    (!triageByReport.has(report.id) &&
      !predatesReport(investigationByReport.get(report.id)?.updated_at, report) &&
      investigationByReport.get(report.id)?.needs_further_investigation === false));
  const rcaReports = currentReports.filter((report) =>
    (!predatesReport(triageByReport.get(report.id)?.updated_at, report) &&
      triageByReport.get(report.id)?.investigation_type === "rca") ||
    (!triageByReport.has(report.id) &&
      !predatesReport(investigationByReport.get(report.id)?.updated_at, report) &&
      investigationByReport.get(report.id)?.needs_further_investigation === true));
  const triageReports = currentReports.filter((report) =>
    isPriorityForTriage(report, investigationByReport.get(report.id), triageByReport.get(report.id)));
  const rcaCount = historicalReports.filter((report) => hasArchivedRcaFlag(report.source_data)).length + rcaReports.length;
  const unitCounts = countBy(currentReports, (report) => report.room || "Unit tidak diketahui").slice(0, 8);
  const gradeOrder = ["MERAH", "KUNING", "HIJAU", "BIRU"];
  const gradeCounts = gradeOrder.map((grade) => ({
    label: grade,
    count: currentReports.filter((report) =>
      reportGrade(report, triageByReport.get(report.id)).toLocaleUpperCase("id-ID") === grade).length,
  })).concat({
    label: "BELUM DINILAI",
    count: currentReports.filter((report) => !triageByReport.has(report.id) && !report.final_grade && !report.initial_grade).length,
  });
  const typeCounts = countBy(currentReports, (report) => report.incident_type || "Belum dikategorikan").slice(0, 6);
  const statusCounts = countBy(currentReports, (report) => report.status || "Belum berstatus").slice(0, 6);
  const months = monthlyCounts(currentReports);
  const maxUnitCount = Math.max(1, ...unitCounts.map((row) => row.count));
  const maxMonthCount = Math.max(1, ...months.map((row) => row.count));
  const countsByTab: Record<WorkspaceTab, number> = {
    dashboard: 0,
    incoming: incomingReports.length,
    all: currentReports.length + historicalReports.length,
    archive: historicalReports.length,
    investigations: simpleInvestigations.length,
    rca: rcaCount,
    triage: triageReports.length,
    requests: editRequests.filter((request) => request.status === "pending").length,
  };
  const searched = search.trim().toLocaleLowerCase("id-ID");
  const filteredHistorical = historicalReports.filter((report) => {
    if (tab === "dashboard" || tab === "incoming" || tab === "investigations" || tab === "triage" || tab === "requests") return false;
    if (tab === "all" && !search.trim()) return true;
    if (tab === "rca" && !hasArchivedRcaFlag(report.source_data)) return false;
    const haystack = JSON.stringify([report, report.source_data]).toLocaleLowerCase("id-ID");
    return !searched || haystack.includes(searched);
  });
  const filteredCurrent = currentReports.filter((report) => {
    const investigation = investigationByReport.get(report.id);
    const triage = triageByReport.get(report.id);
    if (tab === "dashboard" || tab === "archive" || tab === "requests") return false;
    if (tab === "incoming" && !isIncomingReport(report, triage)) return false;
    if (tab === "investigations" &&
        !((!predatesReport(triage?.updated_at, report) && triage?.investigation_type === "simple") ||
          (!triage && !predatesReport(investigation?.updated_at, report) && investigation?.needs_further_investigation === false))) return false;
    if (tab === "rca" &&
        !((!predatesReport(triage?.updated_at, report) && triage?.investigation_type === "rca") ||
          (!triage && !predatesReport(investigation?.updated_at, report) && investigation?.needs_further_investigation === true))) return false;
    if (tab === "triage" && !isPriorityForTriage(report, investigation, triage)) return false;
    const haystack = JSON.stringify([report, investigation]).toLocaleLowerCase("id-ID");
    return !searched || haystack.includes(searched);
  });
  const filteredRequests = editRequests.filter((request) => {
    const report = currentReports.find((item) => item.id === request.report_id);
    const searchable = [
      request.status,
      request.reason,
      request.requested_fields.join(" "),
      report?.report_code,
      report?.room,
    ].join(" ").toLocaleLowerCase("id-ID");
    return !searched || searchable.includes(searched);
  });

  return (
    <div className="page-stack">
      <div className="page-heading-row">
        <div>
          <div className="eyebrow"><span className="eyebrow-line" /> AKSES KHUSUS PMKP</div>
          <h1>Arsip &amp; tindak lanjut <span>IKP</span></h1>
          <p className="page-lead">Tinjau laporan lintas unit, permohonan perubahan, dan tindak lanjut PMKP. Setiap koreksi yang disetujui tercatat dan harus diverifikasi ulang oleh Karu.</p>
        </div>
        <button className="button button-secondary" onClick={() => void loadRecords()} disabled={loading}>
          {loading ? "Memuat..." : "Muat ulang"}
        </button>
      </div>

      <div className="pmkp-privacy-note">
        <strong>Data rahasia pasien</strong>
        <span>Akses lintas unit dibatasi oleh profil PMKP dan Row Level Security Supabase.</span>
      </div>

      {loadError && <p className="auth-error form-error" role="alert">{loadError}</p>}
      {deleteError && <p className="auth-error form-error" role="alert">{deleteError}</p>}
      {deleteNotice && <p className="pmkp-delete-notice" role="status">{deleteNotice}</p>}
      {requestError && <p className="auth-error form-error" role="alert">{requestError}</p>}
      {requestNotice && <p className="pmkp-delete-notice" role="status">{requestNotice}</p>}
      <section className="panel pmkp-records-panel">
        <div className="pmkp-workspace-heading">
          <div className="pmkp-tabs" role="tablist" aria-label="Menu ruang kerja PMKP">
            {tabs.map((item) => (
              <button
                key={item.key}
                type="button"
                role="tab"
                aria-selected={tab === item.key}
                className={tab === item.key ? "pmkp-tab-active" : ""}
                onClick={() => setTab(item.key)}
              >
                {item.label}
                {item.key !== "dashboard" && <span className="pmkp-tab-count">{countsByTab[item.key]}</span>}
              </button>
            ))}
          </div>
          <div className="pmkp-refresh-meta">
            <span className={realtimeStatus.startsWith("Pembaruan langsung aktif") ? "pmkp-live-dot" : "pmkp-live-dot pmkp-live-off"} />
            <span>{realtimeStatus}</span>
            {lastUpdated && <small>Data diperbarui {lastUpdated.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}</small>}
          </div>
        </div>

        {tab === "dashboard" && (
          <div className="pmkp-dashboard">
            <section className="pmkp-kpi-grid" aria-label="Ringkasan IKP">
              <button type="button" className="pmkp-kpi-card" onClick={() => setTab("incoming")}>
                <span>Laporan masuk</span><strong>{incomingReports.length}</strong><small>Terverifikasi Karu · menunggu triase PMKP</small>
              </button>
              <button type="button" className="pmkp-kpi-card" onClick={() => setTab("all")}>
                <span>Laporan baru seluruh unit</span><strong>{currentReports.length}</strong><small>Arsip historis: {historicalReports.length}</small>
              </button>
              <button type="button" className="pmkp-kpi-card" onClick={() => setTab("investigations")}>
                <span>Investigasi sederhana</span><strong>{simpleInvestigations.length}</strong><small>Ditandai tidak perlu investigasi lanjut</small>
              </button>
              <button type="button" className="pmkp-kpi-card pmkp-kpi-alert" onClick={() => setTab("rca")}>
                <span>Perlu tindak lanjut RCA</span><strong>{rcaCount}</strong><small>Berdasarkan penanda investigasi</small>
              </button>
              <button type="button" className="pmkp-kpi-card pmkp-kpi-triage" onClick={() => setTab("triage")}>
                <span>Prioritas triase</span><strong>{triageReports.length}</strong><small>Sentinel/merah, belum ditetapkan</small>
              </button>
              <button type="button" className="pmkp-kpi-card" onClick={() => setTab("requests")}>
                <span>Permohonan perubahan</span>
                <strong>{countsByTab.requests}</strong>
                <small>Menunggu keputusan PMKP</small>
              </button>
            </section>

            <div className="pmkp-chart-grid">
              <section className="pmkp-chart-card">
                <div className="pmkp-chart-title"><div><h3>Laporan berdasarkan unit</h3><p>Laporan baru yang tersimpan di sistem</p></div><strong>{currentReports.length}</strong></div>
                {unitCounts.length ? (
                  <div className="pmkp-horizontal-bars">
                    {unitCounts.map((row) => (
                      <div className="pmkp-horizontal-row" key={row.label}>
                        <span title={row.label}>{row.label}</span>
                        <div className="pmkp-chart-track"><i style={{ width: `${(row.count / maxUnitCount) * 100}%` }} /></div>
                        <b>{row.count}</b>
                      </div>
                    ))}
                  </div>
                ) : <p className="pmkp-chart-empty">Belum ada laporan baru.</p>}
              </section>

              <section className="pmkp-chart-card">
                <div className="pmkp-chart-title"><div><h3>Distribusi grading risiko</h3><p>Grading final, atau awal jika belum diverifikasi</p></div></div>
                <div className="pmkp-grade-chart">
                  <div className="pmkp-grade-donut" style={{ background: gradeGradient(gradeCounts) }}>
                    <div><strong>{currentReports.length}</strong><span>laporan</span></div>
                  </div>
                  <div className="pmkp-grade-legend">
                    {gradeCounts.map((row) => (
                      <div key={row.label}><i className={`pmkp-grade-${normalizedKey(row.label)}`} /><span>{row.label}</span><b>{row.count}</b></div>
                    ))}
                  </div>
                </div>
              </section>

              <section className="pmkp-chart-card">
                <div className="pmkp-chart-title"><div><h3>Tren laporan 6 bulan</h3><p>Berdasarkan waktu laporan</p></div></div>
                <div className="pmkp-month-bars">
                  {months.map((row) => (
                    <div className="pmkp-month-column" key={row.label}>
                      <b>{row.count}</b>
                      <div className="pmkp-month-track"><i style={{ height: `${row.count ? Math.max(8, (row.count / maxMonthCount) * 100) : 0}%` }} /></div>
                      <span>{row.label}</span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="pmkp-chart-card pmkp-breakdown-card">
                <div className="pmkp-chart-title"><div><h3>Jenis insiden &amp; status</h3><p>Pemantauan seluruh laporan baru</p></div></div>
                <div className="pmkp-breakdown-columns">
                  <div><h4>Jenis insiden</h4>{typeCounts.length ? typeCounts.map((row) => <p key={row.label}><span>{row.label}</span><b>{row.count}</b></p>) : <small>Belum ada data</small>}</div>
                  <div><h4>Status</h4>{statusCounts.length ? statusCounts.map((row) => <p key={row.label}><span>{row.label}</span><b>{row.count}</b></p>) : <small>Belum ada data</small>}</div>
                </div>
              </section>
            </div>

            <section className="pmkp-incoming-panel">
              <div className="pmkp-chart-title">
                <div><h3>Laporan terbaru yang menunggu tinjauan</h3><p>Sudah ditandatangani Karu dan menunggu triase PMKP</p></div>
                <button type="button" className="text-link" onClick={() => setTab("incoming")}>Lihat semua ({incomingReports.length})</button>
              </div>
              {incomingReports.length ? incomingReports.slice(0, 5).map((report) => (
                <button
                  type="button"
                  className="pmkp-incoming-row"
                  key={report.id}
                  onClick={() => { setTab("incoming"); setSearch(report.report_code); }}
                >
                  <span><strong>{report.report_code}</strong><small>{report.patient_name} · {report.room}</small></span>
                  <span><b>{reportGrade(report, triageByReport.get(report.id))}</b><small>{report.reported_at?.slice(0, 10)}</small></span>
                </button>
              )) : <p className="pmkp-chart-empty">Tidak ada laporan baru yang menunggu tinjauan.</p>}
            </section>

            <p className="pmkp-accreditation-note">
              Pengelompokan ini membantu pemantauan PMKP. Grading merah atau insiden sentinel ditampilkan sebagai prioritas triase, bukan keputusan RCA otomatis; keputusan tindak lanjut tetap mengikuti kajian PMKP dan kebijakan rumah sakit.
            </p>
          </div>
        )}

        {tab === "requests" && (
          <>
            <div className="filter-toolbar pmkp-filter-toolbar">
              <div className="search-field"><input aria-label="Cari permohonan edit" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari ID laporan, unit, atau alasan..." /></div>
              <span className="data-count">{filteredRequests.length} permohonan</span>
            </div>
            {loading ? <div className="empty-state">Memuat permohonan perubahan...</div> : null}
            {!loading && filteredRequests.length === 0 && (
              <div className="empty-state">{loadError ? "Permohonan belum dapat dimuat sampai migrasi dan akses Supabase diperiksa." : "Belum ada permohonan perubahan."}</div>
            )}
            {!loading && filteredRequests.map((request) => {
              const report = currentReports.find((item) => item.id === request.report_id);
              const statusLabel = {
                pending: "Menunggu keputusan PMKP",
                approved: "Disetujui · menunggu koreksi unit",
                rejected: "Ditolak",
                completed: report && isKaruVerified(report)
                  ? "Koreksi diverifikasi Karu"
                  : "Koreksi selesai · menunggu verifikasi Karu",
              }[request.status];
              return (
                <article className="pmkp-record" key={request.id}>
                  <div className="pmkp-record-summary">
                    <div className="pmkp-record-main">
                      <span className="pmkp-record-kind">PERMOHONAN PERUBAHAN · {new Date(request.created_at).toLocaleDateString("id-ID")}</span>
                      <h3>{report?.report_code ?? request.report_id}</h3>
                      <p>{report ? `${report.room} · ${report.reported_at.slice(0, 10)}` : "Unit/tanggal laporan tidak tersedia"}</p>
                    </div>
                    <div className="pmkp-record-badges"><span>{statusLabel}</span></div>
                  </div>
                  <div className="pmkp-edit-request-detail">
                    <p><strong>Bagian dimohonkan:</strong> {request.requested_fields.map((field) => editRequestFieldLabels[field] ?? field).join(", ")}</p>
                    <p><strong>Alasan:</strong> {request.reason}</p>
                    {request.decision_note && <p><strong>Catatan PMKP:</strong> {request.decision_note}</p>}
                    {editRequestAudits.filter((audit) => audit.request_id === request.id).map((audit) => (
                      <details className="pmkp-record-details" key={audit.id}>
                        <summary>Lihat jejak perubahan · {new Date(audit.created_at).toLocaleString("id-ID")}</summary>
                        <DetailFields data={{ changed_by: audit.changed_by, changes: audit.changes }} />
                      </details>
                    ))}
                    {request.status === "pending" && (
                      <>
                        <label className="field">
                          <span className="field-label">Catatan keputusan (wajib bila ditolak)</span>
                          <textarea
                            rows={2}
                            value={requestNotes[request.id] ?? ""}
                            onChange={(event) => setRequestNotes((current) => ({ ...current, [request.id]: event.target.value }))}
                            placeholder="Alasan menerima atau menolak permohonan"
                          />
                        </label>
                        <div className="pmkp-edit-request-actions">
                          <button
                            type="button"
                            className="button button-primary"
                            disabled={Boolean(reviewingRequestId)}
                            onClick={() => void handleReviewEditRequest(request, "approved")}
                          >
                            {reviewingRequestId === request.id ? "Menyimpan..." : "Terima permohonan edit"}
                          </button>
                          <button
                            type="button"
                            className="button button-secondary"
                            disabled={Boolean(reviewingRequestId)}
                            onClick={() => void handleReviewEditRequest(request, "rejected")}
                          >
                            Tolak permohonan
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </>
        )}

        {tab !== "dashboard" && tab !== "requests" && (
        <>
          <div className="filter-toolbar pmkp-filter-toolbar">
            <div className="search-field"><input aria-label="Cari data PMKP" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari nama, nomor laporan, bangsal, atau insiden..." /></div>
            <span className="data-count">{filteredHistorical.length + filteredCurrent.length} data</span>
          </div>

        {loading ? <div className="empty-state">Memuat data arsip, laporan, dan investigasi...</div> : null}
        {!loading && filteredHistorical.length + filteredCurrent.length === 0 && (
          <div className="empty-state">{loadError ? "Data tidak dapat ditampilkan sampai akses Supabase diperiksa." : "Tidak ada data yang cocok dengan pilihan atau pencarian."}</div>
        )}

        {!loading && filteredHistorical.map((report) => {
          const patient = sourcePatient(report.source_data);
          const incidentDate = report.source_incident_date || report.source_reported_at || "Tanggal tidak tersedia";
          const reportId = report.source_report_code || report.source_key;
          const grade = report.source_final_grade || report.source_grade || report.system_grade || "Belum dinilai";
          const rcaRequired = hasArchivedRcaFlag(report.source_data);
          return (
            <article className="pmkp-record" key={`archive-${report.id}`}>
              <div className="pmkp-record-summary">
                <div className="pmkp-record-main">
                  <span className="pmkp-record-kind">ARSIP EXCEL · BARIS {report.source_row}</span>
                  <h3>{patient === "—" ? "Nama pasien tidak tercatat" : patient}</h3>
                  <p>{reportId} · {sourceUnit(report)} · {incidentDate}</p>
                </div>
                <div className="pmkp-record-badges">
                  <span>{grade}</span>
                  <span className={rcaRequired ? "pmkp-badge-rca" : ""}>{rcaRequired ? "Perlu investigasi lanjut / RCA" : report.source_status || "Arsip historis"}</span>
                </div>
              </div>
              <details className="pmkp-record-details">
                <summary>Lihat seluruh kolom sumber Excel dan metadata impor</summary>
                <DetailFields data={{
                  source_workbook: report.source_workbook,
                  source_sheet: report.source_sheet,
                  source_row: report.source_row,
                  source_report_code: report.source_report_code,
                  source_unit: report.source_unit,
                  source_department: report.source_department,
                  owner_unit: report.owner_unit,
                  source_reported_at: report.source_reported_at,
                  source_incident_date: report.source_incident_date,
                  source_status: report.source_status,
                  source_grade: report.source_grade,
                  source_final_grade: report.source_final_grade,
                  system_grade: report.system_grade,
                  ...report.source_data,
                }} />
              </details>
            </article>
          );
        })}

        {!loading && filteredCurrent.map((report) => {
          const investigation = investigationByReport.get(report.id);
          const triage = triageByReport.get(report.id);
          const needsRca = triage?.investigation_type === "rca" ||
            (!triage && investigation?.needs_further_investigation === true);
          const statusLabel = reportWorkflowLabel(report, investigation, triage);
          return (
            <article className="pmkp-record" key={`current-${report.id}`}>
              <div className="pmkp-record-summary">
                <div className="pmkp-record-main">
                  <span className="pmkp-record-kind">LAPORAN BARU · {report.status}</span>
                  <h3>{report.patient_name || "Nama pasien tidak tersedia"}</h3>
                  <p>{report.report_code} · {report.room} · {report.reported_at?.slice(0, 10) || "Tanggal tidak tersedia"}</p>
                  <p className="pmkp-record-incident">{report.incident_summary}</p>
                </div>
                <div className="pmkp-record-badges">
                  <span>{reportGrade(report, triage)}</span>
                  <span className={needsRca ? "pmkp-badge-rca" : isPriorityForTriage(report, investigation, triage) ? "pmkp-badge-triage" : ""}>{statusLabel}</span>
                </div>
              </div>
              <button type="button" className="button button-secondary pmkp-triage-button" onClick={() => setTriagingReport(report)}>
                {triage ? "Perbarui keputusan triase" : "Terima &amp; lakukan triase"}
              </button>
              <button
                type="button"
                className="table-action table-action-danger pmkp-delete-button"
                onClick={() => void handleDeleteReport(report)}
                disabled={Boolean(deletingReportId)}
              >
                {deletingReportId === report.id ? "Menghapus..." : "Hapus permanen"}
              </button>
              <details className="pmkp-record-details">
                <summary>Lihat detail laporan pasien dan investigasi</summary>
                <h4>Rincian laporan</h4>
                <DetailFields data={report} />
                {triage && (
                  <>
                    <h4>Keputusan triase PMKP</h4>
                    <DetailFields data={{
                      received_at: triage.received_at,
                      verified_grade: triage.verified_grade,
                      investigation_type: triage.investigation_type === "rca" ? "RCA / investigasi lanjut" : "Investigasi sederhana",
                      decision_reason: triage.decision_reason,
                      responsible_person: triage.responsible_person,
                      responsible_unit: triage.responsible_unit,
                      updated_at: triage.updated_at,
                    }} />
                  </>
                )}
                {investigation ? (
                  <>
                    <h4>Investigasi sederhana dan rekomendasi</h4>
                    <DetailFields data={investigation} />
                  </>
                ) : <p className="pmkp-no-investigation">Belum ada lembar investigasi yang tersimpan.</p>}
              </details>
            </article>
          );
        })}
        </>
        )}
      </section>
      {triagingReport && (
        <PmkpTriageDialog
          supabase={supabase}
          report={triagingReport}
          investigation={investigationByReport.get(triagingReport.id)}
          existing={triageByReport.get(triagingReport.id)}
          onClose={() => setTriagingReport(null)}
          onSaved={async () => {
            setTriagingReport(null);
            await loadRecords();
          }}
        />
      )}
    </div>
  );
}

function PmkpTriageDialog({
  supabase,
  report,
  investigation,
  existing,
  onClose,
  onSaved,
}: {
  supabase: SupabaseClient;
  report: CurrentReport;
  investigation?: CurrentInvestigation;
  existing?: PmkpTriage;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setSaving(true);
    setError("");

    const { error: saveError } = await supabase.from("pmkp_report_triage").upsert({
      report_id: report.id,
      verified_grade: String(formData.get("verified_grade") ?? ""),
      investigation_type: String(formData.get("investigation_type") ?? ""),
      decision_reason: String(formData.get("decision_reason") ?? "").trim(),
      responsible_person: String(formData.get("responsible_person") ?? "").trim(),
      responsible_unit: String(formData.get("responsible_unit") ?? "").trim(),
    }, { onConflict: "report_id" });

    if (saveError) {
      setError(`Keputusan triase gagal disimpan: ${saveError.message}`);
      setSaving(false);
      return;
    }

    await onSaved();
    setSaving(false);
  }

  const initialInvestigationType = existing?.investigation_type ??
    (investigation?.needs_further_investigation === true ? "rca" :
      investigation?.needs_further_investigation === false ? "simple" : "");

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !saving) onClose();
    }}>
      <section className="grade-modal report-edit-modal pmkp-triage-modal" role="dialog" aria-modal="true" aria-labelledby="pmkp-triage-title">
        <button className="icon-button modal-close" type="button" aria-label="Tutup" onClick={onClose} disabled={saving}>×</button>
        <div className="modal-icon">✓</div>
        <h2 id="pmkp-triage-title">{existing ? "Perbarui triase PMKP" : "Terima & lakukan triase"}</h2>
        <p>Verifikasi laporan, tetapkan jalur investigasi, dan catat alasan serta penanggung jawab.</p>
        <div className="modal-reference">
          <span>{report.report_code} · {report.room}</span>
          <strong>{report.patient_name}</strong>
        </div>
        <form className="pmkp-triage-form" onSubmit={(event) => void handleSubmit(event)}>
          <label className="field">
            <span className="field-label">Grading terverifikasi PMKP</span>
            <select required name="verified_grade" defaultValue={existing?.verified_grade ?? report.final_grade ?? report.initial_grade ?? ""}>
              <option value="" disabled>Pilih grading</option>
              <option value="BIRU">BIRU</option>
              <option value="HIJAU">HIJAU</option>
              <option value="KUNING">KUNING</option>
              <option value="MERAH">MERAH</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Jalur investigasi</span>
            <select required name="investigation_type" defaultValue={initialInvestigationType}>
              <option value="" disabled>Tetapkan jalur tindak lanjut</option>
              <option value="simple">Investigasi sederhana</option>
              <option value="rca">RCA / investigasi lanjut</option>
            </select>
          </label>
          <label className="field">
            <span className="field-label">Alasan keputusan</span>
            <textarea required minLength={10} name="decision_reason" rows={4} defaultValue={existing?.decision_reason ?? ""} placeholder="Catat dasar penilaian dan alasan pemilihan jalur investigasi." />
          </label>
          <div className="pmkp-triage-form-row">
            <label className="field">
              <span className="field-label">Penanggung jawab</span>
              <input required name="responsible_person" defaultValue={existing?.responsible_person ?? ""} placeholder="Nama petugas/tim" />
            </label>
            <label className="field">
              <span className="field-label">Unit penanggung jawab</span>
              <input required name="responsible_unit" defaultValue={existing?.responsible_unit ?? report.room} />
            </label>
          </div>
          {error && <p className="auth-error form-error" role="alert">{error}</p>}
          <p className="pmkp-triage-receipt">Waktu penerimaan dan akun PMKP pencatat akan disimpan otomatis saat triase pertama disimpan.</p>
          <div className="modal-actions">
            <button type="button" className="button button-secondary" onClick={onClose} disabled={saving}>Batal</button>
            <button type="submit" className="button button-primary" disabled={saving}>{saving ? "Menyimpan..." : "Simpan triase"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
