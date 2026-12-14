import { NextResponse } from "next/server";
import { getAuthenticatedAccount } from "@/lib/auth/session";
import { authorizeAction } from "@/lib/sharia/policyEngine";
import { getRepository } from "@/lib/db/repository";
import { sha256Hex } from "@/lib/crypto/serverSecurity";

export async function GET() {
  const account = await getAuthenticatedAccount();
  if (!account) {
    return NextResponse.json(
      { error: "Silakan masuk untuk mengekspor salinan data Anda." },
      { status: 401 }
    );
  }

  const decision = authorizeAction(account.role, "sovereignty:export");
  if (!decision.allowed) {
    return NextResponse.json({ error: decision.reason }, { status: 403 });
  }

  const repo = getRepository();
  const [vaultRecords, personalAudit] = await Promise.all([
    repo.listVaultRecordsByOwner(account.id),
    repo.listAuditLogs({ actorPseudonym: account.pseudonym, limit: 100 }),
  ]);

  const exportedAt = new Date().toISOString();
  const payloadCore = {
    schema: "tapakmasjid-sovereignty-export-v1",
    exported_at: exportedAt,
    storage_mode: repo.mode,
    sharia_basis: "QS. An-Nisa [4]: 58 (Hak Portabilitas & Kedaulatan Data)",
    account,
    e2ee_vault_records: vaultRecords,
    personal_audit_trail: personalAudit,
  };

  const bundleSha256 = sha256Hex(JSON.stringify(payloadCore));
  const fullBundle = {
    ...payloadCore,
    integrity: {
      algorithm: "SHA-256",
      bundle_sha256: bundleSha256,
    },
  };

  await repo.appendAuditLog({
    actor_pseudonym: account.pseudonym,
    actor_role: account.role,
    action: "sovereignty:export_portable_json",
    resource: `amanah_accounts:${account.id}`,
    decision: "ALLOW",
    sharia_basis: "QS. An-Nisa [4]: 58 (Hak Ekspor Portabel)",
    metadata: {
      vault_records_exported: vaultRecords.length,
      bundle_sha256: bundleSha256,
    },
  });

  const filename = `tapakmasjid-ekspor-${account.pseudonym}-${exportedAt.slice(0, 10)}.json`;
  return new NextResponse(JSON.stringify(fullBundle, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
