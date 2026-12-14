import { NextResponse } from "next/server";
import type { AccountPublic } from "@/types/amanah";
import { detectTajassusViolation } from "@/lib/sharia/policyEngine";
import { getRepository } from "@/lib/db/repository";

export async function parseAndGuardJson(
  request: Request,
  context: {
    action: string;
    resource: string;
    actor?: AccountPublic | null;
    inspectStringsForNik?: boolean;
  }
): Promise<{ ok: true; body: unknown } | { ok: false; response: NextResponse }> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Format JSON pada permintaan tidak valid." },
        { status: 400 }
      ),
    };
  }

  const scan = detectTajassusViolation(body, {
    inspectStringsForNik: context.inspectStringsForNik,
  });

  if (scan.violated) {
    const repo = getRepository();
    await repo.appendAuditLog({
      actor_pseudonym: context.actor?.pseudonym ?? "pengunjung_anonim",
      actor_role: context.actor?.role ?? "guest",
      action: context.action,
      resource: context.resource,
      decision: "BLOCK_TAJASSUS",
      sharia_basis: scan.sharia_basis,
      metadata: {
        blocked_field_count: scan.blocked_fields.length,
        blocked_fields: scan.blocked_fields.join(", "),
      },
    });

    return {
      ok: false,
      response: NextResponse.json(
        {
          error: scan.explanation,
          code: "TAJASSUS_BLOCKED",
          blocked_fields: scan.blocked_fields,
          sharia_basis: scan.sharia_basis,
        },
        { status: 422 }
      ),
    };
  }

  return { ok: true, body };
}
