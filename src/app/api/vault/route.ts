import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedAccount } from "@/lib/auth/session";
import { parseAndGuardJson } from "@/lib/http/apiHelpers";
import { authorizeAction } from "@/lib/sharia/policyEngine";
import { getRepository } from "@/lib/db/repository";

const createVaultSchema = z
  .object({
    category: z.enum([
      "konsultasi_syariah",
      "catatan_infaq_pribadi",
      "amanah_keluarga",
      "pengingat_ibadah",
    ]),
    algorithm: z.literal("AES-256-GCM"),
    kdf: z.literal("PBKDF2-SHA256"),
    kdf_iterations: z.number().int().min(100_000).max(1_000_000),
    salt_b64: z.string().min(16).max(128),
    iv_b64: z.string().min(12).max(64),
    ciphertext_b64: z.string().min(16).max(200_000),
    payload_sha256: z.string().regex(/^[a-f0-9]{64}$/i, "Digest SHA-256 ciphertext tidak valid."),
  })
  .strict("Server menolak bidang plaintext atau atribut tambahan pada brankas E2EE.");

export async function GET() {
  const account = await getAuthenticatedAccount();
  if (!account) {
    return NextResponse.json({ error: "Silakan masuk untuk mengakses brankas E2EE Anda." }, { status: 401 });
  }

  const decision = authorizeAction(account.role, "vault:read_own");
  if (!decision.allowed) {
    return NextResponse.json({ error: decision.reason }, { status: 403 });
  }

  const repo = getRepository();
  const records = await repo.listVaultRecordsByOwner(account.id);
  return NextResponse.json({
    owner_pseudonym: account.pseudonym,
    zero_knowledge_notice:
      "Server hanya menyimpan ciphertext AES-256-GCM, salt, dan IV. Dekripsi hanya terjadi lokal di peramban Anda.",
    records,
  });
}

export async function POST(request: Request) {
  const account = await getAuthenticatedAccount();
  if (!account) {
    return NextResponse.json({ error: "Silakan masuk untuk menyimpan catatan terenkripsi." }, { status: 401 });
  }

  const repo = getRepository();
  const decision = authorizeAction(account.role, "vault:write_own");
  if (!decision.allowed) {
    return NextResponse.json({ error: decision.reason }, { status: 403 });
  }

  const guarded = await parseAndGuardJson(request, {
    action: "vault:write_own",
    resource: "e2ee_vault_records",
    actor: account,
  });
  if (!guarded.ok) {
    return guarded.response;
  }

  const parsed = createVaultSchema.safeParse(guarded.body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ||
          "Amplop ciphertext E2EE tidak memenuhi standar keamanan (AES-256-GCM / PBKDF2).",
      },
      { status: 400 }
    );
  }

  try {
    const record = await repo.createVaultRecord({
      owner_id: account.id,
      ...parsed.data,
    });

    await repo.appendAuditLog({
      actor_pseudonym: account.pseudonym,
      actor_role: account.role,
      action: "vault:store_ciphertext",
      resource: `e2ee_vault_records:${record.id}`,
      decision: "ALLOW",
      sharia_basis: "HR. Muslim no. 2564 & Hifz al-Irdh (Enkripsi End-to-End Zero-Knowledge)",
      metadata: {
        category: record.category,
        algorithm: record.algorithm,
        kdf_iterations: record.kdf_iterations,
        ciphertext_length: record.ciphertext_b64.length,
      },
    });

    return NextResponse.json({ record }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal menyimpan brankas terenkripsi.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
