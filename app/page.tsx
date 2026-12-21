"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode, RefObject } from "react";
import type { Session } from "@supabase/supabase-js";
import { HOSPITAL_UNITS, getUnitDisplayName, getUnitLoginEmail, isHospitalUnit } from "@/lib/units";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import PmkpWorkspace from "./PmkpWorkspace";

type PageKey = "home" | "report" | "investigation" | "quality" | "pmkp";
type PmkpSection = "dashboard" | "manage" | "archive";
type Grade = "BIRU" | "HIJAU" | "KUNING" | "MERAH";
const REPORT_DEPARTMENT_DEFAULTS = [...HOSPITAL_UNITS, "Farmasi"];

type Incident = {
  databaseId: string;
  id: string;
  date: string;
  reportedAt: string;
  patient: string;
  room: string;
  incident: string;
  grade: Grade;
  status: string;
  canVerifyKaru: boolean;
  editRequestId: string | null;
  editRequestStatus: "pending" | "approved" | "rejected" | "completed" | null;
  editRequestReason: string | null;
  editRequestFields: string[] | null;
  editRequestDecisionNote: string | null;
  attachmentPath: string | null;
  reporterSignaturePath: string | null;
  receiverName: string | null;
  receiverSignaturePath: string | null;
  receivedAt: string | null;
  report: EditableReport;
};

type IncidentEditRequest = {
  id: string;
  report_id: string;
  requested_by: string;
  reason: string;
  requested_fields: string[];
  status: "pending" | "approved" | "rejected" | "completed";
  decision_note: string | null;
  created_at: string;
};

type PrintingIncident = {
  incident: Incident;
  attachmentImageUrl: string | null;
  reporterSignatureUrl: string | null;
  receiverSignatureUrl: string | null;
};

type EditableReport = {
  reported_at: string;
  patient_name: string;
  medical_record_number: string;
  patient_age: string;
  age_group: string;
  gender: string;
  payer: string;
  incident_date: string;
  incident_time: string;
  incident_summary: string;
  chronology: string;
  incident_type: string;
  related_service: string;
  impact: string;
  probability: string;
  first_reporter: string;
  incident_concerns: string;
  incident_location: string;
  responsible_department: string;
  immediate_action: string;
  action_taken_by: string;
  happened_before: boolean;
  previous_prevention: string;
  reporter_name: string;
};

type IncidentReportRecord = EditableReport & {
  id: string;
  report_code: string;
  room: string;
  initial_grade: Grade | null;
  final_grade: Grade | null;
  status: string;
  attachment_path: string | null;
  reporter_signature_path: string | null;
  receiver_name: string | null;
  receiver_signature_path: string | null;
  received_at: string | null;
  verified_by: string | null;
  verified_at: string | null;
};

type UserProfile = { unit: string; role: "pelapor" | "karu" | "pmkp" };

type HistoricalSummaryEntry = {
  label: string;
  count: number | null;
  suppressed: boolean;
};

type HistoricalArchiveSummary = {
  total: number;
  mapped: number;
  unassigned: number;
  gradeDisagreements: number;
  departmentCounts: HistoricalSummaryEntry[];
  statusCounts: HistoricalSummaryEntry[];
  systemGradeCounts: HistoricalSummaryEntry[];
  sourceGradeCounts: HistoricalSummaryEntry[];
};

type UnitHistoricalReport = {
  incidentDate: string | null;
  incident: string;
  sourceGrade: string | null;
  systemGrade: string | null;
  status: string | null;
};

type UnitHistoricalArchiveSummary = {
  unit: string;
  total: number;
  recentReports: UnitHistoricalReport[];
};

type IncidentFrequency = {
  unit_count: number;
  hospital_count: number;
  suggested_probability: number | null;
  lookback_years: number;
};

const pageTitles: Record<PageKey, string> = {
  home: "Beranda",
  report: "Buat Laporan IKP",
  investigation: "Investigasi",
  quality: "Laporan Saya",
  pmkp: "Ruang PMKP",
};

const pmkpSectionTitles: Record<PmkpSection, string> = {
  dashboard: "Dashboard PMKP",
  manage: "Kelola laporan IKP",
  archive: "Arsip IKP",
};

const ikpProbabilityLabels: Record<number, string> = {
  1: "Sangat jarang",
  2: "Jarang",
  3: "Mungkin",
  4: "Sering",
  5: "Sangat sering",
};

function Icon({
  name,
  size = 19,
}: {
  name: string;
  size?: number;
}) {
  const paths: Record<string, React.ReactNode> = {
    home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></>,
    report: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h8" /></>,
    investigation: <><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z" /></>,
    chart: <><path d="M3 3v18h18" /><path d="m19 9-5 5-4-4-5 5" /><path d="M19 14V9h-5" /></>,
    menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6" /></>,
    shield: <><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11" /><path d="m9 12 2 2 4-4" /></>,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    plus: <><path d="M12 5v14M5 12h14" /></>,
    close: <><path d="m18 6-12 12M6 6l12 12" /></>,
    upload: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><path d="m17 8-5-5-5 5M12 3v12" /></>,
  };

  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {paths[name] ?? paths.report}
    </svg>
  );
}

function GradeBadge({ grade }: { grade: Grade }) {
  const labels: Record<Grade, string> = {
    BIRU: "Rendah",
    HIJAU: "Sedang",
    KUNING: "Tinggi",
    MERAH: "Ekstrem",
  };
  return (
    <span
      className={`grade-badge grade-${grade.toLowerCase()}`}
      aria-label={`Grading ${grade}: risiko ${labels[grade].toLowerCase()}`}
    >
      <span className="grade-dot" />
      {grade}
      <span className="grade-level">{labels[grade]}</span>
    </span>
  );
}

function Field({
  label,
  children,
  className = "",
  hint,
}: {
  label: string;
  children: ReactNode;
  className?: string;
  hint?: string;
}) {
  return (
    <label className={`field ${className}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

function IndonesianDateInput({
  name,
  value,
  defaultValue,
  onChange,
  required = false,
}: {
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  required?: boolean;
}) {
  return (
    <input
      type="date"
      lang="id-ID"
      aria-label={name ? `Tanggal ${name}` : "Tanggal"}
      name={name}
      {...(value !== undefined ? { value } : { defaultValue })}
      required={required}
      onChange={(event) => onChange?.(event.target.value)}
    />
  );
}

function IndonesianTimeInput({
  name,
  value,
  defaultValue,
  onChange,
  required = false,
}: {
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  required?: boolean;
}) {
  return (
    <div className="localized-time-input">
      <input
        type="time"
        lang="id-ID"
        step={60}
        aria-label="Waktu kejadian (24 jam)"
        name={name}
        {...(value !== undefined
          ? { value: value.slice(0, 5) }
          : { defaultValue: defaultValue?.slice(0, 5) })}
        required={required}
        onChange={(event) => onChange?.(event.target.value)}
      />
      <span className="localized-time-zone">WIB · 24 jam</span>
    </div>
  );
}

function parsePatientAge(value: string): { years: string; months: string; days: string } {
  const years = value.match(/(\d+)\s*(?:tahun|thn|th|years?)/i)?.[1];
  const months = value.match(/(\d+)\s*(?:bulan|bln|months?)/i)?.[1];
  const days = value.match(/(\d+)\s*(?:hari|hr|days?)/i)?.[1];
  if (years || months || days) return { years: years ?? "0", months: months ?? "0", days: days ?? "0" };
  const plainYears = value.trim().match(/^\d+$/)?.[0];
  return plainYears ? { years: plainYears, months: "0", days: "0" } : { years: "", months: "", days: "" };
}

function PatientAgeFields({ initialAge = "" }: { initialAge?: string }) {
  const [age, setAge] = useState(() => parsePatientAge(initialAge));
  useEffect(() => setAge(parsePatientAge(initialAge)), [initialAge]);

  const complete = Boolean(age.years && age.months && age.days);
  const years = Number(age.years);
  const months = Number(age.months);
  const days = Number(age.days);
  const valid = complete && Number.isInteger(years) && Number.isInteger(months) && Number.isInteger(days) &&
    years >= 0 && years <= 130 && months >= 0 && months <= 11 && days >= 0 && days <= 30;
  const ageInMonths = valid ? years * 12 + months + days / (365.2425 / 12) : 0;
  const ageGroup = !valid
    ? ""
    : ageInMonths <= 1
      ? "0–1 bulan"
      : ageInMonths <= 12
        ? ">1 bulan–1 tahun"
        : ageInMonths <= 60
          ? ">1–5 tahun"
          : ageInMonths <= 180
            ? ">5–15 tahun"
            : ageInMonths <= 360
              ? ">15–30 tahun"
              : ageInMonths <= 780
                ? ">30–65 tahun"
                : ">65 tahun";
  const ageText = valid
    ? [
        years > 0 ? `${years} tahun` : "",
        months > 0 ? `${months} bulan` : "",
        days > 0 ? `${days} hari` : "",
      ].filter(Boolean).join(", ") || "0 hari"
    : "";

  function updateAge(part: keyof typeof age, value: string) {
    if (!/^\d*$/.test(value)) return;
    setAge((current) => ({ ...current, [part]: value.slice(0, part === "years" ? 3 : 2) }));
  }

  return (
    <>
      <div className="field">
        <span className="field-label">Umur pasien</span>
        <div className="patient-age-inputs">
          <div className="patient-age-part"><span>Tahun</span><input type="number" inputMode="numeric" min={0} max={130} step={1} required aria-label="Umur pasien, tahun" value={age.years} onChange={(event) => updateAge("years", event.target.value)} /></div>
          <div className="patient-age-part"><span>Bulan</span><input type="number" inputMode="numeric" min={0} max={11} step={1} required aria-label="Umur pasien, bulan" value={age.months} onChange={(event) => updateAge("months", event.target.value)} /></div>
          <div className="patient-age-part"><span>Hari</span><input type="number" inputMode="numeric" min={0} max={30} step={1} required aria-label="Umur pasien, hari" value={age.days} onChange={(event) => updateAge("days", event.target.value)} /></div>
        </div>
      </div>
      <input type="hidden" name="patient_age" value={ageText} />
      <input type="hidden" name="age_group" value={ageGroup} />
      <div className="field">
        <span className="field-label">Kelompok umur</span>
        <div className="patient-age-group" role="status" aria-live="polite">{ageGroup || "Otomatis setelah umur diisi"}</div>
      </div>
    </>
  );
}

function uniqueDepartmentOptions(options: string[]): string[] {
  const seen = new Set<string>();
  return options.filter((option) => {
    const normalized = option.trim().toLocaleLowerCase("id-ID");
    if (!normalized || seen.has(normalized)) return false;
    seen.add(normalized);
    return true;
  });
}

const ACTION_TAKEN_BY_OPTIONS = ["Tim", "Dokter", "Perawat", "Bidan", "Petugas lainnya"] as const;
type ActionTakenByOption = (typeof ACTION_TAKEN_BY_OPTIONS)[number];

function parseActionTakenBy(value: string): { selected: ActionTakenByOption[]; teamDetails: string } {
  const teamMatch = value.match(/(?:^|[,;]\s*)Tim(?:\s*\(([^)]*)\))?(?=$|[,;])/i);
  const withoutTeam = value.replace(/(?:^|[,;]\s*)Tim(?:\s*\([^)]*\))?(?=$|[,;])/i, "");
  const existingOptions = withoutTeam.split(/[,;]\s*/).map((item) => item.trim().toLocaleLowerCase("id-ID"));
  return {
    selected: ACTION_TAKEN_BY_OPTIONS.filter((option) =>
      option === "Tim" ? Boolean(teamMatch) : existingOptions.includes(option.toLocaleLowerCase("id-ID")),
    ),
    teamDetails: teamMatch?.[1]?.trim() ?? "",
  };
}

function ActionTakenByFields({ initialValue = "" }: { initialValue?: string }) {
  const [selection, setSelection] = useState(() => parseActionTakenBy(initialValue));
  useEffect(() => setSelection(parseActionTakenBy(initialValue)), [initialValue]);

  const serializedValue = selection.selected
    .map((option) => option === "Tim" && selection.teamDetails.trim()
      ? `Tim (${selection.teamDetails.trim()})`
      : option)
    .join(", ");

  function toggleOption(option: ActionTakenByOption) {
    setSelection((current) => ({
      ...current,
      selected: current.selected.includes(option)
        ? current.selected.filter((selected) => selected !== option)
        : [...current.selected, option],
    }));
  }

  return (
    <>
      <div className="action-taken-by-options" role="group" aria-label="Pilih satu atau beberapa pelaksana tindakan">
        {ACTION_TAKEN_BY_OPTIONS.map((option) => (
          <label className="action-taken-by-option" key={option}>
            <input
              type="checkbox"
              name="action_taken_by_options"
              value={option}
              checked={selection.selected.includes(option)}
              onChange={() => toggleOption(option)}
            />
            <span>{option}</span>
          </label>
        ))}
      </div>
      {selection.selected.includes("Tim") && (
        <div className="action-taken-by-team">
          <label htmlFor="action-taken-by-team-details">Nama anggota tim (opsional)</label>
          <input
            id="action-taken-by-team-details"
            aria-label="Nama anggota tim yang melakukan tindakan"
            value={selection.teamDetails}
            onChange={(event) => setSelection((current) => ({ ...current, teamDetails: event.target.value }))}
            placeholder="Masukkan nama anggota tim secara manual"
          />
        </div>
      )}
      <input type="hidden" name="action_taken_by" value={serializedValue} />
    </>
  );
}

function ReportDepartmentPicker({
  departments,
  initialValue = "",
  optionsError,
  onAdd,
}: {
  departments: string[];
  initialValue?: string;
  optionsError: string;
  onAdd: (name: string) => Promise<string>;
}) {
  const [selectedDepartment, setSelectedDepartment] = useState(initialValue);
  const [showAdd, setShowAdd] = useState(false);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const options = uniqueDepartmentOptions([...departments, ...(initialValue ? [initialValue] : [])]);

  useEffect(() => setSelectedDepartment(initialValue), [initialValue]);

  async function addDepartment() {
    const name = draft.trim().replace(/\s+/g, " ");
    if (name.length < 2 || name.length > 80) {
      setError("Nama departemen harus terdiri dari 2–80 karakter.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const savedName = await onAdd(name);
      setSelectedDepartment(savedName);
      setDraft("");
      setShowAdd(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Departemen baru gagal disimpan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <select aria-label="Departemen terkait" required name="responsible_department" value={selectedDepartment} onChange={(event) => setSelectedDepartment(event.target.value)}>
        <option value="" disabled>Pilih departemen terkait</option>
        {options.map((department) => <option key={department} value={department}>{department}</option>)}
      </select>
      {optionsError && <span className="field-hint" role="alert">{optionsError}</span>}
      <button className="button button-secondary department-add-trigger" type="button" onClick={() => { setShowAdd((current) => !current); setError(""); }}>
        {showAdd ? "Tutup tambah departemen" : "Tambah departemen baru"}
      </button>
      {showAdd && (
        <div className="department-option-add">
          <input aria-label="Nama departemen baru" maxLength={80} value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Ketik nama departemen, misalnya Farmasi" />
          <button className="button button-primary" type="button" disabled={saving} onClick={() => void addDepartment()}>
            {saving ? "Menyimpan..." : "Simpan ke daftar"}
          </button>
        </div>
      )}
      {error && <span className="field-hint form-error" role="alert">{error}</span>}
    </>
  );
}

function AuthScreen({
  title,
  message,
  children,
}: {
  title: string;
  message: string;
  children?: ReactNode;
}) {
  return (
    <main className="auth-page">
      <section className="auth-card">
        <div className="brand-mark auth-brand-mark"><span>+</span></div>
        <div className="brand-name auth-brand-name">e-ikp<span>.</span></div>
        <div className="brand-subtitle auth-brand-subtitle">RSUD MERAH PUTIH</div>
        <h1>{title}</h1>
        <p>{message}</p>
        {children}
      </section>
    </main>
  );
}

function SignaturePad({
  name,
  helperText,
  existingSignatureUrl,
  canvasRef,
}: {
  name: string;
  helperText: string;
  existingSignatureUrl?: string | null;
  canvasRef: RefObject<HTMLCanvasElement | null>;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const isDrawingRef = useRef(false);
  const activePointerIdRef = useRef<number | null>(null);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const strokePointsRef = useRef<{ x: number; y: number }[]>([]);
  const hasSignatureRef = useRef(false);
  const signatureDataRef = useRef("");
  const signatureImageRef = useRef<ImageData | null>(null);
  const pixelRatioRef = useRef(0);

  function getPoint(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return null;
    const pixelRatio = pixelRatioRef.current || 1;
    return {
      x: ((event.clientX - bounds.left) * canvas.width) / (bounds.width * pixelRatio),
      y: ((event.clientY - bounds.top) * canvas.height) / (bounds.height * pixelRatio),
    };
  }

  function syncSignatureValue() {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    const image = canvas && context
      ? context.getImageData(0, 0, canvas.width, canvas.height)
      : null;
    const hasInk = image
      ? image.data.some((value, index) => index % 4 === 3 && value !== 0)
      : false;
    const signatureData = canvas && hasInk ? canvas.toDataURL("image/png") : "";
    signatureDataRef.current = signatureData;
    hasSignatureRef.current = Boolean(signatureData);
    signatureImageRef.current = hasInk ? image : null;
    if (inputRef.current) inputRef.current.value = signatureData;
  }

  function restoreSignatureIfCanvasWasCleared() {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    const savedImage = signatureImageRef.current;
    if (!canvas || !context || !savedImage) return;

    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    const hasInk = pixels.some((value, index) => index % 4 === 3 && value !== 0);
    if (!hasInk && savedImage.width === canvas.width && savedImage.height === canvas.height) {
      context.putImageData(savedImage, 0, 0);
      hasSignatureRef.current = true;
      if (inputRef.current) inputRef.current.value = signatureDataRef.current;
    }
  }

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const bounds = canvas.getBoundingClientRect();
    const pixelRatio = Math.max(1, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round((bounds.width || 900) * pixelRatio));
    const height = Math.max(1, Math.round((bounds.height || 180) * pixelRatio));

    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;

    const context = canvas.getContext("2d");
    if (!context) return;
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.lineCap = "round";
    context.lineJoin = "round";
    context.lineWidth = 4;
    pixelRatioRef.current = pixelRatio;
  }, [canvasRef]);

  function beginDrawing(event: React.PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0 || isDrawingRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const point = getPoint(event);
    if (!point) return;
    canvas.setPointerCapture(event.pointerId);
    context.beginPath();
    context.moveTo(point.x, point.y);
    context.strokeStyle = "#111";
    context.lineWidth = 4;
    context.lineCap = "round";
    context.lineJoin = "round";
    isDrawingRef.current = true;
    activePointerIdRef.current = event.pointerId;
    lastPointRef.current = point;
    strokePointsRef.current = [point];
  }

  function continueDrawing(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!isDrawingRef.current || activePointerIdRef.current !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const point = getPoint(event);
    if (!point) return;
    context.lineTo(point.x, point.y);
    context.stroke();
    lastPointRef.current = point;
    strokePointsRef.current.push(point);
  }

  function finishDrawing(event: React.PointerEvent<HTMLCanvasElement>, drawFinalPoint = true) {
    if (!isDrawingRef.current || activePointerIdRef.current !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    const point = drawFinalPoint ? getPoint(event) : null;
    if (context && point) {
      const lastPoint = lastPointRef.current;
      if (lastPoint && lastPoint.x === point.x && lastPoint.y === point.y) {
        context.lineTo(point.x + 0.1, point.y + 0.1);
      } else {
        context.lineTo(point.x, point.y);
      }
      context.stroke();
      lastPointRef.current = point;
      strokePointsRef.current.push(point);
    }

    const pointerId = activePointerIdRef.current;
    isDrawingRef.current = false;
    activePointerIdRef.current = null;
    lastPointRef.current = null;
    strokePointsRef.current = [];
    syncSignatureValue();

    if (canvas && pointerId !== null && canvas.hasPointerCapture(pointerId)) {
      canvas.releasePointerCapture(pointerId);
    }
    requestAnimationFrame(restoreSignatureIfCanvasWasCleared);
  }

  function cancelDrawing(event: React.PointerEvent<HTMLCanvasElement>) {
    finishDrawing(event, false);
  }

  function handleLostPointerCapture(event: React.PointerEvent<HTMLCanvasElement>) {
    if (isDrawingRef.current && activePointerIdRef.current === event.pointerId) {
      finishDrawing(event, false);
    } else {
      restoreSignatureIfCanvasWasCleared();
    }
  }

  function clearDrawing() {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (canvas && context) {
      context.save();
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.restore();
    }
    if (inputRef.current) inputRef.current.value = "";
    signatureDataRef.current = "";
    signatureImageRef.current = null;
    hasSignatureRef.current = false;
    isDrawingRef.current = false;
    lastPointRef.current = null;
    strokePointsRef.current = [];
    if (canvas && activePointerIdRef.current !== null &&
        canvas.hasPointerCapture(activePointerIdRef.current)) {
      canvas.releasePointerCapture(activePointerIdRef.current);
    }
    activePointerIdRef.current = null;
  }

  return (
    <div className="signature-pad">
      {existingSignatureUrl && (
        <div className="signature-existing">
          <span>Tanda tangan yang tersimpan</span>
          <img src={existingSignatureUrl} alt="Tanda tangan penerima yang tersimpan" />
        </div>
      )}
      <canvas
        ref={canvasRef}
        className="signature-canvas"
        width={900}
        height={180}
        aria-label="Area untuk menggambar tanda tangan"
        style={{ touchAction: "none", userSelect: "none", WebkitUserSelect: "none" }}
        onPointerDown={beginDrawing}
        onPointerMove={continueDrawing}
        onPointerUp={finishDrawing}
        onPointerCancel={cancelDrawing}
        onLostPointerCapture={handleLostPointerCapture}
      />
      <input ref={inputRef} type="hidden" name={name} />
      <div className="signature-pad-footer">
        <span>{helperText}</span>
        <button className="button button-secondary" type="button" onClick={clearDrawing}>Hapus coretan baru</button>
      </div>
    </div>
  );
}

function PrintLetterhead({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <header className="print-heading">
      <div className="print-letterhead">
        <Image
          className="print-letterhead-logo"
          src="/logo-kabupaten-magelang.png"
          alt="Lambang Kabupaten Magelang"
          width={2322}
          height={3078}
          loading="eager"
          unoptimized
        />
        <div className="print-letterhead-copy">
          <p className="print-government-name">PEMERINTAH KABUPATEN MAGELANG</p>
          <p className="print-hospital-name">RUMAH SAKIT UMUM DAERAH MERAH PUTIH</p>
          <p>Jl. Raya Magelang-Yogyakarta KM 5 Mungkidan, Danurejo, Mertoyudan</p>
          <p>Telp. (0293) 3202654, 3202284, IGD: 3276000 KP. 56172</p>
          <p>e-mail: rsdmerahputihkabmgl@gmail.com</p>
        </div>
        <Image
          className="print-letterhead-hospital-logo"
          src="/logo-rs-merah-putih.png"
          alt="Logo RSUD Merah Putih"
          width={1280}
          height={1280}
          loading="eager"
          unoptimized
        />
      </div>
      <h1>{title}</h1>
      <p>{subtitle}</p>
    </header>
  );
}

function parseHistoricalSummary(value: unknown): HistoricalArchiveSummary | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const response = value as Record<string, unknown>;
  const rawSummary = response.summary;
  if (typeof rawSummary !== "object" || rawSummary === null || Array.isArray(rawSummary)) return null;
  const summary = rawSummary as Record<string, unknown>;

  const parseEntries = (value: unknown): HistoricalSummaryEntry[] | null => {
    if (!Array.isArray(value)) return null;
    const entries: HistoricalSummaryEntry[] = [];
    for (const rawEntry of value) {
      if (typeof rawEntry !== "object" || rawEntry === null || Array.isArray(rawEntry)) return null;
      const entry = rawEntry as Record<string, unknown>;
      if (
        typeof entry.label !== "string" ||
        (entry.count !== null && (typeof entry.count !== "number" || !Number.isInteger(entry.count))) ||
        typeof entry.suppressed !== "boolean"
      ) return null;
      entries.push({
        label: entry.label,
        count: entry.count,
        suppressed: entry.suppressed,
      });
    }
    return entries;
  };

  const departmentCounts = parseEntries(summary.departmentCounts);
  const statusCounts = parseEntries(summary.statusCounts);
  const systemGradeCounts = parseEntries(summary.systemGradeCounts);
  const sourceGradeCounts = parseEntries(summary.sourceGradeCounts);
  const { total, mapped, unassigned, gradeDisagreements } = summary;
  if (
    !departmentCounts ||
    !statusCounts ||
    !systemGradeCounts ||
    !sourceGradeCounts ||
    typeof total !== "number" ||
    !Number.isInteger(total) ||
    typeof mapped !== "number" ||
    !Number.isInteger(mapped) ||
    typeof unassigned !== "number" ||
    !Number.isInteger(unassigned) ||
    typeof gradeDisagreements !== "number" ||
    !Number.isInteger(gradeDisagreements)
  ) return null;

  return {
    total,
    mapped,
    unassigned,
    gradeDisagreements,
    departmentCounts,
    statusCounts,
    systemGradeCounts,
    sourceGradeCounts,
  };
}

function parseUnitHistoricalSummary(value: unknown, expectedUnit: string): UnitHistoricalArchiveSummary | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const summary = value as Record<string, unknown>;
  if (
    summary.unit !== expectedUnit ||
    typeof summary.total !== "number" ||
    !Number.isInteger(summary.total) ||
    summary.total < 0 ||
    !Array.isArray(summary.recentReports)
  ) return null;

  const recentReports: UnitHistoricalReport[] = [];
  for (const rawReport of summary.recentReports) {
    if (typeof rawReport !== "object" || rawReport === null || Array.isArray(rawReport)) return null;
    const report = rawReport as Record<string, unknown>;
    if (
      (report.incidentDate !== null && typeof report.incidentDate !== "string") ||
      typeof report.incident !== "string" ||
      (report.sourceGrade !== null && typeof report.sourceGrade !== "string") ||
      (report.systemGrade !== null && typeof report.systemGrade !== "string") ||
      (report.status !== null && typeof report.status !== "string")
    ) return null;
    recentReports.push({
      incidentDate: report.incidentDate as string | null,
      incident: report.incident,
      sourceGrade: report.sourceGrade as string | null,
      systemGrade: report.systemGrade as string | null,
      status: report.status as string | null,
    });
  }

  return { unit: expectedUnit, total: summary.total, recentReports };
}

function HistoricalSummaryBreakdown({
  title,
  entries,
}: {
  title: string;
  entries: HistoricalSummaryEntry[];
}) {
  return (
    <div className="historical-breakdown">
      <h4>{title}</h4>
      {entries.length === 0 ? (
        <span className="history-empty">Belum ada data</span>
      ) : (
        <ul>
          {entries.map((entry) => (
            <li key={entry.label}>
              <span>{entry.label}</span>
              <strong>{entry.suppressed ? "Disamarkan" : entry.count}</strong>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function parseIncidentFrequency(value: unknown): IncidentFrequency | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const row: unknown = value[0];
  if (typeof row !== "object" || row === null || Array.isArray(row)) return null;
  const result = row as Record<string, unknown>;
  if (
    typeof result.unit_count !== "number" ||
    !Number.isInteger(result.unit_count) ||
    typeof result.hospital_count !== "number" ||
    !Number.isInteger(result.hospital_count) ||
    (result.suggested_probability !== null &&
      (typeof result.suggested_probability !== "number" ||
        !Number.isInteger(result.suggested_probability) ||
        result.suggested_probability < 1 ||
        result.suggested_probability > 5)) ||
    result.lookback_years !== 10
  ) {
    return null;
  }

  return {
    unit_count: result.unit_count,
    hospital_count: result.hospital_count,
    suggested_probability: result.suggested_probability,
    lookback_years: result.lookback_years,
  };
}

export default function Portal() {
  const [page, setPage] = useState<PageKey>("home");
  const [pmkpSection, setPmkpSection] = useState<PmkpSection>("dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [notification, setNotification] = useState("");
  const [search, setSearch] = useState("");
  const [gradeFilter, setGradeFilter] = useState("Semua grading");
  const [reportGrade, setReportGrade] = useState<Grade | null>(null);
  const [reportImpact, setReportImpact] = useState("");
  const [reportProbability, setReportProbability] = useState("");
  const [reportProbabilityManuallySelected, setReportProbabilityManuallySelected] = useState(false);
  const [reportIncidentSummary, setReportIncidentSummary] = useState("");
  const [reportMedicalRecordNumber, setReportMedicalRecordNumber] = useState("");
  const [duplicatePatientNames, setDuplicatePatientNames] = useState<string[]>([]);
  const [duplicatePatientLookupLoading, setDuplicatePatientLookupLoading] = useState(false);
  const [duplicatePatientLookupError, setDuplicatePatientLookupError] = useState("");
  const [reportFrequency, setReportFrequency] = useState<IncidentFrequency | null>(null);
  const [reportFrequencyLoading, setReportFrequencyLoading] = useState(false);
  const [reportFrequencyError, setReportFrequencyError] = useState("");
  const [fileName, setFileName] = useState("");
  const [printingIncident, setPrintingIncident] = useState<PrintingIncident | null>(null);
  const [supabase, setSupabase] = useState<ReturnType<typeof createSupabaseBrowserClient> | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [selectedUnit, setSelectedUnit] = useState("");
  const [loginMode, setLoginMode] = useState<"unit" | "pmkp">("unit");
  const [pmkpEmail, setPmkpEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [reportsLoading, setReportsLoading] = useState(false);
  const [editRequestsAvailable, setEditRequestsAvailable] = useState(false);
  const [historicalSummary, setHistoricalSummary] = useState<HistoricalArchiveSummary | null>(null);
  const [historicalSummaryLoading, setHistoricalSummaryLoading] = useState(false);
  const [historicalSummaryError, setHistoricalSummaryError] = useState("");
  const [unitHistoricalSummary, setUnitHistoricalSummary] = useState<UnitHistoricalArchiveSummary | null>(null);
  const [unitHistoricalSummaryLoading, setUnitHistoricalSummaryLoading] = useState(false);
  const [unitHistoricalSummaryError, setUnitHistoricalSummaryError] = useState("");
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [customReportDepartments, setCustomReportDepartments] = useState<string[]>([]);
  const [departmentOptionsError, setDepartmentOptionsError] = useState("");
  const [editingIncident, setEditingIncident] = useState<Incident | null>(null);
  const [incidentDialogMode, setIncidentDialogMode] = useState<"verify" | "request" | "correct" | null>(null);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [reportActionError, setReportActionError] = useState("");
  const [configurationError, setConfigurationError] = useState("");
  const reporterSignatureCanvasRef = useRef<HTMLCanvasElement>(null);
  const receiverSignatureCanvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let active = true;
    let client: ReturnType<typeof createSupabaseBrowserClient>;

    try {
      client = createSupabaseBrowserClient();
      if (active) setSupabase(client);
    } catch (error) {
      setConfigurationError(error instanceof Error ? error.message : "Konfigurasi Supabase tidak valid.");
      setAuthReady(true);
      return;
    }

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (active) setSession(nextSession);
    });

    void client.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setAuthError(`Gagal memeriksa sesi: ${error.message}`);
      setSession(data.session);
      setAuthReady(true);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!supabase || !session?.user.id) {
      setCustomReportDepartments([]);
      setDepartmentOptionsError("");
      return;
    }

    let active = true;
    void supabase
      .from("incident_report_department_options")
      .select("name")
      .order("name")
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setDepartmentOptionsError(
            `Daftar departemen tambahan gagal dimuat: ${error.message}. Jalankan migration 202612190002_incident_report_department_options.sql.`,
          );
          return;
        }
        setCustomReportDepartments((data ?? []).flatMap((row) => typeof row.name === "string" ? [row.name] : []));
        setDepartmentOptionsError("");
      });

    return () => {
      active = false;
    };
  }, [session?.user.id, supabase]);

  useEffect(() => {
    if (!supabase || !session?.user.id) {
      setProfile(null);
      setIncidents([]);
      setEditRequestsAvailable(false);
      return;
    }

    let active = true;
    setProfile(null);
    setReportsLoading(true);
    setAuthError("");

    void supabase
      .from("user_profiles")
      .select("unit, role")
      .eq("id", session.user.id)
      .single()
      .then(async ({ data: userProfile, error: profileError }) => {
        if (!active) return;
        if (profileError) {
          setAuthError(`Profil akun tidak ditemukan: ${profileError.message}`);
          setReportsLoading(false);
          return;
        }
        if (
          userProfile.role !== "pmkp" &&
          (userProfile.role !== "pelapor" || !isHospitalUnit(userProfile.unit))
        ) {
          setAuthError("Akun Pelapor untuk unit ini tidak terdaftar.");
          setReportsLoading(false);
          await supabase.auth.signOut();
          return;
        }

        setProfile(userProfile as UserProfile);
        if (userProfile.role === "pmkp") {
          setPage("pmkp");
          setIncidents([]);
          setReportsLoading(false);
          return;
        }

        setPage("home");
        await refreshReports();
        if (!active) return;
      });

    return () => {
      active = false;
    };
  }, [session?.user.id, supabase]);

  useEffect(() => {
    if (!session?.access_token || !profile) {
      setHistoricalSummary(null);
      setHistoricalSummaryError("");
      setHistoricalSummaryLoading(false);
      return;
    }

    let active = true;
    setHistoricalSummary(null);
    setHistoricalSummaryError("");
    setHistoricalSummaryLoading(true);

    void fetch("/api/historical/summary", {
      headers: { Authorization: `Bearer ${session.access_token}` },
      cache: "no-store",
    })
      .then(async (response) => {
        let body: unknown;
        try {
          body = await response.json();
        } catch {
          throw new Error("Respons ringkasan historis tidak dapat dibaca.");
        }

        if (!response.ok) {
          const errorMessage =
            typeof body === "object" &&
            body !== null &&
            "error" in body &&
            typeof body.error === "string"
              ? body.error
              : "Ringkasan arsip historis gagal dimuat.";
          throw new Error(errorMessage);
        }

        const summary = parseHistoricalSummary(body);
        if (!summary) throw new Error("Format ringkasan historis tidak valid.");
        return summary;
      })
      .then((summary) => {
        if (active) setHistoricalSummary(summary);
      })
      .catch((error: unknown) => {
        if (active) {
          setHistoricalSummaryError(
            error instanceof Error ? error.message : "Ringkasan arsip historis gagal dimuat.",
          );
        }
      })
      .finally(() => {
        if (active) setHistoricalSummaryLoading(false);
      });

    return () => {
      active = false;
    };
  }, [profile?.role, profile?.unit, session?.access_token]);

  useEffect(() => {
    if (!supabase || profile?.role !== "pelapor") {
      setUnitHistoricalSummary(null);
      setUnitHistoricalSummaryError("");
      setUnitHistoricalSummaryLoading(false);
      return;
    }

    let active = true;
    setUnitHistoricalSummary(null);
    setUnitHistoricalSummaryError("");
    setUnitHistoricalSummaryLoading(true);

    void (async () => {
      try {
        const { data, error } = await supabase.rpc("get_historical_ikp_unit_summary");
        if (!active) return;
        if (error) {
          setUnitHistoricalSummaryError(
            error.code === "PGRST202" || error.code === "42883"
              ? "Ringkasan arsip per unit belum tersedia. Jalankan migration unit historis yang tercantum di README."
              : `Arsip historis unit gagal dimuat: ${error.message}`,
          );
          return;
        }

        const summary = parseUnitHistoricalSummary(data, profile.unit);
        if (!summary) {
          setUnitHistoricalSummaryError("Format ringkasan arsip unit tidak valid.");
          return;
        }
        setUnitHistoricalSummary(summary);
      } catch (error: unknown) {
        if (active) {
          setUnitHistoricalSummaryError(
            `Arsip historis unit gagal dimuat: ${error instanceof Error ? error.message : "kesalahan tidak diketahui"}`,
          );
        }
      } finally {
        if (active) setUnitHistoricalSummaryLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [profile?.role, profile?.unit, supabase]);

  useEffect(() => {
    let active = true;
    const summary = reportIncidentSummary.trim();

    setReportFrequency(null);
    setReportFrequencyError("");
    setReportFrequencyLoading(false);

    if (!supabase || profile?.role !== "pelapor" || summary.length < 3) return;

    const timeout = window.setTimeout(() => {
      setReportFrequencyLoading(true);
      void (async () => {
        try {
          const { data, error } = await supabase.rpc(
            "incident_report_frequency",
            { p_incident_summary: summary },
          );
          if (!active) return;
          if (error) {
            setReportFrequencyError(
              `Riwayat insiden gagal dimuat: ${error.message}. Pilih probabilitas secara manual.`,
            );
            return;
          }

          const frequency = parseIncidentFrequency(data);
          if (!frequency) {
            setReportFrequencyError(
              "Format ringkasan riwayat insiden tidak valid. Pilih probabilitas secara manual.",
            );
            return;
          }
          setReportFrequency(frequency);
        } catch (error: unknown) {
          if (active) {
            setReportFrequencyError(
              `Riwayat insiden gagal dimuat: ${error instanceof Error ? error.message : "kesalahan tidak diketahui"}. Pilih probabilitas secara manual.`,
            );
          }
        } finally {
          if (active) setReportFrequencyLoading(false);
        }
      })();
    }, 450);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [profile?.role, reportIncidentSummary, supabase]);

  useEffect(() => {
    let active = true;
    const medicalRecordNumber = reportMedicalRecordNumber.trim();

    setDuplicatePatientNames([]);
    setDuplicatePatientLookupError("");
    setDuplicatePatientLookupLoading(false);

    if (!supabase || profile?.role !== "pelapor" || medicalRecordNumber.length < 3) return;

    const timeout = window.setTimeout(() => {
      setDuplicatePatientLookupLoading(true);
      void (async () => {
        try {
          const { data, error } = await supabase
            .from("incident_reports")
            .select("patient_name")
            .eq("medical_record_number", medicalRecordNumber)
            .limit(10);

          if (!active) return;
          if (error) {
            setDuplicatePatientLookupError(
              `Pemeriksaan nomor RM gagal: ${error.message}. Verifikasi identitas pasien secara manual.`,
            );
            return;
          }

          const names = Array.from(
            new Set(
              (data ?? [])
                .map((report) => report.patient_name.trim())
                .filter(Boolean),
            ),
          );
          setDuplicatePatientNames(names);
        } catch (error: unknown) {
          if (active) {
            setDuplicatePatientLookupError(
              `Pemeriksaan nomor RM gagal: ${error instanceof Error ? error.message : "kesalahan tidak diketahui"}. Verifikasi identitas pasien secara manual.`,
            );
          }
        } finally {
          if (active) setDuplicatePatientLookupLoading(false);
        }
      })();
    }, 350);

    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, [profile?.role, reportMedicalRecordNumber, supabase]);

  useEffect(() => {
    if (reportProbabilityManuallySelected) return;
    const suggestedProbability = reportFrequency?.suggested_probability;
    const probability = suggestedProbability ? String(suggestedProbability) : "";
    setReportProbability(probability);
    setReportGrade(
      reportImpact && probability ? calculateGrade(reportImpact, probability) : null,
    );
  }, [reportFrequency, reportImpact, reportProbabilityManuallySelected]);

  useEffect(() => {
    const clearPrintedReport = () => setPrintingIncident(null);
    window.addEventListener("afterprint", clearPrintedReport);
    return () => window.removeEventListener("afterprint", clearPrintedReport);
  }, []);

  useEffect(() => {
    if (!printingIncident) return;
    let active = true;

    async function printWhenImagesReady() {
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      const sheet = document.getElementById("report-print-sheet");
      if (!sheet) throw new Error("Lembar cetak laporan tidak ditemukan.");
      await Promise.all(Array.from(sheet.querySelectorAll("img")).map((image) => image.decode()));
      if (active) window.print();
    }

    void printWhenImagesReady().catch((error: unknown) => {
      if (!active) return;
      setPrintingIncident(null);
      setReportActionError(
        `Gagal menyiapkan logo atau gambar lampiran untuk dicetak: ${error instanceof Error ? error.message : "gambar tidak dapat dimuat."}`,
      );
    });

    return () => {
      active = false;
    };
  }, [printingIncident]);

  const filteredIncidents = incidents.filter((incident) => {
    const matchesText = `${incident.id} ${incident.patient} ${incident.room} ${incident.incident}`
      .toLowerCase()
      .includes(search.toLowerCase());
    const matchesGrade = gradeFilter === "Semua grading" || incident.grade === gradeFilter;
    return matchesText && matchesGrade;
  });

  function showNotice(message: string) {
    setNotification(message);
    window.setTimeout(() => setNotification(""), 5000);
  }

  async function handleReportPrint(incident: Incident) {
    setReportActionError("");
    let attachmentImageUrl: string | null = null;
    let reporterSignatureUrl: string | null = null;
    let receiverSignatureUrl: string | null = null;
    const attachmentPath = incident.attachmentPath;

    if (attachmentPath || incident.reporterSignaturePath || incident.receiverSignaturePath) {
      if (!supabase) {
        setReportActionError("Sesi Supabase tidak tersedia untuk memuat lampiran dan tanda tangan.");
        return;
      }

      try {
        const signedUrl = async (path: string, label: string) => {
          const { data, error } = await supabase.storage
            .from("ikp-attachments")
            .createSignedUrl(path, 600);
          if (error) throw new Error(`${label}: ${error.message}`);
          return data.signedUrl;
        };
        if (attachmentPath && /\.(?:jpe?g|png)$/i.test(attachmentPath)) {
          attachmentImageUrl = await signedUrl(attachmentPath, "Gambar lampiran gagal disiapkan");
        }
        if (incident.reporterSignaturePath) {
          reporterSignatureUrl = await signedUrl(incident.reporterSignaturePath, "Tanda tangan pelapor gagal disiapkan");
        }
        if (incident.receiverSignaturePath) {
          receiverSignatureUrl = await signedUrl(incident.receiverSignaturePath, "Tanda tangan penerima gagal disiapkan");
        }
      } catch (error) {
        setReportActionError(
          `Gagal menyiapkan gambar untuk dicetak: ${error instanceof Error ? error.message : "kesalahan jaringan."}`,
        );
        return;
      }
    }

    setPrintingIncident({ incident, attachmentImageUrl, reporterSignatureUrl, receiverSignatureUrl });
  }

  async function handleLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || (loginMode === "unit" && !selectedUnit) || (loginMode === "pmkp" && !pmkpEmail.trim())) return;

    setAuthBusy(true);
    setAuthError("");
    const { error } = await supabase.auth.signInWithPassword({
      email: loginMode === "pmkp" ? pmkpEmail.trim() : getUnitLoginEmail(selectedUnit),
      password,
    });
    setAuthBusy(false);
    if (error) setAuthError(`Login gagal: ${error.message}`);
  }

  async function handleLogout() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) setAuthError(`Gagal keluar: ${error.message}`);
    else {
      setPage("home");
      setPassword("");
    }
  }

  async function refreshReports() {
    if (!supabase || !session?.user.id) return;
    setReportsLoading(true);
    const [reportsResult, requestsResult] = await Promise.all([
      supabase
        .from("incident_reports")
        .select("*")
        .or(`created_by.eq.${session.user.id},current_owner_id.eq.${session.user.id}`)
        .order("reported_at", { ascending: false }),
      supabase
        .from("incident_edit_requests")
        .select("id, report_id, requested_by, reason, requested_fields, status, decision_note, created_at")
        .eq("requested_by", session.user.id)
        .order("created_at", { ascending: false }),
    ]);

    if (reportsResult.error) {
      setAuthError(`Gagal memuat laporan: ${reportsResult.error.message}`);
      setReportsLoading(false);
      return;
    }

    if (requestsResult.error) {
      setEditRequestsAvailable(false);
      setAuthError(
        requestsResult.error.message.includes("incident_edit_requests") &&
          requestsResult.error.message.toLowerCase().includes("schema cache")
          ? "Permohonan perubahan belum tersedia di Supabase. Jalankan migration 202612170001_reporter_edit_requests.sql; jika tabel sudah dibuat, muat ulang schema API Supabase."
          : `Permohonan perubahan gagal dimuat: ${requestsResult.error.message}`,
      );
      setIncidents((reportsResult.data ?? []).map((row) => mapIncidentRecord(row as IncidentReportRecord)));
      setReportsLoading(false);
      return;
    }

    setEditRequestsAvailable(true);
    const latestRequestByReport = new Map<string, IncidentEditRequest>();
    for (const request of (requestsResult.data ?? []) as IncidentEditRequest[]) {
      if (!latestRequestByReport.has(request.report_id)) {
        latestRequestByReport.set(request.report_id, request);
      }
    }

    setIncidents((reportsResult.data ?? []).map((row) =>
      mapIncidentRecord(row as IncidentReportRecord, latestRequestByReport.get(row.id) ?? null)));
    setReportsLoading(false);
  }

  async function handleReportSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !session?.user.id || !profile) {
      setAuthError("Sesi login tidak tersedia. Silakan login kembali.");
      return;
    }

    const form = event.currentTarget;
    try {
      syncSignatureInputFromCanvas(
        form,
        "reporter_signature_data",
        reporterSignatureCanvasRef.current,
      );
    } catch (error) {
      showNotice(error instanceof Error ? error.message : "Tanda tangan tidak dapat dibaca.");
      return;
    }
    const formData = new FormData(form);
    if (formData.getAll("action_taken_by_options").length === 0) {
      showNotice("Pilih minimal satu pelaksana tindakan.");
      return;
    }
    const impact = String(formData.get("impact") ?? "");
    const probability = String(formData.get("probability") ?? "");
    const grade = calculateGrade(impact, probability);
    const file = formData.get("attachment");
    const reporterSignatureData = String(formData.get("reporter_signature_data") ?? "");
    if (!reporterSignatureData) {
      showNotice("Tanda tangan pelapor wajib diisi.");
      return;
    }

    let reporterSignatureBlob: Blob;
    try {
      reporterSignatureBlob = signatureDataUrlToBlob(reporterSignatureData);
    } catch (error) {
      showNotice(error instanceof Error ? error.message : "Tanda tangan pelapor tidak valid.");
      return;
    }

    if (file instanceof File && file.size > 10 * 1024 * 1024) {
      showNotice("Ukuran lampiran melebihi batas 10 MB.");
      return;
    }
    if (file instanceof File && file.size > 0 && !["image/jpeg", "image/png", "application/pdf"].includes(file.type)) {
      showNotice("Lampiran harus berupa JPG, PNG, atau PDF.");
      return;
    }

    setReportSubmitting(true);
    setAuthError("");
    const reportId = crypto.randomUUID();
    let attachmentPath: string | null = null;
    const reporterSignaturePath = `${session.user.id}/${reportId}/reporter-signature.png`;
    const { error: signatureUploadError } = await supabase.storage
      .from("ikp-attachments")
      .upload(reporterSignaturePath, reporterSignatureBlob, { contentType: "image/png", upsert: false });

    if (signatureUploadError) {
      setReportSubmitting(false);
      setAuthError(`Tanda tangan pelapor gagal disimpan: ${signatureUploadError.message}`);
      return;
    }

    if (file instanceof File && file.size > 0) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      attachmentPath = `${session.user.id}/${reportId}/${safeName}`;
      const { error: uploadError } = await supabase.storage
        .from("ikp-attachments")
        .upload(attachmentPath, file, { contentType: file.type, upsert: false });

      if (uploadError) {
        const { error: cleanupError } = await supabase.storage
          .from("ikp-attachments")
          .remove([reporterSignaturePath]);
        setReportSubmitting(false);
        setAuthError(
          cleanupError
            ? `Lampiran gagal diunggah (${uploadError.message}); tanda tangan juga gagal dibersihkan (${cleanupError.message}).`
            : `Lampiran gagal diunggah: ${uploadError.message}`,
        );
        return;
      }
    }

    const payload = {
      id: reportId,
      created_by: session.user.id,
      reported_at: new Date(`${String(formData.get("reported_at"))}T12:00:00+07:00`).toISOString(),
      patient_name: String(formData.get("patient_name") ?? "").trim(),
      medical_record_number: String(formData.get("medical_record_number") ?? "").trim(),
      room: profile.unit,
      patient_age: String(formData.get("patient_age") ?? "").trim(),
      age_group: String(formData.get("age_group") ?? ""),
      gender: String(formData.get("gender") ?? ""),
      payer: String(formData.get("payer") ?? ""),
      incident_date: String(formData.get("incident_date") ?? ""),
      incident_time: String(formData.get("incident_time") ?? ""),
      incident_summary: String(formData.get("incident_summary") ?? "").trim(),
      chronology: String(formData.get("chronology") ?? "").trim(),
      incident_type: String(formData.get("incident_type") ?? ""),
      related_service: String(formData.get("related_service") ?? ""),
      impact,
      probability,
      first_reporter: String(formData.get("first_reporter") ?? ""),
      incident_concerns: String(formData.get("incident_concerns") ?? ""),
      incident_location: String(formData.get("incident_location") ?? "").trim(),
      responsible_department: String(formData.get("responsible_department") ?? ""),
      immediate_action: String(formData.get("immediate_action") ?? "").trim(),
      action_taken_by: String(formData.get("action_taken_by") ?? ""),
      happened_before: formData.get("happened_before") === "Ya",
      previous_prevention: String(formData.get("previous_prevention") ?? "").trim() || null,
      reporter_name: String(formData.get("reporter_name") ?? "").trim(),
      reporter_signature_path: reporterSignaturePath,
      initial_grade: grade,
      status: "submitted",
      attachment_path: attachmentPath,
    };

    const { error } = await supabase.from("incident_reports").insert(payload);
    if (error) {
      const uploadedPaths = [reporterSignaturePath, attachmentPath].filter((path): path is string => Boolean(path));
      const { error: cleanupError } = await supabase.storage.from("ikp-attachments").remove(uploadedPaths);
      setAuthError(
        cleanupError
          ? `Laporan gagal disimpan (${error.message}); lampiran/tanda tangan juga gagal dibersihkan (${cleanupError.message}).`
          : `Laporan gagal disimpan: ${error.message}`,
      );
      setReportSubmitting(false);
      return;
    }

    form.reset();
    setReportGrade(null);
    setReportImpact("");
    setReportProbability("");
    setReportProbabilityManuallySelected(false);
    setReportIncidentSummary("");
    setReportMedicalRecordNumber("");
    setDuplicatePatientNames([]);
    setDuplicatePatientLookupError("");
    setReportFrequency(null);
    setReportFrequencyError("");
    setFileName("");
    await refreshReports();
    setReportSubmitting(false);
    setPage("quality");
    showNotice("Laporan berhasil disimpan ke Supabase.");
  }

  async function handleKaruVerificationSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !session?.user.id || !editingIncident) return;

    const form = event.currentTarget;
    try {
      syncSignatureInputFromCanvas(form, "receiver_signature_data", receiverSignatureCanvasRef.current);
    } catch (error) {
      setReportActionError(error instanceof Error ? error.message : "Tanda tangan Karu tidak dapat dibaca.");
      return;
    }

    const formData = new FormData(form);
    const receiverName = String(formData.get("receiver_name") ?? "").trim();
    const receivedAt = String(formData.get("received_at") ?? "").trim();
    const signatureData = String(formData.get("receiver_signature_data") ?? "");
    if (!receiverName || !receivedAt || !signatureData) {
      setReportActionError("Nama Karu, tanggal verifikasi, dan tanda tangan wajib diisi.");
      return;
    }

    let signatureBlob: Blob;
    try {
      signatureBlob = signatureDataUrlToBlob(signatureData);
    } catch (error) {
      setReportActionError(error instanceof Error ? error.message : "Tanda tangan Karu tidak valid.");
      return;
    }

    setEditSubmitting(true);
    setReportActionError("");
    const signaturePath = `${session.user.id}/${editingIncident.databaseId}/receiver-signature-${crypto.randomUUID()}.png`;
    const { error: uploadError } = await supabase.storage
      .from("ikp-attachments")
      .upload(signaturePath, signatureBlob, { contentType: "image/png", upsert: false });
    if (uploadError) {
      setReportActionError(`Tanda tangan Karu gagal diunggah: ${uploadError.message}`);
      setEditSubmitting(false);
      return;
    }

    const { data, error } = await supabase
      .from("incident_reports")
      .update({
        receiver_name: receiverName,
        receiver_signature_path: signaturePath,
        received_at: receivedAt,
      })
      .eq("id", editingIncident.databaseId)
      .select("id")
      .maybeSingle();

    if (error || !data) {
      const { error: cleanupError } = await supabase.storage.from("ikp-attachments").remove([signaturePath]);
      setReportActionError(
        `Verifikasi Karu gagal disimpan: ${error?.message ?? "Laporan tidak dapat diverifikasi."}` +
          (cleanupError ? ` Tanda tangan gagal dibersihkan: ${cleanupError.message}` : ""),
      );
      setEditSubmitting(false);
      return;
    }

    setEditingIncident({
      ...editingIncident,
      canVerifyKaru: false,
      receiverName,
      receiverSignaturePath: signaturePath,
      receivedAt,
    });
    setEditSubmitting(false);
    await refreshReports();
    showNotice("Verifikasi Karu berhasil disimpan. Laporan diteruskan ke PMKP.");
  }

  async function handleEditRequestSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !session?.user.id || !editingIncident) return;

    const formData = new FormData(event.currentTarget);
    const reason = String(formData.get("reason") ?? "").trim();
    const requestedFields = formData.getAll("requested_fields").map(String);
    if (reason.length < 10 || requestedFields.length === 0) {
      setReportActionError("Pilih minimal satu bagian laporan dan isi alasan minimal 10 karakter.");
      return;
    }

    setEditSubmitting(true);
    setReportActionError("");
    const { error } = await supabase.from("incident_edit_requests").insert({
      report_id: editingIncident.databaseId,
      requested_by: session.user.id,
      reason,
      requested_fields: requestedFields,
    });

    if (error) {
      setReportActionError(`Permohonan perubahan gagal dikirim: ${error.message}`);
      setEditSubmitting(false);
      return;
    }

    setEditingIncident(null);
    setIncidentDialogMode(null);
    setEditSubmitting(false);
    await refreshReports();
    showNotice("Permohonan perubahan dikirim ke PMKP.");
  }

  async function handleApprovedCorrectionSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !session?.user.id || !editingIncident || editingIncident.editRequestStatus !== "approved") return;

    const formData = new FormData(event.currentTarget);
    if (formData.has("action_taken_by") && formData.getAll("action_taken_by_options").length === 0) {
      setReportActionError("Pilih minimal satu pelaksana tindakan.");
      return;
    }
    const file = formData.get("attachment");
    if (file instanceof File && file.size > 10 * 1024 * 1024) {
      setReportActionError("Ukuran lampiran melebihi batas 10 MB.");
      return;
    }
    if (file instanceof File && file.size > 0 && !["image/jpeg", "image/png", "application/pdf"].includes(file.type)) {
      setReportActionError("Lampiran harus berupa JPG, PNG, atau PDF.");
      return;
    }

    setEditSubmitting(true);
    setReportActionError("");
    let attachmentPath = editingIncident.attachmentPath;
    let uploadedAttachmentPath: string | null = null;
    if (file instanceof File && file.size > 0) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
      uploadedAttachmentPath = `${session.user.id}/${editingIncident.databaseId}/${crypto.randomUUID()}-${safeName}`;
      const { error } = await supabase.storage
        .from("ikp-attachments")
        .upload(uploadedAttachmentPath, file, { contentType: file.type, upsert: false });
      if (error) {
        setReportActionError(`Lampiran gagal diunggah: ${error.message}`);
        setEditSubmitting(false);
        return;
      }
      attachmentPath = uploadedAttachmentPath;
    }

    const report = editingIncident.report;
    const formString = (name: string, fallback: string) => {
      const value = formData.get(name);
      return value === null ? fallback : String(value).trim();
    };
    const impact = formString("impact", report.impact);
    const probability = formString("probability", report.probability);
    const reportedAtInput = formData.get("reported_at");
    const payload = {
      reported_at: reportedAtInput
        ? new Date(`${String(reportedAtInput)}T12:00:00+07:00`).toISOString()
        : report.reported_at,
      patient_name: formString("patient_name", report.patient_name),
      medical_record_number: formString("medical_record_number", report.medical_record_number),
      patient_age: formString("patient_age", report.patient_age),
      age_group: formString("age_group", report.age_group),
      gender: formString("gender", report.gender),
      payer: formString("payer", report.payer),
      incident_date: formString("incident_date", report.incident_date),
      incident_time: formString("incident_time", report.incident_time),
      incident_summary: formString("incident_summary", report.incident_summary),
      chronology: formString("chronology", report.chronology),
      incident_type: formString("incident_type", report.incident_type),
      related_service: formString("related_service", report.related_service),
      impact,
      probability,
      first_reporter: formString("first_reporter", report.first_reporter),
      incident_concerns: formString("incident_concerns", report.incident_concerns),
      incident_location: formString("incident_location", report.incident_location),
      responsible_department: formString("responsible_department", report.responsible_department),
      immediate_action: formString("immediate_action", report.immediate_action),
      action_taken_by: formString("action_taken_by", report.action_taken_by),
      happened_before: formData.has("happened_before")
        ? formData.get("happened_before") === "Ya"
        : report.happened_before,
      previous_prevention: formString("previous_prevention", report.previous_prevention).trim() || null,
      reporter_name: formString("reporter_name", report.reporter_name),
      attachment_path: attachmentPath,
    };

    const existing = editingIncident.report as unknown as Record<string, unknown>;
    const hasChanged = Boolean(uploadedAttachmentPath) || Object.entries(payload).some(([key, value]) => {
      if (key === "reported_at") {
        return String(value).slice(0, 10) !== String(existing[key] ?? "").slice(0, 10);
      }
      if (key === "previous_prevention") return Boolean(value) !== Boolean(existing[key]);
      return value !== existing[key];
    });
    if (!hasChanged) {
      if (uploadedAttachmentPath) {
        const { error: cleanupError } = await supabase.storage.from("ikp-attachments").remove([uploadedAttachmentPath]);
        if (cleanupError) {
          setReportActionError(`Tidak ada perubahan laporan dan lampiran baru gagal dibersihkan: ${cleanupError.message}`);
          setEditSubmitting(false);
          return;
        }
      }
      setReportActionError("Belum ada perubahan pada laporan. Ubah bagian yang dimohonkan sebelum menyimpan.");
      setEditSubmitting(false);
      return;
    }

    const { data, error } = await supabase
      .from("incident_reports")
      .update(payload)
      .eq("id", editingIncident.databaseId)
      .select("id")
      .maybeSingle();

    if (error || !data) {
      let message = error?.message ?? "Persetujuan perubahan sudah tidak aktif.";
      if (uploadedAttachmentPath) {
        const { error: cleanupError } = await supabase.storage.from("ikp-attachments").remove([uploadedAttachmentPath]);
        if (cleanupError) message += ` Lampiran baru gagal dibersihkan: ${cleanupError.message}`;
      }
      setReportActionError(`Koreksi gagal disimpan: ${message}`);
      setEditSubmitting(false);
      return;
    }

    setEditingIncident(null);
    setIncidentDialogMode(null);
    setEditSubmitting(false);
    await refreshReports();
    showNotice("Koreksi tersimpan. Laporan dikunci kembali dan harus diverifikasi Karu ulang.");
  }

  async function addReportDepartmentOption(input: string): Promise<string> {
    if (!supabase || !session?.user.id) throw new Error("Sesi akun tidak tersedia. Silakan masuk kembali.");
    const name = input.trim().replace(/\s+/g, " ");
    const existing = uniqueDepartmentOptions([...REPORT_DEPARTMENT_DEFAULTS, ...customReportDepartments])
      .find((department) => department.toLocaleLowerCase("id-ID") === name.toLocaleLowerCase("id-ID"));
    if (existing) return existing;

    const { data, error } = await supabase
      .from("incident_report_department_options")
      .insert({ name })
      .select("name")
      .single();

    if (error) {
      if (error.code === "23505") {
        const { data: refreshedOptions, error: refreshError } = await supabase
          .from("incident_report_department_options")
          .select("name")
          .order("name");
        if (refreshError) throw new Error(`Departemen sudah tercatat, tetapi daftar gagal dimuat: ${refreshError.message}`);
        const names = (refreshedOptions ?? []).flatMap((row) => typeof row.name === "string" ? [row.name] : []);
        setCustomReportDepartments(names);
        const duplicate = names.find((department) => department.toLocaleLowerCase("id-ID") === name.toLocaleLowerCase("id-ID"));
        if (duplicate) return duplicate;
      }
      if (error.code === "PGRST205" || error.message.includes("incident_report_department_options")) {
        throw new Error("Tabel daftar departemen belum tersedia. Jalankan SQL migration 202612190002_incident_report_department_options.sql, lalu muat ulang aplikasi.");
      }
      throw new Error(`Departemen gagal disimpan: ${error.message}`);
    }

    setCustomReportDepartments((current) => uniqueDepartmentOptions([...current, data.name]));
    setDepartmentOptionsError("");
    return data.name;
  }

  const reportDepartmentOptions = uniqueDepartmentOptions([...REPORT_DEPARTMENT_DEFAULTS, ...customReportDepartments]);
  const navItems: { key: PageKey; label: string; icon: string }[] = [
    { key: "home", label: "Beranda", icon: "home" },
    { key: "report", label: "Buat Laporan", icon: "report" },
    { key: "quality", label: "Laporan Saya", icon: "chart" },
    { key: "investigation", label: "Investigasi sederhana", icon: "investigation" },
  ];
  const gradeCounts: Record<Grade, number> = {
    BIRU: incidents.filter((incident) => incident.grade === "BIRU").length,
    HIJAU: incidents.filter((incident) => incident.grade === "HIJAU").length,
    KUNING: incidents.filter((incident) => incident.grade === "KUNING").length,
    MERAH: incidents.filter((incident) => incident.grade === "MERAH").length,
  };
  const totalReports = incidents.length;
  const monthlySummary = getMonthlyReportCounts(incidents);
  const maxMonthlyReports = Math.max(1, ...monthlySummary.map((item) => item.count));
  const gradeRing = getGradeRing(gradeCounts, totalReports);
  if (!authReady) {
    return <AuthScreen title="Memeriksa sesi" message="Menghubungkan ke Supabase..." />;
  }

  if (configurationError) {
    return <AuthScreen title="Konfigurasi Supabase belum siap" message={configurationError} />;
  }

  if (!session) {
    return (
      <AuthScreen title="Masuk ke E-IKP" message={loginMode === "pmkp" ? "Akses PMKP menggunakan akun individual yang terdaftar dengan peran PMKP." : "Pilih unit kerja. Akun unit digunakan bersama oleh petugas yang berwenang."}>
        <form className="login-form" onSubmit={handleLogin}>
          <div className="login-mode-switch" role="group" aria-label="Jenis akun">
            <button type="button" className={loginMode === "unit" ? "login-mode-active" : ""} onClick={() => setLoginMode("unit")}>Akun unit</button>
            <button type="button" className={loginMode === "pmkp" ? "login-mode-active" : ""} onClick={() => setLoginMode("pmkp")}>Akun PMKP</button>
          </div>
          {loginMode === "unit" ? (
            <label className="field">
              <span className="field-label">Username / unit</span>
              <select required value={selectedUnit} onChange={(event) => setSelectedUnit(event.target.value)}>
                <option value="" disabled>Pilih unit kerja</option>
                {HOSPITAL_UNITS.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
              </select>
            </label>
          ) : (
            <label className="field">
              <span className="field-label">Email akun PMKP</span>
              <input required type="email" autoComplete="username" value={pmkpEmail} onChange={(event) => setPmkpEmail(event.target.value)} />
            </label>
          )}
          <label className="field">
            <span className="field-label">Password</span>
            <input required type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          {authError && <p className="auth-error" role="alert">{authError}</p>}
          <button className="button button-primary login-submit" disabled={authBusy || (loginMode === "unit" ? !selectedUnit : !pmkpEmail.trim())}>
            {authBusy ? "Memeriksa akun..." : "Masuk"}
          </button>
          <p className="login-safety">{loginMode === "pmkp" ? "Akun harus sudah dibuat di Supabase Auth dan memiliki profil dengan peran PMKP. Akun PMKP bersifat individual." : "Pengguna akun unit dapat mengisi investigasi Biru/Hijau. Nama Kepala Ruang/Instalasi dicatat pada formulir; akun bersama tidak membedakan pengguna secara otomatis."}</p>
        </form>
      </AuthScreen>
    );
  }

  if (!profile) {
    return (
      <AuthScreen title="Profil akun tidak tersedia" message={authError || "Memeriksa hak akses unit..."}>
        {authError && <button className="button button-secondary auth-logout" onClick={() => void handleLogout()}>Kembali ke login</button>}
      </AuthScreen>
    );
  }

  return (
    <main className="app-shell">
      {sidebarOpen && <button className="mobile-scrim" aria-label="Tutup menu" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><span>+</span></div>
          <div>
            <div className="brand-name">e-ikp<span>.</span></div>
            <div className="brand-subtitle">RSUD MERAH PUTIH</div>
          </div>
          <button className="icon-button sidebar-close" aria-label="Tutup menu" onClick={() => setSidebarOpen(false)}>
            <Icon name="close" />
          </button>
        </div>

        <div className="nav-caption">MENU UTAMA</div>
        <nav className="main-nav" aria-label="Navigasi utama">
          {profile.role === "pmkp" ? (
            <div className="pmkp-nav-group">
              <div className="nav-item nav-item-active pmkp-nav-parent">
                <Icon name="investigation" />
                <span>Ruang Kerja PMKP</span>
              </div>
              <div className="pmkp-nav-submenu" role="group" aria-label="Menu ruang kerja PMKP">
                {([
                  { key: "dashboard", label: "Dashboard", icon: "home" },
                  { key: "manage", label: "Kelola laporan", icon: "report" },
                  { key: "archive", label: "Arsip", icon: "chart" },
                ] as const).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    className={`pmkp-nav-subitem ${pmkpSection === item.key ? "pmkp-nav-subitem-active" : ""}`}
                    aria-current={pmkpSection === item.key ? "page" : undefined}
                    onClick={() => {
                      setPage("pmkp");
                      setPmkpSection(item.key);
                      setSidebarOpen(false);
                    }}
                  >
                    <Icon name={item.icon} size={16} />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : navItems.map((item) => (
            <button
              key={item.key}
              className={`nav-item ${page === item.key ? "nav-item-active" : ""}`}
              onClick={() => {
                setPage(item.key);
                setSidebarOpen(false);
              }}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {item.key === "report" && <span className="nav-new"><Icon name="plus" size={14} /></span>}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="help-card">
            <div className="help-icon"><Icon name="shield" size={18} /></div>
            <div className="help-title">Butuh bantuan?</div>
            <p>Hubungi tim PMKP untuk bantuan pelaporan.</p>
            <button onClick={() => showNotice("Silakan hubungi tim PMKP RSUD Merah Putih.")}>Hubungi PMKP <Icon name="arrow" size={14} /></button>
          </div>
          <div className="sidebar-foot">© 2026 RSUD Merah Putih <span>v1.0 UI</span></div>
        </div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div className="topbar-leading">
            <button className="icon-button menu-button" aria-label="Buka menu" onClick={() => setSidebarOpen(true)}><Icon name="menu" /></button>
            <div className="breadcrumb"><span>Portal E-IKP</span><b>/</b><strong>{page === "pmkp" ? pmkpSectionTitles[pmkpSection] : pageTitles[page]}</strong></div>
          </div>
          <div className="topbar-actions">
            <span className="demo-indicator"><i /> Uji coba</span>
            <button className="icon-button notification-button" aria-label="Notifikasi" onClick={() => showNotice("Belum ada notifikasi baru.")}>
              <Icon name="bell" /><span />
            </button>
            <div className="user-profile">
              <div className="avatar">{profile.role === "pmkp" ? "PM" : getUnitDisplayName(profile.unit).slice(0, 2)}</div>
              <div className="user-copy"><strong>{profile.role === "pmkp" ? "PMKP" : getUnitDisplayName(profile.unit)}</strong><span>{profile.role === "pmkp" ? "Akses lintas unit · kelola laporan" : "Akun unit"}</span></div>
              <button className="button button-secondary logout-button" onClick={() => void handleLogout()}>Keluar</button>
            </div>
          </div>
        </header>

        {notification && <div className="toast" role="status">{notification}<button aria-label="Tutup notifikasi" onClick={() => setNotification("")}><Icon name="close" size={16} /></button></div>}

        <div className="page-content">
          {page === "pmkp" && profile.role === "pmkp" && supabase && (
            <PmkpWorkspace
              supabase={supabase}
              section={pmkpSection}
              onSectionChange={setPmkpSection}
            />
          )}

          {page === "home" && (
            <div className="page-stack">
              <div className="welcome-row">
                <div>
                  <div className="eyebrow"><span className="eyebrow-line" /> SISTEM KESELAMATAN PASIEN</div>
                  <h1>Selamat datang di <span>e-IKP</span></h1>
                  <p className="page-lead">Pusat pelaporan dan tindak lanjut Insiden Keselamatan Pasien.</p>
                </div>
                <button className="button button-primary" onClick={() => setPage("report")}><Icon name="plus" size={17} /> Buat laporan baru</button>
              </div>

              <section className="hero-panel">
                <div className="hero-pattern" />
                <div className="hero-copy">
                  <span className="hero-tag"><Icon name="shield" size={14} /> KESELAMATAN PASIEN ADALAH PRIORITAS</span>
                  <h2>Laporkan insiden.<br /><span>Bangun layanan lebih aman.</span></h2>
                  <p>Setiap laporan membantu kita belajar dan memperbaiki sistem. Laporkan dengan aman, tanpa budaya menyalahkan.</p>
                  <button className="hero-button" onClick={() => setPage("report")}>Mulai pelaporan <Icon name="arrow" size={16} /></button>
                </div>
                <div className="hero-illustration" aria-hidden="true">
                  <div className="illustration-ring ring-one" /><div className="illustration-ring ring-two" />
                  <div className="shield-card"><Icon name="shield" size={58} /><span>Patient<br />Safety</span></div>
                  <div className="float-pill pill-one">✓ Aman & rahasia</div>
                  <div className="float-pill pill-two"><span /> Fokus perbaikan sistem</div>
                </div>
              </section>

              <section className="metric-grid" aria-label="Ringkasan laporan">
                <MetricCard title="Laporan saya" value={String(totalReports)} note="Tersimpan di Supabase" icon="report" tone="red" />
                <MetricCard title="Menunggu tindak lanjut" value={String(incidents.filter((item) => item.status === "Terkirim").length)} note="Laporan terkirim" icon="clock" tone="amber" />
                <MetricCard title="Risiko tinggi / ekstrem" value={String(gradeCounts.KUNING + gradeCounts.MERAH)} note="Berdasarkan grading awal" icon="shield" tone="green" />
                <MetricCard title="Dalam investigasi" value={String(incidents.filter((item) => item.status === "Dalam investigasi").length)} note="Status tindak lanjut" icon="chart" tone="blue" />
              </section>

              <section className="panel historical-summary-panel" aria-label={`Riwayat arsip historis unit ${getUnitDisplayName(profile.unit)}`}>
                <div className="panel-heading">
                  <div>
                    <h3>Riwayat terdahulu · {getUnitDisplayName(profile.unit)}</h3>
                    <p>Laporan dengan Ruangan atau Departemen Penyebab yang cocok dengan akun ini di arsip Excel. Identitas pasien dan kronologi lengkap tidak ditampilkan.</p>
                  </div>
                  <span className="history-scope-label">Unit akun</span>
                </div>
                {unitHistoricalSummaryLoading ? (
                  <p className="history-message">Memuat riwayat arsip unit...</p>
                ) : unitHistoricalSummaryError ? (
                  <p className="history-message history-error" role="status">{unitHistoricalSummaryError}</p>
                ) : unitHistoricalSummary && unitHistoricalSummary.total === 0 ? (
                  <p className="history-message">Belum ditemukan laporan arsip Excel yang dipetakan ke unit {getUnitDisplayName(profile.unit)}.</p>
                ) : unitHistoricalSummary ? (
                  <>
                    <div className="historical-summary-metrics unit-historical-metrics">
                      <div><span>Total laporan terdahulu di arsip Excel</span><strong>{unitHistoricalSummary.total}</strong></div>
                    </div>
                    <div className="unit-historical-reports">
                      <h4>Contoh kejadian terdahulu terbaru</h4>
                      {unitHistoricalSummary.recentReports.length === 0 ? (
                        <span className="history-empty">Arsip ditemukan, tetapi kolom Insiden tidak berisi deskripsi yang dapat ditampilkan.</span>
                      ) : (
                        <ul>
                          {unitHistoricalSummary.recentReports.map((report, index) => (
                            <li key={`${report.incidentDate ?? "tanpa-tanggal"}-${index}`}>
                              <div>
                                <strong>{report.incident}</strong>
                                <span>{formatPrintDate(report.incidentDate) || "Tanggal tidak tercatat"}</span>
                              </div>
                              <small>
                                Grading: {report.sourceGrade || report.systemGrade || "tidak tercatat"}
                                {report.status ? ` · Status: ${report.status}` : ""}
                              </small>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </>
                ) : null}
              </section>

              <section className="panel historical-summary-panel" aria-label="Ringkasan arsip historis semua unit">
                <div className="panel-heading">
                  <div>
                    <h3>Arsip historis lintas unit</h3>
                    <p>Pemetaan unit memakai kecocokan persis pada Ruangan, lalu Departemen Penyebab; riwayat Ruangan akun ditampilkan pada panel di atas.</p>
                  </div>
                  <span className="history-scope-label">Semua unit</span>
                </div>
                {historicalSummaryLoading ? (
                  <p className="history-message">Memuat ringkasan arsip historis...</p>
                ) : historicalSummaryError ? (
                  <p className="history-message history-error" role="status">{historicalSummaryError}</p>
                ) : historicalSummary && historicalSummary.total === 0 ? (
                  <p className="history-message">Belum ada data arsip historis yang diimpor.</p>
                ) : historicalSummary ? (
                  <>
                    <div className="historical-summary-metrics">
                      <div><span>Total arsip</span><strong>{historicalSummary.total}</strong></div>
                      <div><span>Ruangan/departemen cocok ke unit</span><strong>{historicalSummary.mapped}</strong></div>
                      <div><span>Ruangan/departemen belum cocok</span><strong>{historicalSummary.unassigned}</strong></div>
                      <div><span>Perbedaan grading</span><strong>{historicalSummary.gradeDisagreements}</strong></div>
                    </div>
                    <div className="historical-summary-breakdowns">
                      <HistoricalSummaryBreakdown title="Departemen dari workbook" entries={historicalSummary.departmentCounts} />
                      <HistoricalSummaryBreakdown title="Status historis" entries={historicalSummary.statusCounts} />
                      <HistoricalSummaryBreakdown title="Grading sumber Excel" entries={historicalSummary.sourceGradeCounts} />
                      <HistoricalSummaryBreakdown title="Grading hitungan sistem" entries={historicalSummary.systemGradeCounts} />
                    </div>
                  </>
                ) : null}
              </section>

              <section className="home-panels">
                <div className="panel trend-panel">
                  <div className="panel-heading">
                    <div><h3>Ringkasan pelaporan</h3><p>Tren laporan insiden dalam 6 bulan terakhir</p></div>
                    <button className="select-like" onClick={() => showNotice("Periode yang ditampilkan: 6 bulan terakhir.")}>6 bulan terakhir <span>⌄</span></button>
                  </div>
                  <div className="chart-legend"><span><i className="legend-red" /> Laporan masuk</span><span><i className="legend-pale" /> Target</span></div>
                  <div className="bar-chart" aria-label="Grafik ringkasan laporan 6 bulan">
                    {monthlySummary.map(({ month, count }) => (
                      <div className="bar-column" key={month}>
                        <div className="bar-track"><div className="bar-value" style={{ height: `${(count / maxMonthlyReports) * 100}%` }} /></div>
                        <span>{month}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="panel grade-panel">
                  <div className="panel-heading"><div><h3>Grading risiko</h3><p>Distribusi laporan akun unit ini</p></div><button className="more-button" aria-label="Menu lainnya">•••</button></div>
                  <div className="grade-ring-wrap">
                    <div className="grade-ring" style={{ background: gradeRing }}><div><strong>{totalReports}</strong><span>laporan</span></div></div>
                    <div className="grade-legend">
                      <GradeLegend name="Merah" count={String(gradeCounts.MERAH)} percentage={percentage(gradeCounts.MERAH, totalReports)} tone="red" />
                      <GradeLegend name="Kuning" count={String(gradeCounts.KUNING)} percentage={percentage(gradeCounts.KUNING, totalReports)} tone="amber" />
                      <GradeLegend name="Hijau" count={String(gradeCounts.HIJAU)} percentage={percentage(gradeCounts.HIJAU, totalReports)} tone="green" />
                      <GradeLegend name="Biru" count={String(gradeCounts.BIRU)} percentage={percentage(gradeCounts.BIRU, totalReports)} tone="blue" />
                    </div>
                  </div>
                  <button className="text-link" onClick={() => setPage("quality")}>Lihat laporan saya <Icon name="arrow" size={15} /></button>
                </div>
              </section>

              <section className="panel recent-panel">
                <div className="panel-heading">
                <div><h3>Laporan terbaru</h3><p>Ringkasan laporan dari unit {getUnitDisplayName(profile.unit)}</p></div>
                <button className="text-link" onClick={() => setPage("quality")}>Lihat semua <Icon name="arrow" size={15} /></button>
                </div>
                {reportsLoading ? <div className="empty-state">Memuat laporan...</div> : incidents.length === 0 ? <div className="empty-state">Belum ada laporan dari unit ini.</div> : <IncidentTable incidents={incidents.slice(0, 3)} compact />}
              </section>

              <div className="privacy-note"><Icon name="shield" size={16} /><span><strong>Budaya adil dan belajar.</strong> Informasi laporan digunakan untuk peningkatan mutu dan keselamatan pasien.</span></div>
            </div>
          )}

          {page === "report" && (
            <div className="page-stack">
              <div className="page-heading-row">
                <div><div className="eyebrow"><span className="eyebrow-line" /> FORMULIR PELAPORAN</div><h1>Buat laporan <span>IKP</span></h1><p className="page-lead">Isi informasi kejadian dengan lengkap. Data pasien hanya boleh dimasukkan pada sistem resmi yang sudah terhubung.</p></div>
                <span className="step-pill"><span>1</span> Laporan baru</span>
              </div>
              <div className="notice-banner"><Icon name="shield" /><div><strong>Pelaporan aman & rahasia</strong><span>Fokus laporan ini adalah perbaikan sistem, bukan menyalahkan individu.</span></div></div>
              {authError && <p className="auth-error form-error" role="alert">{authError}</p>}
              <form className="form-card" onSubmit={handleReportSubmit}>
                <FormSection number="01" title="Data pasien" description="Informasi dasar pasien yang terkait dengan insiden.">
                  <div className="form-grid">
                    <Field label="Nama pasien"><input required name="patient_name" type="text" placeholder="Masukkan nama sesuai data resmi" /></Field>
                    <Field label="Nomor rekam medis"><input required name="medical_record_number" type="text" placeholder="Contoh: 00-12-34" value={reportMedicalRecordNumber} onChange={(event) => setReportMedicalRecordNumber(event.target.value)} /></Field>
                    {duplicatePatientLookupLoading && <p className="duplicate-patient-message field-full" role="status">Memeriksa nomor RM pada laporan yang dapat diakses akun unit ini...</p>}
                    {duplicatePatientLookupError && <p className="duplicate-patient-error field-full" role="alert">{duplicatePatientLookupError}</p>}
                    {duplicatePatientNames.length > 0 && <div className="duplicate-patient-notice field-full" role="status">
                      <strong>Nomor rekam medis ditemukan pada laporan sebelumnya</strong>
                      <p>Nama pasien yang tercatat: <b>{duplicatePatientNames.join(", ")}</b></p>
                      <small>Pastikan nomor RM dan nama pasien benar. Peringatan ini tidak memblokir pengiriman laporan baru.</small>
                    </div>}
                    <Field label="Ruangan / unit pelapor"><input value={getUnitDisplayName(profile.unit)} readOnly aria-readonly="true" /></Field>
                    <PatientAgeFields />
                    <Field label="Jenis kelamin"><select required name="gender" defaultValue=""><option value="" disabled>Pilih jenis kelamin</option><option>Laki-laki</option><option>Perempuan</option></select></Field>
                    <Field label="Penanggung biaya"><select required name="payer" defaultValue=""><option value="" disabled>Pilih penanggung biaya</option><option>BPJS</option><option>Pribadi</option><option>Asuransi swasta</option><option>Jamkesda</option><option>Perusahaan</option><option>Lainnya</option></select></Field>
                  </div>
                </FormSection>

                <FormSection number="02" title="Rincian kejadian" description="Jelaskan apa yang terjadi, kapan, dan bagaimana dampaknya.">
                  <div className="form-grid">
                    <div className="field"><span className="field-label">Tanggal insiden</span><IndonesianDateInput required name="incident_date" /></div>
                    <div className="field"><span className="field-label">Waktu insiden</span><IndonesianTimeInput required name="incident_time" /></div>
                    <Field label="Jenis insiden"><select required name="incident_type" defaultValue=""><option value="" disabled>Pilih jenis insiden</option><option value="KPC">Kondisi Potensial Cedera (KPC)</option><option value="KNC">Kejadian Nyaris Cedera (KNC)</option><option value="KTC">Kejadian Tidak Cedera (KTC)</option><option value="KTD">Kejadian Tidak Diharapkan (KTD)</option><option value="Sentinel">Kejadian Sentinel</option></select></Field>
                    <Field label="Insiden menyangkut"><select required name="incident_concerns" defaultValue=""><option value="" disabled>Pilih jenis pelayanan</option><option>Pasien rawat inap</option><option>Pasien rawat jalan</option><option>Pasien IGD</option><option>Lainnya</option></select></Field>
                    <Field label="Terkait pelayanan / pemeriksaan" className="field-full"><select required name="related_service" defaultValue=""><option value="" disabled>Pilih pelayanan</option><option>Penyakit Dalam dan Subspesialisasinya</option><option>Anak dan Subspesialisasinya</option><option>Bedah dan Subspesialisasinya</option><option>Obstetri Gynekologi dan Subspesialisasinya</option><option>THT dan Subspesialisasinya</option><option>Mata dan Subspesialisasinya</option><option>Saraf dan Subspesialisasinya</option><option>Anastesi dan Subspesialisasinya</option><option>Kulit & Kelamin dan Subspesialisasinya</option><option>Jantung dan Subspesialisasinya</option><option>Paru dan Subspesialisasinya</option><option>Jiwa dan Subspesialisasinya</option><option>Urologi dan Subspesialisasinya</option><option>Orthopedi dan Subspesialisasinya</option><option>Lain-lain</option></select></Field>
                    <Field label="Insiden (ringkasan)" className="field-full"><input required name="incident_summary" type="text" maxLength={240} placeholder="Contoh: pasien terjatuh dari tempat tidur saat dipindahkan" value={reportIncidentSummary} onChange={(event) => {
                      setReportIncidentSummary(event.target.value);
                      setReportFrequency(null);
                      setReportFrequencyError("");
                      setReportProbability("");
                      setReportProbabilityManuallySelected(false);
                      setReportGrade(null);
                    }} /></Field>
                    {reportFrequencyLoading && <p className="incident-frequency-message field-full" role="status">Mencari riwayat dengan frasa dan kemiripan kejadian...</p>}
                    {reportFrequencyError && <p className="incident-frequency-error field-full" role="alert">{reportFrequencyError}</p>}
                    {reportFrequency && <div className="incident-frequency-summary field-full" aria-live="polite">
                      <strong>Riwayat laporan serupa · {reportFrequency.lookback_years} tahun terakhir</strong>
                      <p>{reportFrequency.hospital_count} laporan di seluruh rumah sakit, termasuk {reportFrequency.unit_count} di ruangan/unit akun {getUnitDisplayName(profile.unit)}.</p>
                      {reportFrequency.suggested_probability ? (
                        <p>
                          Saran probabilitas otomatis: <b>{reportFrequency.suggested_probability}</b> — {ikpProbabilityLabels[reportFrequency.suggested_probability]}. Saran ini mengisi probabilitas awal dan dapat diubah setelah penilaian petugas.
                        </p>
                      ) : (
                        <p>Tidak ditemukan ringkasan yang cocok. Data kosong tidak dianggap sebagai bukti bahwa insiden belum pernah terjadi; tentukan probabilitas secara manual.</p>
                      )}
                      <small>Pemetaan hitungan 10 tahun: 1 laporan = probabilitas 1; 2–4 = 2; 5–10 = 3; 11–119 = 4; 120 atau lebih = 5. Nol temuan tidak menghasilkan saran. Pencarian memakai frasa dan kemiripan teks, termasuk kolom Insiden dari arsip Excel; hasilnya bukan penilaian semantik atau kepastian seluruh kejadian.</small>
                    </div>}
                    <Field label="Kronologi kejadian" className="field-full"><textarea required name="chronology" rows={4} placeholder="Tuliskan urutan kejadian secara faktual dan jelas..." /></Field>
                    <Field label="Dampak terhadap pasien"><select required name="impact" defaultValue="" onChange={(event) => {
                      const impact = event.target.value;
                      setReportImpact(impact);
                      if (reportProbability) setReportGrade(calculateGrade(impact, reportProbability));
                    }}><option value="" disabled>Pilih dampak</option><option value="5">Kematian</option><option value="4">Cedera berat / irreversibel</option><option value="3">Cedera sedang / reversibel</option><option value="2">Cedera ringan</option><option value="1">Tidak ada cedera</option></select></Field>
                    <Field label="Probabilitas"><select required name="probability" value={reportProbability} onChange={(event) => {
                      const probability = event.target.value;
                      setReportProbability(probability);
                      setReportProbabilityManuallySelected(true);
                      if (reportImpact) setReportGrade(calculateGrade(reportImpact, probability));
                    }}><option value="" disabled>Pilih kemungkinan terjadi</option><option value="1">Sangat jarang (&gt;5 tahun/kali)</option><option value="2">Jarang (&gt;2–5 tahun/kali)</option><option value="3">Mungkin (1–2 tahun/kali)</option><option value="4">Sering (beberapa kali/tahun)</option><option value="5">Sangat sering (tiap minggu/bulan)</option></select></Field>
                    <Field label="Lokasi kejadian"><input required name="incident_location" type="text" placeholder="Contoh: Ruang Melati" /></Field>
                    <div className="field field-full"><span className="field-label">Departemen terkait</span><ReportDepartmentPicker departments={reportDepartmentOptions} optionsError={departmentOptionsError} onAdd={addReportDepartmentOption} /></div>
                    <Field label="Tindakan segera" className="field-full"><textarea required name="immediate_action" rows={3} placeholder="Tindakan yang dilakukan setelah insiden dan hasilnya..." /></Field>
                    <div className="field field-full"><span className="field-label">Dilakukan oleh</span><ActionTakenByFields /></div>
                    <Field label="Pernah terjadi sebelumnya?"><select required name="happened_before" defaultValue=""><option value="" disabled>Pilih jawaban</option><option>Ya</option><option>Tidak</option></select></Field>
                    <Field label="Tindakan pencegahan sebelumnya"><input name="previous_prevention" type="text" placeholder="Jika pernah, jelaskan singkat" /></Field>
                    <Field label="Lampiran foto / dokumen" className="field-full">
                      <label className="upload-field">
                        <input name="attachment" type="file" accept="image/jpeg,image/png,application/pdf" onChange={(event) => setFileName(event.target.files?.[0]?.name ?? "")} />
                        <span className="upload-icon"><Icon name="upload" /></span>
                        <span><strong>{fileName || "Pilih file atau tarik ke sini"}</strong><small>JPG, PNG, atau PDF. Maksimal 10 MB.</small></span>
                        <span className="upload-browse">Pilih file</span>
                      </label>
                    </Field>
                  </div>
                  {reportGrade && <div className="grading-preview"><div><strong>Grading risiko otomatis</strong><span>Estimasi awal berdasarkan dampak × probabilitas. Verifikasi tetap dilakukan atasan.</span></div><GradeBadge grade={reportGrade} /></div>}
                </FormSection>

                <FormSection number="03" title="Identitas pelapor" description="Informasi pelapor dan paraf pembuat laporan.">
                  <div className="form-grid">
                    <Field label="Nama pelapor"><input required name="reporter_name" type="text" placeholder="Nama lengkap pelapor" /></Field>
                    <div className="field"><span className="field-label">Tanggal melapor</span><IndonesianDateInput required name="reported_at" defaultValue={getJakartaDate()} /></div>
                    <Field label="Orang pertama yang melapor"><select required name="first_reporter" defaultValue=""><option value="" disabled>Pilih pelapor pertama</option><option>Karyawan (dokter / perawat / lainnya)</option><option>Pasien</option><option>Keluarga / pendamping</option><option>Pengunjung</option><option>Lainnya</option></select></Field>
                    <div className="field field-full">
                      <span className="field-label">Tanda tangan / paraf pelapor</span>
                      <SignaturePad
                        name="reporter_signature_data"
                        helperText="Tanda tangan wajib diisi; gunakan mouse atau layar sentuh."
                        canvasRef={reporterSignatureCanvasRef}
                      />
                    </div>
                  </div>
                </FormSection>
                <div className="form-footer">
                  <span><Icon name="shield" size={16} /> Laporan disimpan untuk unit {getUnitDisplayName(profile.unit)}.</span>
                  <button className="button button-primary" type="submit" disabled={reportSubmitting}>{reportSubmitting ? "Menyimpan..." : "Simpan laporan"} <Icon name="arrow" size={16} /></button>
                </div>
              </form>
            </div>
          )}

          {page === "investigation" && profile.role === "pelapor" && supabase && session && (
            <SimpleInvestigationPage
              supabase={supabase}
              session={session}
              unit={profile.unit}
            />
          )}

          {page === "quality" && (
            <div className="page-stack">
              <div className="page-heading-row">
              <div><div className="eyebrow"><span className="eyebrow-line" /> LAPORAN UNIT</div><h1>Laporan <span>saya</span></h1><p className="page-lead">Data dibatasi oleh hak akses akun Pelapor unit {getUnitDisplayName(profile.unit)}.</p></div>
                <button className="button button-secondary" onClick={() => void refreshReports()} disabled={reportsLoading}><Icon name="clock" size={16} /> Muat ulang</button>
              </div>
              <div className="filter-toolbar">
                <div className="search-field"><Icon name="search" size={18} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Cari ID, pasien, unit, atau insiden..." /></div>
                <select value={gradeFilter} onChange={(event) => setGradeFilter(event.target.value)} aria-label="Filter grading"><option>Semua grading</option><option>BIRU</option><option>HIJAU</option><option>KUNING</option><option>MERAH</option></select>
                <span className="data-count">{incidents.length} laporan</span>
              </div>
              <section className="metric-grid dashboard-metrics">
                <MetricCard title="Total laporan" value={String(totalReports)} note="Laporan unit ini" icon="report" tone="red" />
                <MetricCard title="Biru" value={String(gradeCounts.BIRU)} note="Risiko rendah" icon="chart" tone="blue" />
                <MetricCard title="Hijau" value={String(gradeCounts.HIJAU)} note="Risiko sedang" icon="shield" tone="green" />
                <MetricCard title="Kuning / merah" value={String(gradeCounts.KUNING + gradeCounts.MERAH)} note="Perlu perhatian" icon="clock" tone="amber" />
              </section>
              {authError && <p className="auth-error form-error" role="alert">{authError}</p>}
              <section className="panel data-panel">
                <div className="panel-heading"><div><h3>Daftar laporan insiden</h3><p>Data aktual dari Supabase, dibatasi oleh Row Level Security</p></div><span className="data-count">{filteredIncidents.length} laporan</span></div>
                {reportActionError && !editingIncident && <p className="auth-error form-error" role="alert">{reportActionError}</p>}
                {reportsLoading ? <div className="empty-state">Memuat laporan dari Supabase...</div> : filteredIncidents.length === 0 ? <div className="empty-state">Belum ada laporan yang cocok.</div> : <IncidentTable
                  incidents={filteredIncidents}
                  onAction={(incident, mode) => {
                    setReportActionError("");
                    setIncidentDialogMode(mode);
                    setEditingIncident(incident);
                  }}
                  compact
                  manage
                  editRequestsAvailable={editRequestsAvailable}
                />}
                <div className="table-footnote"><span><i /> Unit: {getUnitDisplayName(profile.unit)}</span><span>Akses akun Pelapor</span></div>
              </section>
            </div>
          )}

          {page === "quality" && printingIncident && <ReportPrintSheet {...printingIncident} />}
        </div>
      </section>

      {editingIncident && incidentDialogMode === "verify" && (
        <KaruVerificationDialog
          incident={editingIncident}
          submitting={editSubmitting}
          error={reportActionError}
          canvasRef={receiverSignatureCanvasRef}
          onPrint={handleReportPrint}
          onClose={() => {
            if (!editSubmitting) {
              setEditingIncident(null);
              setIncidentDialogMode(null);
              setReportActionError("");
            }
          }}
          onSubmit={handleKaruVerificationSubmit}
        />
      )}
      {editingIncident && incidentDialogMode === "request" && (
        <EditRequestDialog
          incident={editingIncident}
          submitting={editSubmitting}
          error={reportActionError}
          onClose={() => {
            if (!editSubmitting) {
              setEditingIncident(null);
              setIncidentDialogMode(null);
              setReportActionError("");
            }
          }}
          onSubmit={handleEditRequestSubmit}
        />
      )}
      {editingIncident && incidentDialogMode === "correct" && (
        <ReportCorrectionDialog
          incident={editingIncident}
          unit={profile.unit}
          allowedFields={editingIncident.editRequestFields ?? []}
          departments={reportDepartmentOptions}
          departmentOptionsError={departmentOptionsError}
          onAddDepartment={addReportDepartmentOption}
          submitting={editSubmitting}
          error={reportActionError}
          onClose={() => {
            if (!editSubmitting) {
              setEditingIncident(null);
              setIncidentDialogMode(null);
              setReportActionError("");
            }
          }}
          onSubmit={handleApprovedCorrectionSubmit}
        />
      )}
    </main>
  );
}

function ReportPrintSheet({
  incident,
  attachmentImageUrl,
  reporterSignatureUrl,
  receiverSignatureUrl,
}: PrintingIncident) {
  const report = incident.report;
  const incidentTypeLabels: Record<string, string> = {
    KPC: "Kondisi Potensial Cedera (KPC)",
    KNC: "Kejadian Nyaris Cedera (KNC)",
    KTC: "Kejadian Tidak Cedera (KTC)",
    KTD: "Kejadian Tidak Diharapkan (KTD)",
    Sentinel: "Kejadian Sentinel",
  };
  const impactLabels: Record<string, string> = {
    "1": "Tidak ada cedera",
    "2": "Cedera ringan",
    "3": "Cedera sedang / reversibel",
    "4": "Cedera berat / irreversibel",
    "5": "Kematian",
  };
  const probabilityLabels: Record<string, string> = {
    "1": "Sangat jarang (>5 tahun/kali)",
    "2": "Jarang (>2–5 tahun/kali)",
    "3": "Mungkin (1–2 tahun/kali)",
    "4": "Sering (beberapa kali/tahun)",
    "5": "Sangat sering (tiap minggu/bulan)",
  };
  const attachmentName = incident.attachmentPath?.split("/").pop();

  return (
    <section id="report-print-sheet" className="report-print-sheet" aria-label="Lembar cetak laporan IKP">
      <PrintLetterhead
        title="LAPORAN INSIDEN KESELAMATAN PASIEN"
        subtitle={`Salinan laporan tersimpan — ${incident.id}`}
      />
      <table className="print-meta-table">
        <tbody>
          <tr><th>ID laporan</th><td>{incident.id}</td><th>Status</th><td>{incident.status}</td></tr>
          <tr><th>Unit pelapor</th><td>{incident.room}</td><th>Tanggal melapor</th><td>{formatPrintDate(incident.reportedAt)}</td></tr>
        </tbody>
      </table>

      <h2 className="print-section-title">01. Data Pasien</h2>
      <table className="investigation-print-table report-print-table">
        <tbody>
          <tr><th>Nama pasien</th><td>{report.patient_name}</td><th>Nomor rekam medis</th><td>{report.medical_record_number}</td></tr>
          <tr><th>Ruangan / unit</th><td>{incident.room}</td><th>Umur</th><td>{report.patient_age}</td></tr>
          <tr><th>Kelompok umur</th><td>{report.age_group}</td><th>Jenis kelamin</th><td>{report.gender}</td></tr>
          <tr><th>Penanggung biaya</th><td colSpan={3}>{report.payer}</td></tr>
        </tbody>
      </table>

      <h2 className="print-section-title">02. Rincian Kejadian</h2>
      <table className="investigation-print-table report-print-table">
        <tbody>
          <tr><th>Tanggal insiden</th><td>{formatPrintDate(report.incident_date)}</td><th>Waktu insiden</th><td>{report.incident_time.slice(0, 5)} WIB</td></tr>
          <tr><th>Jenis insiden</th><td>{incidentTypeLabels[report.incident_type] ?? report.incident_type}</td><th>Insiden menyangkut</th><td>{report.incident_concerns}</td></tr>
          <tr><th>Terkait pelayanan / pemeriksaan</th><td colSpan={3}>{report.related_service}</td></tr>
          <tr><th>Insiden (ringkasan)</th><td colSpan={3} className="print-text-cell">{report.incident_summary}</td></tr>
          <tr><th>Kronologi kejadian</th><td colSpan={3} className="print-text-cell">{report.chronology}</td></tr>
          <tr><th>Dampak terhadap pasien</th><td>{impactLabels[report.impact] ?? report.impact}</td><th>Probabilitas</th><td>{probabilityLabels[report.probability] ?? report.probability}</td></tr>
          <tr><th>Grading risiko</th><td>{incident.grade}</td><th>Lokasi kejadian</th><td>{report.incident_location}</td></tr>
          <tr><th>Departemen terkait</th><td colSpan={3}>{report.responsible_department}</td></tr>
        </tbody>
      </table>

      <h2 className="print-section-title">03. Tindakan dan Pencegahan</h2>
      <table className="investigation-print-table report-print-table">
        <tbody>
          <tr><th>Tindakan segera</th><td colSpan={3} className="print-text-cell">{report.immediate_action}</td></tr>
          <tr><th>Dilakukan oleh</th><td>{report.action_taken_by}</td><th>Pernah terjadi sebelumnya?</th><td>{report.happened_before ? "Ya" : "Tidak"}</td></tr>
          <tr><th>Tindakan pencegahan sebelumnya</th><td colSpan={3} className="print-text-cell">{report.previous_prevention || "Tidak ada keterangan."}</td></tr>
        </tbody>
      </table>

      <h2 className="print-section-title">04. Identitas Pelapor dan Penerima</h2>
      <table className="investigation-print-table report-print-table">
        <tbody>
          <tr><th>Nama pembuat laporan</th><td>{report.reporter_name}</td><th>Nama penerima laporan</th><td>{incident.receiverName || "\u00a0"}</td></tr>
          <tr>
            <th>Paraf pembuat laporan</th>
            <td className="signature-print-cell">
              {reporterSignatureUrl ? <img src={reporterSignatureUrl} alt="Tanda tangan pembuat laporan" /> : "Belum ditandatangani"}
            </td>
            <th>Paraf penerima laporan</th>
            <td className="signature-print-cell">
              {receiverSignatureUrl ? <img src={receiverSignatureUrl} alt="Tanda tangan penerima laporan" /> : "Belum ditandatangani"}
            </td>
          </tr>
          <tr><th>Tanggal lapor</th><td>{formatPrintDate(incident.reportedAt)}</td><th>Tanggal terima</th><td>{formatPrintDate(incident.receivedAt) || "\u00a0"}</td></tr>
          <tr><th>Orang pertama yang melapor</th><td colSpan={3}>{report.first_reporter}</td></tr>
        </tbody>
      </table>

      <h2 className="print-section-title">05. Lampiran</h2>
      <div className="report-attachment-print">
        {attachmentName ? (
          <>
            <p>Nama berkas: {attachmentName}</p>
            {attachmentImageUrl ? (
              <img src={attachmentImageUrl} alt={`Lampiran gambar untuk laporan ${incident.id}`} />
            ) : (
              <p>Lampiran ini bukan gambar dan perlu dibuka terpisah: {attachmentName}</p>
            )}
          </>
        ) : <p>Tidak ada lampiran.</p>}
      </div>
    </section>
  );
}

type TimelineEntry = {
  time: string;
  event: string;
  additionalInformation: string;
  goodPractice: string;
  problem: string;
};

type InvestigationAction = { action: string; owner: string; date: string };
type RecommendationPeriod = "short_term" | "medium_term" | "long_term";
type InvestigationRecommendation = {
  period: RecommendationPeriod;
  recommendation: string;
  owner: string;
  date: string;
};

type AiInvestigationSuggestion = {
  problemCategory: "CMP" | "SDP" | "";
  problem: string;
  immediateCause: string;
  rootCause: string;
  contributorComponent: string;
  contributorSubcomponent: string;
  actions: string[];
  recommendations: {
    shortTerm: string;
    mediumTerm: string;
    longTerm: string;
  };
  questions: string[];
};

type InvestigationRecord = {
  id: string;
  report_id: string;
  problem_category: "CMP" | "SDP" | null;
  problem: string;
  immediate_cause: string;
  root_cause: string;
  contributor_component: string;
  contributor_subcomponent: string;
  manager_name: string;
  investigation_start_date: string;
  investigation_end_date: string | null;
  investigation_complete: boolean | null;
  needs_further_investigation: boolean | null;
  revised_grade: Grade | null;
  timeline_entries: TimelineEntry[] | null;
  action_entries: InvestigationAction[] | null;
  recommendation_entries: InvestigationRecommendation[] | null;
};

const recommendationPeriods: { value: RecommendationPeriod; label: string }[] = [
  { value: "short_term", label: "Jangka pendek" },
  { value: "medium_term", label: "Jangka menengah" },
  { value: "long_term", label: "Jangka panjang" },
];

function emptyTimelineEntry(): TimelineEntry {
  return { time: "", event: "", additionalInformation: "", goodPractice: "", problem: "" };
}

function emptyAction(): InvestigationAction {
  return { action: "", owner: "", date: "" };
}

function emptyRecommendation(period: RecommendationPeriod): InvestigationRecommendation {
  return { period, recommendation: "", owner: "", date: "" };
}

function formatPrintDate(value: string | null | undefined): string {
  if (!value) return "";
  const date = new Date(`${value.slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("id-ID");
}

function getJakartaDate(): string {
  const dateParts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const parts = Object.fromEntries(dateParts.map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function getCanvasSignatureData(canvas: HTMLCanvasElement): string {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Area tanda tangan tidak dapat dibaca.");
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let alphaIndex = 3; alphaIndex < pixels.length; alphaIndex += 4) {
    if (pixels[alphaIndex] !== 0) return canvas.toDataURL("image/png");
  }
  return "";
}

function syncSignatureInputFromCanvas(
  form: HTMLFormElement,
  inputName: string,
  canvas: HTMLCanvasElement | null,
) {
  const input = form.elements.namedItem(inputName);
  if (!(input instanceof HTMLInputElement) || !canvas) {
    throw new Error("Area tanda tangan tidak ditemukan.");
  }

  const signatureData = getCanvasSignatureData(canvas);
  if (signatureData) input.value = signatureData;
}

function signatureDataUrlToBlob(dataUrl: string): Blob {
  const match = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  if (!match) throw new Error("Tanda tangan tidak valid. Hapus lalu gambar kembali.");

  const binary = window.atob(match[1]);
  if (binary.length > 2 * 1024 * 1024) throw new Error("Ukuran gambar tanda tangan terlalu besar.");
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes.buffer], { type: "image/png" });
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function anonymizeIncidentText(value: string, identifiers: string[]): string {
  let result = value;
  for (const identifier of identifiers.filter(Boolean)) {
    result = result.replace(new RegExp(escapeRegExp(identifier), "gi"), "[IDENTITAS DIHAPUS]");
  }
  return result
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[EMAIL DIHAPUS]")
    .replace(/\b(?:\+?62|0)[\s().-]*\d(?:[\s().-]*\d){7,13}\b/g, "[NOMOR TELEPON DIHAPUS]")
    .replace(/\b\d{8,}\b/g, "[NOMOR IDENTITAS DIHAPUS]");
}

function createAiContext(incident: Incident): string {
  const report = incident.report;
  const impactLabels: Record<string, string> = {
    "1": "Tidak ada cedera",
    "2": "Cedera ringan",
    "3": "Cedera sedang",
    "4": "Cedera berat",
    "5": "Kematian",
  };
  const probabilityLabels: Record<string, string> = {
    "1": "Sangat jarang",
    "2": "Jarang",
    "3": "Mungkin",
    "4": "Sering",
    "5": "Sangat sering",
  };
  const identifiers = [
    report.patient_name,
    report.medical_record_number,
    report.reporter_name,
  ];
  const anonymize = (value: string) => anonymizeIncidentText(value, identifiers);
  const lines = [
    `Jenis insiden: ${report.incident_type}`,
    report.related_service && `Pelayanan terkait: ${anonymize(report.related_service)}`,
    report.incident_location && `Lokasi kejadian: ${anonymize(report.incident_location)}`,
    impactLabels[report.impact] && `Dampak: ${impactLabels[report.impact]}`,
    probabilityLabels[report.probability] && `Probabilitas: ${probabilityLabels[report.probability]}`,
    report.incident_summary && `Ringkasan insiden: ${anonymize(report.incident_summary)}`,
    report.chronology && `Kronologi: ${anonymize(report.chronology)}`,
    report.immediate_action && `Tindakan segera: ${anonymize(report.immediate_action)}`,
    report.happened_before && report.previous_prevention
      ? `Pencegahan sebelumnya: ${anonymize(report.previous_prevention)}`
      : "",
  ];
  return lines.filter((line): line is string => Boolean(line)).join("\n");
}

function SimpleInvestigationPage({
  supabase,
  session,
  unit,
}: {
  supabase: ReturnType<typeof createSupabaseBrowserClient>;
  session: Session;
  unit: string;
}) {
  const [availableReports, setAvailableReports] = useState<Incident[]>([]);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [selectedReportId, setSelectedReportId] = useState("");
  const [timelineEntries, setTimelineEntries] = useState<TimelineEntry[]>([
    emptyTimelineEntry(),
    emptyTimelineEntry(),
    emptyTimelineEntry(),
  ]);
  const [problemCategory, setProblemCategory] = useState<"CMP" | "SDP" | "">("");
  const [problem, setProblem] = useState("");
  const [immediateCause, setImmediateCause] = useState("");
  const [rootCause, setRootCause] = useState("");
  const [contributorComponent, setContributorComponent] = useState("");
  const [contributorSubcomponent, setContributorSubcomponent] = useState("");
  const [actions, setActions] = useState<InvestigationAction[]>([emptyAction()]);
  const [recommendations, setRecommendations] = useState<InvestigationRecommendation[]>(
    recommendationPeriods.map(({ value }) => emptyRecommendation(value)),
  );
  const [managerName, setManagerName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [investigationComplete, setInvestigationComplete] = useState("");
  const [needsFurtherInvestigation, setNeedsFurtherInvestigation] = useState("");
  const [revisedGrade, setRevisedGrade] = useState<Grade | "">("");
  const [savedRecord, setSavedRecord] = useState<InvestigationRecord | null>(null);
  const [loadingRecord, setLoadingRecord] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [aiContext, setAiContext] = useState("");
  const [aiConsent, setAiConsent] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiSuggestion, setAiSuggestion] = useState<AiInvestigationSuggestion | null>(null);

  const selectedIncident = availableReports.find((incident) => incident.databaseId === selectedReportId) ?? null;

  useEffect(() => {
    let active = true;
    setReportsLoading(true);
    setError("");

    void supabase
      .from("incident_reports")
      .select("*")
      .eq("room", unit)
      .in("status", ["submitted", "investigating"])
      .order("reported_at", { ascending: false })
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) {
          setError(`Gagal memuat laporan untuk investigasi: ${loadError.message}`);
          setReportsLoading(false);
          return;
        }

        const reports = (data ?? [])
          .map((row) => mapIncidentRecord(row as IncidentReportRecord))
          .filter((incident) => incident.grade === "BIRU" || incident.grade === "HIJAU");
        setAvailableReports(reports);
        setReportsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [supabase, unit]);

  useEffect(() => {
    let active = true;
    setError("");
    setNotice("");
    setSavedRecord(null);
    setAiContext("");
    setAiConsent(false);
    setAiError("");
    setAiSuggestion(null);

    if (!selectedReportId) {
      setLoadingRecord(false);
      setTimelineEntries([emptyTimelineEntry(), emptyTimelineEntry(), emptyTimelineEntry()]);
      setProblemCategory("");
      setProblem("");
      setImmediateCause("");
      setRootCause("");
      setContributorComponent("");
      setContributorSubcomponent("");
      setActions([emptyAction()]);
      setRecommendations(recommendationPeriods.map(({ value }) => emptyRecommendation(value)));
      setManagerName("");
      setStartDate("");
      setEndDate("");
      setInvestigationComplete("");
      setNeedsFurtherInvestigation("");
      setRevisedGrade("");
      return () => {
        active = false;
      };
    }

    setTimelineEntries([emptyTimelineEntry(), emptyTimelineEntry(), emptyTimelineEntry()]);
    setProblemCategory("");
    setProblem("");
    setImmediateCause("");
    setRootCause("");
    setContributorComponent("");
    setContributorSubcomponent("");
    setActions([emptyAction()]);
    setRecommendations(recommendationPeriods.map(({ value }) => emptyRecommendation(value)));
    setManagerName("");
    setStartDate("");
    setEndDate("");
    setInvestigationComplete("");
    setNeedsFurtherInvestigation("");
    setRevisedGrade("");
    setLoadingRecord(true);
    void supabase
      .from("ikp_investigations")
      .select("*")
      .eq("report_id", selectedReportId)
      .maybeSingle()
      .then(({ data, error: loadError }) => {
        if (!active) return;
        if (loadError) {
          setError(`Gagal memeriksa investigasi sebelumnya: ${loadError.message}`);
          setLoadingRecord(false);
          return;
        }

        if (data) {
          const record = data as InvestigationRecord;
          setSavedRecord(record);
          setTimelineEntries(record.timeline_entries?.length ? record.timeline_entries : [emptyTimelineEntry()]);
          setProblemCategory(record.problem_category ?? "");
          setProblem(record.problem);
          setImmediateCause(record.immediate_cause);
          setRootCause(record.root_cause);
          setContributorComponent(record.contributor_component);
          setContributorSubcomponent(record.contributor_subcomponent);
          setActions(record.action_entries?.length ? record.action_entries : [emptyAction()]);
          setRecommendations(
            record.recommendation_entries?.length
              ? record.recommendation_entries
              : recommendationPeriods.map(({ value }) => emptyRecommendation(value)),
          );
          setManagerName(record.manager_name);
          setStartDate(record.investigation_start_date?.slice(0, 10) ?? "");
          setEndDate(record.investigation_end_date?.slice(0, 10) ?? "");
          setInvestigationComplete(
            record.investigation_complete === null ? "" : record.investigation_complete ? "ya" : "tidak",
          );
          setNeedsFurtherInvestigation(
            record.needs_further_investigation === null ? "" : record.needs_further_investigation ? "ya" : "tidak",
          );
          setRevisedGrade(record.revised_grade ?? "");
        }

        setLoadingRecord(false);
      });

    return () => {
      active = false;
    };
  }, [selectedReportId, supabase]);

  useEffect(() => {
    if (!selectedIncident) return;
    setAiContext(createAiContext(selectedIncident));
    setAiConsent(false);
    setAiError("");
    setAiSuggestion(null);
  }, [selectedIncident?.databaseId]);

  function updateTimeline(index: number, key: keyof TimelineEntry, value: string) {
    setTimelineEntries((current) =>
      current.map((entry, entryIndex) => entryIndex === index ? { ...entry, [key]: value } : entry),
    );
  }

  function updateAction(index: number, key: keyof InvestigationAction, value: string) {
    setActions((current) =>
      current.map((entry, entryIndex) => entryIndex === index ? { ...entry, [key]: value } : entry),
    );
  }

  function updateRecommendation(
    index: number,
    key: Exclude<keyof InvestigationRecommendation, "period">,
    value: string,
  ) {
    setRecommendations((current) =>
      current.map((entry, entryIndex) => entryIndex === index ? { ...entry, [key]: value } : entry),
    );
  }

  async function generateAiSuggestions() {
    if (!selectedIncident) {
      setAiError("Pilih laporan terlebih dahulu.");
      return;
    }
    if (!aiConsent) {
      setAiError("Konfirmasikan bahwa konteks sudah dianonimkan.");
      return;
    }
    if (aiContext.trim().length < 20 || aiContext.trim().length > 4000) {
      setAiError("Konteks anonim harus berisi 20–4.000 karakter.");
      return;
    }

    setAiBusy(true);
    setAiError("");
    setAiSuggestion(null);
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
      if (sessionError) throw new Error(`Gagal memeriksa sesi login: ${sessionError.message}`);
      if (!sessionData.session) throw new Error("Sesi login sudah berakhir. Silakan login kembali.");

      const sendRequest = (accessToken: string) => fetch("/api/investigation/suggestions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          reportId: selectedIncident.databaseId,
          context: aiContext.trim(),
          deidentified: aiConsent,
        }),
      });

      const originalAccessToken = sessionData.session.access_token;
      let response = await sendRequest(originalAccessToken);
      if (response.status === 401) {
        const authResponse = await response.clone().json().catch(() => null) as { error?: unknown } | null;
        const serverAuthError = typeof authResponse?.error === "string" ? authResponse.error : "";
        if (serverAuthError.startsWith("Token sesi tidak diterima")) {
          throw new Error(serverAuthError);
        }

        const { data: latest, error: latestError } = await supabase.auth.getSession();
        if (latestError) throw new Error(`Gagal memeriksa sesi terbaru: ${latestError.message}`);
        let retrySession = latest.session;
        if (!retrySession) {
          throw new Error("Sesi login tidak ditemukan. Silakan keluar lalu login kembali.");
        }

        if (retrySession.access_token === originalAccessToken) {
          const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession({
            refresh_token: retrySession.refresh_token,
          });
          if (refreshError) {
            throw new Error(
              `Server menolak sesi (${serverAuthError || "HTTP 401"}); sesi gagal diperbarui: ${refreshError.message}`,
            );
          }
          if (!refreshed.session) {
            throw new Error(`Server menolak sesi (${serverAuthError || "HTTP 401"}); Supabase tidak mengembalikan sesi baru.`);
          }
          retrySession = refreshed.session;
        }
        response = await sendRequest(retrySession.access_token);
      }
      const result = await response.json() as {
        error?: string;
        suggestion?: AiInvestigationSuggestion;
      };

      if (!response.ok) {
        throw new Error(result.error || `Permintaan AI gagal (HTTP ${response.status}).`);
      }
      if (!result.suggestion || typeof result.suggestion.problem !== "string") {
        throw new Error("Respons AI tidak memiliki format saran yang valid.");
      }
      setAiSuggestion(result.suggestion);
    } catch (requestError) {
      setAiError(requestError instanceof Error ? requestError.message : "Gagal meminta saran AI.");
    } finally {
      setAiBusy(false);
    }
  }

  function applyAiSuggestions() {
    if (!aiSuggestion) return;
    setProblemCategory((current) => current || aiSuggestion.problemCategory);
    setProblem((current) => current.trim() ? current : aiSuggestion.problem);
    setImmediateCause((current) => current.trim() ? current : aiSuggestion.immediateCause);
    setRootCause((current) => current.trim() ? current : aiSuggestion.rootCause);
    setContributorComponent((current) => current.trim() ? current : aiSuggestion.contributorComponent);
    setContributorSubcomponent((current) => current.trim() ? current : aiSuggestion.contributorSubcomponent);

    setActions((current) => {
      const next = [...current];
      aiSuggestion.actions.forEach((action) => {
        const emptyIndex = next.findIndex((entry) => !entry.action.trim());
        if (emptyIndex >= 0) {
          next[emptyIndex] = { ...next[emptyIndex], action };
        } else if (next.length < 5) {
          next.push({ ...emptyAction(), action });
        }
      });
      return next;
    });

    const suggestedRecommendations: Record<RecommendationPeriod, string> = {
      short_term: aiSuggestion.recommendations.shortTerm,
      medium_term: aiSuggestion.recommendations.mediumTerm,
      long_term: aiSuggestion.recommendations.longTerm,
    };
    setRecommendations((current) =>
      current.map((entry) =>
        entry.recommendation.trim()
          ? entry
          : { ...entry, recommendation: suggestedRecommendations[entry.period] },
      ),
    );
    setNotice("Saran AI disalin ke kolom yang masih kosong. Periksa dan sesuaikan sebelum disimpan.");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedIncident || !session.user.id) {
      setError("Pilih laporan yang akan diinvestigasi terlebih dahulu.");
      return;
    }
    if (savedRecord) {
      setError("Investigasi ini sudah tersimpan dan tidak dapat dibuat ulang.");
      return;
    }

    setSaving(true);
    setError("");
    setNotice("");
    const actionSummary = actions
      .filter((entry) => entry.action.trim())
      .map((entry) => entry.action.trim())
      .join("\n");
    const actionOwnerSummary = actions
      .filter((entry) => entry.owner.trim())
      .map((entry) => entry.owner.trim())
      .join("\n");
    const recommendationFor = (period: RecommendationPeriod) =>
      recommendations.find((entry) => entry.period === period)?.recommendation.trim() ?? "";

    const payload = {
      report_id: selectedIncident.databaseId,
      created_by: session.user.id,
      timeline: JSON.stringify(timelineEntries),
      timeline_entries: timelineEntries,
      problem_category: problemCategory,
      problem: problem.trim(),
      immediate_cause: immediateCause.trim(),
      root_cause: rootCause.trim(),
      contributor_component: contributorComponent.trim(),
      contributor_subcomponent: contributorSubcomponent.trim(),
      action_taken: actionSummary,
      action_owner: actionOwnerSummary,
      action_date: actions.find((entry) => entry.date)?.date || null,
      action_entries: actions,
      recommendation_short_term: recommendationFor("short_term"),
      recommendation_medium_term: recommendationFor("medium_term"),
      recommendation_long_term: recommendationFor("long_term"),
      recommendation_entries: recommendations,
      manager_name: managerName.trim(),
      investigation_start_date: startDate,
      investigation_end_date: endDate || null,
      investigation_complete: investigationComplete ? investigationComplete === "ya" : null,
      needs_further_investigation: needsFurtherInvestigation ? needsFurtherInvestigation === "ya" : null,
      revised_grade: revisedGrade || null,
    };

    const { data, error: saveError } = await supabase
      .from("ikp_investigations")
      .insert(payload)
      .select("*")
      .single();

    setSaving(false);
    if (saveError) {
      setError(`Investigasi gagal disimpan: ${saveError.message}`);
      return;
    }

    setSavedRecord(data as InvestigationRecord);
    setNotice("Lembar investigasi berhasil disimpan dan siap dicetak.");
  }

  return (
    <div className="page-stack investigation-page">
      <div className="page-heading-row no-print">
        <div>
          <div className="eyebrow"><span className="eyebrow-line" /> TINDAK LANJUT LAPORAN</div>
          <h1>Lembar kerja <span>investigasi sederhana</span></h1>
          <p className="page-lead">Untuk laporan risiko Biru/Hijau di unit {getUnitDisplayName(unit)}. Data dibatasi oleh hak akses Supabase.</p>
        </div>
        <button className="button button-secondary" type="button" onClick={() => window.print()} disabled={!selectedIncident || loadingRecord}>
          Cetak / Simpan PDF
        </button>
      </div>

      <div className="notice-banner notice-blue no-print">
        <Icon name="shield" />
        <div>
          <strong>LEMBAR KERJA INVESTIGASI SEDERHANA</strong>
          <span>Untuk Bands Risiko Biru/Hijau RSD Merah Putih Kab Magelang. Pengguna akun unit dapat mengisi form; tuliskan nama penanggung jawab.</span>
        </div>
      </div>

      <details className="investigation-guidance no-print">
        <summary>Panduan pengisian berdasarkan lembar Word</summary>
        <div className="guidance-grid">
          <div>
            <strong>Tabular timeline</strong>
            <p>Susun fakta sesuai urutan waktu. Catat kejadian, informasi pendukung, praktik baik/pengaman yang berjalan, dan masalah yang ditemukan. Jangan menebak waktu atau mengisi fakta yang tidak diketahui.</p>
          </div>
          <div>
            <strong>Masalah, penyebab, dan faktor kontributor</strong>
            <p>Pilih CMP atau SDP sesuai definisi resmi dalam pedoman PMKP rumah sakit, lalu jelaskan kesenjangan prosesnya. Penyebab langsung adalah hal terdekat sebelum kejadian; akar masalah mencari kondisi sistem yang melatarbelakangi, bukan menyalahkan individu.</p>
          </div>
          <div>
            <strong>Komponen dan subkomponen</strong>
            <p>Kelompokkan faktor yang berkontribusi ke komponen dan rincian subkomponen sesuai taksonomi investigasi yang berlaku di rumah sakit. Jika belum yakin, konfirmasikan dengan PMKP.</p>
          </div>
          <div>
            <strong>Tindakan dan rekomendasi</strong>
            <p>Tindakan mencatat apa yang sudah dilakukan. Rekomendasi berisi perbaikan berikutnya; lembar Word menyarankan maksimal tiga, dibagi jangka pendek, menengah, dan panjang, masing-masing dengan penanggung jawab serta tanggal.</p>
          </div>
          <div>
            <strong>Pengesahan dan manajemen risiko</strong>
            <p>Isi nama Manager/Kepala Bagian/Kepala Unit, tanggal mulai/selesai, dan lengkapi tanda tangan pada hasil cetak. Tandai kelengkapan serta kebutuhan investigasi lanjut berdasarkan bukti; grading ulang bukan keputusan otomatis AI.</p>
          </div>
          <div>
            <strong>Bantuan AI</strong>
            <p>Saran AI adalah hipotesis untuk membantu diskusi. Periksa konteks yang terisi otomatis, hapus identitas yang tersisa, lalu verifikasi setiap saran dengan kronologi dan bukti sebelum diterapkan.</p>
          </div>
        </div>
      </details>

      <section className="panel no-print">
        <Field label="Pilih laporan risiko Biru/Hijau">
          <select
            required
            value={selectedReportId}
            disabled={reportsLoading}
            onChange={(event) => setSelectedReportId(event.target.value)}
          >
            <option value="">Pilih laporan untuk ditindaklanjuti</option>
            {availableReports.map((incident) => (
              <option key={incident.databaseId} value={incident.databaseId}>
                {incident.id} — {incident.patient} — {incident.incident}
              </option>
            ))}
          </select>
        </Field>
        {error && !selectedIncident && <p className="auth-error form-error" role="alert">{error}</p>}
        {reportsLoading && <p className="investigation-help">Memuat laporan Biru/Hijau unit ini...</p>}
        {!reportsLoading && availableReports.length === 0 && <p className="investigation-help">Belum ada laporan Biru/Hijau yang dapat diinvestigasi.</p>}
      </section>

      {selectedIncident && (
        <form className="form-card no-print investigation-form" onSubmit={handleSubmit}>
          <div className="investigation-form-toolbar">
            <div>
              <strong>{selectedIncident.id}</strong>
              <span>{selectedIncident.incident} · {selectedIncident.patient} · {selectedIncident.grade}</span>
            </div>
            {savedRecord && <span className="saved-badge">Tersimpan</span>}
          </div>

          <section className="ai-assistant-panel">
            <div className="ai-assistant-heading">
              <div>
                <strong>Bantuan AI Groq</strong>
                <span>Saran untuk ditinjau; AI tidak mengisi kronologi, waktu, nama penanggung jawab, atau tanggal.</span>
              </div>
              <span className="ai-assistant-mark">AI</span>
            </div>
            <Field
              label="Pratinjau konteks AI dari laporan terpilih"
              hint={`Terisi otomatis dari laporan; nama pasien/pelapor, No. MR, surel, dan nomor panjang disamarkan. Periksa identitas lain yang mungkin tertulis (${aiContext.length}/4.000 karakter).`}
            >
              <textarea
                rows={4}
                maxLength={4000}
                value={aiContext}
                onChange={(event) => {
                  setAiContext(event.target.value);
                  setAiSuggestion(null);
                }}
                placeholder="Pilih laporan untuk mengisi pratinjau konteks secara otomatis..."
                disabled={Boolean(savedRecord) || aiBusy}
              />
            </Field>
            <label className="ai-consent">
              <input
                type="checkbox"
                checked={aiConsent}
                onChange={(event) => setAiConsent(event.target.checked)}
                disabled={Boolean(savedRecord) || aiBusy}
              />
              <span>Saya telah memeriksa pratinjau dan menghapus identitas yang masih tersisa. Saya menyetujui konteks anonim ini dikirim ke Groq.</span>
            </label>
            <div className="ai-assistant-actions">
              <button
                className="button button-primary"
                type="button"
                onClick={() => void generateAiSuggestions()}
                disabled={aiBusy || Boolean(savedRecord) || !aiConsent || aiContext.trim().length < 20 || aiContext.trim().length > 4000}
              >
                {aiBusy ? "Meminta saran..." : "Buat saran AI"}
              </button>
              <span>Hanya konteks anonim dan band risiko yang dikirim; data laporan dan identitas tidak dikirim.</span>
            </div>
            {aiError && <p className="auth-error form-error" role="alert">{aiError}</p>}
            {aiSuggestion && (
              <div className="ai-suggestion-card" aria-live="polite">
                <strong>Saran awal — verifikasi dengan fakta dan kebijakan rumah sakit</strong>
                {aiSuggestion.problemCategory && <p><b>Kategori:</b> {aiSuggestion.problemCategory}</p>}
                {aiSuggestion.problem && <p><b>Masalah:</b> {aiSuggestion.problem}</p>}
                {aiSuggestion.immediateCause && <p><b>Kemungkinan penyebab langsung:</b> {aiSuggestion.immediateCause}</p>}
                {aiSuggestion.rootCause && <p><b>Hipotesis akar masalah:</b> {aiSuggestion.rootCause}</p>}
                {aiSuggestion.contributorComponent && <p><b>Komponen kontributor:</b> {aiSuggestion.contributorComponent}</p>}
                {aiSuggestion.contributorSubcomponent && <p><b>Subkomponen:</b> {aiSuggestion.contributorSubcomponent}</p>}
                {aiSuggestion.actions.length > 0 && (
                  <div><b>Usulan tindakan</b><ul>{aiSuggestion.actions.map((action, index) => <li key={`ai-action-${index}`}>{action}</li>)}</ul></div>
                )}
                <div className="ai-recommendation-preview">
                  <b>Rekomendasi bertahap</b>
                  {aiSuggestion.recommendations.shortTerm && <p><b>Pendek:</b> {aiSuggestion.recommendations.shortTerm}</p>}
                  {aiSuggestion.recommendations.mediumTerm && <p><b>Menengah:</b> {aiSuggestion.recommendations.mediumTerm}</p>}
                  {aiSuggestion.recommendations.longTerm && <p><b>Panjang:</b> {aiSuggestion.recommendations.longTerm}</p>}
                </div>
                {aiSuggestion.questions.length > 0 && (
                  <div><b>Hal yang perlu diklarifikasi</b><ul>{aiSuggestion.questions.map((question, index) => <li key={`ai-question-${index}`}>{question}</li>)}</ul></div>
                )}
                <button className="button button-secondary" type="button" onClick={applyAiSuggestions} disabled={Boolean(savedRecord)}>
                  Terapkan hanya ke kolom yang masih kosong
                </button>
              </div>
            )}
          </section>

          {loadingRecord ? (
            <div className="empty-state">Memeriksa investigasi sebelumnya...</div>
          ) : (
            <fieldset className="investigation-fields" disabled={Boolean(savedRecord) || saving}>
              <FormSection number="01" title="Tabular timeline" description="Susun kronologi faktual dari laporan terpilih. Satu baris untuk setiap tahap kejadian.">
                <div className="investigation-rows">
                  {timelineEntries.map((entry, index) => (
                    <div className="investigation-row-card" key={`timeline-${index}`}>
                      <strong>Tahap {index + 1}</strong>
                      <div className="form-grid">
                        <Field label="Waktu" hint="Gunakan waktu yang tercatat; jangan memperkirakan."><input type="text" value={entry.time} onChange={(event) => updateTimeline(index, "time", event.target.value)} placeholder="Contoh: 08.30" /></Field>
                        <Field label="Kejadian" hint="Tuliskan apa yang terjadi secara faktual dan berurutan."><textarea rows={2} value={entry.event} onChange={(event) => updateTimeline(index, "event", event.target.value)} /></Field>
                        <Field label="Informasi tambahan" hint="Kondisi, komunikasi, alat, atau prosedur yang relevan."><textarea rows={2} value={entry.additionalInformation} onChange={(event) => updateTimeline(index, "additionalInformation", event.target.value)} /></Field>
                        <Field label="Good Practice" hint="Pengaman atau praktik yang berjalan baik dan membantu mencegah dampak."><textarea rows={2} value={entry.goodPractice} onChange={(event) => updateTimeline(index, "goodPractice", event.target.value)} /></Field>
                        <Field label="Masalah (CMP/SDP)" hint="Kesenjangan antara proses yang seharusnya dan yang terjadi."><textarea rows={2} value={entry.problem} onChange={(event) => updateTimeline(index, "problem", event.target.value)} /></Field>
                      </div>
                    </div>
                  ))}
                </div>
                {timelineEntries.length < 8 && (
                  <button className="button button-secondary no-print" type="button" onClick={() => setTimelineEntries((current) => [...current, emptyTimelineEntry()])}>
                    <Icon name="plus" size={15} /> Tambah tahap
                  </button>
                )}
              </FormSection>

              <FormSection number="02" title="Analisis masalah" description="Telusuri penyebab langsung, akar masalah, dan faktor kontributor.">
                <div className="form-grid">
                  <Field label="Kategori masalah" hint="Pilih CMP atau SDP sesuai definisi resmi dalam pedoman PMKP rumah sakit.">
                    <select required value={problemCategory} onChange={(event) => setProblemCategory(event.target.value === "SDP" ? "SDP" : event.target.value === "CMP" ? "CMP" : "")}>
                      <option value="">Pilih CMP atau SDP</option>
                      <option value="CMP">CMP</option>
                      <option value="SDP">SDP</option>
                    </select>
                  </Field>
                  <Field label="Masalah (CMP/SDP)" className="field-full" hint="Jelaskan masalah proses secara spesifik dan netral; hindari menyimpulkan kesalahan seseorang.">
                    <textarea required rows={3} value={problem} onChange={(event) => setProblem(event.target.value)} />
                  </Field>
                  <Field label="Penyebab langsung (Immediate / Proximate causa)" hint="Faktor atau kejadian yang paling dekat dan langsung mendahului insiden.">
                    <textarea rows={3} value={immediateCause} onChange={(event) => setImmediateCause(event.target.value)} />
                  </Field>
                  <Field label="Penyebab yang melatarbelakangi / akar masalah" hint="Cari kondisi sistem yang memungkinkan masalah terjadi atau berulang, bukan hanya gejala langsung.">
                    <textarea rows={3} value={rootCause} onChange={(event) => setRootCause(event.target.value)} />
                  </Field>
                  <Field label="Faktor kontributor — komponen" hint="Kelompok faktor utama sesuai taksonomi investigasi yang digunakan rumah sakit.">
                    <textarea rows={3} value={contributorComponent} onChange={(event) => setContributorComponent(event.target.value)} />
                  </Field>
                  <Field label="Faktor kontributor — subkomponen" hint="Rincian faktor di dalam komponen yang dipilih.">
                    <textarea rows={3} value={contributorSubcomponent} onChange={(event) => setContributorSubcomponent(event.target.value)} />
                  </Field>
                </div>
              </FormSection>

              <FormSection number="03" title="Tindakan dan rekomendasi" description="Tuliskan tindakan serta rekomendasi jangka pendek, menengah, dan panjang.">
                <div className="investigation-rows">
                  {actions.map((entry, index) => (
                    <div className="investigation-row-card" key={`action-${index}`}>
                      <strong>Tindakan {index + 1}</strong>
                      <div className="form-grid">
                        <Field label="Tindakan yang dilakukan" hint="Catat tindakan yang sudah dilakukan, bukan rencana yang belum terlaksana."><textarea rows={2} value={entry.action} onChange={(event) => updateAction(index, "action", event.target.value)} /></Field>
                        <Field label="Penanggung jawab" hint="Nama/unit yang benar-benar bertanggung jawab atas tindakan tersebut."><input value={entry.owner} onChange={(event) => updateAction(index, "owner", event.target.value)} /></Field>
                        <div className="field"><span className="field-label">Tanggal</span><IndonesianDateInput value={entry.date} onChange={(value) => updateAction(index, "date", value)} /><span className="field-hint">Tanggal tindakan dilakukan.</span></div>
                      </div>
                    </div>
                  ))}
                </div>
                {actions.length < 5 && (
                  <button className="button button-secondary no-print" type="button" onClick={() => setActions((current) => [...current, emptyAction()])}>
                    <Icon name="plus" size={15} /> Tambah tindakan
                  </button>
                )}
                <div className="investigation-rows recommendation-list">
                  {recommendations.map((entry, index) => (
                    <div className="investigation-row-card" key={entry.period}>
                      <strong>{recommendationPeriods[index]?.label}</strong>
                      <div className="form-grid">
                        <Field label="Rekomendasi" hint="Usulkan perbaikan yang spesifik, realistis, dan berorientasi pada sistem."><textarea rows={2} value={entry.recommendation} onChange={(event) => updateRecommendation(index, "recommendation", event.target.value)} /></Field>
                        <Field label="Penanggung jawab" hint="Unit/orang yang akan melaksanakan rekomendasi."><input value={entry.owner} onChange={(event) => updateRecommendation(index, "owner", event.target.value)} /></Field>
                        <div className="field"><span className="field-label">Tanggal</span><IndonesianDateInput value={entry.date} onChange={(value) => updateRecommendation(index, "date", value)} /><span className="field-hint">Target waktu pelaksanaan rekomendasi.</span></div>
                      </div>
                    </div>
                  ))}
                </div>
              </FormSection>

              <FormSection number="04" title="Pengesahan dan manajemen risiko" description="Lengkapi identitas penanggung jawab, status investigasi, dan grading ulang.">
                <div className="form-grid">
                  <Field label="Manager / Kepala Bagian / Kepala Unit">
                    <input required value={managerName} onChange={(event) => setManagerName(event.target.value)} />
                    <span className="field-hint">Nama pejabat yang mengesahkan dan bertanggung jawab atas lembar investigasi.</span>
                  </Field>
                  <div className="field">
                    <span className="field-label">Tanggal mulai investigasi</span>
                    <IndonesianDateInput required value={startDate} onChange={setStartDate} />
                    <span className="field-hint">Tanggal investigasi mulai dilakukan.</span>
                  </div>
                  <div className="field">
                    <span className="field-label">Tanggal selesai investigasi</span>
                    <IndonesianDateInput value={endDate} onChange={setEndDate} />
                    <span className="field-hint">Isi setelah investigasi selesai; tanda tangan dilengkapi pada lembar cetak.</span>
                  </div>
                  <Field label="Investigasi lengkap" hint="Pilih Ya bila analisis dan tindak lanjut awal sudah cukup terdokumentasi.">
                    <select value={investigationComplete} onChange={(event) => setInvestigationComplete(event.target.value)}>
                      <option value="">Belum ditentukan</option><option value="ya">Ya</option><option value="tidak">Tidak</option>
                    </select>
                  </Field>
                  <Field label="Diperlukan investigasi lebih lanjut" hint="Pilih Ya bila masih ada pertanyaan/bukti penting yang perlu ditelusuri.">
                    <select value={needsFurtherInvestigation} onChange={(event) => setNeedsFurtherInvestigation(event.target.value)}>
                      <option value="">Belum ditentukan</option><option value="ya">Ya</option><option value="tidak">Tidak</option>
                    </select>
                  </Field>
                  <Field label="Investigasi setelah grading ulang" hint="Pilih hasil penilaian ulang oleh petugas berwenang; bukan keluaran otomatis AI.">
                    <select value={revisedGrade} onChange={(event) => {
                      const value = event.target.value;
                      setRevisedGrade(value === "HIJAU" || value === "KUNING" || value === "MERAH" ? value : "");
                    }}>
                      <option value="">Belum ditentukan</option><option value="HIJAU">Hijau</option><option value="KUNING">Kuning</option><option value="MERAH">Merah</option>
                    </select>
                  </Field>
                </div>
              </FormSection>
            </fieldset>
          )}

          {error && <p className="auth-error form-error no-print" role="alert">{error}</p>}
          {notice && <p className="investigation-success no-print" role="status">{notice}</p>}
          {!loadingRecord && (
            <div className="form-footer no-print">
              <span><Icon name="shield" size={16} /> {savedRecord ? "Investigasi tersimpan dan tidak dapat diubah." : "Data investigasi ditautkan ke laporan terpilih."}</span>
              <button className="button button-primary" type="submit" disabled={saving || Boolean(savedRecord)}>
                {saving ? "Menyimpan..." : savedRecord ? "Sudah tersimpan" : "Simpan investigasi"}
              </button>
            </div>
          )}
        </form>
      )}

      {selectedIncident && (
        <section id="investigation-print-sheet" className="investigation-print-sheet" aria-label="Lembar cetak investigasi">
          <PrintLetterhead
            title="LEMBAR KERJA INVESTIGASI SEDERHANA"
            subtitle="Untuk Bands Risiko Biru/Hijau RSD Merah Putih Kab Magelang"
          />
          <table className="print-meta-table">
            <tbody>
              <tr><th>ID Laporan</th><td>{selectedIncident.id}</td><th>Unit</th><td>{getUnitDisplayName(unit)}</td></tr>
              <tr><th>Nama Pasien</th><td>{selectedIncident.patient}</td><th>Nomor MR</th><td>{selectedIncident.report.medical_record_number}</td></tr>
              <tr><th>Kejadian</th><td>{selectedIncident.incident}</td><th>Grading Risiko</th><td>{selectedIncident.grade}</td></tr>
              <tr><th>Tanggal Insiden</th><td>{formatPrintDate(selectedIncident.report.incident_date)}</td><th>Waktu</th><td>{selectedIncident.report.incident_time.slice(0, 5)} WIB</td></tr>
            </tbody>
          </table>

          <h2 className="print-section-title">TABULAR TIMELINE</h2>
          <table className="investigation-print-table timeline-print-table">
            <thead><tr><th>Waktu</th><th>Kejadian</th><th>Informasi Tambahan</th><th>Good Practice</th><th>Masalah (CMP/SDP)</th></tr></thead>
            <tbody>{timelineEntries.map((entry, index) => (
              <tr key={`print-timeline-${index}`}><td>{entry.time || "\u00a0"}</td><td>{entry.event || "\u00a0"}</td><td>{entry.additionalInformation || "\u00a0"}</td><td>{entry.goodPractice || "\u00a0"}</td><td>{entry.problem || "\u00a0"}</td></tr>
            ))}</tbody>
          </table>

          <h2 className="print-section-title">Why? — Analisis Masalah</h2>
          <table className="investigation-print-table analysis-print-table">
            <tbody>
              <tr><th>Masalah (CMP/SDP)</th><td>{problemCategory} {problem}</td></tr>
              <tr><th>Penyebab langsung (Immediate / Proximate causa)</th><td>{immediateCause || "\u00a0"}</td></tr>
              <tr><th>Penyebab yang melatarbelakangi / akar masalah</th><td>{rootCause || "\u00a0"}</td></tr>
              <tr><th>Faktor kontributor — Komponen</th><td>{contributorComponent || "\u00a0"}</td></tr>
              <tr><th>Faktor kontributor — Subkomponen</th><td>{contributorSubcomponent || "\u00a0"}</td></tr>
            </tbody>
          </table>

          <h2 className="print-section-title">Rekomendasi</h2>
          <table className="investigation-print-table">
            <thead><tr><th>Jangka</th><th>Rekomendasi</th><th>Penanggung Jawab</th><th>Tanggal</th></tr></thead>
            <tbody>{recommendations.map((entry, index) => (
              <tr key={`print-recommendation-${entry.period}`}><td>{recommendationPeriods[index]?.label}</td><td>{entry.recommendation || "\u00a0"}</td><td>{entry.owner || "\u00a0"}</td><td>{formatPrintDate(entry.date) || "\u00a0"}</td></tr>
            ))}</tbody>
          </table>

          <h2 className="print-section-title">Tindakan yang Dilakukan</h2>
          <table className="investigation-print-table">
            <thead><tr><th>Tindakan</th><th>Penanggung Jawab</th><th>Tanggal</th></tr></thead>
            <tbody>{actions.map((entry, index) => (
              <tr key={`print-action-${index}`}><td>{entry.action || "\u00a0"}</td><td>{entry.owner || "\u00a0"}</td><td>{formatPrintDate(entry.date) || "\u00a0"}</td></tr>
            ))}</tbody>
          </table>

          <table className="investigation-print-table manager-print-table">
            <tbody>
              <tr><th>Manager / Kepala Bagian / Kepala Unit</th><td>{managerName || "\u00a0"}</td><th>Tanggal Mulai</th><td>{formatPrintDate(startDate) || "\u00a0"}</td></tr>
              <tr><th>Tanda Tangan</th><td className="signature-cell">&nbsp;</td><th>Tanggal Selesai</th><td>{formatPrintDate(endDate) || "\u00a0"}</td></tr>
            </tbody>
          </table>

          <h2 className="print-section-title">Manajemen Risiko</h2>
          <table className="investigation-print-table">
            <tbody>
              <tr><th>Investigasi lengkap</th><td>{investigationComplete === "ya" ? "Ya" : investigationComplete === "tidak" ? "Tidak" : "\u00a0"}</td><th>Diperlukan investigasi lebih lanjut</th><td>{needsFurtherInvestigation === "ya" ? "Ya" : needsFurtherInvestigation === "tidak" ? "Tidak" : "\u00a0"}</td></tr>
              <tr><th>Investigasi setelah grading ulang</th><td colSpan={3}>{revisedGrade || "\u00a0"}</td></tr>
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}

function MetricCard({ title, value, note, icon, tone, suffix }: { title: string; value: string; note: string; icon: string; tone: string; suffix?: string }) {
  return <article className="metric-card"><div className={`metric-icon metric-${tone}`}><Icon name={icon} size={19} /></div><div className="metric-title">{title}</div><div className="metric-value">{value}{suffix && <small> {suffix}</small>}</div><div className={`metric-note ${tone === "red" ? "note-up" : ""}`}><span>{tone === "red" ? "↗" : "•"}</span> {note}</div></article>;
}

function GradeLegend({ name, count, percentage, tone }: { name: string; count: string; percentage: string; tone: string }) {
  return <div className="grade-legend-row"><i className={`legend-${tone}`} /><span>{name}</span><strong>{count}</strong><small>{percentage}</small></div>;
}

function FormSection({ number, title, description, children }: { number: string; title: string; description: string; children: ReactNode }) {
  return <section className="form-section"><div className="form-section-heading"><span className="section-number">{number}</span><div><h2>{title}</h2><p>{description}</p></div></div>{children}</section>;
}

function IncidentTable({
  incidents,
  onAction,
  compact = false,
  manage = false,
  editRequestsAvailable = true,
}: {
  incidents: Incident[];
  onAction?: (incident: Incident, mode: "verify" | "request" | "correct") => void;
  compact?: boolean;
  manage?: boolean;
  editRequestsAvailable?: boolean;
}) {
  return (
    <div className={`table-scroll ${compact ? "table-compact" : ""}`}>
      <table className="incident-table">
        <thead><tr><th>ID laporan</th><th>Tanggal</th><th>Pasien / unit</th><th>Ringkasan insiden</th><th>Grading</th><th>Status</th>{manage && <th>Aksi</th>}</tr></thead>
        <tbody>
          {incidents.map((incident) => (
            <tr key={incident.id}>
              <td><strong className="report-id">{incident.id}</strong></td>
              <td className="date-cell">{incident.date}</td>
              <td><strong>{incident.patient}</strong><span className="cell-subtitle">{incident.room}</span></td>
              <td className="incident-summary">{incident.incident}</td>
              <td><GradeBadge grade={incident.grade} /></td>
              <td><span className="status-text"><i className={`status-dot status-${incident.status === "Selesai" ? "green" : incident.status === "Dalam investigasi" ? "blue" : "amber"}`} />{incident.status}</span></td>
              {manage && (
                <td>
                  <div className="report-actions">
                    {incident.editRequestStatus === "approved" ? (
                      <button className="table-action" onClick={() => onAction?.(incident, "correct")}>Perbaiki laporan</button>
                    ) : incident.canVerifyKaru ? (
                      <button className="table-action" onClick={() => onAction?.(incident, "verify")}>Verifikasi Karu</button>
                    ) : incident.receiverSignaturePath ? (
                      <button className="table-action" onClick={() => onAction?.(incident, "verify")}>Lihat verifikasi Karu</button>
                    ) : <span className="locked-label">{incident.status}</span>}
                    {incident.editRequestStatus === "pending" ? (
                      <span className="locked-label">Permohonan menunggu PMKP</span>
                    ) : incident.editRequestStatus === "approved" ? (
                      <span className="locked-label">Perbaikan disetujui PMKP</span>
                    ) : !editRequestsAvailable ? (
                      <span className="locked-label" title="Jalankan migration permohonan perubahan di Supabase terlebih dahulu.">
                        Permohonan belum tersedia
                      </span>
                    ) : (
                      <button className="table-action" onClick={() => onAction?.(incident, "request")}>
                        {incident.editRequestStatus === "rejected" ? "Ajukan ulang perubahan" : "Permohonan perubahan"}
                      </button>
                    )}
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ReviewField({ label, value, wide = false }: { label: string; value: ReactNode; wide?: boolean }) {
  return (
    <div className={`report-review-field${wide ? " report-review-field-wide" : ""}`}>
      <dt>{label}</dt>
      <dd>{value || "—"}</dd>
    </div>
  );
}

function KaruVerificationDialog({
  incident,
  submitting,
  error,
  canvasRef,
  onPrint,
  onClose,
  onSubmit,
}: {
  incident: Incident;
  submitting: boolean;
  error: string;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  onPrint: (incident: Incident) => void;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const report = incident.report;
  const verified = Boolean(incident.receiverSignaturePath);
  const incidentTypeLabels: Record<string, string> = {
    KPC: "Kondisi Potensial Cedera (KPC)",
    KNC: "Kejadian Nyaris Cedera (KNC)",
    KTC: "Kejadian Tidak Cedera (KTC)",
    KTD: "Kejadian Tidak Diharapkan (KTD)",
    Sentinel: "Kejadian Sentinel",
  };
  const impactLabels: Record<string, string> = {
    "1": "Tidak ada cedera",
    "2": "Cedera ringan",
    "3": "Cedera sedang / reversibel",
    "4": "Cedera berat / irreversibel",
    "5": "Kematian",
  };
  const probabilityLabels: Record<string, string> = {
    "1": "Sangat jarang (>5 tahun/kali)",
    "2": "Jarang (>2–5 tahun/kali)",
    "3": "Mungkin (1–2 tahun/kali)",
    "4": "Sering (beberapa kali/tahun)",
    "5": "Sangat sering (tiap minggu/bulan)",
  };

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !submitting) onClose();
    }}>
      <section className="grade-modal report-edit-modal" role="dialog" aria-modal="true" aria-labelledby="karu-verification-title">
        <button className="icon-button modal-close" type="button" aria-label="Tutup" onClick={onClose} disabled={submitting}><Icon name="close" /></button>
        <div className="modal-icon"><Icon name="shield" size={22} /></div>
        <h2 id="karu-verification-title">Verifikasi Karu</h2>
        <p>Tinjau seluruh isi laporan sebelum memverifikasi. Data laporan hanya dapat dibaca di halaman ini.</p>
        <div className="modal-reference"><span>ID laporan · {incident.room}</span><strong>{incident.id}</strong></div>
        <div className="karu-report-review">
          <section className="report-review-section">
            <h3>01. Data Pasien</h3>
            <dl className="report-review-grid">
              <ReviewField label="Nama pasien" value={report.patient_name} />
              <ReviewField label="Nomor rekam medis" value={report.medical_record_number} />
              <ReviewField label="Umur" value={report.patient_age} />
              <ReviewField label="Kelompok umur" value={report.age_group} />
              <ReviewField label="Jenis kelamin" value={report.gender} />
              <ReviewField label="Penanggung biaya" value={report.payer} />
            </dl>
          </section>
          <section className="report-review-section">
            <h3>02. Rincian Kejadian</h3>
            <dl className="report-review-grid">
              <ReviewField label="Tanggal insiden" value={formatPrintDate(report.incident_date)} />
              <ReviewField label="Waktu insiden" value={`${report.incident_time.slice(0, 5)} WIB`} />
              <ReviewField label="Jenis insiden" value={incidentTypeLabels[report.incident_type] ?? report.incident_type} />
              <ReviewField label="Insiden menyangkut" value={report.incident_concerns} />
              <ReviewField label="Terkait pelayanan / pemeriksaan" value={report.related_service} wide />
              <ReviewField label="Ringkasan insiden" value={report.incident_summary} wide />
              <ReviewField label="Kronologi kejadian" value={report.chronology} wide />
              <ReviewField label="Dampak terhadap pasien" value={impactLabels[report.impact] ?? report.impact} />
              <ReviewField label="Probabilitas" value={probabilityLabels[report.probability] ?? report.probability} />
              <ReviewField label="Grading risiko" value={incident.grade} />
              <ReviewField label="Lokasi kejadian" value={report.incident_location} />
              <ReviewField label="Departemen terkait" value={report.responsible_department} wide />
            </dl>
          </section>
          <section className="report-review-section">
            <h3>03. Tindakan dan Pencegahan</h3>
            <dl className="report-review-grid">
              <ReviewField label="Tindakan segera" value={report.immediate_action} wide />
              <ReviewField label="Dilakukan oleh" value={report.action_taken_by} />
              <ReviewField label="Pernah terjadi sebelumnya?" value={report.happened_before ? "Ya" : "Tidak"} />
              <ReviewField label="Tindakan pencegahan sebelumnya" value={report.previous_prevention || "Tidak ada keterangan."} wide />
            </dl>
          </section>
          <section className="report-review-section">
            <h3>04. Identitas Pelapor dan Lampiran</h3>
            <dl className="report-review-grid">
              <ReviewField label="Nama pembuat laporan" value={report.reporter_name} />
              <ReviewField label="Orang pertama yang melapor" value={report.first_reporter} />
              <ReviewField label="Tanggal laporan" value={formatPrintDate(incident.reportedAt)} />
              <ReviewField label="Lampiran" value={incident.attachmentPath?.split("/").pop() ?? "Tidak ada lampiran"} />
            </dl>
          </section>
        </div>
        {verified ? (
          <>
            <div className="verification-complete" role="status">
              <strong>Verifikasi telah ditandatangani</strong>
              <span>{incident.receiverName} · {formatPrintDate(incident.receivedAt)}</span>
            </div>
            {error && <p className="auth-error form-error" role="alert">{error}</p>}
            <div className="modal-actions">
              <button className="button button-secondary" type="button" onClick={onClose} disabled={submitting}>Tutup</button>
              <button className="button button-primary" type="button" onClick={() => onPrint(incident)} disabled={submitting}>Cetak / Simpan PDF</button>
            </div>
          </>
        ) : (
          <form className="edit-report-form" onSubmit={onSubmit}>
            <div className="form-grid">
              <Field label="Nama Karu / penerima"><input required name="receiver_name" defaultValue={incident.receiverName ?? ""} placeholder="Nama Karu / koordinator" /></Field>
              <div className="field"><span className="field-label">Tanggal verifikasi</span><IndonesianDateInput required name="received_at" defaultValue={incident.receivedAt ?? getJakartaDate()} /></div>
              <div className="field field-full">
                <span className="field-label">Tanda tangan / paraf Karu</span>
                <SignaturePad
                  name="receiver_signature_data"
                  helperText="Tanda tangan wajib diisi setelah memeriksa isi laporan."
                  canvasRef={canvasRef}
                />
              </div>
            </div>
            {error && <p className="auth-error form-error" role="alert">{error}</p>}
            <div className="modal-actions">
              <button className="button button-secondary" type="button" onClick={onClose} disabled={submitting}>Batal</button>
              <button className="button button-primary" type="submit" disabled={submitting}>{submitting ? "Menyimpan..." : "Tandatangani & verifikasi"}</button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}

function EditRequestDialog({
  incident,
  submitting,
  error,
  onClose,
  onSubmit,
}: {
  incident: Incident;
  submitting: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !submitting) onClose();
    }}>
      <section className="grade-modal report-edit-modal" role="dialog" aria-modal="true" aria-labelledby="edit-request-title">
        <button className="icon-button modal-close" type="button" aria-label="Tutup" onClick={onClose} disabled={submitting}><Icon name="close" /></button>
        <div className="modal-icon"><Icon name="report" size={22} /></div>
        <h2 id="edit-request-title">Permohonan perubahan</h2>
        <p>PMKP akan meninjau permohonan ini. Laporan tetap terkunci sampai PMKP menyetujuinya.</p>
        <div className="modal-reference"><span>ID laporan · {incident.room}</span><strong>{incident.id}</strong></div>
        <form className="edit-report-form" onSubmit={onSubmit}>
          <fieldset className="edit-request-scope">
            <legend>Bagian yang perlu diperbaiki <span>(pilih minimal satu)</span></legend>
            <label><input type="checkbox" name="requested_fields" value="patient_data" defaultChecked={incident.editRequestStatus === "rejected" && incident.editRequestFields?.includes("patient_data")} /> Data pasien</label>
            <label><input type="checkbox" name="requested_fields" value="incident_details" defaultChecked={incident.editRequestStatus === "rejected" && incident.editRequestFields?.includes("incident_details")} /> Rincian insiden dan tindakan</label>
            <label><input type="checkbox" name="requested_fields" value="reporter_details" defaultChecked={incident.editRequestStatus === "rejected" && incident.editRequestFields?.includes("reporter_details")} /> Identitas pelapor dan tanggal laporan</label>
            <label><input type="checkbox" name="requested_fields" value="attachments" defaultChecked={incident.editRequestStatus === "rejected" && incident.editRequestFields?.includes("attachments")} /> Lampiran</label>
          </fieldset>
          <Field label="Alasan permohonan">
            <textarea required minLength={10} name="reason" rows={4} placeholder="Jelaskan kesalahan dan alasan perubahan." defaultValue={incident.editRequestStatus === "rejected" ? incident.editRequestReason ?? "" : ""} />
          </Field>
          <p className="field-hint">Jangan masukkan informasi pasien yang tidak diperlukan pada alasan permohonan.</p>
          {incident.editRequestStatus === "rejected" && incident.editRequestDecisionNote && (
            <p className="field-hint">Catatan penolakan PMKP: {incident.editRequestDecisionNote}</p>
          )}
          {error && <p className="auth-error form-error" role="alert">{error}</p>}
          <div className="modal-actions">
            <button className="button button-secondary" type="button" onClick={onClose} disabled={submitting}>Batal</button>
            <button className="button button-primary" type="submit" disabled={submitting}>{submitting ? "Mengirim..." : "Kirim ke PMKP"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}

function ReportCorrectionDialog({
  incident,
  unit,
  allowedFields,
  departments,
  departmentOptionsError,
  onAddDepartment,
  submitting,
  error,
  onClose,
  onSubmit,
}: {
  incident: Incident;
  unit: string;
  allowedFields: string[];
  departments: string[];
  departmentOptionsError: string;
  onAddDepartment: (name: string) => Promise<string>;
  submitting: boolean;
  error: string;
  onClose: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const report = incident.report;
  const attachmentName = incident.attachmentPath?.split("/").pop();

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !submitting) onClose();
    }}>
      <section className="grade-modal report-edit-modal" role="dialog" aria-modal="true" aria-labelledby="edit-report-title">
        <button className="icon-button modal-close" type="button" aria-label="Tutup" onClick={onClose} disabled={submitting}><Icon name="close" /></button>
        <div className="modal-icon"><Icon name="report" size={22} /></div>
        <h2 id="edit-report-title">Perbaiki laporan</h2>
        <p>Permohonan perubahan ini telah disetujui PMKP. Setelah disimpan, laporan dikunci kembali dan harus diverifikasi ulang oleh Karu.</p>
        <form className="edit-report-form" onSubmit={onSubmit}>
          <div className="modal-reference"><span>ID laporan</span><strong>{incident.id}</strong></div>
          <FormSection number="01" title="Data pasien" description="Periksa dan koreksi data pasien terkait insiden.">
            <fieldset className="correction-scope-lock" disabled={!allowedFields.includes("patient_data")}>
            <div className="form-grid">
              <Field label="Nama pasien"><input required name="patient_name" defaultValue={report.patient_name} /></Field>
              <Field label="Nomor rekam medis"><input required name="medical_record_number" defaultValue={report.medical_record_number} /></Field>
              <Field label="Ruangan / unit pelapor"><input value={getUnitDisplayName(unit)} readOnly aria-readonly="true" /></Field>
              <PatientAgeFields initialAge={report.patient_age} />
              <Field label="Jenis kelamin"><select required name="gender" defaultValue={report.gender}><option>Laki-laki</option><option>Perempuan</option></select></Field>
              <Field label="Penanggung biaya"><select required name="payer" defaultValue={report.payer}><option>BPJS</option><option>Pribadi</option><option>Asuransi swasta</option><option>Jamkesda</option><option>Perusahaan</option><option>Lainnya</option></select></Field>
            </div>
            </fieldset>
          </FormSection>
          <FormSection number="02" title="Rincian kejadian" description="Koreksi waktu, kronologi, dan klasifikasi insiden.">
            <fieldset className="correction-scope-lock" disabled={!allowedFields.includes("incident_details")}>
            <div className="form-grid">
              <div className="field"><span className="field-label">Tanggal insiden</span><IndonesianDateInput required name="incident_date" defaultValue={report.incident_date} /></div>
              <div className="field"><span className="field-label">Waktu insiden</span><IndonesianTimeInput required name="incident_time" defaultValue={report.incident_time.slice(0, 5)} /></div>
              <Field label="Jenis insiden"><select required name="incident_type" defaultValue={report.incident_type}><option value="KPC">Kondisi Potensial Cedera (KPC)</option><option value="KNC">Kejadian Nyaris Cedera (KNC)</option><option value="KTC">Kejadian Tidak Cedera (KTC)</option><option value="KTD">Kejadian Tidak Diharapkan (KTD)</option><option value="Sentinel">Kejadian Sentinel</option></select></Field>
              <Field label="Insiden menyangkut"><select required name="incident_concerns" defaultValue={report.incident_concerns}><option>Pasien rawat inap</option><option>Pasien rawat jalan</option><option>Pasien IGD</option><option>Lainnya</option></select></Field>
              <Field label="Terkait pelayanan / pemeriksaan" className="field-full"><select required name="related_service" defaultValue={report.related_service}><option>Penyakit Dalam dan Subspesialisasinya</option><option>Anak dan Subspesialisasinya</option><option>Bedah dan Subspesialisasinya</option><option>Obstetri Gynekologi dan Subspesialisasinya</option><option>THT dan Subspesialisasinya</option><option>Mata dan Subspesialisasinya</option><option>Saraf dan Subspesialisasinya</option><option>Anastesi dan Subspesialisasinya</option><option>Kulit & Kelamin dan Subspesialisasinya</option><option>Jantung dan Subspesialisasinya</option><option>Paru dan Subspesialisasinya</option><option>Jiwa dan Subspesialisasinya</option><option>Urologi dan Subspesialisasinya</option><option>Orthopedi dan Subspesialisasinya</option><option>Lain-lain</option></select></Field>
              <Field label="Insiden (ringkasan)" className="field-full"><input required name="incident_summary" defaultValue={report.incident_summary} /></Field>
              <Field label="Kronologi kejadian" className="field-full"><textarea required name="chronology" rows={4} defaultValue={report.chronology} /></Field>
              <Field label="Dampak terhadap pasien"><select required name="impact" defaultValue={report.impact}><option value="5">Kematian</option><option value="4">Cedera berat / irreversibel</option><option value="3">Cedera sedang / reversibel</option><option value="2">Cedera ringan</option><option value="1">Tidak ada cedera</option></select></Field>
              <Field label="Probabilitas"><select required name="probability" defaultValue={report.probability}><option value="1">Sangat jarang (&gt;5 tahun/kali)</option><option value="2">Jarang (&gt;2–5 tahun/kali)</option><option value="3">Mungkin (1–2 tahun/kali)</option><option value="4">Sering (beberapa kali/tahun)</option><option value="5">Sangat sering (tiap minggu/bulan)</option></select></Field>
              <Field label="Lokasi kejadian"><input required name="incident_location" defaultValue={report.incident_location} /></Field>
              <div className="field field-full"><span className="field-label">Departemen terkait</span><ReportDepartmentPicker departments={departments} initialValue={report.responsible_department} optionsError={departmentOptionsError} onAdd={onAddDepartment} /></div>
              <Field label="Tindakan segera" className="field-full"><textarea required name="immediate_action" rows={3} defaultValue={report.immediate_action} /></Field>
              <div className="field field-full"><span className="field-label">Dilakukan oleh</span><ActionTakenByFields initialValue={report.action_taken_by} /></div>
              <Field label="Pernah terjadi sebelumnya?"><select required name="happened_before" defaultValue={report.happened_before ? "Ya" : "Tidak"}><option>Ya</option><option>Tidak</option></select></Field>
              <Field label="Tindakan pencegahan sebelumnya"><input name="previous_prevention" defaultValue={report.previous_prevention} /></Field>
            </div>
            </fieldset>
          </FormSection>
          <FormSection number="03" title="Identitas pelapor & lampiran" description="Identitas unit dan file laporan.">
            <fieldset className="correction-scope-lock" disabled={!allowedFields.includes("reporter_details")}>
            <div className="form-grid">
              <Field label="Nama pelapor"><input required name="reporter_name" defaultValue={report.reporter_name} /></Field>
              <Field label="Orang pertama yang melapor"><select required name="first_reporter" defaultValue={report.first_reporter}><option>Karyawan (dokter / perawat / lainnya)</option><option>Pasien</option><option>Keluarga / pendamping</option><option>Pengunjung</option><option>Lainnya</option></select></Field>
              <div className="field"><span className="field-label">Tanggal melapor</span><IndonesianDateInput required name="reported_at" defaultValue={report.reported_at.slice(0, 10)} /></div>
            </div>
            </fieldset>
            <fieldset className="correction-scope-lock" disabled={!allowedFields.includes("attachments")}>
            <div className="form-grid">
              <Field label="Lampiran saat ini" className="field-full">
                <span className="field-hint">{attachmentName ? `Tersimpan: ${attachmentName}. File lama akan dipertahankan jika tidak memilih pengganti.` : "Belum ada lampiran."}</span>
                <input name="attachment" type="file" accept="image/jpeg,image/png,application/pdf" />
                <span className="field-hint">Pengganti opsional: JPG, PNG, atau PDF; maksimal 10 MB.</span>
              </Field>
            </div>
            </fieldset>
          </FormSection>
          {error && <p className="auth-error form-error" role="alert">{error}</p>}
          <div className="modal-actions">
            <button className="button button-secondary" type="button" onClick={onClose} disabled={submitting}>Batal</button>
            <button className="button button-primary" type="submit" disabled={submitting}>{submitting ? "Menyimpan..." : "Simpan koreksi"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}

function calculateGrade(impactValue: string, probabilityValue: string): Grade {
  const impact = Number(impactValue);
  const probability = Number(probabilityValue);
  const matrix: Record<number, Grade[]> = {
    1: ["BIRU", "BIRU", "HIJAU", "KUNING", "MERAH"],
    2: ["BIRU", "BIRU", "HIJAU", "KUNING", "MERAH"],
    3: ["BIRU", "HIJAU", "KUNING", "MERAH", "MERAH"],
    4: ["HIJAU", "HIJAU", "KUNING", "MERAH", "MERAH"],
    5: ["HIJAU", "HIJAU", "KUNING", "MERAH", "MERAH"],
  };
  return matrix[probability]?.[impact - 1] ?? "BIRU";
}

function reportStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    draft: "Draf",
    submitted: "Terkirim",
    investigating: "Dalam investigasi",
    completed: "Selesai",
    rejected: "Ditolak",
  };
  return labels[status] ?? status;
}

function mapIncidentRecord(row: IncidentReportRecord, editRequest: IncidentEditRequest | null = null): Incident {
  const canVerifyKaru =
    row.status === "submitted" &&
    !row.verified_by &&
    !row.verified_at &&
    !row.receiver_signature_path &&
    editRequest?.status !== "pending" &&
    editRequest?.status !== "approved";
  const report: EditableReport = {
    reported_at: row.reported_at,
    patient_name: row.patient_name,
    medical_record_number: row.medical_record_number,
    patient_age: row.patient_age,
    age_group: row.age_group,
    gender: row.gender,
    payer: row.payer,
    incident_date: row.incident_date,
    incident_time: row.incident_time,
    incident_summary: row.incident_summary,
    chronology: row.chronology,
    incident_type: row.incident_type,
    related_service: row.related_service,
    impact: row.impact,
    probability: row.probability,
    first_reporter: row.first_reporter,
    incident_concerns: row.incident_concerns,
    incident_location: row.incident_location,
    responsible_department: row.responsible_department,
    immediate_action: row.immediate_action,
    action_taken_by: row.action_taken_by,
    happened_before: row.happened_before,
    previous_prevention: row.previous_prevention ?? "",
    reporter_name: row.reporter_name,
  };

  return {
    databaseId: row.id,
    id: row.report_code,
    date: new Date(row.reported_at).toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
    reportedAt: row.reported_at,
    patient: row.patient_name,
    room: row.room,
    incident: row.incident_summary,
    grade: row.final_grade ?? row.initial_grade ?? "BIRU",
    status: reportStatusLabel(row.status),
    canVerifyKaru,
    editRequestId: editRequest?.id ?? null,
    editRequestStatus: editRequest?.status ?? null,
    editRequestReason: editRequest?.reason ?? null,
    editRequestFields: editRequest?.requested_fields ?? null,
    editRequestDecisionNote: editRequest?.decision_note ?? null,
    attachmentPath: row.attachment_path,
    reporterSignaturePath: row.reporter_signature_path,
    receiverName: row.receiver_name,
    receiverSignaturePath: row.receiver_signature_path,
    receivedAt: row.received_at,
    report,
  };
}

function percentage(value: number, total: number): string {
  return total ? `${Math.round((value / total) * 100)}%` : "0%";
}

function getGradeRing(counts: Record<Grade, number>, total: number): string {
  if (!total) return "#edf0f2";

  const colors: Record<Grade, string> = {
    MERAH: "#9b303a",
    KUNING: "#db9a31",
    HIJAU: "#3b9c74",
    BIRU: "#6295c7",
  };
  let current = 0;
  const stops = (Object.keys(colors) as Grade[]).map((grade) => {
    const start = current;
    current += (counts[grade] / total) * 100;
    return `${colors[grade]} ${start}% ${current}%`;
  });
  return `conic-gradient(${stops.join(", ")})`;
}

function getMonthlyReportCounts(incidents: Incident[]) {
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - (5 - index));
    return {
      key: `${date.getFullYear()}-${date.getMonth()}`,
      month: date.toLocaleDateString("id-ID", { month: "short" }),
      count: 0,
    };
  });
  const counts = new Map(months.map((month) => [month.key, month]));

  incidents.forEach((incident) => {
    const date = new Date(incident.reportedAt);
    if (Number.isNaN(date.getTime())) return;
    const key = `${date.getFullYear()}-${date.getMonth()}`;
    const month = counts.get(key);
    if (month) month.count += 1;
  });

  return months;
}
