import { NextResponse } from "next/server";
import { getAuthenticatedAccount } from "@/lib/auth/session";
import { getRepository } from "@/lib/db/repository";

export async function GET() {
  try {
    const account = await getAuthenticatedAccount();
    const repo = getRepository();
    return NextResponse.json({
      authenticated: Boolean(account),
      account,
      storage_mode: repo.mode,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Gagal memeriksa sesi.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
