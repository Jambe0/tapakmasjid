import { NextResponse } from "next/server";
import { getAuthenticatedAccount } from "@/lib/auth/session";
import { authorizeAction, FORBIDDEN_TAJASSUS_KEYS } from "@/lib/sharia/policyEngine";
import { getRepository } from "@/lib/db/repository";
import type { SovereigntyAccessReport } from "@/types/amanah";

export async function GET() {
  const account = await getAuthenticatedAccount();
  if (!account) {
    return NextResponse.json(
      { error: "Silakan masuk untuk meninjau Dasbor Kedaulatan Data Anda." },
      { status: 401 }
    );
  }

  const decision = authorizeAction(account.role, "sovereignty:access");
  if (!decision.allowed) {
    return NextResponse.json({ error: decision.reason }, { status: 403 });
  }

  const repo = getRepository();
  const [vaultRecords, personalAudit] = await Promise.all([
    repo.listVaultRecordsByOwner(account.id),
    repo.listAuditLogs({ actorPseudonym: account.pseudonym, limit: 25 }),
  ]);

  const report: SovereigntyAccessReport = {
    storage_mode: repo.mode,
    account,
    data_classification: {
      pii_collected: [
        "pseudonym (nama samaran pilihan pengguna)",
        "role (peran akses minimal)",
        "password_hash (scrypt tersalt; kata sandi mentah tidak pernah disimpan)",
        "retention_days (durasi simpan sesuai pilihan pengguna)",
      ],
      forbidden_fields_not_collected: Array.from(FORBIDDEN_TAJASSUS_KEYS).slice(0, 14),
      vault_encryption: "PBKDF2-SHA256 (210.000 iterasi) + AES-256-GCM (zero-knowledge sisi klien)",
      sharia_foundation: "QS. An-Nisa [4]: 58 (Amanah) & QS. Al-Hujurat [49]: 12 (Anti-Tajassus)",
    },
    vault_summary: {
      record_count: vaultRecords.length,
      zero_knowledge_guarantee: true,
      records_metadata: vaultRecords.map((item) => ({
        id: item.id,
        category: item.category,
        algorithm: item.algorithm,
        kdf: item.kdf,
        kdf_iterations: item.kdf_iterations,
        ciphertext_bytes: Buffer.from(item.ciphertext_b64, "base64").length,
        payload_sha256: item.payload_sha256,
        created_at: item.created_at,
      })),
    },
    recent_personal_audit: personalAudit,
  };

  return NextResponse.json(report);
}
