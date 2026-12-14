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

  const repo = getRepository();
  const decision = authorizeAction(account.role, "events:delete");
  if (!decision.allowed) {
    await repo.appendAuditLog({
      actor_pseudonym: account.pseudonym,
      actor_role: account.role,
      action: "events:delete",
      resource: "mosque_events",
      decision: "DENY",
      sharia_basis: decision.sharia_basis,
      metadata: { reason: "rbac_least_privilege" },
    });
    return NextResponse.json(
      { error: decision.reason, sharia_basis: decision.sharia_basis },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const deleted = await repo.deleteEvent(id);
  if (!deleted) {
    return NextResponse.json({ error: "Agenda tidak ditemukan." }, { status: 404 });
  }

  await repo.appendAuditLog({
    actor_pseudonym: account.pseudonym,
    actor_role: account.role,
    action: "events:delete",
    resource: `mosque_events:${id}`,
    decision: "ALLOW",
    sharia_basis: decision.sharia_basis,
    metadata: {},
  });

  return NextResponse.json({ deleted: true, id });
}
