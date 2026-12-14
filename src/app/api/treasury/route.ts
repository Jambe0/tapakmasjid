import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedAccount } from "@/lib/auth/session";
import { parseAndGuardJson } from "@/lib/http/apiHelpers";
import { authorizeAction } from "@/lib/sharia/policyEngine";
import { getRepository } from "@/lib/db/repository";

const createTreasurySchema = z.object({
  entry_type: z.enum(["pemasukan", "pengeluaran"]),
  category: z.enum([
    "infaq_jumat",
    "kotak_amal",
    "wakaf_fasilitas",
    "operasional_listrik_air",
    "santunan_yatim",
    "pendidikan_tpa",
  ]),
  amount_idr: z.number().int().positive("Nominal harus lebih dari Rp0.").max(5_000_000_000),
  description: z.string().trim().min(3, "Keterangan transaksi minimal 3 karakter.").max(220),
  donor_label: z.string().trim().max(60).optional().default("Hamba Allah (Anonim)"),
  entry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD."),
});

export async function GET() {
  try {
    const repo = getRepository();
    const [entries, summary] = await Promise.all([
      repo.listTreasuryEntries(),
      repo.getTreasurySummary(),
    ]);
    return NextResponse.json({ entries, summary });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memuat buku kas.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const account = await getAuthenticatedAccount();
  if (!account) {
    return NextResponse.json({ error: "Silakan masuk terlebih dahulu." }, { status: 401 });
  }

  const repo = getRepository();
  const decision = authorizeAction(account.role, "treasury:create");
  if (!decision.allowed) {
    await repo.appendAuditLog({
      actor_pseudonym: account.pseudonym,
      actor_role: account.role,
      action: "treasury:create",
      resource: "treasury_entries",
      decision: "DENY",
      sharia_basis: decision.sharia_basis,
      metadata: { reason: "rbac_least_privilege" },
    });
    return NextResponse.json(
      { error: decision.reason, sharia_basis: decision.sharia_basis },
      { status: 403 }
    );
  }

  const guarded = await parseAndGuardJson(request, {
    action: "treasury:create",
    resource: "treasury_entries",
    actor: account,
    inspectStringsForNik: true,
  });
  if (!guarded.ok) {
    return guarded.response;
  }

  const parsed = createTreasurySchema.safeParse(guarded.body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Data kas tidak valid." },
      { status: 400 }
    );
  }

  try {
    const donorLabel =
      parsed.data.entry_type === "pengeluaran"
        ? "Kas Masjid"
        : parsed.data.donor_label.trim() || "Hamba Allah (Anonim)";

    const entry = await repo.createTreasuryEntry({
      ...parsed.data,
      donor_label: donorLabel,
      recorded_by_pseudonym: account.pseudonym,
    });

    await repo.appendAuditLog({
      actor_pseudonym: account.pseudonym,
      actor_role: account.role,
      action: "treasury:create",
      resource: `treasury_entries:${entry.id}`,
      decision: "ALLOW",
      sharia_basis: "QS. Al-Baqarah [2]: 271 & QS. An-Nisa [4]: 58 (Transparansi Kas Anonim)",
      metadata: {
        entry_type: entry.entry_type,
        category: entry.category,
        amount_idr: entry.amount_idr,
      },
    });

    const summary = await repo.getTreasurySummary();
    return NextResponse.json({ entry, summary }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal mencatat kas.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
