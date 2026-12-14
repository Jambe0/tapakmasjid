import { NextResponse } from "next/server";
import { z } from "zod";
import { clearSessionCookie, getAuthenticatedAccount } from "@/lib/auth/session";
import { parseAndGuardJson } from "@/lib/http/apiHelpers";
import { authorizeAction } from "@/lib/sharia/policyEngine";
import { verifyPassword } from "@/lib/crypto/serverSecurity";
import { getRepository } from "@/lib/db/repository";

const eraseSchema = z.object({
  password: z.string().min(1, "Masukkan kata sandi Anda untuk mengonfirmasi penghapusan permanen."),
  confirmation_phrase: z.literal("HAPUS AMANAH SAYA", {
    errorMap: () => ({
      message: 'Ketik tepat "HAPUS AMANAH SAYA" untuk mengonfirmasi penghapusan permanen.',
    }),
  }),
});

export async function POST(request: Request) {
  const accountPublic = await getAuthenticatedAccount();
  if (!accountPublic) {
    return NextResponse.json({ error: "Silakan masuk terlebih dahulu." }, { status: 401 });
  }

  const decision = authorizeAction(accountPublic.role, "sovereignty:erase");
  if (!decision.allowed) {
    return NextResponse.json({ error: decision.reason }, { status: 403 });
  }

  const guarded = await parseAndGuardJson(request, {
    action: "sovereignty:erase",
    resource: "amanah_accounts",
    actor: accountPublic,
  });
  if (!guarded.ok) {
    return guarded.response;
  }

  const parsed = eraseSchema.safeParse(guarded.body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Konfirmasi penghapusan tidak lengkap." },
      { status: 400 }
    );
  }

  const repo = getRepository();
  const fullAccount = await repo.findAccountById(accountPublic.id);
  if (!fullAccount || !verifyPassword(parsed.data.password, fullAccount.password_hash)) {
    return NextResponse.json(
      { error: "Kata sandi konfirmasi tidak cocok. Penghapusan dibatalkan." },
      { status: 401 }
    );
  }

  const { deletedVaultRecords } = await repo.eraseAccountAndVault(fullAccount.id);

  // Redact pseudonym so the hash chain remains intact without retaining user identity
  await repo.appendAuditLog({
    actor_pseudonym: "REDACTED_ERASED_USER",
    actor_role: fullAccount.role,
    action: "sovereignty:right_to_erasure",
    resource: "amanah_accounts:erased",
    decision: "ERASE",
    sharia_basis: "QS. An-Nisa [4]: 58 & Hifz al-Irdh (Hak Hapus Permanen & Cryptographic Shredding)",
    metadata: {
      deleted_vault_records: deletedVaultRecords,
      preserved_public_treasury_aggregates: true,
    },
  });

  const response = NextResponse.json({
    erased: true,
    deleted_vault_records: deletedVaultRecords,
    message:
      "Akun dan seluruh ciphertext brankas E2EE Anda telah dihapus permanen. Rekap kas publik agregat dan keutuhan rantai hash audit tetap terjaga tanpa menyimpan identitas Anda.",
  });
  return clearSessionCookie(response);
}
