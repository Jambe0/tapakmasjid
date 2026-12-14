import { NextResponse } from "next/server";
import { getRepository } from "@/lib/db/repository";

export async function GET() {
  const repo = getRepository();
  return NextResponse.json({
    app: "TapakMasjid",
    status: "operational",
    storage_mode: repo.mode,
    mosque_name: process.env.NEXT_PUBLIC_MOSQUE_NAME || "Masjid Darussalam Bandung",
    default_city: process.env.NEXT_PUBLIC_MOSQUE_CITY || "Bandung",
    privacy_guarantees: {
      anti_tajassus_guard: true,
      client_e2ee_algorithm: "AES-256-GCM",
      client_e2ee_kdf: "PBKDF2-SHA256 (210000 iterations)",
      gps_permission_requested: false,
      third_party_trackers: false,
    },
    timestamp: new Date().toISOString(),
  });
}
