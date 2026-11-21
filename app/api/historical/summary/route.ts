import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function jsonError(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET(request: Request) {
  const authorization = request.headers.get("authorization");
  const accessToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  if (!accessToken) {
    return jsonError("Sesi login diperlukan untuk melihat ringkasan.", 401);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) {
    return jsonError("Konfigurasi Supabase server belum tersedia.", 503);
  }

  const userClient = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
  const { data: userData, error: authError } = await userClient.auth.getUser(accessToken);
  if (authError || !userData.user) {
    return jsonError("Sesi login tidak valid. Silakan login kembali.", 401);
  }

  const { data: profile, error: profileError } = await userClient
    .from("user_profiles")
    .select("role")
    .eq("id", userData.user.id)
    .single();
  if (profileError || !profile || (profile.role !== "pelapor" && profile.role !== "pmkp")) {
    return jsonError("Akun ini tidak memiliki akses ke ringkasan historis.", 403);
  }

  const { data: summary, error: summaryError } = await userClient.rpc(
    "get_historical_ikp_summary",
  );
  if (summaryError) {
    return jsonError(
      summaryError.code === "PGRST202" || summaryError.code === "42883"
        ? "Arsip historis belum disiapkan. Migration arsip perlu dijalankan terlebih dahulu."
        : "Ringkasan arsip historis gagal dimuat.",
      summaryError.code === "PGRST202" || summaryError.code === "42883" ? 503 : 500,
    );
  }

  if (typeof summary !== "object" || summary === null || Array.isArray(summary)) {
    return jsonError("Format ringkasan arsip historis tidak valid.", 500);
  }

  return NextResponse.json(
    { summary },
    { headers: { "Cache-Control": "no-store" } },
  );
}
