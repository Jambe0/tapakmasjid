import { NextResponse } from "next/server";
import { z } from "zod";
import { parseAndGuardJson } from "@/lib/http/apiHelpers";
import { hashPassword, isPrivilegedRole } from "@/lib/crypto/serverSecurity";
import { getRepository, toPublicAccount } from "@/lib/db/repository";
import { attachSessionCookie } from "@/lib/auth/session";

const registerSchema = z.object({
  pseudonym: z
    .string()
    .trim()
    .min(3, "Nama panggilan minimal 3 karakter.")
    .max(32, "Nama panggilan maksimal 32 karakter.")
    .regex(
      /^[a-zA-Z0-9_.-]+$/,
      "Nama panggilan hanya boleh berisi huruf, angka, titik, garis bawah, atau tanda hubung."
    ),
  password: z
    .string()
    .min(8, "Kata sandi minimal 8 karakter.")
    .max(128, "Kata sandi maksimal 128 karakter."),
  role: z.enum(["jamaah", "takmir", "bendahara", "auditor_syariah"]).default("jamaah"),
  retention_days: z.number().int().min(30).max(1825).optional(),
  consent_accepted: z.literal(true, {
    errorMap: () => ({ message: "Persetujuan prinsip minimisasi data wajib dicentang." }),
  }),
});

export async function POST(request: Request) {
  const guarded = await parseAndGuardJson(request, {
    action: "auth:register",
    resource: "amanah_accounts",
    inspectStringsForNik: true,
  });

  if (!guarded.ok) {
    return guarded.response;
  }

  const parsed = registerSchema.safeParse(guarded.body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Data pendaftaran tidak valid." },
      { status: 400 }
    );
  }

  try {
    const repo = getRepository();

    // Public signup is limited to jamaah; takmir assigns steward roles
    if (isPrivilegedRole(parsed.data.role)) {
      await repo.appendAuditLog({
        actor_pseudonym: parsed.data.pseudonym,
        actor_role: "guest",
        action: "auth:register_privileged_denied",
        resource: "amanah_accounts",
        decision: "DENY",
        sharia_basis: "QS. An-Nisa [4]: 58 (Amanah & Pembagian Wewenang Pengurus)",
        metadata: {
          requested_role: parsed.data.role,
          reason: "public_signup_jamaah_only",
        },
      });

      return NextResponse.json(
        {
          error:
            "Pendaftaran publik hanya untuk Jamaah. Penetapan peran pengurus dilakukan oleh Takmir masjid.",
          code: "SELF_PRIVILEGE_ESCALATION_DENIED",
        },
        { status: 403 }
      );
    }

    const account = await repo.createAccount({
      pseudonym: parsed.data.pseudonym,
      role: "jamaah",
      password_hash: hashPassword(parsed.data.password),
      retention_days: parsed.data.retention_days ?? 365,
    });

    await repo.appendAuditLog({
      actor_pseudonym: account.pseudonym,
      actor_role: account.role,
      action: "auth:register_pseudonymous",
      resource: "amanah_accounts",
      decision: "ALLOW",
      sharia_basis: "QS. An-Nisa [4]: 58 (Amanah & Minimisasi Data)",
      metadata: {
        consent_version: account.consent_version,
        retention_days: account.retention_days,
        pii_collected: "pseudonym_only",
      },
    });

    const publicAccount = toPublicAccount(account);
    const response = NextResponse.json(
      { account: publicAccount, storage_mode: repo.mode },
      { status: 201 }
    );
    return attachSessionCookie(response, publicAccount);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Pendaftaran gagal.";
    const status = message.includes("sudah digunakan") ? 409 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
