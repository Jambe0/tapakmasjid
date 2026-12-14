import { NextResponse } from "next/server";
import { getAuthenticatedAccount } from "@/lib/auth/session";
import { authorizeAction } from "@/lib/sharia/policyEngine";
import { getRepository } from "@/lib/db/repository";
import { verifyAuditChain } from "@/lib/crypto/serverSecurity";

export async function GET() {
  const account = await getAuthenticatedAccount();
  const repo = getRepository();

  const allLogs = await repo.listAuditLogs({ limit: 500 });
  const chainStatus = verifyAuditChain(allLogs);

  if (!account) {
    const publicSummaryLogs = allLogs.slice(0, 10).map((log) => ({
      ...log,
      actor_pseudonym:
        log.actor_role === "system" || log.decision === "BLOCK_TAJASSUS"
          ? log.actor_pseudonym
          : "terbatas_peran",
    }));

    return NextResponse.json({
      scope: "public_summary",
      chain_verification: chainStatus,
      logs: publicSummaryLogs,
    });
  }

  const canReadAll = authorizeAction(account.role, "audit:read_all").allowed;
  const scopedLogs = canReadAll
    ? allLogs.slice(0, 100)
    : allLogs.filter(
        (log) =>
          log.actor_pseudonym.toLowerCase() === account.pseudonym.toLowerCase() ||
          log.decision === "BLOCK_TAJASSUS" ||
          log.actor_role === "system"
      );

  return NextResponse.json({
    scope: canReadAll ? "full_auditor_syariah" : "personal_and_policy",
    chain_verification: chainStatus,
    logs: scopedLogs,
  });
}
