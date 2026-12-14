import { NextResponse } from "next/server";
import { getAuthenticatedAccount } from "@/lib/auth/session";
import { parseAndGuardJson } from "@/lib/http/apiHelpers";

export async function POST(request: Request) {
  const account = await getAuthenticatedAccount();
  const guarded = await parseAndGuardJson(request, {
    action: "privacy:tajassus_probe",
    resource: "anti_tajassus_guard",
    actor: account,
    inspectStringsForNik: true,
  });

  if (!guarded.ok) {
    return guarded.response;
  }

  return NextResponse.json({
    passed: true,
    sharia_basis: "QS. Al-Hujurat [49]: 12 (Patuh Anti-Tajassus)",
    message:
      "Payload yang Anda uji bebas dari atribut pelacakan (NIK, GPS, IMEI, MAC, alamat rumah, fingerprint) dan diizinkan masuk.",
  });
}
