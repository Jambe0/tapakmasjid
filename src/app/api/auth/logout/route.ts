import { NextResponse } from "next/server";
import { clearSessionCookie, getAuthenticatedAccount } from "@/lib/auth/session";
import { getRepository } from "@/lib/db/repository";

export async function POST() {
  const account = await getAuthenticatedAccount();
  if (account) {
    const repo = getRepository();
    await repo.appendAuditLog({
      actor_pseudonym: account.pseudonym,
      actor_role: account.role,
      action: "auth:logout",
      resource: "session",
      decision: "ALLOW",
      sharia_basis: "QS. An-Nisa [4]: 58 (Pengakhiran Sesi Aman)",
      metadata: {},
    });
  }

  const response = NextResponse.json({ ok: true });
  return clearSessionCookie(response);
}
