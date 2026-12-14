import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedAccount } from "@/lib/auth/session";
import { parseAndGuardJson } from "@/lib/http/apiHelpers";
import { authorizeAction } from "@/lib/sharia/policyEngine";
import { getRepository, toPublicAccount } from "@/lib/db/repository";

const updateRoleSchema = z.object({
  account_id: z.string().trim().min(1, "Akun tujuan wajib dipilih."),
  role: z.enum(["jamaah", "takmir", "bendahara", "auditor_syariah"]),
});

export async function GET() {
  const account = await getAuthenticatedAccount();
  if (!account) {
    return NextResponse.json({ error: "Silakan masuk terlebih dahulu." }, { status: 401 });
  }

  const repo = getRepository();
  const decision = authorizeAction(account.role, "stewards:manage_roles");
  if (!decision.allowed) {
    await repo.appendAuditLog({
      actor_pseudonym: account.pseudonym,
      actor_role: account.role,
      action: "stewards:manage_roles",
      resource: "amanah_accounts",
      decision: "DENY",
      sharia_basis: decision.sharia_basis,
      metadata: { reason: "rbac_least_privilege", operation: "list_accounts" },
    });
    return NextResponse.json(
      { error: "Hanya Takmir masjid yang dapat melihat dan mengatur peran pengurus." },
      { status: 403 }
    );
  }

  try {
    const accounts = await repo.listAccountsPublic();
    return NextResponse.json({ accounts });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memuat daftar akun.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const account = await getAuthenticatedAccount();
  if (!account) {
    return NextResponse.json({ error: "Silakan masuk terlebih dahulu." }, { status: 401 });
  }

  const repo = getRepository();
  const decision = authorizeAction(account.role, "stewards:manage_roles");
  if (!decision.allowed) {
    await repo.appendAuditLog({
      actor_pseudonym: account.pseudonym,
      actor_role: account.role,
      action: "stewards:manage_roles",
      resource: "amanah_accounts",
      decision: "DENY",
      sharia_basis: decision.sharia_basis,
      metadata: { reason: "rbac_least_privilege", operation: "assign_role" },
    });
    return NextResponse.json(
      { error: "Hanya Takmir masjid yang berwenang menetapkan peran pengurus." },
      { status: 403 }
    );
  }

  const guarded = await parseAndGuardJson(request, {
    action: "stewards:manage_roles",
    resource: "amanah_accounts",
    actor: account,
    inspectStringsForNik: true,
  });
  if (!guarded.ok) {
    return guarded.response;
  }

  const parsed = updateRoleSchema.safeParse(guarded.body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Data perubahan peran tidak valid." },
      { status: 400 }
    );
  }

  try {
    const target = await repo.findAccountById(parsed.data.account_id);
    if (!target) {
      return NextResponse.json({ error: "Akun tidak ditemukan." }, { status: 404 });
    }

    if (target.id === account.id && parsed.data.role !== "takmir") {
      return NextResponse.json(
        {
          error:
            "Anda tidak dapat menurunkan peran akun Anda sendiri agar masjid tetap memiliki Takmir aktif.",
        },
        { status: 400 }
      );
    }

    if (target.role === parsed.data.role) {
      return NextResponse.json({ account: toPublicAccount(target) });
    }

    const updated = await repo.updateAccountRole(target.id, parsed.data.role);
    if (!updated) {
      return NextResponse.json({ error: "Gagal memperbarui peran akun." }, { status: 500 });
    }

    await repo.appendAuditLog({
      actor_pseudonym: account.pseudonym,
      actor_role: account.role,
      action: "stewards:assign_role",
      resource: `amanah_accounts:${target.id}`,
      decision: "ALLOW",
      sharia_basis: "QS. An-Nisa [4]: 58 (Amanah Penetapan Pengurus Masjid)",
      metadata: {
        target_pseudonym: target.pseudonym,
        previous_role: target.role,
        new_role: parsed.data.role,
      },
    });

    return NextResponse.json({ account: toPublicAccount(updated) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal mengubah peran akun.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
