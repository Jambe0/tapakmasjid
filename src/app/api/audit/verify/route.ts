import { NextResponse } from "next/server";
import { getRepository } from "@/lib/db/repository";
import { verifyAuditChain } from "@/lib/crypto/serverSecurity";

export async function GET() {
  try {
    const repo = getRepository();
    const allLogs = await repo.listAuditLogs({ limit: 2000 });
    const verification = verifyAuditChain(allLogs);
    return NextResponse.json({
      storage_mode: repo.mode,
      verification,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Verifikasi rantai audit gagal.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
