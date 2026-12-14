import { NextResponse } from "next/server";
import { z } from "zod";
import { parseAndGuardJson } from "@/lib/http/apiHelpers";
import { verifyPassword } from "@/lib/crypto/serverSecurity";
import { getRepository, toPublicAccount } from "@/lib/db/repository";
import { attachSessionCookie } from "@/lib/auth/session";

const loginSchema = z.object({
  pseudonym: z.string().trim().min(3, "Masukkan nama samaran Anda."),
  password: z.string().min(1, "Masukkan kata sandi Anda."),
});

export async function POST(request: Request) {
  const guarded = await parseAndGuardJson(request, {
    action: "auth:login",
    resource: "amanah_accounts",
  });
  if (!guarded.ok) {
    return guarded.response;
  }

  const parsed = loginSchema.safeParse(guarded.body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Kredensial tidak lengkap." },
      { status: 400 }
    );
  }

  try {
    const repo = getRepository();
    const account = await repo.findAccountByPseudonym(parsed.data.pseudonym);

    if (!account || !verifyPassword(parsed.data.password, account.password_hash)) {
      await repo.appendAuditLog({
        actor_pseudonym: parsed.data.pseudonym.slice(0, 32),
        actor_role: "unknown",
        action: "auth:login_failed",
        resource: "amanah_accounts",
        decision: "DENY",
        sharia_basis: "QS. An-Nisa [4]: 58 (Perlindungan Akses Akun)",
        metadata: { reason: "invalid_credentials" },
      });

      return NextResponse.json(
        { error: "Nama samaran atau kata sandi tidak cocok." },
        { status: 401 }
      );
    }

    await repo.appendAuditLog({
      actor_pseudonym: account.pseudonym,
      actor_role: account.role,
      action: "auth:login",
      resource: "amanah_accounts",
      decision: "ALLOW",
      sharia_basis: "QS. An-Nisa [4]: 58 (Otentikasi Berbasis Pseudonim)",
      metadata: { role: account.role },
    });

    const publicAccount = toPublicAccount(account);
    const response = NextResponse.json({
      account: publicAccount,
      storage_mode: repo.mode,
    });
    return attachSessionCookie(response, publicAccount);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Proses masuk gagal.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
