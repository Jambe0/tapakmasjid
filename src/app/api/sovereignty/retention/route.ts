import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedAccount } from "@/lib/auth/session";
import { parseAndGuardJson } from "@/lib/http/apiHelpers";
import { getRepository, toPublicAccount } from "@/lib/db/repository";

const retentionSchema = z.object({
  retention_days: z.number().int().min(30, "Retensi minimal 30 hari.").max(1825, "Retensi maksimal 1825 hari."),
});

export async function PATCH(request: Request) {
  const account = await getAuthenticatedAccount();
  if (!account) {
    return NextResponse.json({ error: "Silakan masuk terlebih dahulu." }, { status: 401 });
  }

  const guarded = await parseAndGuardJson(request, {
    action: "sovereignty:update_retention",
    resource: "amanah_accounts",
    actor: account,
  });
  if (!guarded.ok) {
    return guarded.response;
  }

  const parsed = retentionSchema.safeParse(guarded.body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Durasi retensi tidak valid." },
      { status: 400 }
    );
  }

  const repo = getRepository();
  const updated = await repo.updateRetentionDays(account.id, parsed.data.retention_days);
  if (!updated) {
    return NextResponse.json({ error: "Akun tidak ditemukan." }, { status: 404 });
  }

  await repo.appendAuditLog({
    actor_pseudonym: account.pseudonym,
    actor_role: account.role,
    action: "sovereignty:update_retention",
    resource: `amanah_accounts:${account.id}`,
    decision: "ALLOW",
    sharia_basis: "QS. An-Nisa [4]: 58 (Kontrol Retensi Pemilik Data)",
    metadata: { retention_days: parsed.data.retention_days },
  });

  return NextResponse.json({ account: toPublicAccount(updated) });
}
