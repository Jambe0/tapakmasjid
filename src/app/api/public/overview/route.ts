import { NextResponse } from "next/server";
import { getRepository } from "@/lib/db/repository";
import { calculateLocalPrayerTimes, PRESET_CITIES } from "@/lib/mosque/prayerTimes";
import { getRbacMatrixRows, ROLE_DESCRIPTIONS, SHARIA_REFERENCES } from "@/lib/sharia/policyEngine";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const cityParam = searchParams.get("city") || "bandung";
    const repo = getRepository();

    const [events, treasuryEntries, treasurySummary] = await Promise.all([
      repo.listEvents(),
      repo.listTreasuryEntries(),
      repo.getTreasurySummary(),
    ]);

    const prayerTimes = calculateLocalPrayerTimes(cityParam);

    return NextResponse.json({
      mosque_name: process.env.NEXT_PUBLIC_MOSQUE_NAME || "Masjid Darussalam Bandung",
      storage_mode: repo.mode,
      prayer_times: prayerTimes,
      cities: PRESET_CITIES.map((c) => ({
        id: c.id,
        city: c.city,
        province: c.province,
      })),
      events,
      treasury_summary: treasurySummary,
      treasury_entries: treasuryEntries,
      sharia_references: SHARIA_REFERENCES,
      rbac_matrix: getRbacMatrixRows(),
      role_descriptions: ROLE_DESCRIPTIONS,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memuat data publik masjid.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
