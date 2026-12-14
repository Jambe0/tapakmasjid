import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedAccount } from "@/lib/auth/session";
import { parseAndGuardJson } from "@/lib/http/apiHelpers";
import { authorizeAction } from "@/lib/sharia/policyEngine";
import { getRepository } from "@/lib/db/repository";

const createEventSchema = z.object({
  title: z.string().trim().min(3, "Judul agenda minimal 3 karakter.").max(140),
  category: z.enum(["kajian", "jumat", "sosial", "remaja"]),
  speaker: z.string().trim().min(2, "Nama pemateri/penanggung jawab minimal 2 karakter.").max(100),
  event_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal harus YYYY-MM-DD."),
  event_time: z.string().trim().min(4, "Waktu kegiatan wajib diisi.").max(20),
  location: z.string().trim().min(2, "Lokasi ruang masjid wajib diisi.").max(120),
  notes: z.string().trim().max(400).optional().default(""),
});

export async function GET() {
  try {
    const repo = getRepository();
    const events = await repo.listEvents();
    return NextResponse.json({ events });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memuat agenda.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const account = await getAuthenticatedAccount();
  if (!account) {
    return NextResponse.json({ error: "Silakan masuk terlebih dahulu." }, { status: 401 });
  }

  const repo = getRepository();
  const decision = authorizeAction(account.role, "events:create");
  if (!decision.allowed) {
    await repo.appendAuditLog({
      actor_pseudonym: account.pseudonym,
      actor_role: account.role,
      action: "events:create",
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

  const guarded = await parseAndGuardJson(request, {
    action: "events:create",
    resource: "mosque_events",
    actor: account,
    inspectStringsForNik: true,
  });
  if (!guarded.ok) {
    return guarded.response;
  }

  const parsed = createEventSchema.safeParse(guarded.body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Data agenda tidak valid." },
      { status: 400 }
    );
  }

  try {
    const event = await repo.createEvent({
      ...parsed.data,
      created_by_pseudonym: account.pseudonym,
    });

    await repo.appendAuditLog({
      actor_pseudonym: account.pseudonym,
      actor_role: account.role,
      action: "events:create",
      resource: `mosque_events:${event.id}`,
      decision: "ALLOW",
      sharia_basis: decision.sharia_basis,
      metadata: { category: event.category },
    });

    return NextResponse.json({ event }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal menyimpan agenda.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
