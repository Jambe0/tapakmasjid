import { NextResponse } from "next/server";
import { getAuthenticatedAccount } from "@/lib/auth/session";
import { authorizeAction } from "@/lib/sharia/policyEngine";
import { getRepository } from "@/lib/db/repository";

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const account = await getAuthenticatedAccount();
  if (!account) {
    return NextResponse.json({ error: "Silakan masuk terlebih dahulu." }, { status: 401 });
  }

  const decision = authorizeAction(account.role, "vault:delete_own");
  if (!decision.allowed) {
    return NextResponse.json({ error: decision.reason }, { status: 403 });
  }

  const { id } = await context.params;
  const repo = getRepository();
  const deleted = await repo.deleteVaultRecord(id, account.id);
  if (!deleted) {
    return NextResponse.json(
      { error: "Catatan brankas tidak ditemukan atau bukan milik akun ini." },
      { status: 404 }
    );
  }

  await repo.appendAuditLog({
    actor_pseudonym: account.pseudonym,
    actor_role: account.role,
    action: "vault:delete_ciphertext",
    resource: `e2ee_vault_records:${id}`,
    decision: "ERASE",
    sharia_basis: "QS. An-Nisa [4]: 58 (Hak Penghapusan Data Pribadi)",
    metadata: {},
  });

  return NextResponse.json({ deleted: true, id });
}
